const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');

const DEFAULT_KEY_PATH = path.join(__dirname, '../Database/firebase-service-account.json');

let cachedKey = null;
let cachedToken = null;
let tokenExpiryMs = 0;

function getServiceAccount() {
  if (cachedKey) return cachedKey;
  const envPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH
    ? path.resolve(path.join(__dirname, '..'), process.env.FIREBASE_SERVICE_ACCOUNT_PATH)
    : DEFAULT_KEY_PATH;

  if (!fs.existsSync(envPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(envPath, 'utf8'));
    if (parsed.project_id && parsed.client_email && parsed.private_key) {
      cachedKey = parsed;
      return cachedKey;
    }
  } catch (err) {
    console.warn('[Firebase] Invalid service account JSON:', err.message);
  }
  return null;
}

function isConfigured() {
  return Boolean(getServiceAccount());
}

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function httpsJson(method, urlStr, headers = {}, bodyObj = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const bodyStr = bodyObj ? JSON.stringify(bodyObj) : null;
    const reqHeaders = { ...headers };
    if (bodyStr) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(bodyStr);
    }
    const req = https.request(
      {
        hostname: url.hostname,
        port: 443,
        path: url.pathname + url.search,
        method,
        headers: reqHeaders
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = data ? JSON.parse(data) : null;
          } catch {
            parsed = { raw: data };
          }
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(parsed);
          } else {
            const msg = parsed?.error?.message || `HTTP ${res.statusCode}`;
            reject(new Error(msg));
          }
        });
      }
    );
    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

async function getAccessToken() {
  const sa = getServiceAccount();
  if (!sa) throw new Error('Firebase service account not configured');
  if (cachedToken && Date.now() < tokenExpiryMs) return cachedToken;

  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now
    })
  );
  const signInput = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signInput);
  const signature = base64Url(signer.sign(sa.private_key));
  const assertion = `${signInput}.${signature}`;

  const formBody = `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(assertion)}`;
  const tokenResp = await new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'oauth2.googleapis.com',
        port: 443,
        path: '/token',
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(formBody)
        }
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            const j = JSON.parse(data);
            if (res.statusCode >= 200 && res.statusCode < 300 && j.access_token) resolve(j);
            else reject(new Error(j.error_description || j.error || `Token HTTP ${res.statusCode}`));
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('error', reject);
    req.write(formBody);
    req.end();
  });

  cachedToken = tokenResp.access_token;
  tokenExpiryMs = Date.now() + ((tokenResp.expires_in || 3600) - 120) * 1000;
  return cachedToken;
}

function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { nullValue: null };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) {
    return Array.isArray(v.arrayValue?.values) ? v.arrayValue.values.map(fromFirestoreValue) : [];
  }
  if ('mapValue' in v) {
    const out = {};
    const fields = v.mapValue?.fields || {};
    for (const [k, fv] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(fv);
    }
    return out;
  }
  return null;
}

function toFirestoreDoc(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  return { fields };
}

function fromFirestoreDoc(doc) {
  const out = {};
  const fields = doc?.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

function sanitizeDocId(raw) {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_@.-]/g, '_')
    .slice(0, 120) || `doc_${Date.now()}`;
}

async function loadCollection(collectionName) {
  const sa = getServiceAccount();
  if (!sa) return null;
  const token = await getAccessToken();
  const base = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/${collectionName}?pageSize=500`;
  const resp = await httpsJson('GET', base, { Authorization: `Bearer ${token}` });
  const docs = Array.isArray(resp?.documents) ? resp.documents : [];
  return docs.map(fromFirestoreDoc);
}

async function syncCollection(collectionName, items, idField = 'id') {
  const sa = getServiceAccount();
  if (!sa || !Array.isArray(items)) return;
  const token = await getAccessToken();
  const headers = { Authorization: `Bearer ${token}` };
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/${collectionName}`;

  const targetIds = new Set();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const docId = sanitizeDocId(item[idField] || item.email || item.uid || `${collectionName}_${i}`);
    targetIds.add(docId);
    await httpsJson('PATCH', `${baseUrl}/${encodeURIComponent(docId)}`, headers, toFirestoreDoc(item));
  }

  // Remove documents deleted locally (e.g., withdrawn tickets)
  const existing = await httpsJson('GET', `${baseUrl}?pageSize=500`, headers);
  const docs = Array.isArray(existing?.documents) ? existing.documents : [];
  for (const d of docs) {
    const docId = d.name.split('/').pop();
    if (!targetIds.has(docId)) {
      await httpsJson('DELETE', `https://firestore.googleapis.com/v1/${d.name}`, headers);
    }
  }
}

module.exports = {
  isConfigured,
  loadCollection,
  syncCollection
};

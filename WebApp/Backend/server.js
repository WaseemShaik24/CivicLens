const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

// Load environment variables
try {
  require('dotenv').config({ path: path.join(__dirname, '../.env') });
} catch {
  const envPath = path.join(__dirname, '../.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
        const eqIdx = trimmed.indexOf('=');
        const k = trimmed.substring(0, eqIdx).trim();
        const v = trimmed.substring(eqIdx + 1).trim();
        if (k && !process.env[k]) process.env[k] = v;
      }
    }
  }
}

const { processHybridAiAnalysis, generateCivicComplaint, verifyRepairProofWithAI, warmUpOllama } = require('./hybridAiEngine');
const { classifyWithProviderChain } = require('./aiEngine');
const { buildAnalyticsSnapshot, structureVoiceTranscript } = require('./analyticsEngine');
const { sendPasswordResetCodeEmail } = require('./emailService');
const {
  DB_DIR,
  USERS_FILE,
  REPORTS_FILE,
  ensureStorageReady,
  initFirebaseSync,
  getUsers,
  saveUsers,
  getReports,
  saveReports,
  getVersions
} = require('./storage');

// Version-keyed pre-serialized response caches & static asset buffer cache
let reportsBufferCache = { version: -1, buf: null };
let analyticsBufferCache = { version: -1, buf: null };
let fixerLbBufferCache = { versionKey: '', buf: null };
let commLbBaseCache = { versionKey: '', baseMembers: null, tiers: null, baseBuf: null };
const staticAssetCache = new Map();

const PORT = process.env.PORT || 3000;
const UPLOADS_DIR = path.join(__dirname, '../Frontend/uploads');

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
ensureStorageReady([
  {
    id: "CIVIC-2026-X892",
    userEmail: "citizen.john@civiclens.org",
    title: "Dangerous Deep Pothole on Anna Salai Road",
    category: "Potholes",
    categoryName: "Potholes",
    severity: "HIGH",
    status: "FILED",
    description: "Deep 6-inch asphalt pothole near crosswalk causing vehicle damage and traffic slowdowns.",
    department: "Greater Chennai Corporation (GCC) - Public Works",
    address: "Anna Salai, Mount Road, T. Nagar, Chennai, Tamil Nadu, India",
    latitude: 13.0604,
    longitude: 80.2496,
    timestamp: Date.now() - 600000
  }
]);

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  if (storedHash.startsWith('scrypt:')) {
    const [, salt, hex] = storedHash.split(':');
    if (!salt || !hex) return false;
    const derived = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(hex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  const legacySha = crypto.createHash('sha256').update(String(password)).digest('hex');
  return legacySha === storedHash;
}

const ALLOWED_IMAGE_MIMES = new Set(['png', 'jpg', 'jpeg', 'webp']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

function validateBase64ImagePayload(imgData) {
  if (!imgData || typeof imgData !== 'string') return { ok: true, reason: 'empty' };
  if (!imgData.startsWith('data:')) return { ok: true, reason: 'url_or_preset' };
  const match = imgData.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return { ok: false, status: 415, error: 'Unsupported media type. Only PNG, JPEG, and WEBP images are allowed.' };
  }
  const subtype = match[1].toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(subtype)) {
    return { ok: false, status: 415, error: `Unsupported image subtype "${subtype}". Allowed: png, jpg, jpeg, webp.` };
  }
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length === 0 || buf.length > MAX_UPLOAD_BYTES) {
    return { ok: false, status: 400, error: 'Image payload exceeds 5 MB size limit or is empty.' };
  }
  const isPng = buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp = buf.length >= 12 && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
  if (!isPng && !isJpg && !isWebp) {
    return { ok: false, status: 400, error: 'Invalid image file signature (magic bytes mismatch).' };
  }
  return { ok: true, ext: subtype === 'jpeg' ? 'jpg' : subtype, buffer: buf };
}

class ImageUploadError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function saveBase64ImageToUploads(imgData, prefix, reportId) {
  if (!imgData || typeof imgData !== 'string' || !imgData.startsWith('data:')) {
    return imgData;
  }
  const check = validateBase64ImagePayload(imgData);
  if (!check.ok || !check.buffer) {
    throw new ImageUploadError(check.error || 'Invalid image upload', check.status || 400);
  }
  const safeId = String(reportId || 'item').replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `${prefix}_${safeId}_${Date.now()}.${check.ext}`;
  const filePath = path.join(UPLOADS_DIR, fileName);
  try {
    fs.writeFileSync(filePath, check.buffer);
    return `/uploads/${fileName}`;
  } catch (saveErr) {
    try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch {}
    console.warn('[Server] Error saving uploaded image:', saveErr.message);
    throw new ImageUploadError('Failed to persist uploaded image.', 500);
  }
}

const VALID_LIFECYCLE_STAGES = ['FILED', 'VERIFICATION_NEEDED', 'ACTIVE', 'ACTION_SEEN', 'RESOLVED'];

function isTicketArchived(report) {
  return Boolean(report && (report.communityCleared === true || report.lockedInHistory === true));
}

function isTicketLockedForWithdraw(report) {
  if (!report) return false;
  if (isTicketArchived(report)) return true;
  const st = (report.status || 'FILED').toUpperCase();
  return st === 'ACTIVE' || st === 'ACTION_SEEN' || st === 'RESOLVED';
}
function resolveTokenSecret(envName) {
  const val = process.env[envName];
  if (val && String(val).trim().length >= 16) return String(val).trim();
  if (process.env.NODE_ENV === 'production') {
    console.error(`[Security] Missing required ${envName} in production environment.`);
    process.exit(1);
  }
  return crypto.randomBytes(32).toString('hex');
}

const FIXER_TOKEN_SECRET = resolveTokenSecret('FIXER_TOKEN_SECRET');
const CITIZEN_TOKEN_SECRET = resolveTokenSecret('CITIZEN_TOKEN_SECRET');
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// Official Government Municipal Allowance Rate Card (INR) by Category x Severity
const MUNICIPAL_RATE_CARD = {
  pothole: { label: 'Potholes', LOW: 800, MEDIUM: 1200, HIGH: 1500, CRITICAL: 2200 },
  waste: { label: 'Waste', LOW: 600, MEDIUM: 900, HIGH: 1200, CRITICAL: 1800 },
  manhole: { label: 'Open Manholes', LOW: 1000, MEDIUM: 1500, HIGH: 2200, CRITICAL: 3000 },
  streetlight: { label: 'Streetlights', LOW: 700, MEDIUM: 1000, HIGH: 1400, CRITICAL: 2000 },
  water: { label: 'Water Leaks', LOW: 900, MEDIUM: 1400, HIGH: 2000, CRITICAL: 2800 }
};

function computeSanctionedAllowance(categoryRaw, severityRaw) {
  const s = (categoryRaw || 'pothole').toLowerCase();
  let key = 'pothole';
  if (s.includes('manhole') || s.includes('drain')) key = 'manhole';
  else if (s.includes('waste') || s.includes('trash') || s.includes('garbage')) key = 'waste';
  else if (s.includes('light') || s.includes('pole') || s.includes('wire')) key = 'streetlight';
  else if (s.includes('water') || s.includes('leak') || s.includes('flood')) key = 'water';

  const sev = (severityRaw || 'HIGH').toUpperCase();
  const tier = MUNICIPAL_RATE_CARD[key] || MUNICIPAL_RATE_CARD.pothole;
  const amount = tier[sev] || tier.HIGH;
  return {
    amount,
    categoryKey: key,
    categoryLabel: tier.label,
    severity: sev,
    rateBasis: `Gov Tariff (${tier.label} • ${sev})`
  };
}

function timingSafeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createFixerToken(payload) {
  const now = Date.now();
  const encoded = Buffer.from(JSON.stringify({ ...payload, role: 'fixer', iat: now, exp: now + TOKEN_TTL_MS })).toString('base64url');
  const sig = crypto.createHmac('sha256', FIXER_TOKEN_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyFixerToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', FIXER_TOKEN_SECRET).update(encoded).digest('base64url');
  if (!timingSafeCompare(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (parsed && parsed.role === 'fixer' && parsed.email && parsed.exp && parsed.exp > Date.now()) {
      return parsed;
    }
  } catch {}
  return null;
}

function createCitizenToken(payload) {
  const now = Date.now();
  const encoded = Buffer.from(JSON.stringify({ ...payload, role: 'citizen', iat: now, exp: now + TOKEN_TTL_MS })).toString('base64url');
  const sig = crypto.createHmac('sha256', CITIZEN_TOKEN_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyCitizenToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', CITIZEN_TOKEN_SECRET).update(encoded).digest('base64url');
  if (!timingSafeCompare(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (parsed && parsed.role === 'citizen' && parsed.email && parsed.exp && parsed.exp > Date.now()) {
      return parsed;
    }
  } catch {}
  return null;
}

function getBearerToken(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return '';
  return authHeader.slice(7).trim();
}

function getOptionalCitizenToken(req) {
  const token = getBearerToken(req);
  if (!token) return { provided: false, session: null };
  return { provided: true, session: verifyCitizenToken(token) };
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  return res.end(JSON.stringify(data));
}

function creditFixerAccountForReport(report, users) {
  if (!report || !report.fixerAllowance || typeof report.fixerAllowance.amount !== 'number') return false;
  const fixerEmail = String(report.fixer?.email || report.fixerAllowance.officerEmail || '').trim().toLowerCase();
  if (!fixerEmail) return false;
  const fixerUser = users.find(u => u.email && u.email.toLowerCase() === fixerEmail && u.role === 'fixer');
  if (!fixerUser) return false;

  if (!Array.isArray(fixerUser.allowanceLedger)) fixerUser.allowanceLedger = [];
  if (typeof fixerUser.allowanceBalance !== 'number') fixerUser.allowanceBalance = 0;

  const alreadyCredited = fixerUser.allowanceLedger.some(e => e.reportId === report.id && !e.reversed);
  let creditRef = report.fixerAllowance.creditRef || ('CR-2026-' + Math.floor(10000 + Math.random() * 90000));

  if (!alreadyCredited) {
    fixerUser.allowanceBalance += report.fixerAllowance.amount;
    fixerUser.allowanceLedger.unshift({
      reportId: report.id,
      title: report.title,
      amount: report.fixerAllowance.amount,
      rateBasis: report.fixerAllowance.type,
      creditRef,
      creditedAt: new Date().toISOString(),
      reversed: false
    });
  }

  report.fixerAllowance.status = 'CREDITED_TO_FIXER';
  report.fixerAllowance.creditedAt = report.fixerAllowance.creditedAt || new Date().toISOString();
  report.fixerAllowance.creditedTo = fixerUser.email;
  report.fixerAllowance.creditRef = creditRef;
  return true;
}

function reverseFixerCreditForReport(report, users) {
  if (!report || !report.fixerAllowance) return false;
  const fixerEmail = String(report.fixer?.email || report.fixerAllowance.officerEmail || '').trim().toLowerCase();
  if (!fixerEmail) return false;
  const fixerUser = users.find(u => u.email && u.email.toLowerCase() === fixerEmail && u.role === 'fixer');
  if (!fixerUser || !Array.isArray(fixerUser.allowanceLedger)) return false;

  let changed = false;
  fixerUser.allowanceLedger.forEach(entry => {
    if (entry.reportId === report.id && !entry.reversed) {
      entry.reversed = true;
      entry.reversedAt = new Date().toISOString();
      fixerUser.allowanceBalance = Math.max(0, (Number(fixerUser.allowanceBalance) || 0) - (Number(entry.amount) || 0));
      changed = true;
    }
  });
  return changed;
}

// Real-Time Server-Sent Events (SSE) Clients Registry
const sseClients = new Set();

function broadcastRealtimeEvent(eventType, payload) {
  const frame = `event: ${eventType}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

setInterval(() => {
  for (const client of sseClients) {
    try {
      client.write(': heartbeat\n\n');
    } catch {
      sseClients.delete(client);
    }
  }
}, 25000);

const IS_PROD = process.env.NODE_ENV === 'production';
const DEV_ORIGINS = new Set([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:8081',
  'http://127.0.0.1:8081',
]);
const PROD_ALLOWED_ORIGINS = new Set(
  process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map(s => s.trim()).filter(Boolean)
    : []
);

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (PROD_ALLOWED_ORIGINS.has(origin)) return true;
  if (IS_PROD) return false;
  if (DEV_ORIGINS.has(origin)) return true;
  return /^http:\/\/(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)\d+\.\d+:(3000|8081)$/.test(origin);
}

const rateBuckets = new Map();
function checkRateLimit(req, bucketKey, maxReqs, windowMs) {
  const forwarded = process.env.TRUST_PROXY === 'true'
    ? req.headers['x-forwarded-for']?.split(',')[0]?.trim()
    : '';
  const ip = forwarded || req.socket?.remoteAddress || 'unknown';
  const key = `${bucketKey}:${ip}`;
  const now = Date.now();
  const entries = (rateBuckets.get(key) || []).filter(ts => now - ts < windowMs);
  if (entries.length >= maxReqs) {
    rateBuckets.set(key, entries);
    return false;
  }
  entries.push(now);
  rateBuckets.set(key, entries);
  return true;
}

const server = http.createServer((req, res) => {
  // Explicit CORS Allowlist (no wildcard '*')
  const reqOrigin = req.headers.origin;
  if (reqOrigin && isAllowedOrigin(reqOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', reqOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS, DELETE');

  // HTTP Security Headers
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Content-Security-Policy', "default-src 'self' https: data: blob: 'unsafe-inline' 'unsafe-eval'; frame-ancestors 'none'");

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    return res.end();
  }

  // Real-Time SSE Stream: GET /api/events
  if (req.url === '/api/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive'
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, timestamp: Date.now() })}\n\n`);
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
    return;
  }

  let body = '';
  req.on('data', chunk => { body += chunk.toString(); });
  req.on('end', async () => {
    const cleanReqPath = req.url.split('?')[0];
    const isAuthThrottlePath = [
      '/api/auth/login', '/api/auth/register', '/api/auth/fixer-login', '/api/auth/fixer-register',
      '/api/auth/forgot-password', '/api/auth/reset-password',
      '/api/auth/fixer-forgot-password', '/api/auth/fixer-reset-password'
    ].includes(cleanReqPath) && req.method === 'POST';
    if (isAuthThrottlePath && !checkRateLimit(req, 'auth', 10, 60000)) {
      return sendJson(res, 429, { error: 'Too many authentication attempts. Please try again in 1 minute.' });
    }
    const isMutationThrottlePath = (
      (cleanReqPath.startsWith('/api/reports') && (req.method === 'POST' || req.method === 'DELETE')) ||
      cleanReqPath === '/api/auth/change-password' ||
      cleanReqPath === '/api/auth/fixer-change-password'
    );
    if (isMutationThrottlePath && !checkRateLimit(req, 'mutation', 30, 60000)) {
      return sendJson(res, 429, { error: 'Rate limit exceeded. Please slow down.' });
    }

    let parsedBody = {};
    if (body) {
      try { parsedBody = JSON.parse(body); } catch (e) {}
    }

    // Route: GET /api/auth/check-email?email=...
    if (req.url.startsWith('/api/auth/check-email') && req.method === 'GET') {
      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const email = urlObj.searchParams.get('email');
      if (!email) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Email query parameter required' }));
      }

      const users = getUsers();
      const user = users.find(u => u.email && u.email.toLowerCase() === email.toLowerCase());
      if (user) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
          exists: true,
          provider: user.provider || 'password'
        }));
      } else {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ exists: false, provider: null }));
      }
    }

    // Route: GET /api/auth/check-phone?phone=...
    if (req.url.startsWith('/api/auth/check-phone') && req.method === 'GET') {
      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const phone = urlObj.searchParams.get('phone');
      if (!phone) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Phone query parameter required' }));
      }

      const users = getUsers();
      const user = users.find(u => u.phone && u.phone === phone.trim());
      if (user) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
          exists: true,
          provider: user.provider || 'phone'
        }));
      } else {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ exists: false, provider: null }));
      }
    }

    // Route: POST /api/auth/sync-user
    if (req.url === '/api/auth/sync-user' && req.method === 'POST') {
      const { uid, email, phone, name, provider } = parsedBody;
      const users = getUsers();
      let user = null;

      if (email) {
        user = users.find(u => u.email && u.email.toLowerCase() === email.toLowerCase());
      }
      if (!user && phone) {
        user = users.find(u => u.phone && u.phone === phone.trim());
      }
      if (!user && uid) {
        user = users.find(u => u.id === uid || u.uid === uid);
      }

      if (user) {
        if (name && (!user.name || user.name === 'Citizen')) user.name = name;
        if (email && !user.email) user.email = email.toLowerCase();
        if (phone && !user.phone) user.phone = phone.trim();

        if (!user.providers) user.providers = [user.provider || 'password'];
        if (provider && !user.providers.includes(provider)) {
          user.providers.push(provider);
        }
        user.lastLogin = new Date().toISOString();
        saveUsers(users);
        const citizenToken = user.role !== 'fixer' && user.email
          ? createCitizenToken({ id: user.id, email: user.email, name: user.name })
          : null;

        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ message: 'User profile merged successfully', citizenToken, user }));
      } else {
        const newUser = {
          id: uid || 'usr_' + Date.now(),
          uid: uid || 'usr_' + Date.now(),
          name: name || 'Citizen',
          email: email ? email.toLowerCase() : '',
          phone: phone ? phone.trim() : '',
          provider: provider || 'google',
          providers: [provider || 'google'],
          createdAt: new Date().toISOString(),
          lastLogin: new Date().toISOString()
        };
        users.push(newUser);
        saveUsers(users);
        const citizenToken = newUser.email
          ? createCitizenToken({ id: newUser.id, email: newUser.email, name: newUser.name })
          : null;

        res.writeHead(201, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ message: 'Unified account created', citizenToken, user: newUser }));
      }
    }

    // Route: POST /api/auth/register
    if (req.url === '/api/auth/register' && req.method === 'POST') {
      const { name, email, password } = parsedBody;
      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || !password || String(password).length < 6) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Valid email address and password (minimum 6 characters) are required' }));
      }

      const users = getUsers();
      const existingUser = users.find(u => u.email && u.email.toLowerCase() === email.toLowerCase());

      if (existingUser) {
        if (!existingUser.passwordHash) {
          existingUser.passwordHash = hashPassword(password);
          if (name && existingUser.name === 'Citizen') existingUser.name = name;
          if (!existingUser.providers) existingUser.providers = [existingUser.provider || 'google'];
          if (!existingUser.providers.includes('password')) existingUser.providers.push('password');
          saveUsers(users);

          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({
            message: 'Password created and linked to your existing account! You can now log in with either Google or Password.',
            user: { id: existingUser.id, name: existingUser.name, email: existingUser.email, providers: existingUser.providers }
          }));
        }

        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
          error: 'An account with this email address already exists. Please log in using your password or sign in with Google.'
        }));
      }

      const newUser = {
        id: 'usr_' + Date.now(),
        name: name || 'Citizen',
        email: email.toLowerCase(),
        provider: 'password',
        providers: ['password'],
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString()
      };

      users.push(newUser);
      saveUsers(users);

      const citizenToken = createCitizenToken({ id: newUser.id, email: newUser.email, name: newUser.name });
      res.writeHead(201, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        message: 'Registration successful! Credential stored in Database.',
        citizenToken,
        user: { id: newUser.id, name: newUser.name, email: newUser.email, providers: newUser.providers }
      }));
    }

    // Route: POST /api/auth/login
    if (req.url === '/api/auth/login' && req.method === 'POST') {
      const { email, password } = parsedBody;
      if (!email || typeof email !== 'string' || !password) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Valid email and password are required' }));
      }

      const cleanEmail = email.trim().toLowerCase();
      const users = getUsers();
      const user = users.find(u => u.email && typeof u.email === 'string' && u.email.toLowerCase() === cleanEmail);

      if (user) {
        if (!user.passwordHash && password && password.length >= 4) {
          user.passwordHash = hashPassword(password);
          if (!user.providers) user.providers = [user.provider || 'google'];
          if (!user.providers.includes('password')) user.providers.push('password');
          saveUsers(users);

          const citizenToken = createCitizenToken({ id: user.id, email: user.email, name: user.name });
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({
            message: 'Password created and linked to your existing Google account! Logged in successfully.',
            token: citizenToken,
            citizenToken,
            user: { id: user.id, name: user.name, email: user.email, providers: user.providers }
          }));
        }

        if (verifyPassword(password, user.passwordHash)) {
          if (!user.passwordHash.startsWith('scrypt:')) {
            user.passwordHash = hashPassword(password);
            saveUsers(users);
          }
          const citizenToken = createCitizenToken({ id: user.id, email: user.email, name: user.name });
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({
            message: 'Authentication successful',
            token: citizenToken,
            citizenToken,
            user: { id: user.id, name: user.name, email: user.email, providers: user.providers || ['password'] }
          }));
        } else {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ error: 'Invalid password entered. Please try again or click Sign in with Google.' }));
        }
      }

      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'No account found with this email. Click "Create Account" to register.' }));
    }

    // Route: POST /api/auth/forgot-password (Citizen Password Reset Request — Email OTP)
    if (req.url === '/api/auth/forgot-password' && req.method === 'POST') {
      const cleanEmail = String(parsedBody.email || '').trim().toLowerCase();
      if (!cleanEmail) {
        return sendJson(res, 400, { error: 'Please enter your registered Citizen email address.' });
      }
      const users = getUsers();
      const user = users.find(u => u.email && u.email.toLowerCase() === cleanEmail);
      if (!user) {
        return sendJson(res, 404, { error: 'No Citizen account found with this email address.' });
      }
      if (user.role === 'fixer') {
        return sendJson(res, 403, { error: 'This email belongs to a Government Fixer account. Reset it at the Fixer Portal (/fixer.html).' });
      }
      const resetCode = String(Math.floor(100000 + Math.random() * 900000));
      try {
        await sendPasswordResetCodeEmail({
          to: user.email,
          code: resetCode,
          portalLabel: 'Citizen Portal',
          recipientName: user.name
        });
      } catch (mailErr) {
        if (mailErr.code === 'SMTP_NOT_CONFIGURED') {
          return sendJson(res, 503, {
            error: 'Email delivery is not configured yet. Add SMTP_USER and SMTP_PASS (Gmail App Password) to .env and restart the server.'
          });
        }
        return sendJson(res, 502, { error: 'Failed to send verification email: ' + mailErr.message });
      }
      user.resetCodeHash = hashPassword(resetCode);
      user.resetCodeExpiresAt = Date.now() + (10 * 60 * 1000);
      saveUsers(users);
      return sendJson(res, 200, {
        success: true,
        message: 'A 6-digit verification code has been sent to your registered email address.',
        expiresInMinutes: 10
      });
    }

    // Route: POST /api/auth/reset-password (Citizen Password Reset Confirm)
    if (req.url === '/api/auth/reset-password' && req.method === 'POST') {
      const cleanEmail = String(parsedBody.email || '').trim().toLowerCase();
      const resetCode = String(parsedBody.resetCode || '').trim();
      const newPassword = String(parsedBody.newPassword || '');
      if (!cleanEmail || !resetCode || newPassword.length < 6) {
        return sendJson(res, 400, { error: 'Email, 6-digit verification code, and new password (min 6 chars) are required.' });
      }
      const users = getUsers();
      const user = users.find(u => u.email && u.email.toLowerCase() === cleanEmail && u.role !== 'fixer');
      if (!user || !user.resetCodeHash || !user.resetCodeExpiresAt) {
        return sendJson(res, 400, { error: 'No active password reset request found. Please request a new code.' });
      }
      if (Date.now() > user.resetCodeExpiresAt) {
        return sendJson(res, 400, { error: 'Verification code has expired. Please request a new code.' });
      }
      if (!verifyPassword(resetCode, user.resetCodeHash)) {
        return sendJson(res, 401, { error: 'Invalid 6-digit verification code.' });
      }
      user.passwordHash = hashPassword(newPassword);
      if (!Array.isArray(user.providers)) user.providers = [user.provider || 'password'];
      if (!user.providers.includes('password')) user.providers.push('password');
      delete user.resetCodeHash;
      delete user.resetCodeExpiresAt;
      user.passwordUpdatedAt = new Date().toISOString();
      saveUsers(users);
      return sendJson(res, 200, { success: true, message: 'Citizen password reset successfully! You can now sign in.' });
    }

    // Route: POST /api/auth/fixer-forgot-password (Government Fixer Password Reset Request)
    if (req.url === '/api/auth/fixer-forgot-password' && req.method === 'POST') {
      const cleanEmail = String(parsedBody.email || '').trim().toLowerCase();
      const badgeId = String(parsedBody.badgeId || '').trim().toUpperCase();
      const accessCode = String(parsedBody.accessCode || '').trim();
      const expectedCode = (process.env.FIXER_ACCESS_CODE || 'GOV-FIXER-2026').trim();

      if (!cleanEmail || !badgeId || !accessCode) {
        return sendJson(res, 400, { error: 'Municipal email, Officer Badge ID, and Authorization Key are required.' });
      }
      if (accessCode !== expectedCode) {
        return sendJson(res, 403, { error: 'Invalid Municipal Authorization Key.' });
      }
      const users = getUsers();
      const user = users.find(u => u.email && u.email.toLowerCase() === cleanEmail);
      if (!user || user.role !== 'fixer') {
        return sendJson(res, 404, { error: 'No Government Fixer account found with this email.' });
      }
      if (String(user.fixerBadgeId || '').trim().toUpperCase() !== badgeId) {
        return sendJson(res, 403, { error: 'Officer Badge ID does not match our municipal records.' });
      }
      const resetCode = String(Math.floor(100000 + Math.random() * 900000));
      try {
        await sendPasswordResetCodeEmail({
          to: user.email,
          code: resetCode,
          portalLabel: 'Gov Fixer Portal',
          recipientName: user.name
        });
      } catch (mailErr) {
        if (mailErr.code === 'SMTP_NOT_CONFIGURED') {
          return sendJson(res, 503, {
            error: 'Email delivery is not configured yet. Add SMTP_USER and SMTP_PASS (Gmail App Password) to .env and restart the server.'
          });
        }
        return sendJson(res, 502, { error: 'Failed to send verification email: ' + mailErr.message });
      }
      user.resetCodeHash = hashPassword(resetCode);
      user.resetCodeExpiresAt = Date.now() + (10 * 60 * 1000);
      saveUsers(users);
      return sendJson(res, 200, {
        success: true,
        message: 'A 6-digit verification code has been sent to your registered municipal email.',
        expiresInMinutes: 10
      });
    }

    // Route: POST /api/auth/fixer-reset-password (Government Fixer Password Reset Confirm)
    if (req.url === '/api/auth/fixer-reset-password' && req.method === 'POST') {
      const cleanEmail = String(parsedBody.email || '').trim().toLowerCase();
      const resetCode = String(parsedBody.resetCode || '').trim();
      const newPassword = String(parsedBody.newPassword || '');
      if (!cleanEmail || !resetCode || newPassword.length < 4) {
        return sendJson(res, 400, { error: 'Municipal email, 6-digit verification code, and new password (min 4 chars) are required.' });
      }
      const users = getUsers();
      const user = users.find(u => u.email && u.email.toLowerCase() === cleanEmail && u.role === 'fixer');
      if (!user || !user.resetCodeHash || !user.resetCodeExpiresAt) {
        return sendJson(res, 400, { error: 'No active officer password reset request found. Request a new code.' });
      }
      if (Date.now() > user.resetCodeExpiresAt) {
        return sendJson(res, 400, { error: 'Verification code has expired. Please request a new code.' });
      }
      if (!verifyPassword(resetCode, user.resetCodeHash)) {
        return sendJson(res, 401, { error: 'Invalid 6-digit verification code.' });
      }
      user.passwordHash = hashPassword(newPassword);
      delete user.resetCodeHash;
      delete user.resetCodeExpiresAt;
      user.passwordUpdatedAt = new Date().toISOString();
      saveUsers(users);
      return sendJson(res, 200, { success: true, message: 'Officer password reset successfully! You can now sign in.' });
    }

    // Route: POST /api/auth/fixer-register (Dedicated Government Fixer Account Registration)
    if (req.url === '/api/auth/fixer-register' && req.method === 'POST') {
      const { name, email, password, department, badgeId, accessCode } = parsedBody;
      const expectedCode = (process.env.FIXER_ACCESS_CODE || 'GOV-FIXER-2026').trim();
      if (!accessCode || String(accessCode).trim() !== expectedCode) {
        return sendJson(res, 403, { error: 'Invalid Municipal Fixer Authorization Key.' });
      }
      if (!email || !password || password.length < 4) {
        return sendJson(res, 400, { error: 'Valid municipal email and password (min 4 chars) are required.' });
      }

      const cleanEmail = String(email).trim().toLowerCase();
      const users = getUsers();
      const existing = users.find(u => u.email && u.email.toLowerCase() === cleanEmail);
      if (existing) {
        if (existing.role !== 'fixer') {
          return sendJson(res, 403, {
            error: 'This email belongs to a Citizen account. Government Fixers must register a separate municipal account.'
          });
        }
        return sendJson(res, 400, { error: 'A Government Fixer account with this email already exists. Please sign in.' });
      }

      const fixerUser = {
        id: 'fix_' + Date.now(),
        name: name || 'Municipal Field Officer',
        email: cleanEmail,
        role: 'fixer',
        fixerDepartment: department || 'Municipal Field Operations (All Issues)',
        fixerBadgeId: badgeId || ('GCC-FIX-' + Math.floor(100 + Math.random() * 900)),
        provider: 'password',
        providers: ['password'],
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString()
      };
      users.push(fixerUser);
      saveUsers(users);

      const fixerProfile = {
        role: 'fixer',
        email: fixerUser.email,
        officerName: fixerUser.name,
        department: fixerUser.fixerDepartment,
        badgeId: fixerUser.fixerBadgeId
      };
      const fixerToken = createFixerToken(fixerProfile);
      return sendJson(res, 201, { verified: true, fixerToken, fixer: fixerProfile });
    }

    // Route: POST /api/auth/fixer-login (Dedicated Government Fixer Sign-In)
    if (req.url === '/api/auth/fixer-login' && req.method === 'POST') {
      const { email, password } = parsedBody;
      if (!email || !password) {
        return sendJson(res, 400, { error: 'Municipal email and password are required.' });
      }
      const cleanEmail = String(email).trim().toLowerCase();
      const users = getUsers();
      const user = users.find(u => u.email && u.email.toLowerCase() === cleanEmail);
      if (!user) {
        return sendJson(res, 401, { error: 'No Government Fixer account found with this email.' });
      }
      if (user.role !== 'fixer') {
        return sendJson(res, 403, {
          error: 'Access denied: Citizen accounts cannot sign into the Government Fixer Portal.'
        });
      }
      if (!verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, { error: 'Invalid password for Government Fixer account.' });
      }
      if (!user.passwordHash.startsWith('scrypt:')) {
        user.passwordHash = hashPassword(password);
        saveUsers(users);
      }

      const fixerProfile = {
        role: 'fixer',
        email: user.email,
        officerName: user.name || 'Municipal Field Officer',
        department: user.fixerDepartment || 'Greater Chennai Corporation (GCC)',
        badgeId: user.fixerBadgeId || 'GCC-FIX-101'
      };
      const fixerToken = createFixerToken(fixerProfile);
      return sendJson(res, 200, { verified: true, fixerToken, fixer: fixerProfile });
    }

    // Route: POST /api/auth/fixer-verify (Legacy check — rejects citizen accounts)
    if (req.url === '/api/auth/fixer-verify' && req.method === 'POST') {
      return sendJson(res, 403, {
        verified: false,
        error: 'In-dashboard fixer elevation is disabled. Please use the dedicated Government Fixer Portal (/fixer.html).'
      });
    }

    // Helper: Build safe Citizen Profile + Real-Time Civic Impact Stats
    const buildCitizenProfilePayload = (userRecord, targetEmail) => {
      const cleanEmail = String(targetEmail || userRecord?.email || '').trim().toLowerCase();
      const reports = getReports();
      const myReports = reports.filter(r => String(r.userEmail || '').trim().toLowerCase() === cleanEmail);
      const cleared = myReports.filter(r => isTicketArchived(r)).length;
      const reported = myReports.length;
      const active = Math.max(0, reported - cleared);
      const acksGiven = reports.filter(r =>
        Array.isArray(r.clearanceAcknowledgements) &&
        r.clearanceAcknowledgements.some(a => String(a.voterEmail || '').trim().toLowerCase() === cleanEmail)
      ).length;
      const upvotesGiven = reports.filter(r =>
        Array.isArray(r.upvotedBy) &&
        r.upvotedBy.some(u => String(u || '').trim().toLowerCase() === cleanEmail)
      ).length;

      const points = (reported * 25) + (cleared * 30) + (acksGiven * 20) + (upvotesGiven * 5);
      const tier = points >= 1000
        ? 'Civic Champion'
        : (points >= 550 ? 'Metro Sentinel' : (points >= 300 ? 'City Auditor' : (points >= 150 ? 'Civic Scout' : (points >= 50 ? 'Neighborhood Guardian' : 'Civic Starter'))));
      const nextTierPoints = points >= 1000
        ? 1000
        : (points >= 550 ? 1000 : (points >= 300 ? 550 : (points >= 150 ? 300 : (points >= 50 ? 150 : 50))));

      return {
        profile: {
          id: userRecord?.id || null,
          email: cleanEmail,
          name: userRecord?.name || cleanEmail.split('@')[0] || 'Citizen',
          phone: userRecord?.phone || '',
          wardZone: userRecord?.wardZone || '',
          bio: userRecord?.bio || '',
          avatar: userRecord?.avatar || '',
          providers: userRecord?.providers || [userRecord?.provider || 'password'],
          hasPassword: Boolean(userRecord?.passwordHash),
          createdAt: userRecord?.createdAt || null,
          lastLogin: userRecord?.lastLogin || null,
          notifications: {
            pushBrowser: Boolean(userRecord?.notifications?.pushBrowser),
            lifecycleAlerts: userRecord?.notifications?.lifecycleAlerts !== false,
            nearbyRadiusKm: Number(userRecord?.notifications?.nearbyRadiusKm) || 3,
            anonymousByDefault: Boolean(userRecord?.notifications?.anonymousByDefault)
          },
          preferences: {
            theme: userRecord?.preferences?.theme || 'dark',
            defaultMapLayer: userRecord?.preferences?.defaultMapLayer || 'streets'
          }
        },
        stats: {
          reported,
          cleared,
          active,
          acksGiven,
          upvotesGiven,
          points,
          tier,
          nextTierPoints
        }
      };
    };

    // Route: GET /api/auth/profile?email=...
    if (req.url.startsWith('/api/auth/profile') && req.method === 'GET') {
      const authCheck = getOptionalCitizenToken(req);
      if (!authCheck.provided || !authCheck.session) {
        return sendJson(res, 401, { error: 'Citizen authentication token required.' });
      }
      const urlObj = new URL(req.url, 'http://localhost');
      const requestedEmail = String(urlObj.searchParams.get('email') || authCheck.session.email || '').trim().toLowerCase();
      if (requestedEmail && requestedEmail !== authCheck.session.email.toLowerCase()) {
        return sendJson(res, 403, { error: 'Forbidden: cannot access another citizen profile.' });
      }
      const cleanEmail = authCheck.session.email.toLowerCase();
      const users = getUsers();
      const user = users.find(u => u.email && u.email.toLowerCase() === cleanEmail && u.role !== 'fixer');
      return sendJson(res, 200, buildCitizenProfilePayload(user, cleanEmail));
    }

    // Route: PUT /api/auth/profile
    if (req.url === '/api/auth/profile' && req.method === 'PUT') {
      const authCheck = getOptionalCitizenToken(req);
      if (!authCheck.provided || !authCheck.session) {
        return sendJson(res, 401, { error: 'Valid Citizen session token is required. Please sign in again.' });
      }
      const cleanEmail = authCheck.session.email.trim().toLowerCase();
      if (parsedBody.email && String(parsedBody.email).trim().toLowerCase() !== cleanEmail) {
        return sendJson(res, 403, { error: 'Forbidden: token email mismatch.' });
      }
      const users = getUsers();
      let user = users.find(u => u.email && u.email.toLowerCase() === cleanEmail && u.role !== 'fixer');
      if (!user) {
        user = {
          id: 'usr_' + Date.now(),
          email: cleanEmail,
          name: cleanEmail.split('@')[0] || 'Citizen',
          provider: 'password',
          providers: ['password'],
          createdAt: new Date().toISOString(),
          lastLogin: new Date().toISOString()
        };
        users.push(user);
      }

      if (typeof parsedBody.name === 'string') user.name = parsedBody.name.trim() || user.name;
      if (typeof parsedBody.phone === 'string') user.phone = parsedBody.phone.trim();
      if (typeof parsedBody.wardZone === 'string') user.wardZone = parsedBody.wardZone.trim();
      if (typeof parsedBody.bio === 'string') user.bio = parsedBody.bio.trim().slice(0, 240);
      if (parsedBody.avatar === '') {
        user.avatar = '';
      } else if (typeof parsedBody.avatar === 'string' && parsedBody.avatar.startsWith('data:')) {
        try {
          user.avatar = saveBase64ImageToUploads(parsedBody.avatar, 'avatar', user.id || cleanEmail);
        } catch (imgErr) {
          return sendJson(res, imgErr.status || 400, { error: imgErr.message });
        }
      }
      if (parsedBody.notifications && typeof parsedBody.notifications === 'object') {
        user.notifications = {
          pushBrowser: Boolean(parsedBody.notifications.pushBrowser),
          lifecycleAlerts: parsedBody.notifications.lifecycleAlerts !== false,
          nearbyRadiusKm: Number(parsedBody.notifications.nearbyRadiusKm) || 3,
          anonymousByDefault: Boolean(parsedBody.notifications.anonymousByDefault)
        };
      }
      if (parsedBody.preferences && typeof parsedBody.preferences === 'object') {
        user.preferences = {
          theme: parsedBody.preferences.theme === 'light' ? 'light' : 'dark',
          defaultMapLayer: String(parsedBody.preferences.defaultMapLayer || 'streets')
        };
      }
      user.updatedAt = new Date().toISOString();
      saveUsers(users);
      return sendJson(res, 200, {
        success: true,
        message: 'Citizen profile updated.',
        ...buildCitizenProfilePayload(user, cleanEmail)
      });
    }

    // Route: POST /api/auth/change-password
    if (req.url === '/api/auth/change-password' && req.method === 'POST') {
      const authCheck = getOptionalCitizenToken(req);
      if (!authCheck.provided || !authCheck.session) {
        return sendJson(res, 401, { error: 'Valid Citizen session token is required. Please sign in again.' });
      }
      const cleanEmail = authCheck.session.email.trim().toLowerCase();
      if (parsedBody.email && String(parsedBody.email).trim().toLowerCase() !== cleanEmail) {
        return sendJson(res, 403, { error: 'Forbidden: token email mismatch.' });
      }
      const { currentPassword, newPassword } = parsedBody;
      if (!cleanEmail || !newPassword || String(newPassword).length < 6) {
        return sendJson(res, 400, { error: 'Valid email and new password (minimum 6 characters) are required.' });
      }
      const users = getUsers();
      const user = users.find(u => u.email && u.email.toLowerCase() === cleanEmail && u.role !== 'fixer');
      if (!user) {
        return sendJson(res, 404, { error: 'Citizen account not found.' });
      }
      if (user.passwordHash) {
        if (!currentPassword || !verifyPassword(String(currentPassword), user.passwordHash)) {
          return sendJson(res, 401, { error: 'Current password is incorrect.' });
        }
      }
      user.passwordHash = hashPassword(String(newPassword));
      if (!Array.isArray(user.providers)) user.providers = [user.provider || 'password'];
      if (!user.providers.includes('password')) user.providers.push('password');
      user.passwordUpdatedAt = new Date().toISOString();
      saveUsers(users);
      return sendJson(res, 200, { success: true, message: 'Password updated successfully.' });
    }

    // Route: DELETE /api/auth/profile
    if (req.url === '/api/auth/profile' && req.method === 'DELETE') {
      const authCheck = getOptionalCitizenToken(req);
      if (!authCheck.provided || !authCheck.session) {
        return sendJson(res, 401, { error: 'Valid Citizen session token is required.' });
      }
      const cleanEmail = authCheck.session.email.trim().toLowerCase();
      if (parsedBody.email && String(parsedBody.email).trim().toLowerCase() !== cleanEmail) {
        return sendJson(res, 403, { error: 'Forbidden: token email mismatch.' });
      }
      const confirmText = String(parsedBody.confirmText || '').trim().toUpperCase();
      if (!cleanEmail || confirmText !== 'DELETE') {
        return sendJson(res, 400, { error: 'Type DELETE to confirm citizen account deletion.' });
      }
      const users = getUsers();
      const idx = users.findIndex(u => u.email && u.email.toLowerCase() === cleanEmail && u.role !== 'fixer');
      if (idx === -1) {
        return sendJson(res, 404, { error: 'Citizen account not found.' });
      }
      users.splice(idx, 1);
      saveUsers(users);
      return sendJson(res, 200, { success: true, message: 'Citizen account deleted permanently.' });
    }

    // Route: GET /api/reports (cached full-array Buffer + optional ?limit=&offset= pagination)
    if (req.url.split('?')[0] === '/api/reports' && req.method === 'GET') {
      const urlObj = new URL(req.url, 'http://localhost');
      const hasLimit = urlObj.searchParams.has('limit');
      const hasOffset = urlObj.searchParams.has('offset');
      const reports = getReports();

      if (!hasLimit && !hasOffset) {
        const { reportsVersion } = getVersions();
        if (reportsBufferCache.version !== reportsVersion || !reportsBufferCache.buf) {
          reportsBufferCache = {
            version: reportsVersion,
            buf: Buffer.from(JSON.stringify(reports), 'utf8')
          };
        }
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Content-Length': reportsBufferCache.buf.length
        });
        return res.end(reportsBufferCache.buf);
      }

      const rawOffset = Number.parseInt(urlObj.searchParams.get('offset') || '0', 10);
      const rawLimit = Number.parseInt(urlObj.searchParams.get('limit') || String(reports.length), 10);
      const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, reports.length) : reports.length;
      const sliced = reports.slice(offset, offset + limit);
      const payload = Buffer.from(JSON.stringify(sliced), 'utf8');
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Content-Length': payload.length,
        'X-Total-Count': String(reports.length)
      });
      return res.end(payload);
    }

    // Route: POST /api/reports
    if (req.url === '/api/reports' && req.method === 'POST') {
      const citizenSession = verifyCitizenToken(getBearerToken(req));
      if (!citizenSession) {
        return sendJson(res, 401, { error: 'Valid Citizen session token is required to submit a report.' });
      }
      const authenticatedEmail = citizenSession.email.trim().toLowerCase();
      const reports = getReports();
      const reportId = parsedBody.id || ('CIVIC-2026-' + Math.floor(1000 + Math.random() * 9000));
      let imgPath = parsedBody.img || parsedBody.photoUrl || parsedBody.imageUrl || '';

      try {
        imgPath = saveBase64ImageToUploads(imgPath, 'evidence', reportId);
      } catch (imgErr) {
        return sendJson(res, imgErr.status || 400, { error: imgErr.message });
      }

      if (!imgPath) {
        imgPath = 'https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?auto=format&fit=crop&w=600&q=80';
      }

      const initialStatus = VALID_LIFECYCLE_STAGES.includes((parsedBody.status || '').toUpperCase())
        ? parsedBody.status.toUpperCase()
        : 'FILED';

      const newReport = {
        id: reportId,
        userEmail: authenticatedEmail,
        title: parsedBody.title || 'Civic Issue',
        category: parsedBody.category || 'Potholes',
        categoryName: parsedBody.categoryName || parsedBody.category || 'Potholes',
        severity: (parsedBody.severity || 'HIGH').toUpperCase(),
        status: initialStatus,
        lifecycleStage: initialStatus,
        description: parsedBody.description || '',
        department: parsedBody.department || 'Greater Chennai Corporation (GCC)',
        address: parsedBody.address || 'Anna Salai, Chennai, Tamil Nadu, India',
        img: imgPath,
        photoUrl: imgPath,
        imageUrl: imgPath,
        latitude: parsedBody.latitude || parsedBody.lat || 13.0827,
        longitude: parsedBody.longitude || parsedBody.lng || 80.2707,
        lat: parsedBody.latitude || parsedBody.lat || 13.0827,
        lng: parsedBody.longitude || parsedBody.lng || 80.2707,
        upvotes: Number(parsedBody.upvotes) || 1,
        upvotedBy: Array.isArray(parsedBody.upvotedBy) ? parsedBody.upvotedBy : [authenticatedEmail],
        communityCleared: false,
        clearanceAcknowledgements: [],
        fixerAllowance: null,
        auditTrail: [
          {
            stage: initialStatus,
            actor: parsedBody.userEmail || 'Citizen Reporter',
            role: 'citizen',
            note: 'Issue filed with geotagged evidence.',
            timestamp: new Date().toISOString()
          }
        ],
        timestamp: parsedBody.timestamp || Date.now()
      };
      reports.unshift(newReport);
      saveReports(reports);
      broadcastRealtimeEvent('report_created', { report: newReport });

      res.writeHead(201, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ message: 'Report saved to database', report: newReport }));
    }

    // Route: POST /api/reports/:id/upvote (Community Priority Upvote)
    if (req.url.match(/^\/api\/reports\/[^/]+\/upvote$/) && req.method === 'POST') {
      const citizenSession = verifyCitizenToken(getBearerToken(req));
      if (!citizenSession) {
        return sendJson(res, 401, { error: 'Valid Citizen session token is required to upvote.' });
      }
      const targetId = decodeURIComponent(req.url.split('/')[3]);
      const voter = citizenSession.email.trim().toLowerCase();
      const reports = getReports();
      const report = reports.find(r => r.id === targetId);
      if (!report) return sendJson(res, 404, { error: 'Report not found' });
      if (isTicketArchived(report)) {
        return sendJson(res, 403, { error: 'Ticket is cleared from both sides and locked in Ticket History; no changes allowed.' });
      }

      if (!Array.isArray(report.upvotedBy)) report.upvotedBy = [];
      let currentCount = Number(report.upvotes) || 0;
      const idx = report.upvotedBy.indexOf(voter);
      let action = 'upvoted';
      if (idx === -1) {
        report.upvotedBy.push(voter);
        currentCount += 1;
      } else {
        report.upvotedBy.splice(idx, 1);
        currentCount = Math.max(0, currentCount - 1);
        action = 'removed';
      }
      report.upvotes = currentCount;

      // Community confirmations only move FILED -> VERIFICATION_NEEDED; ACTIVE is set exclusively by the Fixer
      if (currentCount >= 2 && report.status === 'FILED') {
        report.status = 'VERIFICATION_NEEDED';
        report.lifecycleStage = 'VERIFICATION_NEEDED';
      }

      saveReports(reports);
      broadcastRealtimeEvent('report_updated', { report });
      return sendJson(res, 200, { success: true, action, report });
    }

    // Route: POST /api/reports/:id/status (Government Fixer Lifecycle + Allowance Update)
    if (req.url.match(/^\/api\/reports\/[^/]+\/status$/) && req.method === 'POST') {
      const authHeader = req.headers.authorization || '';
      const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const fixerSession = verifyFixerToken(bearerToken || parsedBody.fixerToken);
      if (!fixerSession) {
        return sendJson(res, 401, {
          error: 'Government Fixer authentication required. Sign in at /fixer.html with a municipal fixer account.'
        });
      }

      const targetId = decodeURIComponent(req.url.split('/')[3]);
      const reports = getReports();
      const report = reports.find(r => r.id === targetId);
      if (!report) return sendJson(res, 404, { error: 'Report not found' });

      if (isTicketArchived(report)) {
        return sendJson(res, 403, {
          error: 'Ticket is cleared from both sides and locked in Ticket History; no further changes are allowed.'
        });
      }

      // Anti-Conflict Rule 1: The citizen who reported the issue cannot fix/claim allowance on their own ticket
      if (report.userEmail && fixerSession.email.toLowerCase() === report.userEmail.toLowerCase()) {
        return sendJson(res, 403, {
          error: 'Conflict of interest: the citizen who reported this issue cannot act as its Government Fixer.'
        });
      }

      const nextStage = (parsedBody.status || 'ACTION_SEEN').toUpperCase();
      if (!VALID_LIFECYCLE_STAGES.includes(nextStage)) {
        return sendJson(res, 400, { error: 'Invalid lifecycle stage' });
      }

      const curStage = (report.status || 'FILED').toUpperCase();
      const curIdx = VALID_LIFECYCLE_STAGES.indexOf(curStage);
      const nextIdx = VALID_LIFECYCLE_STAGES.indexOf(nextStage);
      if (curIdx !== -1 && nextIdx < curIdx) {
        return sendJson(res, 403, {
          error: `Lifecycle is forward-only: cannot revert ticket from ${curStage} back to ${nextStage}.`
        });
      }

      const users = getUsers();
      if (nextStage !== 'RESOLVED') {
        report.communityCleared = false;
        if (reverseFixerCreditForReport(report, users)) {
          saveUsers(users);
        }
      }

      report.status = nextStage;
      report.lifecycleStage = nextStage;

      if (parsedBody.afterImg) {
        try {
          report.afterImg = saveBase64ImageToUploads(parsedBody.afterImg, 'clearance', targetId);
        } catch (imgErr) {
          return sendJson(res, imgErr.status || 400, { error: imgErr.message });
        }
      }
      if (parsedBody.afterImg || (nextStage === 'RESOLVED' && report.afterImg && !report.aiProofAudit)) {
        try {
          report.aiProofAudit = await verifyRepairProofWithAI({
            beforeImg: report.img || report.photoUrl,
            afterImg: parsedBody.afterImg || report.afterImg,
            title: report.title,
            category: report.categoryName || report.category
          });
        } catch {}
      }

      const fixerName = fixerSession.officerName || parsedBody.fixerName || 'Municipal Field Officer';
      const fixerDept = fixerSession.department || parsedBody.fixerDepartment || report.department || 'Greater Chennai Corporation (GCC)';
      const fixerBadgeId = fixerSession.badgeId || parsedBody.fixerBadgeId || 'GCC-FIX-101';
      const fixerNotes = parsedBody.fixerNotes || `Stage transitioned to ${nextStage}.`;

      report.fixer = {
        email: fixerSession.email,
        name: fixerName,
        department: fixerDept,
        badgeId: fixerBadgeId,
        notes: fixerNotes,
        updatedAt: new Date().toISOString()
      };

      // Server-enforced tariff: fixer cannot set or inflate their own allowance amount
      const sanctioned = computeSanctionedAllowance(report.categoryName || report.category, report.severity);
      let allowanceStatus = 'IN_PROGRESS';
      if (nextStage === 'RESOLVED') {
        allowanceStatus = report.communityCleared === true ? 'CREDITED_TO_FIXER' : 'PENDING_COMMUNITY_ACK';
      }

      report.fixerAllowance = {
        amount: sanctioned.amount,
        currency: 'INR',
        type: sanctioned.rateBasis,
        sanctionedBy: 'Municipal Rate Schedule (Server-Enforced)',
        notes: parsedBody.allowanceNotes || 'Credited directly to fixer account upon Community Feed clearance acknowledgement.',
        officerName: fixerName,
        officerEmail: fixerSession.email,
        badgeId: fixerBadgeId,
        department: fixerDept,
        status: allowanceStatus,
        claimedAt: new Date().toISOString()
      };

      if (nextStage === 'RESOLVED' && report.communityCleared === true) {
        if (creditFixerAccountForReport(report, users)) {
          saveUsers(users);
        }
      }

      if (!Array.isArray(report.auditTrail)) report.auditTrail = [];
      report.auditTrail.push({
        stage: nextStage,
        actor: `${fixerName} (${fixerBadgeId})`,
        role: 'fixer',
        note: fixerNotes + ` [Sanctioned Tariff: ₹${sanctioned.amount} (${sanctioned.rateBasis}) — ${report.fixerAllowance.status}]`,
        timestamp: new Date().toISOString()
      });

      saveReports(reports);
      broadcastRealtimeEvent('report_updated', { report });
      return sendJson(res, 200, { success: true, report });
    }

    // Route: GET /api/rates (Expose official server-side Municipal Rate Card)
    if (req.url === '/api/rates' && req.method === 'GET') {
      return sendJson(res, 200, { currency: 'INR', rates: MUNICIPAL_RATE_CARD });
    }

    // Route: GET /api/auth/fixer-balance (Authenticated Fixer Account Balance & Credit Ledger)
    if (req.url === '/api/auth/fixer-balance' && req.method === 'GET') {
      const authHeader = req.headers.authorization || '';
      const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const fixerSession = verifyFixerToken(bearerToken);
      if (!fixerSession) {
        return sendJson(res, 401, { error: 'Government Fixer authentication required.' });
      }
      const users = getUsers();
      const user = users.find(u => u.email && u.email.toLowerCase() === fixerSession.email.toLowerCase() && u.role === 'fixer');
      return sendJson(res, 200, {
        email: fixerSession.email,
        officerName: user?.name || fixerSession.officerName,
        badgeId: user?.fixerBadgeId || fixerSession.badgeId,
        allowanceBalance: Number(user?.allowanceBalance) || 0,
        allowanceLedger: Array.isArray(user?.allowanceLedger) ? user.allowanceLedger : []
      });
    }

    // Helper: Build safe Government Fixer Profile + Live Field Performance Metrics
    const buildFixerProfilePayload = (userRecord, fixerSession) => {
      const cleanEmail = String(userRecord?.email || fixerSession?.email || '').trim().toLowerCase();
      const reports = getReports();
      const handledReports = reports.filter(r =>
        String(r.fixer?.email || r.fixerAllowance?.officerEmail || '').trim().toLowerCase() === cleanEmail
      );
      const clearedAndCredited = handledReports.filter(r => isTicketArchived(r)).length;
      const activeAssigned = Math.max(0, handledReports.length - clearedAndCredited);
      const disputedCount = handledReports.filter(r =>
        r.fixerAllowance?.status === 'DISPUTED_HOLD'
      ).length;
      const totalEarned = Number(userRecord?.allowanceBalance) || 0;
      const rankScore = (handledReports.length * 15) + (clearedAndCredited * 35);
      const rank = rankScore >= 250
        ? 'Chief Municipal Fixer'
        : (rankScore >= 120 ? 'Senior Field Inspector' : (rankScore >= 40 ? 'Field Engineer' : 'Field Officer'));
      const nextRankScore = rankScore >= 250 ? 250 : (rankScore >= 120 ? 250 : (rankScore >= 40 ? 120 : 40));

      return {
        profile: {
          email: cleanEmail,
          officerName: userRecord?.name || fixerSession?.officerName || 'Municipal Field Officer',
          badgeId: userRecord?.fixerBadgeId || fixerSession?.badgeId || 'GCC-FIX-101',
          department: userRecord?.fixerDepartment || fixerSession?.department || 'Municipal Field Operations',
          phone: userRecord?.phone || '',
          serviceZone: userRecord?.serviceZone || '',
          specialization: userRecord?.specialization || '',
          bio: userRecord?.bio || '',
          avatar: userRecord?.avatar || '',
          onDutyStatus: userRecord?.onDutyStatus || 'ON_DUTY',
          notifications: {
            newTicketAlerts: userRecord?.fixerNotifications?.newTicketAlerts !== false,
            creditAlerts: userRecord?.fixerNotifications?.creditAlerts !== false
          },
          createdAt: userRecord?.createdAt || null,
          allowanceBalance: totalEarned
        },
        stats: {
          ticketsHandled: handledReports.length,
          clearedAndCredited,
          activeAssigned,
          disputedCount,
          totalEarned,
          rankScore,
          rank,
          nextRankScore
        }
      };
    };

    // Route: GET /api/auth/fixer-profile
    if (req.url === '/api/auth/fixer-profile' && req.method === 'GET') {
      const authHeader = req.headers.authorization || '';
      const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const fixerSession = verifyFixerToken(bearerToken);
      if (!fixerSession) {
        return sendJson(res, 401, { error: 'Government Fixer authentication required.' });
      }
      const users = getUsers();
      const user = users.find(u => u.email && u.email.toLowerCase() === fixerSession.email.toLowerCase() && u.role === 'fixer');
      if (!user) {
        return sendJson(res, 404, { error: 'Government Fixer account not found.' });
      }
      return sendJson(res, 200, buildFixerProfilePayload(user, fixerSession));
    }

    // Route: PUT /api/auth/fixer-profile
    if (req.url === '/api/auth/fixer-profile' && req.method === 'PUT') {
      const authHeader = req.headers.authorization || '';
      const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const fixerSession = verifyFixerToken(bearerToken);
      if (!fixerSession) {
        return sendJson(res, 401, { error: 'Government Fixer authentication required.' });
      }
      const users = getUsers();
      const user = users.find(u => u.email && u.email.toLowerCase() === fixerSession.email.toLowerCase() && u.role === 'fixer');
      if (!user) {
        return sendJson(res, 404, { error: 'Government Fixer account not found.' });
      }

      if (typeof parsedBody.officerName === 'string' && parsedBody.officerName.trim()) {
        user.name = parsedBody.officerName.trim();
      }
      if (typeof parsedBody.phone === 'string') user.phone = parsedBody.phone.trim();
      if (typeof parsedBody.serviceZone === 'string') user.serviceZone = parsedBody.serviceZone.trim();
      if (typeof parsedBody.specialization === 'string') user.specialization = parsedBody.specialization.trim();
      if (typeof parsedBody.bio === 'string') user.bio = parsedBody.bio.trim().slice(0, 240);
      if (['ON_DUTY', 'ON_FIELD', 'OFF_DUTY'].includes(parsedBody.onDutyStatus)) {
        user.onDutyStatus = parsedBody.onDutyStatus;
      }
      if (parsedBody.avatar === '') {
        user.avatar = '';
      } else if (typeof parsedBody.avatar === 'string' && parsedBody.avatar.startsWith('data:image/')) {
        user.avatar = saveBase64ImageToUploads(parsedBody.avatar, 'fixer_avatar', user.id || user.email);
      }
      if (parsedBody.notifications && typeof parsedBody.notifications === 'object') {
        user.fixerNotifications = {
          newTicketAlerts: parsedBody.notifications.newTicketAlerts !== false,
          creditAlerts: parsedBody.notifications.creditAlerts !== false
        };
      }
      user.updatedAt = new Date().toISOString();
      saveUsers(users);

      const updatedFixerObj = {
        role: 'fixer',
        email: user.email,
        officerName: user.name,
        department: user.fixerDepartment || 'Municipal Field Operations (All Issues)',
        badgeId: user.fixerBadgeId || 'GCC-FIX-101'
      };
      const refreshedToken = createFixerToken(updatedFixerObj);
      return sendJson(res, 200, {
        success: true,
        message: 'Officer profile updated.',
        fixerToken: refreshedToken,
        fixer: updatedFixerObj,
        ...buildFixerProfilePayload(user, updatedFixerObj)
      });
    }

    // Route: POST /api/auth/fixer-change-password
    if (req.url === '/api/auth/fixer-change-password' && req.method === 'POST') {
      const authHeader = req.headers.authorization || '';
      const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const fixerSession = verifyFixerToken(bearerToken);
      if (!fixerSession) {
        return sendJson(res, 401, { error: 'Government Fixer authentication required.' });
      }
      const { currentPassword, newPassword } = parsedBody;
      if (!newPassword || String(newPassword).length < 6) {
        return sendJson(res, 400, { error: 'New password must be at least 6 characters long.' });
      }
      const users = getUsers();
      const user = users.find(u => u.email && u.email.toLowerCase() === fixerSession.email.toLowerCase() && u.role === 'fixer');
      if (!user) {
        return sendJson(res, 404, { error: 'Government Fixer account not found.' });
      }
      if (!currentPassword || !verifyPassword(String(currentPassword), user.passwordHash)) {
        return sendJson(res, 401, { error: 'Current password is incorrect.' });
      }
      user.passwordHash = hashPassword(String(newPassword));
      user.passwordUpdatedAt = new Date().toISOString();
      saveUsers(users);
      return sendJson(res, 200, { success: true, message: 'Officer password updated successfully.' });
    }

    // Route: POST /api/reports/:id/acknowledge (Community Feed Issue Clearance Acknowledgement)
    if (req.url.match(/^\/api\/reports\/[^/]+\/acknowledge$/) && req.method === 'POST') {
      const targetId = decodeURIComponent(req.url.split('/')[3]);
      const reports = getReports();
      const report = reports.find(r => r.id === targetId);
      if (!report) return sendJson(res, 404, { error: 'Report not found' });

      if (isTicketArchived(report)) {
        return sendJson(res, 403, {
          error: 'Ticket is already cleared from both sides and archived in Ticket History (read-only).'
        });
      }

      if ((report.status || '').toUpperCase() !== 'RESOLVED') {
        return sendJson(res, 403, {
          error: 'Acknowledge Clearance is only enabled after the Government Fixer resolves the issue from their side.'
        });
      }

      const verdict = parsedBody.verdict === 'still_present' ? 'still_present' : 'cleared';
      const voterEmail = (parsedBody.voterEmail || 'citizen@civiclens.org').toLowerCase();

      // Anti-Conflict Rule 2: Government Fixers cannot acknowledge/self-approve clearance
      const users = getUsers();
      const voterRecord = users.find(u => u.email && u.email.toLowerCase() === voterEmail);
      const authHeader = req.headers.authorization || '';
      const hasFixerBearer = authHeader.startsWith('Bearer ') && verifyFixerToken(authHeader.slice(7).trim());
      if (hasFixerBearer || (voterRecord && voterRecord.role === 'fixer') || (report.fixer && report.fixer.email && report.fixer.email.toLowerCase() === voterEmail)) {
        return sendJson(res, 403, {
          error: 'Conflict of interest: Government Fixer accounts cannot submit Community Feed clearance acknowledgements.'
        });
      }
      const voterName = parsedBody.voterName || voterEmail.split('@')[0] || 'Community Member';
      const comment = parsedBody.comment || (verdict === 'cleared'
        ? 'Verified on-site: civic issue has been cleared.'
        : 'Issue is still unresolved on-site; reopening for municipal attention.');

      let proofUrl = '';
      if (parsedBody.proofImg) {
        proofUrl = saveBase64ImageToUploads(parsedBody.proofImg, 'community_ack', targetId);
        if (verdict === 'cleared' && !report.afterImg) {
          report.afterImg = proofUrl;
        }
      }

      if (!Array.isArray(report.clearanceAcknowledgements)) {
        report.clearanceAcknowledgements = [];
      }

      const existingIdx = report.clearanceAcknowledgements.findIndex(a => a.voterEmail === voterEmail);
      const ackRecord = {
        voterEmail,
        voterName,
        verdict,
        comment,
        proofImg: proofUrl || null,
        timestamp: new Date().toISOString()
      };

      if (existingIdx !== -1) {
        report.clearanceAcknowledgements[existingIdx] = ackRecord;
      } else {
        report.clearanceAcknowledgements.push(ackRecord);
      }

      const REQUIRED_CLEARANCE_ACKS = 1;
      const clearedVotes = report.clearanceAcknowledgements.filter(a => a.verdict === 'cleared').length;
      const disputeVotes = report.clearanceAcknowledgements.filter(a => a.verdict === 'still_present').length;
      report.clearanceAckCount = clearedVotes;
      report.clearanceDisputeCount = disputeVotes;
      report.requiredClearanceAcks = REQUIRED_CLEARANCE_ACKS;

      let creditNote = '';
      if (clearedVotes > disputeVotes && clearedVotes >= REQUIRED_CLEARANCE_ACKS) {
        report.communityCleared = true;
        report.lockedInHistory = true;
        report.archivedAt = new Date().toISOString();
        report.status = 'RESOLVED';
        report.lifecycleStage = 'RESOLVED';
        report.clearanceVerifiedAt = new Date().toISOString();
        if (report.fixerAllowance) {
          if (creditFixerAccountForReport(report, users)) {
            saveUsers(users);
            creditNote = ` (₹${report.fixerAllowance.amount} credited directly to ${report.fixerAllowance.creditedTo})`;
          } else {
            report.fixerAllowance.status = 'APPROVED_BY_COMMUNITY';
            report.fixerAllowance.approvedAt = new Date().toISOString();
          }
        }
      } else if (disputeVotes >= clearedVotes && disputeVotes >= 1) {
        report.communityCleared = false;
        report.lockedInHistory = false;
        report.status = 'ACTIVE';
        report.lifecycleStage = 'ACTIVE';
        if (report.fixerAllowance) {
          if (reverseFixerCreditForReport(report, users)) {
            saveUsers(users);
          }
          report.fixerAllowance.status = 'HELD_DISPUTED';
        }
      } else {
        // 1 of 2 acknowledgements received; keep active until a 2nd distinct citizen confirms
        report.communityCleared = false;
        report.lockedInHistory = false;
        report.status = 'RESOLVED';
        report.lifecycleStage = 'RESOLVED';
      }

      if (!Array.isArray(report.auditTrail)) report.auditTrail = [];
      report.auditTrail.push({
        stage: report.status,
        actor: `${voterName} (Community Feed)`,
        role: 'community',
        note: verdict === 'cleared'
          ? `Community Clearance Acknowledged (${clearedVotes}/${REQUIRED_CLEARANCE_ACKS}): "${comment}"${creditNote}`
          : `Clearance Disputed (Still Unresolved): "${comment}"`,
        timestamp: new Date().toISOString()
      });

      saveReports(reports);
      broadcastRealtimeEvent('report_updated', { report });
      return sendJson(res, 200, { success: true, requiredAcks: REQUIRED_CLEARANCE_ACKS, report });
    }

    // Route: POST /api/reports/:id/comments (Two-Way Real-Time Citizen <-> Officer Comments)
    if (req.url.match(/^\/api\/reports\/[^/]+\/comments$/) && req.method === 'POST') {
      const bearerToken = getBearerToken(req);
      const fixerSession = verifyFixerToken(bearerToken);
      const citizenSession = verifyCitizenToken(bearerToken);
      if (!fixerSession && !citizenSession) {
        return sendJson(res, 401, { error: 'Authentication token required to post comments.' });
      }

      const targetId = decodeURIComponent(req.url.split('/')[3]);
      const reports = getReports();
      const report = reports.find(r => r.id === targetId);
      if (!report) return sendJson(res, 404, { error: 'Report not found' });
      if (isTicketArchived(report)) {
        return sendJson(res, 403, { error: 'Ticket is cleared and archived in Ticket History (read-only).' });
      }

      const message = String(parsedBody.message || parsedBody.text || '').trim().slice(0, 500);
      if (!message) {
        return sendJson(res, 400, { error: 'Comment message cannot be empty.' });
      }

      let role = 'citizen';
      let authorName = String(parsedBody.authorName || '').trim();
      let authorEmail = String(parsedBody.authorEmail || '').trim().toLowerCase();
      let badgeId = null;

      if (fixerSession) {
        role = 'fixer';
        authorName = fixerSession.officerName || authorName || 'Municipal Field Officer';
        authorEmail = fixerSession.email;
        badgeId = fixerSession.badgeId || null;
      } else {
        role = 'citizen';
        authorEmail = citizenSession.email;
        authorName = authorName || citizenSession.name || authorEmail.split('@')[0];
      }

      if (!Array.isArray(report.comments)) report.comments = [];
      const comment = {
        id: 'cmt_' + Date.now(),
        role,
        authorName,
        authorEmail,
        badgeId,
        message,
        timestamp: new Date().toISOString()
      };
      report.comments.push(comment);
      saveReports(reports);
      broadcastRealtimeEvent('report_updated', { report });
      return sendJson(res, 201, { success: true, comment, report });
    }

    // Route: GET /api/fixer/leaderboard (Municipal Officer Performance Leaderboard)
    if (req.url === '/api/fixer/leaderboard' && req.method === 'GET') {
      const { usersVersion, reportsVersion } = getVersions();
      const vKey = `${usersVersion}:${reportsVersion}`;
      if (fixerLbBufferCache.versionKey === vKey && fixerLbBufferCache.buf) {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Content-Length': fixerLbBufferCache.buf.length
        });
        return res.end(fixerLbBufferCache.buf);
      }

      const users = getUsers();
      const reports = getReports();
      const fixers = users.filter(u => u.role === 'fixer' && u.email);

      const board = fixers.map(u => {
        const email = u.email.trim().toLowerCase();
        const handled = reports.filter(r =>
          String(r.fixer?.email || r.fixerAllowance?.officerEmail || '').trim().toLowerCase() === email
        );
        const cleared = handled.filter(r => isTicketArchived(r)).length;
        const earned = Number(u.allowanceBalance) || 0;
        const score = (cleared * 50) + (handled.length * 15);
        const rank = score >= 250
          ? 'Chief Municipal Fixer'
          : (score >= 120 ? 'Senior Field Inspector' : (score >= 40 ? 'Field Engineer' : 'Field Officer'));

        return {
          email,
          officerName: u.name || 'Municipal Field Officer',
          badgeId: u.fixerBadgeId || 'GCC-FIX-101',
          serviceZone: u.serviceZone || 'Chennai Metro Zone',
          onDutyStatus: u.onDutyStatus || 'ON_DUTY',
          avatar: u.avatar || '',
          ticketsHandled: handled.length,
          clearedCount: cleared,
          totalEarned: earned,
          score,
          rank
        };
      });

      board.sort((a, b) =>
        (b.clearedCount - a.clearedCount) ||
        (b.totalEarned - a.totalEarned) ||
        (b.ticketsHandled - a.ticketsHandled) ||
        a.officerName.localeCompare(b.officerName)
      );
      board.forEach((entry, idx) => { entry.place = idx + 1; });

      const buf = Buffer.from(JSON.stringify({ totalOfficers: board.length, officers: board }), 'utf8');
      fixerLbBufferCache = { versionKey: vKey, buf };
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': buf.length });
      return res.end(buf);
    }

    // Route: GET /api/analytics (City Intelligence, Root-Cause Clusters, Risk Zones, Coaching)
    if (req.url === '/api/analytics' && req.method === 'GET') {
      const { reportsVersion } = getVersions();
      if (analyticsBufferCache.version !== reportsVersion || !analyticsBufferCache.buf) {
        const snapshot = buildAnalyticsSnapshot(getReports());
        analyticsBufferCache = {
          version: reportsVersion,
          buf: Buffer.from(JSON.stringify(snapshot), 'utf8')
        };
      }
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Content-Length': analyticsBufferCache.buf.length
      });
      return res.end(analyticsBufferCache.buf);
    }

    // Route: GET /api/community/leaderboard (Live Citizen Reputation & Rank Leaderboard)
    if (req.url.startsWith('/api/community/leaderboard') && req.method === 'GET') {
      const urlObj = new URL(req.url, 'http://localhost');
      const requesterEmail = String(urlObj.searchParams.get('email') || '').trim().toLowerCase();
      const { usersVersion, reportsVersion } = getVersions();
      const vKey = `${usersVersion}:${reportsVersion}`;

      if (commLbBaseCache.versionKey !== vKey || !commLbBaseCache.baseMembers) {
        const users = getUsers();
        const reports = getReports();

        const fixerEmails = new Set(
          users.filter(u => u.role === 'fixer' && u.email).map(u => u.email.trim().toLowerCase())
        );

        const memberMap = new Map();
        const ensureMember = (emailRaw, userRecord = null) => {
          const clean = String(emailRaw || '').trim().toLowerCase();
          if (!clean || fixerEmails.has(clean)) return null;
          if (!memberMap.has(clean)) {
            const fallbackName = clean.split('@')[0] || 'Citizen';
            memberMap.set(clean, {
              email: clean,
              name: userRecord?.name || fallbackName,
              wardZone: userRecord?.wardZone || 'Chennai Community',
              avatar: userRecord?.avatar || '',
              reported: 0,
              cleared: 0,
              acksGiven: 0,
              upvotesGiven: 0
            });
          } else if (userRecord) {
            const m = memberMap.get(clean);
            if (userRecord.name) m.name = userRecord.name;
            if (userRecord.wardZone) m.wardZone = userRecord.wardZone;
            if (userRecord.avatar) m.avatar = userRecord.avatar;
          }
          return memberMap.get(clean);
        };

        users.filter(u => u.role !== 'fixer' && u.email).forEach(u => ensureMember(u.email, u));

        reports.forEach(r => {
          const reporter = ensureMember(r.userEmail);
          if (reporter) {
            reporter.reported += 1;
            if (isTicketArchived(r)) reporter.cleared += 1;
          }
          if (Array.isArray(r.upvotedBy)) {
            r.upvotedBy.forEach(u => {
              const upvoter = ensureMember(u);
              if (upvoter) upvoter.upvotesGiven += 1;
            });
          }
          if (Array.isArray(r.clearanceAcknowledgements)) {
            r.clearanceAcknowledgements.forEach(a => {
              const acker = ensureMember(a.voterEmail);
              if (acker) acker.acksGiven += 1;
            });
          }
        });

        const tiers = [
          { name: 'Civic Champion', icon: '👑', minPoints: 1000, label: '1000+ pts', color: '#fbbf24' },
          { name: 'Metro Sentinel', icon: '🏛️', minPoints: 550, label: '550–999 pts', color: '#c084fc' },
          { name: 'City Auditor', icon: '🏅', minPoints: 300, label: '300–549 pts', color: '#38bdf8' },
          { name: 'Civic Scout', icon: '🔎', minPoints: 150, label: '150–299 pts', color: '#2dd4bf' },
          { name: 'Neighborhood Guardian', icon: '🛡️', minPoints: 50, label: '50–149 pts', color: '#34d399' },
          { name: 'Civic Starter', icon: '🌱', minPoints: 0, label: '0–49 pts', color: '#94a3b8' }
        ];

        const maskEmail = (em) => {
          const parts = em.split('@');
          if (parts.length !== 2) return em;
          const local = parts[0];
          const vis = local.length <= 3 ? local[0] : local.slice(0, 3);
          return `${vis}***@${parts[1]}`;
        };

        const baseMembers = Array.from(memberMap.values()).map(m => {
          const points = (m.reported * 25) + (m.cleared * 30) + (m.acksGiven * 20) + (m.upvotesGiven * 5);
          const tierObj = tiers.find(t => points >= t.minPoints) || tiers[tiers.length - 1];
          const nextTierObj = [...tiers].reverse().find(t => points < t.minPoints) || null;
          return {
            _rawEmail: m.email,
            name: m.name,
            maskedEmail: maskEmail(m.email),
            isCurrentUser: false,
            wardZone: m.wardZone,
            avatar: m.avatar,
            reported: m.reported,
            cleared: m.cleared,
            acksGiven: m.acksGiven,
            upvotesGiven: m.upvotesGiven,
            points,
            tier: tierObj.name,
            tierIcon: tierObj.icon,
            tierColor: tierObj.color,
            nextTier: nextTierObj ? nextTierObj.name : null,
            pointsToNext: nextTierObj ? (nextTierObj.minPoints - points) : 0
          };
        });

        baseMembers.sort((a, b) =>
          (b.points - a.points) ||
          (b.reported - a.reported) ||
          (b.cleared - a.cleared) ||
          a.name.localeCompare(b.name)
        );
        baseMembers.forEach((m, idx) => { m.place = idx + 1; });

        const publicMembers = baseMembers.map(({ _rawEmail, ...rest }) => rest);
        const baseBuf = Buffer.from(JSON.stringify({
          totalMembers: publicMembers.length,
          tiers,
          currentUser: null,
          members: publicMembers
        }), 'utf8');

        commLbBaseCache = { versionKey: vKey, baseMembers, tiers, baseBuf };
      }

      if (!requesterEmail) {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Content-Length': commLbBaseCache.baseBuf.length
        });
        return res.end(commLbBaseCache.baseBuf);
      }

      const members = commLbBaseCache.baseMembers.map(({ _rawEmail, ...rest }) => ({
        ...rest,
        isCurrentUser: _rawEmail === requesterEmail
      }));
      const currentUser = members.find(m => m.isCurrentUser) || null;
      return sendJson(res, 200, {
        totalMembers: members.length,
        tiers: commLbBaseCache.tiers,
        currentUser,
        members
      });
    }

    // Route: GET /api/location/search?q=... (Fuzzy Photon + Nominatim + Progressive Fallback)
    if (req.url.startsWith('/api/location/search') && req.method === 'GET') {
      const urlObj = new URL(req.url, 'http://localhost');
      const q = String(urlObj.searchParams.get('q') || '').trim();
      if (!q) return sendJson(res, 400, { error: 'Query parameter q is required', results: [] });

      const httpsMod = require('https');
      const fetchJson = (targetUrl) => new Promise((resolve) => {
        const r = httpsMod.get(targetUrl, { headers: { 'User-Agent': 'CivicLens/1.0' }, timeout: 6000 }, (resp) => {
          let body = '';
          resp.on('data', (c) => (body += c));
          resp.on('end', () => {
            try { resolve(JSON.parse(body)); } catch { resolve(null); }
          });
        });
        r.on('error', () => resolve(null));
        r.on('timeout', () => { r.destroy(); resolve(null); });
      });

      const queryProviders = async (term) => {
        const [photon, nom] = await Promise.all([
          fetchJson(`https://photon.komoot.io/api/?q=${encodeURIComponent(term)}&limit=6&lang=en&bbox=68.1,6.5,97.4,35.5`),
          fetchJson(`https://nominatim.openstreetmap.org/search?format=json&limit=5&accept-language=en&countrycodes=in&q=${encodeURIComponent(term)}`)
        ]);
        const out = [];
        if (photon && Array.isArray(photon.features)) {
          for (const f of photon.features) {
            const coords = f.geometry?.coordinates;
            const p = f.properties || {};
            if (!Array.isArray(coords) || coords.length < 2) continue;
            const label = [p.name, p.street, p.district || p.suburb, p.city || p.town || p.county, p.state, p.country]
              .filter(Boolean).join(', ');
            if (label) out.push({ display_name: label, lat: Number(coords[1]), lon: Number(coords[0]), source: 'photon' });
          }
        }
        if (Array.isArray(nom)) {
          for (const n of nom) {
            out.push({ display_name: n.display_name, lat: Number(n.lat), lon: Number(n.lon), source: 'nominatim' });
          }
        }
        return out;
      };

      try {
        // 0. If user pasted a Google Maps URL containing @lat,lng, extract exact coordinates immediately
        const gmMatch = q.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
        if (gmMatch) {
          const lat = Number(gmMatch[1]);
          const lon = Number(gmMatch[2]);
          const rev = await fetchJson(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=en&lat=${lat}&lon=${lon}`);
          return sendJson(res, 200, {
            results: [{
              display_name: rev?.display_name || `Pinned Google Maps Location (${lat.toFixed(5)}, ${lon.toFixed(5)})`,
              lat,
              lon,
              source: 'google-url'
            }]
          });
        }

        // 1. If GOOGLE_MAPS_API_KEY is configured in .env, use Google Places Text Search for exact micro-POIs
        const gKey = (process.env.GOOGLE_MAPS_API_KEY || '').trim();
        if (gKey) {
          const gData = await fetchJson(`https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(q)}&region=in&key=${encodeURIComponent(gKey)}`);
          if (gData && Array.isArray(gData.results) && gData.results.length > 0) {
            return sendJson(res, 200, {
              results: gData.results.slice(0, 6).map((p) => ({
                display_name: p.name + (p.formatted_address ? ', ' + p.formatted_address : ''),
                lat: p.geometry.location.lat,
                lon: p.geometry.location.lng,
                source: 'google-places'
              }))
            });
          }
        }

        let results = await queryProviders(q);
        // Strip generic building words & fall back to locality/city (last 1-2 words) instead of matching "apartments" worldwide
        const generic = new Set(['apartment', 'apartments', 'avenue', 'building', 'residency', 'enclave', 'tower', 'block', 'street', 'road', 'near']);
        const words = q.split(/\s+/).filter(Boolean);
        const meaningful = words.filter((w) => !generic.has(w.toLowerCase()));
        if (results.length === 0 && meaningful.length >= 2) {
          results = await queryProviders(meaningful.slice(-2).join(' '));
        }
        if (results.length === 0 && words.length > 1) {
          results = await queryProviders(words[words.length - 1]);
        }
        const seen = new Set();
        const deduped = results.filter((item) => {
          const key = `${item.lat.toFixed(4)},${item.lon.toFixed(4)}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }).slice(0, 6);
        return sendJson(res, 200, { results: deduped });
      } catch (err) {
        return sendJson(res, 200, { results: [] });
      }
    }

    // Route: POST /api/ai/voice-structure (Voice-to-Text Complaint Structuring)
    if (req.url === '/api/ai/voice-structure' && req.method === 'POST') {
      try {
        const structured = await structureVoiceTranscript(parsedBody.transcript || '');
        return sendJson(res, 200, { success: true, ...structured });
      } catch (err) {
        return sendJson(res, 500, { success: false, error: err.message });
      }
    }

    // Route: DELETE /api/reports or /api/reports/:id
    if (req.url.startsWith('/api/reports') && req.method === 'DELETE') {
      const bearerToken = getBearerToken(req);
      const fixerSession = verifyFixerToken(bearerToken);
      const citizenSession = verifyCitizenToken(bearerToken);
      if (!fixerSession && !citizenSession) {
        return sendJson(res, 401, { error: 'Authentication required to delete or withdraw reports.' });
      }

      const urlParts = req.url.split('?')[0].split('/');
      if (urlParts.length >= 4 && urlParts[3]) {
        const targetId = decodeURIComponent(urlParts[3]);
        const reports = getReports();
        const targetReport = reports.find(r => r.id === targetId);
        if (!targetReport) {
          return sendJson(res, 404, { error: 'Report not found' });
        }
        if (!fixerSession) {
          const ownerEmail = String(targetReport.userEmail || '').trim().toLowerCase();
          if (!ownerEmail || ownerEmail !== citizenSession.email.trim().toLowerCase()) {
            return sendJson(res, 403, { error: 'Forbidden: you can only withdraw your own submitted reports.' });
          }
        }
        if (isTicketLockedForWithdraw(targetReport)) {
          return sendJson(res, 403, {
            error: 'Cannot withdraw ticket once a Government Fixer has marked it ACTIVE or archived it in Ticket History.'
          });
        }
        const remaining = reports.filter(r => r.id !== targetId);
        saveReports(remaining);
        broadcastRealtimeEvent('report_deleted', { id: targetId });
        return sendJson(res, 200, { success: true, message: `Report ${targetId} withdrawn successfully.` });
      } else {
        if (!fixerSession) {
          return sendJson(res, 403, { error: 'Forbidden: bulk report deletion is restricted to authorized municipal officers.' });
        }
        const reports = getReports();
        const locked = reports.filter(r => isTicketLockedForWithdraw(r));
        saveReports(locked);
        broadcastRealtimeEvent('report_deleted', { id: '*' });
        return sendJson(res, 200, {
          success: true,
          message: locked.length > 0
            ? 'Withdrawable open tickets cleared; ACTIVE and History tickets remain locked.'
            : 'All reports withdrawn and database cleared.'
        });
      }
    }

    // Route: POST /api/ai/classify (Primary AI Classification)
    if (req.url === '/api/ai/classify' && req.method === 'POST') {
      const { imageBase64, imagePresetType } = parsedBody;
      const imgCheck = validateBase64ImagePayload(imageBase64);
      if (!imgCheck.ok) {
        return sendJson(res, imgCheck.status || 400, { error: imgCheck.error });
      }
      try {
        const classification = await classifyWithProviderChain(imageBase64 || imagePresetType);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(classification));
      } catch (err) {
        console.error('[AI Classify Error]:', err.message);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
          success: false,
          category: "needs_review",
          severity: "MEDIUM",
          title: "",
          description: "AI unavailable, please fill in manually",
          confidence: 0,
          message: "AI unavailable, please fill in manually",
          provider: "none"
        }));
      }
    }

    // Route: POST /api/ai/generate-complaint (Category Authoritative Complaint Generation)
    if (req.url === '/api/ai/generate-complaint' && req.method === 'POST') {
      const { classification, location } = parsedBody;
      try {
        const complaint = generateCivicComplaint(classification || {}, location || {});
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(complaint));
      } catch (err) {
        console.error('[Generate Complaint Error]:', err.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Complaint generation failed.' }));
      }
    }

    // Route: POST /api/ai/classify-hybrid (Full AI Provider Chain Pipeline)
    if ((req.url === '/api/ai/classify-hybrid' || req.url === '/api/analyze') && req.method === 'POST') {
      const { imageBase64, imagePresetType } = parsedBody;
      const imgCheck = validateBase64ImagePayload(imageBase64);
      if (!imgCheck.ok) {
        return sendJson(res, imgCheck.status || 400, { error: imgCheck.error });
      }
      try {
        const hybridResult = await processHybridAiAnalysis(imageBase64, imagePresetType);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(hybridResult));
      } catch (err) {
        console.error('[AI Hybrid Error]:', err.message);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
          success: false,
          category: "needs_review",
          severity: "MEDIUM",
          title: "",
          description: "AI unavailable, please fill in manually",
          confidence: 0,
          message: "AI unavailable, please fill in manually",
          provider: "none"
        }));
      }
    }

    // Static Frontend File Serving (Async I/O + in-memory asset cache)
    if (req.method === 'GET' && !req.url.startsWith('/api/')) {
      let safePath = req.url.split('?')[0];
      if (safePath === '/') safePath = '/index.html';
      const FRONTEND_DIR = path.join(__dirname, '../Frontend');
      const filePath = path.join(FRONTEND_DIR, safePath);

      if (filePath.startsWith(FRONTEND_DIR)) {
        const ext = path.extname(filePath).toLowerCase();
        const mimeTypes = {
          '.html': 'text/html; charset=UTF-8',
          '.css': 'text/css; charset=UTF-8',
          '.js': 'application/javascript; charset=UTF-8',
          '.json': 'application/json',
          '.png': 'image/png',
          '.jpg': 'image/jpeg',
          '.jpeg': 'image/jpeg',
          '.webp': 'image/webp',
          '.svg': 'image/svg+xml',
          '.ico': 'image/x-icon'
        };
        const contentType = mimeTypes[ext] || 'application/octet-stream';
        const headers = { 'Content-Type': contentType };
        if (ext === '.html') {
          headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, private';
          headers['Pragma'] = 'no-cache';
          headers['Expires'] = '0';
        }

        if (ext !== '.html' && staticAssetCache.has(filePath)) {
          const cached = staticAssetCache.get(filePath);
          headers['Content-Length'] = cached.length;
          res.writeHead(200, headers);
          return res.end(cached);
        }

        try {
          const st = await fs.promises.stat(filePath);
          if (st.isFile()) {
            const buf = await fs.promises.readFile(filePath);
            if (ext !== '.html') {
              staticAssetCache.set(filePath, buf);
            }
            headers['Content-Length'] = buf.length;
            res.writeHead(200, headers);
            return res.end(buf);
          }
        } catch (_) {
          // Fall through to 404
        }
      }
    }

    // Default 404
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Endpoint not found' }));
  });
});

server.listen(PORT, () => {
  const ollamaModel = process.env.OLLAMA_VISION_MODEL || 'gemma3:4b';

  console.log(`CivicLens Local AI Vision Server running on port ${PORT}`);
  console.log(`Local AI Model: Ollama (${ollamaModel})`);
  console.log(`User Database path: ${USERS_FILE}`);
  console.log(`Reports Database path: ${REPORTS_FILE}`);
  initFirebaseSync();
  warmUpOllama();
});

const fs = require('fs');
const path = require('path');
const firebaseStore = require('./firebaseStore');

const DB_DIR = path.join(__dirname, '../Database');
const USERS_FILE = path.join(DB_DIR, 'users.json');
const REPORTS_FILE = path.join(DB_DIR, 'reports.json');

let usersSyncQueue = Promise.resolve();
let reportsSyncQueue = Promise.resolve();
let usersCache = null;
let reportsCache = null;
let usersVersion = 0;
let reportsVersion = 0;

function ensureStorageReady(defaultSampleReports = []) {
  if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
  if (!fs.existsSync(USERS_FILE)) writeJsonAtomic(USERS_FILE, []);
  if (!fs.existsSync(REPORTS_FILE)) writeJsonAtomic(REPORTS_FILE, defaultSampleReports);
}

async function initFirebaseSync() {
  if (!firebaseStore.isConfigured()) {
    console.log('[Firebase] Service account key not found at WebApp/Database/firebase-service-account.json — using local JSON storage.');
    return false;
  }

  try {
    const [cloudUsers, cloudReports] = await Promise.all([
      firebaseStore.loadCollection('users'),
      firebaseStore.loadCollection('reports')
    ]);

    const localUsers = readJsonSafe(USERS_FILE, []);
    if (Array.isArray(cloudUsers) && cloudUsers.length > 0) {
      writeJsonAtomic(USERS_FILE, cloudUsers);
      usersCache = cloudUsers;
      usersVersion += 1;
      console.log(`[Firebase] Loaded ${cloudUsers.length} users from Cloud Firestore.`);
    } else if (localUsers.length > 0) {
      await firebaseStore.syncCollection('users', localUsers, 'email');
      console.log(`[Firebase] Migrated ${localUsers.length} local users to Cloud Firestore.`);
    }

    const localReports = readJsonSafe(REPORTS_FILE, []);
    if (Array.isArray(cloudReports) && cloudReports.length > 0) {
      writeJsonAtomic(REPORTS_FILE, cloudReports);
      reportsCache = cloudReports;
      reportsVersion += 1;
      console.log(`[Firebase] Loaded ${cloudReports.length} reports from Cloud Firestore.`);
    } else if (localReports.length > 0) {
      await firebaseStore.syncCollection('reports', localReports, 'id');
      console.log(`[Firebase] Migrated ${localReports.length} local reports to Cloud Firestore.`);
    }

    console.log('[Firebase] Cloud Firestore real-time backend sync active!');
    return true;
  } catch (err) {
    console.warn('[Firebase] Firestore sync initialization failed (falling back to local JSON):', err.message);
    return false;
  }
}

function readJsonSafe(filePath, fallback = []) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch (err) {
    console.warn(`[Storage] Error reading ${path.basename(filePath)}:`, err.message);
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const payload = JSON.stringify(data, null, 2);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, payload, 'utf8');
  try {
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    // Windows/OneDrive file-indexer lock fallback: overwrite directly & clean tmp
    if (err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES')) {
      fs.writeFileSync(filePath, payload, 'utf8');
      try { fs.unlinkSync(tmpPath); } catch (_) {}
    } else {
      try { fs.unlinkSync(tmpPath); } catch (_) {}
      throw err;
    }
  }
}

function getUsers() {
  if (usersCache === null) {
    usersCache = readJsonSafe(USERS_FILE, []);
  }
  return usersCache;
}

function saveUsers(users) {
  usersCache = users;
  usersVersion += 1;
  writeJsonAtomic(USERS_FILE, users);
  if (firebaseStore.isConfigured()) {
    const snapshot = JSON.parse(JSON.stringify(users));
    usersSyncQueue = usersSyncQueue
      .then(() => firebaseStore.syncCollection('users', snapshot, 'email'))
      .catch((err) => console.warn('[Firebase] Failed syncing users:', err.message));
  }
}

function getReports() {
  if (reportsCache === null) {
    reportsCache = readJsonSafe(REPORTS_FILE, []);
  }
  return reportsCache;
}

function saveReports(reports) {
  reportsCache = reports;
  reportsVersion += 1;
  writeJsonAtomic(REPORTS_FILE, reports);
  if (firebaseStore.isConfigured()) {
    const snapshot = JSON.parse(JSON.stringify(reports));
    reportsSyncQueue = reportsSyncQueue
      .then(() => firebaseStore.syncCollection('reports', snapshot, 'id'))
      .catch((err) => console.warn('[Firebase] Failed syncing reports:', err.message));
  }
}

function getVersions() {
  return { usersVersion, reportsVersion };
}

module.exports = {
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
};

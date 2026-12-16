const fs = require('fs');
const path = require('path');
const config = require('../config/appium.config');

const USERS_DB = path.join(config.REPO_ROOT, 'WebApp', 'Database', 'users.json');
const REPORTS_DB = path.join(config.REPO_ROOT, 'WebApp', 'Database', 'reports.json');

async function cleanupTestData(dataManager) {
  const summary = {
    deletedReports: 0,
    deletedCitizens: 0,
    remainingTestRecords: 0,
    finalUserCount: 0,
    finalReportCount: 0,
  };

  const fixerTok = dataManager.createdFixers[0]?.token || null;
  for (const id of dataManager.createdReportIds) {
    const ownerTok = dataManager.createdCitizens[0]?.token || fixerTok;
    if (!ownerTok) continue;
    let r = await dataManager.api(`/api/reports/${encodeURIComponent(id)}`, 'DELETE', {}, ownerTok);
    if (r.status !== 200 && fixerTok && fixerTok !== ownerTok) {
      r = await dataManager.api(`/api/reports/${encodeURIComponent(id)}`, 'DELETE', {}, fixerTok);
    }
    if (r.status === 200) summary.deletedReports++;
  }

  for (const c of dataManager.createdCitizens) {
    if (!c.token) continue;
    const r = await dataManager.api('/api/auth/profile', 'DELETE', { email: c.email, confirmText: 'DELETE' }, c.token);
    if (r.status === 200) summary.deletedCitizens++;
  }

  if (fs.existsSync(USERS_DB)) {
    const users = JSON.parse(fs.readFileSync(USERS_DB, 'utf8'));
    const cleaned = users.filter((u) => !String(u.email || '').startsWith(dataManager.runTag));
    if (cleaned.length !== users.length) {
      fs.writeFileSync(USERS_DB, JSON.stringify(cleaned, null, 2), 'utf8');
    }
    summary.finalUserCount = cleaned.length;
  }

  if (fs.existsSync(REPORTS_DB)) {
    const reports = JSON.parse(fs.readFileSync(REPORTS_DB, 'utf8'));
    const cleanedR = reports.filter(
      (r) => !String(r.userEmail || '').startsWith(dataManager.runTag) && !dataManager.createdReportIds.has(r.id)
    );
    if (cleanedR.length !== reports.length) {
      fs.writeFileSync(REPORTS_DB, JSON.stringify(cleanedR, null, 2), 'utf8');
    }
    summary.finalReportCount = cleanedR.length;
    summary.remainingTestRecords = reports.length - cleanedR.length;
  }

  return summary;
}

module.exports = { cleanupTestData };

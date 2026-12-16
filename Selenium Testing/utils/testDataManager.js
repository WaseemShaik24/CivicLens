const fs = require('fs');
const path = require('path');
const config = require('../config/testConfig');

const USERS_DB = path.join(config.REPO_ROOT, 'WebApp', 'Database', 'users.json');
const REPORTS_DB = path.join(config.REPO_ROOT, 'WebApp', 'Database', 'reports.json');

class TestDataManager {
  constructor() {
    this.runTag = `sel_${Date.now()}`;
    this.baselineUsers = 0;
    this.baselineReports = 0;
    this.createdCitizens = []; // { email, token }
    this.createdReportIds = new Set();
    this.createdFixers = []; // { email, fixerToken }
  }

  recordBaseline() {
    const u = fs.existsSync(USERS_DB) ? JSON.parse(fs.readFileSync(USERS_DB, 'utf8')) : [];
    const r = fs.existsSync(REPORTS_DB) ? JSON.parse(fs.readFileSync(REPORTS_DB, 'utf8')) : [];
    this.baselineUsers = u.length;
    this.baselineReports = r.length;
    return { baselineUsers: this.baselineUsers, baselineReports: this.baselineReports };
  }

  async api(ep, methodOrOpts = 'GET', body = null, token = null) {
    let method = 'GET';
    let reqBody = body;
    let reqToken = token;
    if (methodOrOpts && typeof methodOrOpts === 'object') {
      method = methodOrOpts.method || 'GET';
      reqBody = methodOrOpts.body !== undefined ? methodOrOpts.body : null;
      reqToken = methodOrOpts.token || null;
    } else if (typeof methodOrOpts === 'string') {
      method = methodOrOpts;
    }
    const headers = { 'Content-Type': 'application/json' };
    if (reqToken) headers.Authorization = `Bearer ${reqToken}`;
    const res = await fetch(`${config.BASE_URL}${ep}`, {
      method,
      headers,
      body: reqBody ? JSON.stringify(reqBody) : undefined,
    });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
    return { status: res.status, data, json: data, text };
  }

  async createCitizenSession(suffix = 'primary') {
    const email = `${this.runTag}_${suffix}@example.com`;
    const password = 'SelTestPass#2026';
    const name = `Selenium Citizen ${suffix}`;
    const res = await this.api('/api/auth/register', 'POST', { name, email, password });
    if (res.status !== 201 || !res.data.citizenToken) {
      throw new Error(`Failed creating test citizen (${res.status}): ${res.data.error || ''}`);
    }
    const session = { email, password, name, token: res.data.citizenToken, user: res.data.user };
    this.createdCitizens.push(session);
    return session;
  }

  async createFixerSession(suffix = 'officer') {
    const email = `${this.runTag}_fixer_${suffix}@gcc.gov.in`;
    const password = 'SelFixerPass#2026';
    const officerName = `Er. Selenium ${suffix}`;
    const badgeId = `SEL-BADGE-${Math.floor(1000 + Math.random() * 9000)}`;
    const res = await this.api('/api/auth/fixer-register', 'POST', {
      officerName,
      email,
      badgeId,
      password,
      accessCode: config.FIXER_ACCESS_CODE,
    });
    if (res.status !== 201 || !res.data.fixerToken) {
      throw new Error(`Failed creating test fixer (${res.status}): ${res.data.error || ''}`);
    }
    const session = { email, password, officerName, badgeId, token: res.data.fixerToken, fixer: res.data.fixer };
    this.createdFixers.push(session);
    return session;
  }

  trackReportId(id) {
    if (id && !String(id).startsWith('GCC-2026-CH-10')) {
      this.createdReportIds.add(String(id));
    }
  }

  async createTestReport(citizenSession, overrides = {}) {
    const res = await this.api('/api/reports', 'POST', {
      userId: citizenSession.email,
      userEmail: citizenSession.email,
      title: overrides.title || `Selenium Test Pothole ${Date.now()}`,
      category: overrides.category || 'Potholes',
      severity: overrides.severity || 'HIGH',
      department: overrides.department || 'Greater Chennai Corporation (GCC) - Public Works',
      description: overrides.description || 'Selenium automated verification defect report.',
      address: overrides.address || 'Anna Salai, Chennai, Tamil Nadu, India',
      latitude: overrides.latitude ?? 13.0604,
      longitude: overrides.longitude ?? 80.2496,
      img: overrides.img || overrides.imageBase64 || 'assets/pothole.jpg',
    }, citizenSession.token);
    const rep = res.data?.report || res.data;
    if (rep?.id) this.trackReportId(rep.id);
    return { status: res.status, report: rep };
  }

  async injectCitizenBrowserSession(driver, citizenSession) {
    await driver.get(`${config.BASE_URL}/index.html`);
    await driver.executeScript(`
      localStorage.setItem('civiclens_user', arguments[0]);
      localStorage.setItem('civiclens_display_name', arguments[1]);
      localStorage.setItem('civiclens_token', arguments[2]);
    `, citizenSession.email, citizenSession.name, citizenSession.token);
    await driver.get(`${config.BASE_URL}/dashboard.html`);
  }

  async injectFixerBrowserSession(driver, fixerSession) {
    await driver.get(`${config.BASE_URL}/fixer.html`);
    await driver.executeScript(`
      localStorage.setItem('civiclens_fixer_auth', JSON.stringify({
        fixerToken: arguments[0],
        fixer: arguments[1]
      }));
    `, fixerSession.token, fixerSession.fixer);
    await driver.get(`${config.BASE_URL}/fixer.html`);
  }

  async cleanup() {
    const summary = { deletedReports: 0, deletedCitizens: 0, remainingTestRecords: 0 };
    const fixerTok = this.createdFixers[0]?.token || null;

    // 1. Delete only tracked test reports individually (never bulk delete)
    for (const id of this.createdReportIds) {
      const owner = this.createdCitizens[0];
      const tok = fixerTok || owner?.token;
      if (!tok) continue;
      const r = await this.api(`/api/reports/${encodeURIComponent(id)}`, 'DELETE', {}, tok);
      if (r.status === 200) summary.deletedReports++;
    }

    // 2. Delete test citizen accounts via API (syncs users.json + Firestore)
    for (const c of this.createdCitizens) {
      const r = await this.api('/api/auth/profile', 'DELETE', { email: c.email, confirmText: 'DELETE' }, c.token);
      if (r.status === 200) summary.deletedCitizens++;
    }

    // 3. Remove any remaining sel_<runTag> temporary test fixer users safely from users.json
    //    (Never touches any of the 13 baseline legitimate accounts)
    if (fs.existsSync(USERS_DB)) {
      const users = JSON.parse(fs.readFileSync(USERS_DB, 'utf8'));
      const cleaned = users.filter((u) => !String(u.email || '').startsWith(this.runTag));
      if (cleaned.length !== users.length) {
        fs.writeFileSync(USERS_DB, JSON.stringify(cleaned, null, 2), 'utf8');
      }
      const afterUsers = JSON.parse(fs.readFileSync(USERS_DB, 'utf8'));
      summary.finalUserCount = afterUsers.length;
    }

    if (fs.existsSync(REPORTS_DB)) {
      const reps = JSON.parse(fs.readFileSync(REPORTS_DB, 'utf8'));
      summary.finalReportCount = reps.length;
    }

    return summary;
  }
}

module.exports = { TestDataManager };

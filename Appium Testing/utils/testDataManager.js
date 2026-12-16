const fs = require('fs');
const path = require('path');
const config = require('../config/appium.config');

const USERS_DB = path.join(config.REPO_ROOT, 'WebApp', 'Database', 'users.json');
const REPORTS_DB = path.join(config.REPO_ROOT, 'WebApp', 'Database', 'reports.json');

class AppiumTestDataManager {
  constructor() {
    this.runTag = `app_${Date.now()}`;
    this.baselineUsers = 0;
    this.baselineReports = 0;
    this.createdCitizens = [];
    this.createdFixers = [];
    this.createdReportIds = new Set();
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
    const res = await fetch(`${config.BACKEND_URL}${ep}`, {
      method,
      headers,
      body: reqBody ? JSON.stringify(reqBody) : undefined,
    });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
    return { status: res.status, data, json: data, text };
  }

  async createCitizenSession(suffix = 'citA') {
    const email = `${this.runTag}_${suffix}@example.com`;
    const password = 'AppTestPass#2026';
    const name = `Appium Citizen ${suffix}`;
    const res = await this.api('/api/auth/register', 'POST', { name, email, password });
    if (res.status !== 201 || !res.data.citizenToken) {
      throw new Error(`Failed creating test citizen (${res.status}): ${res.data.error || ''}`);
    }
    const session = { email: email.toLowerCase(), password, name, token: res.data.citizenToken, user: res.data.user };
    this.createdCitizens.push(session);
    return session;
  }

  async createFixerSession(suffix = 'fixA') {
    const email = `${this.runTag}_fixer_${suffix}@gcc.gov.in`;
    const password = 'AppFixerPass#2026';
    const officerName = `Er. Appium ${suffix}`;
    const badgeId = `APP-BADGE-${Math.floor(1000 + Math.random() * 9000)}`;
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
    const session = { email: email.toLowerCase(), password, officerName, badgeId, token: res.data.fixerToken, fixer: res.data.fixer };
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
      title: overrides.title || `APP Test Report ${Date.now()}`,
      category: overrides.category || 'Potholes',
      severity: overrides.severity || 'HIGH',
      department: overrides.department || 'Greater Chennai Corporation (GCC) - Public Works',
      description: overrides.description || 'Appium automated native E2E defect report.',
      address: overrides.address || 'Anna Salai, Chennai, Tamil Nadu, India',
      latitude: overrides.latitude ?? 13.0604,
      longitude: overrides.longitude ?? 80.2496,
      img: overrides.img || 'assets/pothole.jpg',
    }, citizenSession.token);
    const rep = res.data?.report || res.data;
    if (rep?.id) this.trackReportId(rep.id);
    return { status: res.status, report: rep };
  }
}

module.exports = { AppiumTestDataManager };

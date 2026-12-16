// Dedicated Government Fixer Portal Controller
const FIXER_STORAGE_KEY = 'civiclens_fixer_auth';
let fixerReportsCache = [];
let fixerAccountState = { allowanceBalance: 0, allowanceLedger: [] };
let fixerEventSource = null;
const expandedFixerLetters = new Set();
let municipalRateCard = {
  pothole: { label: 'Potholes', LOW: 800, MEDIUM: 1200, HIGH: 1500, CRITICAL: 2200 },
  waste: { label: 'Waste', LOW: 600, MEDIUM: 900, HIGH: 1200, CRITICAL: 1800 },
  manhole: { label: 'Open Manholes', LOW: 1000, MEDIUM: 1500, HIGH: 2200, CRITICAL: 3000 },
  streetlight: { label: 'Streetlights', LOW: 700, MEDIUM: 1000, HIGH: 1400, CRITICAL: 2000 },
  water: { label: 'Water Leaks', LOW: 900, MEDIUM: 1400, HIGH: 2000, CRITICAL: 2800 }
};

function clearFixerAuthAutofill(force = false) {
  const ids = [
    'fixerLoginEmail',
    'fixerLoginPassword',
    'fixerRegName',
    'fixerRegEmail',
    'fixerRegBadge',
    'fixerRegPassword',
    'fixerRegConfirmPassword',
    'fixerRegAccessCode',
    'fixerForgotEmail',
    'fixerForgotBadge',
    'fixerForgotAccessCode',
    'fixerForgotNewPass',
    'fixerForgotConfirmPass'
  ];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    if (force || !el.dataset.userTyped) {
      el.value = '';
      el.setAttribute('readonly', 'readonly');
      if (force) delete el.dataset.userTyped;
    }
  });
  const otpEl = document.getElementById('fixerForgotCode');
  if (otpEl && (force || !otpEl.dataset.userTyped)) {
    otpEl.value = '';
    otpEl.removeAttribute('readonly');
    if (force) delete otpEl.dataset.userTyped;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const ids = [
    'fixerLoginEmail', 'fixerLoginPassword', 'fixerRegName', 'fixerRegEmail',
    'fixerRegBadge', 'fixerRegPassword', 'fixerRegConfirmPassword', 'fixerRegAccessCode',
    'fixerForgotEmail', 'fixerForgotBadge', 'fixerForgotAccessCode', 'fixerForgotCode',
    'fixerForgotNewPass', 'fixerForgotConfirmPass'
  ];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', () => { el.dataset.userTyped = '1'; });
  });
  clearFixerAuthAutofill(true);
  setTimeout(() => clearFixerAuthAutofill(false), 120);
  fetchMunicipalRates();
  renderFixerPortalView();
  initFixerRealtimeSync();
});

window.addEventListener('pageshow', () => {
  clearFixerAuthAutofill(false);
  renderFixerPortalView();
});

async function fetchMunicipalRates() {
  try {
    const res = await fetch('/api/rates');
    if (res.ok) {
      const data = await res.json();
      if (data && data.rates) {
        municipalRateCard = data.rates;
        renderFixerQueue();
      }
    }
  } catch {}
}

function getSanctionedRateForReport(r) {
  const s = ((r.categoryName || r.category || 'pothole') + '').toLowerCase();
  let key = 'pothole';
  if (s.includes('manhole') || s.includes('drain')) key = 'manhole';
  else if (s.includes('waste') || s.includes('trash') || s.includes('garbage')) key = 'waste';
  else if (s.includes('light') || s.includes('pole') || s.includes('wire')) key = 'streetlight';
  else if (s.includes('water') || s.includes('leak') || s.includes('flood')) key = 'water';
  const sev = (r.severity || 'HIGH').toUpperCase();
  const tier = municipalRateCard[key] || municipalRateCard.pothole;
  return {
    amount: tier[sev] || tier.HIGH,
    basis: `${tier.label} • ${sev}`
  };
}

function escapeFixerHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function initFixerRealtimeSync() {
  if (typeof EventSource !== 'undefined') {
    try {
      if (fixerEventSource) fixerEventSource.close();
      fixerEventSource = new EventSource('/api/events');

      const updateBadge = (text, color) => {
        const el = document.getElementById('fixerRealtimeBadge');
        if (el) {
          el.innerText = text;
          el.style.color = color;
        }
      };

      fixerEventSource.addEventListener('connected', () => updateBadge('🟢 Live Real-Time Sync', '#34d399'));
      fixerEventSource.addEventListener('report_created', (e) => {
        try {
          const data = JSON.parse(e.data);
          if (data.report) {
            upsertFixerReport(data.report);
            showFixerNotice(`🆕 New civic issue reported: ${data.report.id} — ${data.report.title}`, false);
          }
        } catch {}
      });
      fixerEventSource.addEventListener('report_updated', (e) => {
        try {
          const data = JSON.parse(e.data);
          if (data.report) upsertFixerReport(data.report);
        } catch {}
      });
      fixerEventSource.addEventListener('report_deleted', (e) => {
        try {
          const data = JSON.parse(e.data);
          if (data.id === '*') fixerReportsCache = [];
          else fixerReportsCache = fixerReportsCache.filter(r => r.id !== data.id);
          renderFixerQueue();
        } catch {}
      });
      fixerEventSource.onerror = () => updateBadge('🟡 Reconnecting Live Sync...', '#fbbf24');
    } catch {}
  }

  // Fallback sync every 5s in case SSE drops
  setInterval(() => {
    const auth = getStoredFixerAuth();
    if (auth && auth.fixerToken) loadFixerReports(true);
  }, 5000);
}

function upsertFixerReport(report) {
  if (!report || !report.id) return;
  const idx = fixerReportsCache.findIndex(r => r.id === report.id);
  if (idx === -1) fixerReportsCache.unshift(report);
  else fixerReportsCache[idx] = report;
  fetchFixerAccountBalance().then(() => renderFixerQueue());
}

function getStoredFixerAuth() {
  try {
    const raw = localStorage.getItem(FIXER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function switchFixerAuthMode(mode) {
  const loginForm = document.getElementById('fixerLoginForm');
  const regForm = document.getElementById('fixerRegisterForm');
  const forgotForm = document.getElementById('fixerForgotForm');
  const step2 = document.getElementById('fixerResetStep2');
  const btnLogin = document.getElementById('tabBtnFixerLogin');
  const btnReg = document.getElementById('tabBtnFixerReg');
  const alertBox = document.getElementById('fixerAuthAlert');
  if (alertBox) alertBox.style.display = 'none';

  if (mode === 'register') {
    if (loginForm) loginForm.style.display = 'none';
    if (forgotForm) forgotForm.style.display = 'none';
    if (regForm) regForm.style.display = 'block';
    if (btnReg) btnReg.className = 'btn-primary';
    if (btnLogin) btnLogin.className = 'btn-auth';
    clearFixerAuthAutofill(true);
  } else if (mode === 'forgot') {
    if (loginForm) loginForm.style.display = 'none';
    if (regForm) regForm.style.display = 'none';
    if (forgotForm) forgotForm.style.display = 'block';
    if (step2) step2.style.display = 'none';
    if (btnLogin) btnLogin.className = 'btn-auth';
    if (btnReg) btnReg.className = 'btn-auth';
    clearFixerAuthAutofill(true);
  } else {
    if (loginForm) loginForm.style.display = 'block';
    if (regForm) regForm.style.display = 'none';
    if (forgotForm) forgotForm.style.display = 'none';
    if (btnLogin) btnLogin.className = 'btn-primary';
    if (btnReg) btnReg.className = 'btn-auth';
    clearFixerAuthAutofill(true);
  }
}

async function requestFixerResetCode() {
  const email = document.getElementById('fixerForgotEmail')?.value?.trim();
  const badgeId = document.getElementById('fixerForgotBadge')?.value?.trim();
  const accessCode = document.getElementById('fixerForgotAccessCode')?.value?.trim();
  if (!email || !badgeId || !accessCode) {
    return showFixerAuthAlert('Enter your municipal email, Officer Badge ID, and Authorization Key.', true);
  }
  try {
    const res = await fetch('/api/auth/fixer-forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, badgeId, accessCode })
    });
    const data = await res.json();
    if (!res.ok) return showFixerAuthAlert(data.error || 'Verification failed.', true);

    const step2 = document.getElementById('fixerResetStep2');
    if (step2) step2.style.display = 'block';
    const otpEl = document.getElementById('fixerForgotCode');
    if (otpEl) {
      otpEl.removeAttribute('readonly');
      otpEl.focus();
    }
    const alertEl = document.getElementById('fixerAuthAlert');
    if (alertEl) {
      alertEl.style.display = 'block';
      alertEl.style.background = 'rgba(16, 185, 129, 0.15)';
      alertEl.style.border = '1px solid rgba(16, 185, 129, 0.45)';
      alertEl.style.color = '#6ee7b7';
      alertEl.innerHTML = `✅ <strong>Verification code sent to ${email}</strong><br><small>Check your municipal inbox (and spam folder). Valid for ${data.expiresInMinutes || 10} minutes.</small>`;
    }
  } catch (err) {
    showFixerAuthAlert(err.message, true);
  }
}

async function handleFixerResetPassword(e) {
  e.preventDefault();
  const email = document.getElementById('fixerForgotEmail')?.value?.trim();
  const resetCode = document.getElementById('fixerForgotCode')?.value?.trim();
  const newPassword = document.getElementById('fixerForgotNewPass')?.value || '';
  const confirmPassword = document.getElementById('fixerForgotConfirmPass')?.value || '';

  if (!resetCode || resetCode.length !== 6) {
    return showFixerAuthAlert('Enter the 6-digit verification code.', true);
  }
  if (newPassword.length < 4) {
    return showFixerAuthAlert('New password must be at least 4 characters.', true);
  }
  if (newPassword !== confirmPassword) {
    return showFixerAuthAlert('New password and confirmation do not match.', true);
  }

  try {
    const res = await fetch('/api/auth/fixer-reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, resetCode, newPassword })
    });
    const data = await res.json();
    if (!res.ok) return showFixerAuthAlert(data.error || 'Could not reset officer password.', true);

    switchFixerAuthMode('login');
    const loginEmail = document.getElementById('fixerLoginEmail');
    if (loginEmail && email) {
      loginEmail.removeAttribute('readonly');
      loginEmail.value = email;
      loginEmail.dataset.userTyped = '1';
    }
    showFixerAuthAlert(data.message || 'Officer password reset successfully! Sign in now.', false);
  } catch (err) {
    showFixerAuthAlert(err.message, true);
  }
}

function showFixerAuthAlert(msg, isError = true) {
  const el = document.getElementById('fixerAuthAlert');
  if (!el) return;
  el.style.display = 'block';
  el.style.background = isError ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)';
  el.style.border = `1px solid ${isError ? 'rgba(239, 68, 68, 0.4)' : 'rgba(16, 185, 129, 0.4)'}`;
  el.style.color = isError ? '#fca5a5' : '#6ee7b7';
  el.innerText = msg;
}

function showFixerNotice(msg, isError = false) {
  const el = document.getElementById('fixerPortalNotice');
  if (!el) return;
  el.style.display = 'block';
  el.style.background = isError ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)';
  el.style.border = `1px solid ${isError ? 'rgba(239, 68, 68, 0.45)' : 'rgba(16, 185, 129, 0.45)'}`;
  el.style.color = isError ? '#fca5a5' : '#6ee7b7';
  el.innerText = msg;
  setTimeout(() => { el.style.display = 'none'; }, 5500);
}

async function handleFixerLogin(e) {
  e.preventDefault();
  const email = document.getElementById('fixerLoginEmail')?.value?.trim();
  const password = document.getElementById('fixerLoginPassword')?.value;

  try {
    const res = await fetch('/api/auth/fixer-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok || !data.fixerToken) {
      return showFixerAuthAlert(data.error || 'Sign-in failed.', true);
    }
    localStorage.setItem(FIXER_STORAGE_KEY, JSON.stringify(data));
    renderFixerPortalView();
  } catch (err) {
    showFixerAuthAlert(err.message, true);
  }
}

function toggleSecretVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const isHidden = input.type === 'password';
  input.type = isHidden ? 'text' : 'password';
  if (btn) {
    btn.innerText = isHidden ? '🙈' : '👁️';
    btn.title = isHidden ? 'Hide' : 'Show';
  }
}

async function handleFixerRegister(e) {
  e.preventDefault();
  const password = document.getElementById('fixerRegPassword')?.value || '';
  const confirmPassword = document.getElementById('fixerRegConfirmPassword')?.value || '';
  if (password !== confirmPassword) {
    return showFixerAuthAlert('Passwords do not match. Please re-enter the same password.', true);
  }

  const payload = {
    name: document.getElementById('fixerRegName')?.value?.trim(),
    email: document.getElementById('fixerRegEmail')?.value?.trim(),
    badgeId: document.getElementById('fixerRegBadge')?.value?.trim(),
    password: password,
    accessCode: document.getElementById('fixerRegAccessCode')?.value?.trim()
  };

  try {
    const res = await fetch('/api/auth/fixer-register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok || !data.fixerToken) {
      return showFixerAuthAlert(data.error || 'Registration failed.', true);
    }
    localStorage.setItem(FIXER_STORAGE_KEY, JSON.stringify(data));
    renderFixerPortalView();
  } catch (err) {
    showFixerAuthAlert(err.message, true);
  }
}

function logoutFixer() {
  localStorage.removeItem(FIXER_STORAGE_KEY);
  clearFixerAuthAutofill(true);
  renderFixerPortalView();
}

function renderFixerPortalView() {
  const auth = getStoredFixerAuth();
  const authSec = document.getElementById('fixerAuthSection');
  const workSec = document.getElementById('fixerWorkspaceSection');
  const badge = document.getElementById('fixerHeaderBadge');
  const logoutBtn = document.getElementById('btnFixerLogout');

  if (auth && auth.fixerToken && auth.fixer) {
    if (authSec) authSec.style.display = 'none';
    if (workSec) workSec.style.display = 'block';
    if (badge) {
      badge.style.display = 'inline-flex';
      badge.innerText = `🛡️ ${auth.fixer.officerName} (${auth.fixer.badgeId})`;
    }
    if (logoutBtn) logoutBtn.style.display = 'inline-block';
    loadFixerReports();
    loadFixerProfile();
  } else {
    if (authSec) authSec.style.display = 'block';
    if (workSec) workSec.style.display = 'none';
    if (badge) badge.style.display = 'none';
    if (logoutBtn) logoutBtn.style.display = 'none';
  }
}

async function fetchFixerAccountBalance() {
  const auth = getStoredFixerAuth();
  if (!auth || !auth.fixerToken) {
    fixerAccountState = { allowanceBalance: 0, allowanceLedger: [] };
    return;
  }
  try {
    const res = await fetch('/api/auth/fixer-balance', {
      headers: { 'Authorization': `Bearer ${auth.fixerToken}` }
    });
    if (res.ok) {
      const data = await res.json();
      fixerAccountState = {
        allowanceBalance: Number(data.allowanceBalance) || 0,
        allowanceLedger: Array.isArray(data.allowanceLedger) ? data.allowanceLedger : []
      };
    }
  } catch {}
}

let lastFixerReportsHash = '';

async function loadFixerReports(silent = false) {
  try {
    const [repRes] = await Promise.all([
      fetch('/api/reports'),
      fetchFixerAccountBalance()
    ]);
    if (repRes.ok) {
      const incoming = await repRes.json();
      const nextHash = JSON.stringify({ incoming, bal: fixerAccountState.allowanceBalance, led: (fixerAccountState.allowanceLedger || []).length });
      if (silent && nextHash === lastFixerReportsHash) {
        return;
      }
      lastFixerReportsHash = nextHash;
      fixerReportsCache = incoming;
      renderFixerQueue();
    }
  } catch (err) {
    if (!silent) showFixerNotice('Failed to load civic tickets: ' + err.message, true);
  }
}

function compressFixerProof(file, maxDim = 800) {
  return new Promise((resolve) => {
    if (!file) return resolve(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
          else { w = Math.round((w * maxDim) / h); h = maxDim; }
        }
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => resolve(e.target.result);
      img.src = e.target.result;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

const FIXER_LIFECYCLE_STAGES = [
  { key: 'FILED', label: '1. Filed' },
  { key: 'VERIFICATION_NEEDED', label: '2. Verify' },
  { key: 'ACTIVE', label: '3. Active' },
  { key: 'ACTION_SEEN', label: '4. Action Seen' },
  { key: 'RESOLVED', label: '5. Resolved' }
];

function switchFixerTab(tabId) {
  document.querySelectorAll('.fixer-tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.fixer-tab-pane').forEach(p => {
    p.style.display = 'none';
    p.classList.remove('active');
  });
  const btn = document.querySelector(`.fixer-tab-btn[data-fixer-tab="${tabId}"]`);
  const pane = document.getElementById(tabId);
  if (btn) btn.classList.add('active');
  if (pane) {
    pane.style.display = 'block';
    pane.classList.add('active');
  }
  if (tabId === 'fixer-tab-rates') {
    renderFixerRateCardTable();
  }
  if (tabId === 'fixer-tab-leaderboard') {
    loadFixerLeaderboard();
  }
}

function getFixerSlaInfo(report) {
  const sev = (report?.severity || 'MEDIUM').toUpperCase();
  const limitHours = sev === 'CRITICAL' ? 24 : (sev === 'HIGH' ? 48 : (sev === 'LOW' ? 120 : 72));
  const createdMs = typeof report?.timestamp === 'number'
    ? report.timestamp
    : (Date.parse(report?.timestamp) || Date.now());
  const elapsedHours = Math.max(0, (Date.now() - createdMs) / 3600000);
  const remainingHours = Math.round(limitHours - elapsedHours);
  const st = (report?.status || 'FILED').toUpperCase();
  if (st === 'RESOLVED') {
    return { overdue: false, remainingHours: 999, label: '✓ Repair Submitted', color: '#34d399', bg: 'rgba(16,185,129,0.12)' };
  }
  if (remainingHours < 0) {
    return {
      overdue: true,
      remainingHours,
      label: `⏰ OVERDUE (+${Math.abs(remainingHours)}h)`,
      color: '#fca5a5',
      bg: 'rgba(239,68,68,0.2)'
    };
  }
  return {
    overdue: false,
    remainingHours,
    label: `⏳ SLA: ${remainingHours}h left`,
    color: remainingHours <= 8 ? '#fbbf24' : '#7dd3fc',
    bg: remainingHours <= 8 ? 'rgba(245,158,11,0.15)' : 'rgba(56,189,248,0.12)'
  };
}

function renderFixerRateCardTable() {
  const grid = document.getElementById('fixerRatesGrid');
  if (!grid) return;
  grid.innerHTML = Object.entries(municipalRateCard).map(([k, tier]) => `
    <div class="analytics-subcard">
      <div style="font-weight: 800; color: #38bdf8; margin-bottom: 8px;">${escapeFixerHtml(tier.label || k)}</div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: 0.82rem;">
        <div style="color:#34d399;">LOW: <strong>₹${tier.LOW}</strong></div>
        <div style="color:#fbbf24;">MEDIUM: <strong>₹${tier.MEDIUM}</strong></div>
        <div style="color:#fb923c;">HIGH: <strong>₹${tier.HIGH}</strong></div>
        <div style="color:#f87171;">CRITICAL: <strong>₹${tier.CRITICAL}</strong></div>
      </div>
    </div>
  `).join('');
}

function renderFixerQueue() {
  const summaryEl = document.getElementById('fixerAllowanceSummary');
  const listEl = document.getElementById('fixerTicketsList');
  if (!summaryEl || !listEl) return;

  let creditedAmt = fixerAccountState.allowanceBalance || 0;
  let pendingAmt = 0;
  let heldAmt = 0;
  let clearedCount = 0;

  fixerReportsCache.forEach(r => {
    if (r.communityCleared) clearedCount++;
    if (r.fixerAllowance && typeof r.fixerAllowance.amount === 'number') {
      if (r.fixerAllowance.status === 'HELD_DISPUTED') heldAmt += r.fixerAllowance.amount;
      else if (r.fixerAllowance.status === 'PENDING_COMMUNITY_ACK' || r.fixerAllowance.status === 'IN_PROGRESS') pendingAmt += r.fixerAllowance.amount;
    }
  });

  summaryEl.innerHTML = `
    <div class="analytics-kpi-card">
      <div style="font-size: 0.78rem; color: #94a3b8; font-weight: 700; text-transform: uppercase;">My Credited Account Balance</div>
      <div style="font-size: 1.75rem; font-weight: 800; color: #34d399; margin-top: 4px;">₹${creditedAmt.toLocaleString('en-IN')}</div>
      <div style="font-size: 0.75rem; color: #64748b;">Added directly when citizens acknowledge clearance</div>
    </div>
    <div class="analytics-kpi-card">
      <div style="font-size: 0.78rem; color: #94a3b8; font-weight: 700; text-transform: uppercase;">Pending Citizen Ack</div>
      <div style="font-size: 1.75rem; font-weight: 800; color: #fbbf24; margin-top: 4px;">₹${pendingAmt.toLocaleString('en-IN')}</div>
      <div style="font-size: 0.75rem; color: #64748b;">Awaiting citizen clearance confirmation</div>
    </div>
    <div class="analytics-kpi-card">
      <div style="font-size: 0.78rem; color: #94a3b8; font-weight: 700; text-transform: uppercase;">Held / Disputed</div>
      <div style="font-size: 1.75rem; font-weight: 800; color: #f87171; margin-top: 4px;">₹${heldAmt.toLocaleString('en-IN')}</div>
      <div style="font-size: 0.75rem; color: #64748b;">Reopened by community members</div>
    </div>
    <div class="analytics-kpi-card">
      <div style="font-size: 0.78rem; color: #94a3b8; font-weight: 700; text-transform: uppercase;">Community-Verified Fixes</div>
      <div style="font-size: 1.75rem; font-weight: 800; color: #38bdf8; margin-top: 4px;">${clearedCount} / ${fixerReportsCache.length}</div>
      <div style="font-size: 0.75rem; color: #64748b;">Issues cleared with citizen sign-off</div>
    </div>
  `;

  const activeReportsAll = fixerReportsCache.filter(r => !(r.communityCleared === true || r.lockedInHistory === true));
  const historyReports = fixerReportsCache.filter(r => r.communityCleared === true || r.lockedInHistory === true);

  const qSearch = (document.getElementById('fpQueueSearchInput')?.value || '').trim().toLowerCase();
  const qStage = document.getElementById('fpQueueStageFilter')?.value || 'all';
  const qSev = document.getElementById('fpQueueSeverityFilter')?.value || 'all';
  const qSort = document.getElementById('fpQueueSortSelect')?.value || 'sla';

  const activeReports = activeReportsAll.filter(r => {
    if (qStage !== 'all' && (r.status || 'FILED').toUpperCase() !== qStage) return false;
    if (qSev !== 'all' && (r.severity || 'MEDIUM').toUpperCase() !== qSev) return false;
    if (qSearch) {
      const hay = `${r.id} ${r.title || ''} ${r.address || ''} ${r.category || ''} ${r.userEmail || ''}`.toLowerCase();
      if (!hay.includes(qSearch)) return false;
    }
    return true;
  });

  if (qSort === 'sla') {
    activeReports.sort((a, b) => getFixerSlaInfo(a).remainingHours - getFixerSlaInfo(b).remainingHours);
  } else if (qSort === 'upvotes') {
    activeReports.sort((a, b) => (Number(b.upvotes) || 0) - (Number(a.upvotes) || 0));
  } else {
    activeReports.sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
  }

  const qPill = document.getElementById('fixerQueueTabCount');
  if (qPill) qPill.innerText = activeReportsAll.length;
  const lPill = document.getElementById('fixerLedgerTabCount');
  if (lPill) lPill.innerText = (fixerAccountState.allowanceLedger || []).length;

  if (activeReports.length === 0) {
    listEl.innerHTML = `<div style="color: #94a3b8; text-align: center; padding: 2rem;">${activeReportsAll.length === 0 ? 'No active open civic issues in queue. Check <strong>Cleared Ticket History</strong> tab for archived fixes.' : 'No active tickets match your queue filters.'}</div>`;
  }

  const auth = getStoredFixerAuth();
  const fixerEmail = (auth?.fixer?.email || '').toLowerCase();

  // Preserve in-progress notes, comment drafts, and input focus across live real-time refreshes
  const activeEl = document.activeElement;
  const focusedState = (activeEl && activeEl.id && listEl.contains(activeEl))
    ? { id: activeEl.id, start: activeEl.selectionStart, end: activeEl.selectionEnd }
    : null;

  const draftState = {};
  activeReports.forEach(r => {
    const ntEl = document.getElementById(`fpNotes-${r.id}`);
    const cmtEl = document.getElementById(`fpComment-${r.id}`);
    draftState[r.id] = {
      notes: ntEl ? ntEl.value : undefined,
      comment: cmtEl ? cmtEl.value : undefined
    };
  });

  if (activeReports.length > 0) {
    listEl.innerHTML = activeReports.map(r => {
      const draft = draftState[r.id] || {};
      const curStage = (r.status || 'FILED').toUpperCase();
      let curIdx = FIXER_LIFECYCLE_STAGES.findIndex(s => s.key === curStage);
      if (curIdx === -1) curIdx = 0;

      const tariff = getSanctionedRateForReport(r);
      const sla = getFixerSlaInfo(r);
      const notesVal = draft.notes !== undefined ? draft.notes : (r.fixer?.notes || '');
      const commentVal = draft.comment !== undefined ? draft.comment : '';
      const isSelfReported = r.userEmail && r.userEmail.toLowerCase() === fixerEmail;
      const isExpanded = expandedFixerLetters.has(r.id);
      const letterText = r.description || 'No formal complaint letter details provided.';
      const lat = Number(r.latitude ?? r.lat ?? 13.0827).toFixed(4);
      const lng = Number(r.longitude ?? r.lng ?? 80.2707).toFixed(4);
      const acks = Array.isArray(r.clearanceAcknowledgements) ? r.clearanceAcknowledgements : [];

      const stageButtonsHtml = FIXER_LIFECYCLE_STAGES.map((s, idx) => {
        if (idx < curIdx) {
          return `<button type="button" disabled class="fixer-stage-btn passed" title="Stage already completed (no going back)">✓ ${s.label}</button>`;
        }
        if (idx === curIdx) {
          return `<button type="button" disabled class="fixer-stage-btn current" title="Issue is currently in this cycle">● ${s.label} (Current)</button>`;
        }
        return `<button type="button" onclick="submitPortalFixerUpdate('${escapeFixerHtml(r.id)}', '${s.key}')" class="fixer-stage-btn upcoming" title="Advance issue forward to ${s.label}">${s.label} &rarr;</button>`;
      }).join('');

      return `
      <div class="analytics-subcard" style="display: grid; grid-template-columns: 120px 1fr; gap: 14px; align-items: start;">
        <div>
          <img src="${escapeFixerHtml(r.img || 'assets/pothole.jpg')}" alt="${escapeFixerHtml(r.title)}" style="width: 120px; height: 95px; object-fit: cover; border-radius: 10px; border: 1px solid rgba(255,255,255,0.12);">
          ${r.afterImg ? `<img src="${escapeFixerHtml(r.afterImg)}" alt="After Fix Proof" style="width: 120px; height: 70px; object-fit: cover; border-radius: 8px; margin-top: 6px; border: 1px solid rgba(16,185,129,0.5);">` : ''}
        </div>
        <div>
          <div style="display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
            <div>
              <span style="font-family: monospace; font-size: 0.78rem; color: #38bdf8; font-weight: 800;">${escapeFixerHtml(r.id)}</span>
              <strong style="color: #f8fafc; margin-left: 8px;">${escapeFixerHtml(r.title)}</strong>
              <span style="margin-left: 8px; font-size: 0.72rem; font-weight: 800; padding: 2px 8px; border-radius: 8px; background: rgba(249, 115, 22, 0.16); color: #fb923c;">${escapeFixerHtml(r.severity || 'HIGH')}</span>
            </div>
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              <span style="font-size: 0.72rem; font-weight: 800; padding: 3px 9px; border-radius: 12px; background: ${sla.bg}; color: ${sla.color};">${sla.label}</span>
              <span style="font-size: 0.75rem; font-weight: 700; color: #34d399;">
                Cycle ${curIdx + 1} of 5: ${escapeFixerHtml(FIXER_LIFECYCLE_STAGES[curIdx].label)}${curStage === 'RESOLVED' ? ' • ⏳ Awaiting Citizen Ack' : ` • 👍 ${r.upvotes || 0}`}
              </span>
            </div>
          </div>
          <div style="font-size: 0.8rem; color: #94a3b8; margin: 4px 0 8px;">
            📍 ${escapeFixerHtml(r.address)} • 🌐 GPS: ${lat}° N, ${lng}° E • Reported by: ${escapeFixerHtml(r.userEmail || 'citizen')}
          </div>

          <!-- Official Formal Complaint Letter Content -->
          <div style="margin-bottom: 10px; background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(56, 189, 248, 0.28); border-radius: 10px; padding: 10px 12px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
              <span style="font-size: 0.74rem; font-weight: 700; color: #38bdf8; text-transform: uppercase;">📄 Official Municipal Complaint Letter</span>
              <button type="button" onclick="toggleFixerLetter('${escapeFixerHtml(r.id)}')" style="background: rgba(56, 189, 248, 0.14); border: 1px solid rgba(56, 189, 248, 0.35); color: #38bdf8; padding: 3px 9px; border-radius: 8px; font-size: 0.72rem; font-weight: 700; cursor: pointer;">
                ${isExpanded ? '▲ Collapse Letter' : '▼ Expand Full Letter'}
              </button>
            </div>
            <pre style="font-family: 'Inter', monospace, sans-serif; font-size: 0.78rem; color: #e2e8f0; white-space: pre-wrap; line-height: 1.5; margin: 0; word-break: break-word; ${isExpanded ? '' : 'max-height: 135px; overflow-y: auto;'}">${escapeFixerHtml(letterText)}</pre>
          </div>

          ${acks.length > 0 ? `
            <div style="margin-bottom: 10px; font-size: 0.76rem; color: #cbd5e1; background: rgba(16,185,129,0.08); border: 1px solid rgba(16,185,129,0.28); border-radius: 8px; padding: 6px 10px;">
              <strong style="color: #34d399;">Community Acknowledgements (${acks.length}):</strong>
              ${acks.map(a => `${a.verdict === 'cleared' ? '✅' : '❌'} ${escapeFixerHtml(a.voterName || a.voterEmail)}: "${escapeFixerHtml(a.comment)}"`).join(' • ')}
            </div>
          ` : ''}

          ${isSelfReported ? `<div style="color:#fca5a5; font-size:0.78rem; font-weight:700;">⚠️ Conflict of interest: you reported this ticket and cannot act as its fixer.</div>` : `
          <div style="margin-bottom: 10px;">
            <label style="font-size: 0.72rem; color: #94a3b8; display: block; margin-bottom: 4px;">5-Stage Forward-Only Lifecycle (Tap next stage to advance — passed stages are locked)</label>
            <div class="fixer-stage-buttons">${stageButtonsHtml}</div>
          </div>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; align-items: end;">
            <div>
              <label style="font-size: 0.72rem; color: #94a3b8; display: block;">Gov Tariff (Locked by Rate Card)</label>
              <input type="text" readonly class="form-control" style="padding: 6px 10px; font-size: 0.8rem; opacity: 0.85; cursor: not-allowed;" value="₹${tariff.amount} (${escapeFixerHtml(tariff.basis)})" title="Server-enforced Municipal Rate Card; fixers cannot edit allowance amounts.">
            </div>
            <div>
              <label style="font-size: 0.72rem; color: #94a3b8; display: block;">After-Fix Proof Photo</label>
              <input type="file" id="fpAfterFile-${r.id}" accept="image/*" class="form-control" style="padding: 4px 8px; font-size: 0.76rem;">
            </div>
            <div>
              <label style="font-size: 0.72rem; color: #94a3b8; display: block;">Field Dispatch Notes</label>
              <input type="text" id="fpNotes-${r.id}" class="form-control" style="padding: 6px 10px; font-size: 0.8rem;" placeholder="Crew dispatched / repaired..." value="${escapeFixerHtml(notesVal)}">
            </div>
            <div>
              <button type="button" onclick="submitPortalFixerUpdate('${escapeFixerHtml(r.id)}', '${curStage}')" class="btn-auth" style="width: 100%; justify-content: center; padding: 7px 12px; font-size: 0.8rem;">
                📎 Save Proof / Notes
              </button>
            </div>
          </div>`}

          ${r.aiProofAudit && r.aiProofAudit.summary ? `
            <div style="margin-top: 8px; padding: 8px 10px; border-radius: 10px; background: rgba(16,185,129,0.08); border: 1px solid ${r.aiProofAudit.verified !== false ? 'rgba(16,185,129,0.35)' : 'rgba(245,158,11,0.45)'}; font-size: 0.76rem;">
              <strong style="color: ${r.aiProofAudit.verified !== false ? '#34d399' : '#fbbf24'};">🤖 AI Proof Audit (${Math.round((r.aiProofAudit.confidence || 0.8) * 100)}%):</strong>
              <span style="color: #cbd5e1;">${escapeFixerHtml(r.aiProofAudit.summary)}</span>
            </div>
          ` : ''}

          <!-- Two-Way Citizen <-> Officer Comments -->
          <div style="margin-top: 10px; padding: 10px; border-radius: 10px; background: rgba(15,23,42,0.55); border: 1px solid rgba(255,255,255,0.08);">
            <div style="font-size: 0.74rem; font-weight: 700; color: #38bdf8; margin-bottom: 6px;">💬 Citizen &amp; Officer Thread (${Array.isArray(r.comments) ? r.comments.length : 0})</div>
            ${Array.isArray(r.comments) && r.comments.length > 0 ? `
              <div style="display:flex; flex-direction:column; gap:5px; max-height:130px; overflow-y:auto; margin-bottom:8px;">
                ${r.comments.map(c => `
                  <div style="font-size:0.75rem; padding:5px 8px; border-radius:8px; background:rgba(30,41,59,0.65); border:1px solid ${c.role === 'fixer' ? 'rgba(251,191,36,0.3)' : 'rgba(56,189,248,0.25)'};">
                    <strong style="color:${c.role === 'fixer' ? '#fbbf24' : '#38bdf8'};">${c.role === 'fixer' ? '🛡️ ' : '👤 '}${escapeFixerHtml(c.authorName)}:</strong>
                    <span style="color:#e2e8f0;">${escapeFixerHtml(c.message)}</span>
                  </div>
                `).join('')}
              </div>
            ` : ''}
            <div style="display: flex; gap: 6px;">
              <input type="text" id="fpComment-${escapeFixerHtml(r.id)}" class="form-control" style="padding: 6px 10px; font-size: 0.78rem; flex: 1;" placeholder="Ask citizen for landmark details or post repair update..." value="${escapeFixerHtml(commentVal)}" onkeydown="if(event.key==='Enter'){event.preventDefault();submitFixerTicketComment('${escapeFixerHtml(r.id)}');}">
              <button type="button" onclick="submitFixerTicketComment('${escapeFixerHtml(r.id)}')" class="btn-auth" style="padding: 6px 12px; font-size: 0.78rem;">Send</button>
            </div>
          </div>
        </div>
      </div>
    `;
    }).join('');

    if (focusedState) {
      const target = document.getElementById(focusedState.id);
      if (target) {
        target.focus();
        if (typeof focusedState.start === 'number' && typeof target.setSelectionRange === 'function') {
          try { target.setSelectionRange(focusedState.start, focusedState.end); } catch {}
        }
      }
    }
  }

  renderFixerHistoryList(historyReports);
  renderFixerCreditLedger();
  renderFixerRateCardTable();
}

function renderFixerHistoryList(historyReports) {
  const histEl = document.getElementById('fixerHistoryList');
  const badge = document.getElementById('fixerHistoryCountBadge');
  if (badge) badge.innerText = historyReports.length;
  if (!histEl) return;

  if (historyReports.length === 0) {
    histEl.innerHTML = `<div style="font-size: 0.84rem; color: #94a3b8;">No archived tickets yet.</div>`;
    return;
  }

  histEl.innerHTML = historyReports.map(r => {
    const al = r.fixerAllowance || {};
    const isExpanded = expandedFixerLetters.has(r.id);
    const letterText = r.description || '';
    const acks = Array.isArray(r.clearanceAcknowledgements) ? r.clearanceAcknowledgements : [];
    return `
      <div class="analytics-subcard" style="display: grid; grid-template-columns: 120px 1fr; gap: 14px; align-items: start; border-color: rgba(52, 211, 153, 0.35);">
        <div>
          <img src="${escapeFixerHtml(r.img || 'assets/pothole.jpg')}" alt="${escapeFixerHtml(r.title)}" style="width: 120px; height: 95px; object-fit: cover; border-radius: 10px;">
          ${r.afterImg ? `<img src="${escapeFixerHtml(r.afterImg)}" alt="After Fix Proof" style="width: 120px; height: 70px; object-fit: cover; border-radius: 8px; margin-top: 6px; border: 1px solid rgba(16,185,129,0.5);">` : ''}
        </div>
        <div>
          <div style="display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
            <div>
              <span style="font-family: monospace; font-size: 0.78rem; color: #38bdf8; font-weight: 800;">${escapeFixerHtml(r.id)}</span>
              <strong style="color: #f8fafc; margin-left: 8px;">${escapeFixerHtml(r.title)}</strong>
            </div>
            <span style="font-size: 0.75rem; font-weight: 800; color: #34d399;">🔒 Cleared by Both Sides • Immutable History</span>
          </div>
          <div style="font-size: 0.8rem; color: #94a3b8; margin: 4px 0 8px;">
            📍 ${escapeFixerHtml(r.address)} • Credited: ₹${al.amount || 0} (${escapeFixerHtml(al.creditRef || al.status || 'CREDITED')})
          </div>
          <div style="margin-bottom: 8px; background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(56, 189, 248, 0.2); border-radius: 10px; padding: 8px 10px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
              <span style="font-size: 0.72rem; font-weight: 700; color: #38bdf8;">📄 Official Complaint Letter (Read-Only)</span>
              <button type="button" onclick="toggleFixerLetter('${escapeFixerHtml(r.id)}')" style="background: rgba(56, 189, 248, 0.14); border: 1px solid rgba(56, 189, 248, 0.35); color: #38bdf8; padding: 2px 8px; border-radius: 8px; font-size: 0.7rem; font-weight: 700; cursor: pointer;">
                ${isExpanded ? '▲ Collapse' : '▼ Expand'}
              </button>
            </div>
            <pre style="font-family: 'Inter', monospace, sans-serif; font-size: 0.76rem; color: #cbd5e1; white-space: pre-wrap; line-height: 1.45; margin: 0; ${isExpanded ? '' : 'max-height: 95px; overflow-y: auto;'}">${escapeFixerHtml(letterText)}</pre>
          </div>
          ${acks.length > 0 ? `<div style="font-size: 0.75rem; color: #34d399;">✅ Citizen Ack: ${acks.map(a => `${escapeFixerHtml(a.voterName)}: "${escapeFixerHtml(a.comment)}"`).join(' • ')}</div>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

function renderFixerCreditLedger() {
  const container = document.getElementById('fixerLedgerList');
  if (!container) return;

  const ledger = Array.isArray(fixerAccountState.allowanceLedger) ? fixerAccountState.allowanceLedger : [];
  if (ledger.length === 0) {
    container.innerHTML = `<div style="font-size: 0.84rem; color: #94a3b8;">No allowance credits yet. Mark an issue <strong>5. Resolved</strong> — once a citizen acknowledges clearance on the Community Feed, the sanctioned amount is credited here automatically.</div>`;
    return;
  }

  container.innerHTML = ledger.map(item => `
    <div class="analytics-subcard" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; border-color: ${item.reversed ? 'rgba(239,68,68,0.35)' : 'rgba(52,211,153,0.4)'}; ${item.reversed ? 'opacity: 0.65;' : ''}">
      <div>
        <span style="font-family: monospace; color: #38bdf8; font-weight: 800;">${escapeFixerHtml(item.reportId)}</span>
        <strong style="color: #f8fafc; margin-left: 8px;">${escapeFixerHtml(item.title || 'Civic Fix')}</strong>
        <div style="font-size: 0.76rem; color: #94a3b8; margin-top: 2px;">
          ${escapeFixerHtml(item.rateBasis || '')} • Ref: <code>${escapeFixerHtml(item.creditRef || '')}</code> • ${new Date(item.creditedAt).toLocaleString()}
        </div>
      </div>
      <span style="font-size: 0.85rem; font-weight: 800; color: ${item.reversed ? '#f87171' : '#34d399'};">
        ${item.reversed ? `↩ Reversed (Disputed) ₹${item.amount}` : `+ ₹${item.amount} Credited`}
      </span>
    </div>
  `).join('');
}

function toggleFixerLetter(reportId) {
  if (expandedFixerLetters.has(reportId)) expandedFixerLetters.delete(reportId);
  else expandedFixerLetters.add(reportId);
  renderFixerQueue();
}

async function submitPortalFixerUpdate(reportId, targetStage) {
  const auth = getStoredFixerAuth();
  if (!auth || !auth.fixerToken) {
    return renderFixerPortalView();
  }

  const status = (targetStage || 'ACTION_SEEN').toUpperCase();
  const fixerNotes = document.getElementById(`fpNotes-${reportId}`)?.value?.trim() || `Updated to ${status}`;
  const fileEl = document.getElementById(`fpAfterFile-${reportId}`);
  const afterImg = fileEl?.files?.[0] ? await compressFixerProof(fileEl.files[0]) : null;

  try {
    const res = await fetch(`/api/reports/${encodeURIComponent(reportId)}/status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${auth.fixerToken}`
      },
      body: JSON.stringify({
        status,
        fixerNotes,
        afterImg
      })
    });
    const data = await res.json();
    if (!res.ok || !data.report) {
      throw new Error(data.error || 'Failed to update ticket');
    }
    const amt = data.report.fixerAllowance?.amount || 0;
    const st = data.report.fixerAllowance?.status?.replace(/_/g, ' ') || 'recorded';
    showFixerNotice(`Ticket ${reportId} updated to ${status}. Sanctioned Gov Tariff ₹${amt} (${st}).`, false);
    await loadFixerReports();
    loadFixerProfile();
  } catch (err) {
    showFixerNotice(err.message, true);
  }
}

// ==========================================================================
// Officer Profile, Duty Status, Password & Ledger Export
// ==========================================================================

function applyFixerAvatarPreview(avatarUrl) {
  const img = document.getElementById('fpAvatarImg');
  const fallback = document.getElementById('fpAvatarFallback');
  const remBtn = document.getElementById('fpBtnRemoveAvatar');
  if (avatarUrl && img && fallback) {
    img.src = avatarUrl;
    img.style.display = 'block';
    fallback.style.display = 'none';
    if (remBtn) remBtn.style.display = 'inline-block';
  } else if (img && fallback) {
    img.src = '';
    img.style.display = 'none';
    fallback.style.display = 'flex';
    if (remBtn) remBtn.style.display = 'none';
  }
}

function updateFixerDutyBadges(dutyStatus) {
  const map = {
    ON_DUTY: { nav: '● On Duty', pill: '🟢 ON DUTY', color: '#34d399', dot: '#10b981' },
    ON_FIELD: { nav: '● In Field', pill: '🟡 IN FIELD', color: '#fbbf24', dot: '#f59e0b' },
    OFF_DUTY: { nav: '● Off Duty', pill: '⚫ OFF DUTY', color: '#94a3b8', dot: '#64748b' }
  };
  const cfg = map[dutyStatus] || map.ON_DUTY;
  const navPill = document.getElementById('fpDutyNavPill');
  const heroPill = document.getElementById('fpHeroDutyPill');
  const dot = document.getElementById('fpHeroDutyDot');
  if (navPill) {
    navPill.innerText = cfg.nav;
    navPill.style.color = cfg.color;
  }
  if (heroPill) {
    heroPill.innerText = cfg.pill;
    heroPill.style.color = cfg.color;
  }
  if (dot) dot.style.background = cfg.dot;
}

async function loadFixerProfile() {
  const auth = getStoredFixerAuth();
  if (!auth || !auth.fixerToken) return;
  try {
    const res = await fetch('/api/auth/fixer-profile', {
      headers: { 'Authorization': `Bearer ${auth.fixerToken}` }
    });
    if (!res.ok) return;
    const data = await res.json();
    const p = data.profile || {};
    const s = data.stats || {};

    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val; };

    setTxt('fpHeroName', p.officerName || 'Municipal Field Officer');
    setTxt('fpHeroEmail', p.email || '');
    setTxt('fpHeroBadgePill', `🪪 ${p.badgeId || 'GCC-FIX-101'}`);
    setTxt('fpHeroRankPill', `⭐ ${s.rank || 'Field Officer'}`);
    if (p.createdAt) {
      const dt = new Date(p.createdAt);
      setTxt('fpHeroSincePill', `📅 Joined ${dt.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}`);
    }
    updateFixerDutyBadges(p.onDutyStatus || 'ON_DUTY');
    applyFixerAvatarPreview(p.avatar || '');

    const pts = Number(s.rankScore) || 0;
    const nextPts = Number(s.nextRankScore) || 40;
    setTxt('fpRankPointsText', pts >= 250 ? `${pts} pts (Top Municipal Rank)` : `${pts} / ${nextPts} pts to next rank`);
    const bar = document.getElementById('fpRankPointsBar');
    if (bar) bar.style.width = `${Math.max(10, Math.min(100, Math.round((pts / nextPts) * 100)))}%`;

    setTxt('fpStatHandled', s.ticketsHandled ?? 0);
    setTxt('fpStatCleared', s.clearedAndCredited ?? 0);
    setTxt('fpStatActive', s.activeAssigned ?? 0);
    setTxt('fpStatEarned', `₹${Number(s.totalEarned || 0).toLocaleString('en-IN')}`);

    setVal('fpProfileName', p.officerName);
    setVal('fpProfileBadge', p.badgeId);
    setVal('fpProfileEmail', p.email);
    setVal('fpProfileDutyStatus', p.onDutyStatus || 'ON_DUTY');
    setVal('fpProfilePhone', p.phone);
    setVal('fpProfileZone', p.serviceZone);
    setVal('fpProfileSpec', p.specialization);
    setVal('fpProfileBio', p.bio);

    const n = p.notifications || {};
    const nNew = document.getElementById('fpPrefNewAlerts');
    const nCred = document.getElementById('fpPrefCreditAlerts');
    if (nNew) nNew.checked = n.newTicketAlerts !== false;
    if (nCred) nCred.checked = n.creditAlerts !== false;
  } catch {}
}

async function saveFixerProfile(silent = false, extraPayload = {}) {
  const auth = getStoredFixerAuth();
  if (!auth || !auth.fixerToken) return;
  const payload = {
    officerName: document.getElementById('fpProfileName')?.value?.trim() || auth.fixer?.officerName,
    onDutyStatus: document.getElementById('fpProfileDutyStatus')?.value || 'ON_DUTY',
    phone: document.getElementById('fpProfilePhone')?.value?.trim() || '',
    serviceZone: document.getElementById('fpProfileZone')?.value?.trim() || '',
    specialization: document.getElementById('fpProfileSpec')?.value?.trim() || '',
    bio: document.getElementById('fpProfileBio')?.value?.trim() || '',
    notifications: {
      newTicketAlerts: document.getElementById('fpPrefNewAlerts')?.checked !== false,
      creditAlerts: document.getElementById('fpPrefCreditAlerts')?.checked !== false
    },
    ...extraPayload
  };

  try {
    const res = await fetch('/api/auth/fixer-profile', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${auth.fixerToken}`
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save officer profile');

    if (data.fixerToken && data.fixer) {
      localStorage.setItem(FIXER_STORAGE_KEY, JSON.stringify({
        verified: true,
        fixerToken: data.fixerToken,
        fixer: data.fixer
      }));
      const badge = document.getElementById('fixerHeaderBadge');
      if (badge) badge.innerText = `🛡️ ${data.fixer.officerName} (${data.fixer.badgeId})`;
    }
    updateFixerDutyBadges(payload.onDutyStatus);
    if (!silent) {
      showFixerNotice('Officer profile & duty status saved successfully.', false);
    }
    loadFixerProfile();
  } catch (err) {
    if (!silent) showFixerNotice(err.message, true);
  }
}

function handleFixerAvatarSelect(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  compressFixerProof(file, 320).then(async (dataUrl) => {
    if (!dataUrl) return;
    applyFixerAvatarPreview(dataUrl);
    await saveFixerProfile(true, { avatar: dataUrl });
    showFixerNotice('Officer photo updated.', false);
  });
}

async function removeFixerAvatar() {
  applyFixerAvatarPreview('');
  await saveFixerProfile(true, { avatar: '' });
  showFixerNotice('Officer photo removed.', false);
}

function autoDetectFixerZone() {
  if (!navigator.geolocation) {
    return showFixerNotice('Browser geolocation is not supported.', true);
  }
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`);
        const data = await res.json();
        const a = data?.address || {};
        const zone = [a.suburb || a.neighbourhood || a.town || a.city_district, a.city || a.state_district].filter(Boolean).join(', ');
        const el = document.getElementById('fpProfileZone');
        if (el) el.value = zone || `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`;
        await saveFixerProfile(true);
        showFixerNotice(`Patrol zone set to ${el?.value || 'GPS area'}.`, false);
      } catch {}
    },
    () => showFixerNotice('Unable to detect GPS zone. Enter patrol ward manually.', true)
  );
}

async function changeFixerPassword() {
  const auth = getStoredFixerAuth();
  if (!auth || !auth.fixerToken) return;
  const currentPassword = document.getElementById('fpSecCurPass')?.value || '';
  const newPassword = document.getElementById('fpSecNewPass')?.value || '';
  const confirmPassword = document.getElementById('fpSecConfirmPass')?.value || '';

  if (newPassword.length < 6) {
    return showFixerNotice('New officer password must be at least 6 characters.', true);
  }
  if (newPassword !== confirmPassword) {
    return showFixerNotice('New password and confirmation do not match.', true);
  }
  try {
    const res = await fetch('/api/auth/fixer-change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${auth.fixerToken}`
      },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not update password');
    ['fpSecCurPass', 'fpSecNewPass', 'fpSecConfirmPass'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    showFixerNotice('Officer password updated securely.', false);
  } catch (err) {
    showFixerNotice(err.message, true);
  }
}

function exportFixerLedgerCsv() {
  const ledger = Array.isArray(fixerAccountState.allowanceLedger) ? fixerAccountState.allowanceLedger : [];
  if (ledger.length === 0) {
    return showFixerNotice('No credit ledger entries to export yet.', true);
  }
  const rows = [['Report ID', 'Title', 'Amount (INR)', 'Rate Basis', 'Credit Ref', 'Credited At', 'Status']];
  ledger.forEach(item => {
    rows.push([
      item.reportId || '',
      String(item.title || '').replace(/"/g, '""'),
      item.amount || 0,
      String(item.rateBasis || '').replace(/"/g, '""'),
      item.creditRef || '',
      item.creditedAt || '',
      item.reversed ? 'Reversed' : 'Credited'
    ]);
  });
  const csv = rows.map(r => r.map(c => `"${c}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `civiclens_fixer_ledger_${Date.now()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showFixerNotice(`Exported ${ledger.length} credit ledger entries to CSV.`, false);
}

async function submitFixerTicketComment(reportId) {
  const auth = getStoredFixerAuth();
  if (!auth || !auth.fixerToken) return;
  const input = document.getElementById(`fpComment-${reportId}`);
  const message = input?.value?.trim();
  if (!message) return;

  try {
    const res = await fetch(`/api/reports/${encodeURIComponent(reportId)}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${auth.fixerToken}`
      },
      body: JSON.stringify({ message })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not send comment');
    if (input) input.value = '';
    await loadFixerReports(true);
  } catch (err) {
    showFixerNotice(err.message, true);
  }
}

async function loadFixerLeaderboard() {
  const listEl = document.getElementById('fixerLeaderboardList');
  if (!listEl) return;
  const auth = getStoredFixerAuth();
  const myEmail = (auth?.fixer?.email || '').toLowerCase();
  try {
    const res = await fetch('/api/fixer/leaderboard');
    if (!res.ok) return;
    const data = await res.json();
    const officers = Array.isArray(data.officers) ? data.officers : [];
    if (officers.length === 0) {
      listEl.innerHTML = `<div style="color:#94a3b8; font-size:0.85rem;">No municipal officers registered yet.</div>`;
      return;
    }
    listEl.innerHTML = officers.map(o => {
      const isMe = myEmail && o.email === myEmail;
      const medal = o.place === 1 ? '🥇' : (o.place === 2 ? '🥈' : (o.place === 3 ? '🥉' : `#${o.place}`));
      return `
        <div class="ranking-row ${isMe ? 'is-me' : ''}">
          <div style="display:flex; align-items:center; gap:12px; min-width:0; flex:1;">
            <div style="min-width:34px; text-align:center; font-weight:800; color:${o.place <= 3 ? '#fbbf24' : '#94a3b8'};">${medal}</div>
            <div class="ranking-avatar" style="width:42px; height:42px; font-size:14px;">${escapeFixerHtml((o.officerName || 'O').slice(0, 2).toUpperCase())}</div>
            <div style="min-width:0;">
              <div style="font-weight:700; color:#f8fafc; font-size:0.92rem; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <span>${escapeFixerHtml(o.officerName)}</span>
                <span style="font-size:0.74rem; color:#fbbf24;">(${escapeFixerHtml(o.badgeId)})</span>
                ${isMe ? '<span style="background:rgba(56,189,248,0.2); color:#38bdf8; font-size:0.7rem; padding:2px 7px; border-radius:10px;">YOU</span>' : ''}
              </div>
              <div style="font-size:0.76rem; color:#94a3b8; margin-top:2px;">
                ⭐ ${escapeFixerHtml(o.rank)} • 📍 ${escapeFixerHtml(o.serviceZone)} • ${o.clearedCount} cleared • ${o.ticketsHandled} handled
              </div>
            </div>
          </div>
          <div style="text-align:right; flex-shrink:0;">
            <div style="font-weight:800; color:#34d399; font-size:0.95rem;">₹${Number(o.totalEarned || 0).toLocaleString('en-IN')}</div>
            <div style="font-size:0.72rem; color:#38bdf8;">${o.score} pts</div>
          </div>
        </div>
      `;
    }).join('');
  } catch {}
}

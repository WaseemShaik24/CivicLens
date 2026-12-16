export const COLORS = {
  bg: '#0F172A',
  card: '#1E293B',
  cardAlt: '#0B1220',
  border: '#334155',
  primary: '#2563EB',
  secondary: '#0D9488',
  accent: '#38BDF8',
  warning: '#F59E0B',
  danger: '#EF4444',
  success: '#10B981',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
};

export const CATEGORIES = [
  'All',
  'Open Manholes',
  'Potholes',
  'Waste & Trash',
  'Streetlights',
  'Water Leaks',
];

export const LIFECYCLE_STAGES = [
  'FILED',
  'VERIFICATION_NEEDED',
  'ACTIVE',
  'ACTION_SEEN',
  'RESOLVED',
];

export function getSeverityColor(sev = '') {
  const s = String(sev).toUpperCase();
  if (s.includes('CRITICAL')) return '#EF4444';
  if (s.includes('HIGH')) return '#F59E0B';
  if (s.includes('LOW')) return '#10B981';
  return '#38BDF8';
}

export function isTicketArchived(report) {
  return Boolean(report && (report.communityCleared === true || report.lockedInHistory === true));
}

export function isTicketLockedForWithdraw(report) {
  if (!report) return false;
  if (isTicketArchived(report)) return true;
  const st = String(report.status || 'FILED').toUpperCase();
  return st === 'ACTIVE' || st === 'ACTION_SEEN' || st === 'RESOLVED';
}

export function getCivicTier(points = 0) {
  const pts = Number(points) || 0;
  if (pts >= 1000) return { name: 'Civic Champion', icon: '👑', min: 1000, next: null };
  if (pts >= 550) return { name: 'Metro Sentinel', icon: '🛡️', min: 550, next: 1000 };
  if (pts >= 300) return { name: 'City Auditor', icon: '⚖️', min: 300, next: 550 };
  if (pts >= 150) return { name: 'Civic Scout', icon: '🧭', min: 150, next: 300 };
  if (pts >= 50) return { name: 'Neighborhood Guardian', icon: '🏅', min: 50, next: 150 };
  return { name: 'Civic Starter', icon: '🌱', min: 0, next: 50 };
}

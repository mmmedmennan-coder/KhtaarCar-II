// ── Date helpers ─────────────────────────────────────────────────────────────
export const daysBetween = (start, end) =>
  Math.max(1, Math.ceil((new Date(end) - new Date(start)) / 86400000));

export const formatDate = (dateStr, locale = 'fr-MA') =>
  new Date(dateStr).toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' });

export const todayISO = () => new Date().toISOString().split('T')[0];

// ── Price helpers ─────────────────────────────────────────────────────────────
export const calcTotal = ({ pricePerDay, days, delivery = false, deliveryFee = 150, weekendSurcharge = 0 }) => {
  const base    = pricePerDay * days;
  const weekend = base * (weekendSurcharge / 100);
  const del     = delivery ? deliveryFee : 0;
  return { base, weekend, delivery: del, total: base + weekend + del };
};

export const formatMAD = (amount) =>
  new Intl.NumberFormat('fr-MA', { style: 'decimal', minimumFractionDigits: 0 }).format(amount) + ' MAD';

// ── String helpers ────────────────────────────────────────────────────────────
export const initials = (name = '') =>
  name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase();

export const slugify = (str) =>
  str.toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]/g, '');

// ── Validation ────────────────────────────────────────────────────────────────
export const isValidPhone = (p) => /^(\+212|0)[5-7]\d{8}$/.test(p.replace(/\s/g, ''));
export const isValidEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
export const isValidRC    = (r) => /^RC-[A-Z]{2}-\d{4,8}$/.test(r);

// ── File helpers ──────────────────────────────────────────────────────────────
export const fileSizeMB = (file) => (file.size / 1024 / 1024).toFixed(2);
export const isAllowedFile = (file, types = ['image/jpeg','image/png','application/pdf']) =>
  types.includes(file.type);

// ── Status helpers ────────────────────────────────────────────────────────────
export const bookingStatusColor = (status) => ({
  pending:   'warning',
  confirmed: 'success',
  active:    'info',
  completed: 'gray',
  cancelled: 'danger',
  flagged:   'danger',
}[status] || 'gray');

export const agencyStatusColor = (status) => ({
  verified:  'success',
  pending:   'warning',
  suspended: 'danger',
}[status] || 'gray');

// ── Local storage helpers ─────────────────────────────────────────────────────
export const ls = {
  get: (key, fallback = null) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  },
  set: (key, val) => { try { localStorage.setItem(key, JSON.stringify(val)); } catch {} },
  del: (key)      => { try { localStorage.removeItem(key); } catch {} },
};

// KhtaarCar REST API Client — https://api.khtaarcar.ma/v1
const BASE = typeof import !== 'undefined' ? 'https://api.khtaarcar.ma/v1' : 'https://api.khtaarcar.ma/v1';
const req = async (m, p, b, t) => {
  const h = { 'Content-Type': 'application/json' };
  if (t) h['Authorization'] = `Bearer ${t}`;
  const r = await fetch(BASE + p, { method: m, headers: h, ...(b ? { body: JSON.stringify(b) } : {}) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `HTTP ${r.status}`);
  return r.json();
};
const qs = (p) => p ? '?' + new URLSearchParams(p) : '';

export const auth = {
  register: (d) => req('POST', '/auth/register', d),
  login: (email, password) => req('POST', '/auth/login', { email, password }),
  logout: (t) => req('POST', '/auth/logout', null, t),
  refresh: (rt) => req('POST', '/auth/refresh', { refresh_token: rt }),
  forgotPassword: (email) => req('POST', '/auth/forgot-password', { email }),
};
export const cars = {
  list: (p) => req('GET', '/cars' + qs(p)),
  get: (id) => req('GET', `/cars/${id}`),
  create: (d, t) => req('POST', '/cars', d, t),
  update: (id, d, t) => req('PUT', `/cars/${id}`, d, t),
  remove: (id, t) => req('DELETE', `/cars/${id}`, null, t),
  availability: (id, month) => req('GET', `/cars/${id}/availability?month=${month}`),
  updateAvailability: (id, dates, status, t) => req('PATCH', `/cars/${id}/availability`, { dates, status }, t),
};
export const bookings = {
  create: (d, t) => req('POST', '/bookings', d, t),
  list: (p, t) => req('GET', '/bookings' + qs(p), null, t),
  get: (id, t) => req('GET', `/bookings/${id}`, null, t),
  confirm: (id, t) => req('PATCH', `/bookings/${id}/confirm`, null, t),
  cancel: (id, reason, t) => req('PATCH', `/bookings/${id}/cancel`, { reason }, t),
};
export const negotiations = {
  create: (d, t) => req('POST', '/negotiations', d, t),
  get: (id, t) => req('GET', `/negotiations/${id}`, null, t),
  counter: (id, price, message, t) => req('POST', `/negotiations/${id}/counter`, { counter_price: price, message }, t),
  accept: (id, t) => req('PATCH', `/negotiations/${id}/accept`, null, t),
  decline: (id, t) => req('PATCH', `/negotiations/${id}/decline`, null, t),
};
export const agencies = {
  list: (p) => req('GET', '/agencies' + qs(p)),
  get: (id) => req('GET', `/agencies/${id}`),
  register: (d, t) => req('POST', '/agencies', d, t),
  update: (id, d, t) => req('PUT', `/agencies/${id}`, d, t),
  verify: (id, t) => req('PATCH', `/agencies/${id}/verify`, null, t),
  suspend: (id, reason, t) => req('PATCH', `/agencies/${id}/suspend`, { reason }, t),
};
export const users = {
  me: (t) => req('GET', '/users/me', null, t),
  update: (d, t) => req('PUT', '/users/me', d, t),
  uploadDoc: (formData, t) => fetch(BASE + '/users/me/documents', { method: 'POST', headers: { Authorization: `Bearer ${t}` }, body: formData }).then(r => r.json()),
  myBookings: (p, t) => req('GET', '/users/me/bookings' + qs(p), null, t),
};
export const payments = {
  createIntent: (booking_id, method, t) => req('POST', '/payments/intent', { booking_id, method }, t),
  confirm: (intent_id, t) => req('POST', '/payments/confirm', { payment_intent_id: intent_id }, t),
  refund: (booking_id, reason, t) => req('POST', '/payments/refund', { booking_id, reason }, t),
  payouts: (p, t) => req('GET', '/payments/payouts' + qs(p), null, t),
};
export const messaging = {
  conversations: (t) => req('GET', '/messages/conversations', null, t),
  messages: (conv_id, page, t) => req('GET', `/messages/${conv_id}/messages?page=${page || 1}`, null, t),
  send: (conv_id, text, t) => req('POST', `/messages/${conv_id}/messages`, { text }, t),
  markRead: (conv_id, t) => req('PATCH', `/messages/${conv_id}/read`, null, t),
};
export const reviews = {
  list: (target_id, type) => req('GET', `/reviews?target_id=${target_id}&target_type=${type}`),
  create: (d, t) => req('POST', '/reviews', d, t),
  reply: (id, reply, t) => req('POST', `/reviews/${id}/reply`, { reply }, t),
  report: (id, reason, t) => req('POST', `/reviews/${id}/report`, { reason }, t),
};
export const notifications = {
  list: (p, t) => req('GET', '/notifications' + qs(p), null, t),
  markRead: (id, t) => req('PATCH', `/notifications/${id}/read`, null, t),
  markAllRead: (t) => req('PATCH', '/notifications/read-all', null, t),
};
export const adminApi = {
  stats: (t) => req('GET', '/admin/stats', null, t),
  agencies: (p, t) => req('GET', '/admin/agencies' + qs(p), null, t),
  users: (p, t) => req('GET', '/admin/users' + qs(p), null, t),
  flags: (t) => req('GET', '/admin/flags', null, t),
  resolveFlag: (id, t) => req('PATCH', `/admin/flags/${id}/resolve`, null, t),
};

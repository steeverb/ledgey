// Small shared helpers. No DOM access here, so these run in Node tests too.

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const moneyFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const moneyFmt0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

// money(1234.5) -> "$1,234.50"; money(-3) -> "-$3.00"
export function money(n, { whole = false, sign = false } = {}) {
  const v = Number(n) || 0;
  const s = (whole ? moneyFmt0 : moneyFmt).format(Math.abs(v));
  if (v < 0) return '-' + s;
  if (sign && v > 0) return '+' + s;
  return s;
}

// Rounds to cents, which avoids floating point drift in sums.
export function cents(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function sum(list, fn = (x) => x) {
  let total = 0;
  for (const item of list) total += Math.round(fn(item) * 100);
  return total / 100;
}

export function uid(prefix = '') {
  const rand = Math.random().toString(36).slice(2, 8);
  return prefix + Date.now().toString(36) + rand;
}

// ---------- dates ----------
// Dates are stored as "YYYY-MM-DD" strings and months as "YYYY-MM".

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

export function pad(n) {
  return String(n).padStart(2, '0');
}

export function isoDate(y, m, d) {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function todayISO(now = new Date()) {
  return isoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function monthOf(iso) {
  return String(iso).slice(0, 7);
}

export function addMonths(monthKey, n) {
  const [y, m] = monthKey.split('-').map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
}

export function monthName(monthKey) {
  return MONTHS[Number(monthKey.slice(5, 7)) - 1];
}

export function monthLabel(monthKey, { short = false } = {}) {
  const name = monthName(monthKey);
  return `${short ? name.slice(0, 3) : name} ${monthKey.slice(0, 4)}`;
}

export function daysInMonth(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function dateLabel(iso) {
  if (!iso) return '';
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return `${MONTHS[m - 1].slice(0, 3)} ${d}`;
}

export function dateLabelLong(iso) {
  if (!iso) return '';
  return `${dateLabel(iso)}, ${iso.slice(0, 4)}`;
}

export function monthRange(monthKey) {
  return [`${monthKey}-01`, `${monthKey}-${pad(daysInMonth(monthKey))}`];
}

export function monthIndex(name) {
  const n = String(name).toLowerCase().slice(0, 3);
  return MONTHS.findIndex((m) => m.toLowerCase().startsWith(n));
}

export function plural(n, one, many = one + 's') {
  return `${n} ${n === 1 ? one : many}`;
}

// SHA-256 hex of an ArrayBuffer or string, using Web Crypto (browser and Node 20+).
export async function sha256(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

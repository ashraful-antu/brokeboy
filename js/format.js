// Money is stored as integer paisa (1 taka = 100 paisa) to avoid rounding errors.
import { state } from './store.js';

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

export function toBnDigits(str) {
  return String(str).replace(/[0-9]/g, (d) => BN_DIGITS[d]);
}
export function fromBnDigits(str) {
  return String(str).replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

function digits(str) {
  return state.data?.settings?.digits === 'bn' ? toBnDigits(str) : str;
}

// Group a whole number in lakh style (1,52,480) or international style (152,480).
function group(intStr) {
  const style = state.data?.settings?.numberStyle || 'lakh';
  if (style === 'intl') return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (intStr.length <= 3) return intStr;
  const last3 = intStr.slice(-3);
  const rest = intStr.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return rest + ',' + last3;
}

// Plain number text, e.g. "1,52,480" or "1,52,480.50"
export function num(paisa, { decimals = 'auto' } = {}) {
  const neg = paisa < 0;
  const abs = Math.abs(Math.round(paisa));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  let out = group(String(whole));
  if (decimals === 'always' || (decimals === 'auto' && frac !== 0)) {
    out += '.' + String(frac).padStart(2, '0');
  }
  return digits((neg ? '−' : '') + out);
}

// HTML for an amount with a smaller ৳ sign. Safe: only digits and fixed markup.
export function money(paisa, { sign = false, cls = '' } = {}) {
  const neg = paisa < 0;
  const n = num(Math.abs(paisa));
  const pre = sign ? (neg ? '−' : '+') : (neg ? '−' : '');
  return `<span class="money ${cls}">${pre}<span class="tk">৳</span>${n}</span>`;
}

// Parse what a person typed ("1,52,480", "১৫০", "150.5") into paisa. Returns NaN if invalid.
export function parseMoney(text) {
  if (text == null) return NaN;
  const clean = fromBnDigits(String(text)).replace(/[,\s৳]/g, '').replace('tk', '');
  if (clean === '' || !/^-?\d*(\.\d{0,2})?$/.test(clean)) return NaN;
  const val = Number(clean);
  if (!isFinite(val)) return NaN;
  return Math.round(val * 100);
}

export function todayISO() {
  const d = new Date();
  return localISO(d);
}
export function localISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function shortDate(iso) {
  const d = parseISO(iso);
  const t = parseISO(todayISO());
  const diff = Math.round((t - d) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  const s = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return digits(d.getFullYear() === t.getFullYear() ? s : `${s} ${d.getFullYear()}`);
}
export function longDate(iso) {
  const d = parseISO(iso);
  return digits(`${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`);
}
export function monthLabel(y, m) {
  return digits(`${MONTHS[m]} ${y}`);
}
export { MONTHS, DAYS, digits };

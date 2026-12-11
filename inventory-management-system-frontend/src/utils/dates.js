/**
 * Company-wide date display. The pattern and time zone come from Settings
 * (preferences.dateFormat / preferences.timezone); CompanyPrefsProvider calls
 * configureDates() once they load.
 *
 * Patterns: 'DD MMM YYYY' (11 Dec 2026), 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'.
 * The time zone is used for "today" (greetings, the top-bar date, default form dates).
 * Stored timestamps are already in the company's local time, so they are shown as-is.
 */
export const DATE_FORMATS = ['DD MMM YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'];

let pattern = 'DD MMM YYYY';
let timeZone = 'Asia/Kolkata';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');

const validZone = (tz) => {
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
};

export const configureDates = ({ dateFormat, timezone } = {}) => {
  pattern = DATE_FORMATS.includes(dateFormat) ? dateFormat : 'DD MMM YYYY';
  timeZone = timezone && validZone(timezone) ? timezone : 'Asia/Kolkata';
};

export const dateFormat = () => pattern;
export const companyTimeZone = () => timeZone;

/** Accepts Date, ISO strings and date-only 'YYYY-MM-DD' (read as a local date, not UTC midnight). */
const toDate = (v) => {
  if (v == null || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (Array.isArray(v)) return new Date(v[0], (v[1] || 1) - 1, v[2] || 1, v[3] || 0, v[4] || 0);
  const s = String(v);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00`) : new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
};

const datePart = (d, { year = true } = {}) => {
  const dd = pad(d.getDate());
  const mm = pad(d.getMonth() + 1);
  const yyyy = d.getFullYear();
  switch (pattern) {
    case 'DD/MM/YYYY': return year ? `${dd}/${mm}/${yyyy}` : `${dd}/${mm}`;
    case 'MM/DD/YYYY': return year ? `${mm}/${dd}/${yyyy}` : `${mm}/${dd}`;
    case 'YYYY-MM-DD': return year ? `${yyyy}-${mm}-${dd}` : `${mm}-${dd}`;
    default: return year ? `${dd} ${MONTHS[d.getMonth()]} ${yyyy}` : `${dd} ${MONTHS[d.getMonth()]}`;
  }
};

const timePart = (d) => {
  if (pattern === 'MM/DD/YYYY') {
    const h = d.getHours() % 12 || 12;
    return `${h}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
  }
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** 11 Dec 2026 (or the company's pattern); '—' when empty. */
export const formatDate = (v, empty = '—') => {
  const d = toDate(v);
  return d ? datePart(d) : empty;
};

/** 11 Dec 2026, 14:05 */
export const formatDateTime = (v, empty = '—') => {
  const d = toDate(v);
  return d ? `${datePart(d)}, ${timePart(d)}` : empty;
};

/** 11 Dec, 14:05 — for recent activity where the year is obvious. */
export const formatShortDateTime = (v, empty = '') => {
  const d = toDate(v);
  return d ? `${datePart(d, { year: false })}, ${timePart(d)}` : empty;
};

/** 11 Dec — chart axes. */
export const formatShortDate = (v, empty = '') => {
  const d = toDate(v);
  return d ? datePart(d, { year: false }) : empty;
};

/** "Now" in the company's time zone, as a Date whose fields read as that zone's wall clock. */
export const companyNow = () => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  }).formatToParts(new Date()).map((p) => [p.type, p.value]));
  return new Date(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
};

/** Today's date in the company's time zone as 'YYYY-MM-DD' (for date inputs). */
export const companyToday = () => {
  const d = companyNow();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

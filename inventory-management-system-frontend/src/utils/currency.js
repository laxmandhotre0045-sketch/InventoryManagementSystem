/**
 * Single source of truth for money formatting.
 *
 * Each company picks its currency in Settings (inventory.currency / currencySymbol).
 * CompanyPrefsProvider calls configureCurrency() once the settings load, and every
 * page formats through the helpers below, so switching currency is one setting.
 *
 * Grouping follows the currency's home locale: INR reads 12,34,567.50 (lakh / crore),
 * USD reads 1,234,567.50, EUR reads 1.234.567,50 and so on.
 */
const LOCALES = { INR: 'en-IN', USD: 'en-US', EUR: 'de-DE', GBP: 'en-GB', AED: 'en-AE', SGD: 'en-SG', AUD: 'en-AU', CAD: 'en-CA', JPY: 'ja-JP' };
const SYMBOLS = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'AED', SGD: 'S$', AUD: 'A$', CAD: 'C$', JPY: '¥' };

export const CURRENCIES = Object.keys(LOCALES);

let code = 'INR';
let symbol = '₹';
let locale = 'en-IN';
let formatter;
let amountFormatter;

const build = () => {
  const decimals = code === 'JPY' ? 0 : 2;
  formatter = new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  amountFormatter = formatter;
};
build();

/** Switch the app's currency; called by CompanyPrefsProvider. Unknown codes fall back to INR. */
export const configureCurrency = ({ currency, currencySymbol } = {}) => {
  code = LOCALES[currency] ? currency : 'INR';
  locale = LOCALES[code];
  symbol = (currencySymbol && String(currencySymbol).trim()) || SYMBOLS[code];
  build();
};

export const currencyCode = () => code;
export const currencySymbol = () => symbol;
export const symbolFor = (c) => SYMBOLS[c] || c;

/** Full currency string, e.g. ₹12,34,567.50 or $1,234,567.50 */
export const formatCurrency = (value) => {
  const n = Number(value || 0);
  const body = formatter.format(Math.abs(n));
  return `${n < 0 ? '-' : ''}${symbol}${symbol.length > 1 ? ' ' : ''}${body}`;
};

/** Number only with the currency's grouping (no symbol), e.g. 12,34,567.50 */
export const formatAmount = (value) => amountFormatter.format(Number(value || 0));

/**
 * Short money for charts and tiles: ₹1.2L / ₹3.4Cr for rupees, $1.2k / $3.4M elsewhere.
 * `digits` controls decimals on the scaled value.
 */
export const formatCompact = (value, digits = 1) => {
  const v = Number(value || 0);
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  const s = symbol.length > 1 ? `${symbol} ` : symbol;
  if (code === 'INR') {
    if (a >= 1e7) return `${sign}${s}${(a / 1e7).toFixed(digits)}Cr`;
    if (a >= 1e5) return `${sign}${s}${(a / 1e5).toFixed(digits)}L`;
  } else {
    if (a >= 1e9) return `${sign}${s}${(a / 1e9).toFixed(digits)}B`;
    if (a >= 1e6) return `${sign}${s}${(a / 1e6).toFixed(digits)}M`;
  }
  if (a >= 1e3) return `${sign}${s}${(a / 1e3).toFixed(digits)}k`;
  return `${sign}${s}${Math.round(a)}`;
};

export default formatCurrency;

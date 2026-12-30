// Shared number / Persian digit formatting helpers (usable in Bun and browser).

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

export function toFaDigits(value) {
  return String(value ?? '').replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}

export function formatNumber(value, maxFraction = 0) {
  const n = Number(value) || 0;
  const rounded = maxFraction > 0 ? Number(n.toFixed(maxFraction)) : Math.round(n);
  return toFaDigits(rounded.toLocaleString('en-US', {
    maximumFractionDigits: maxFraction,
    minimumFractionDigits: 0,
  }));
}

export function formatToman(value) {
  return `${formatNumber(value)} تومان`;
}

export function formatPercent(value, maxFraction = 1) {
  const n = Number(value) || 0;
  const r = maxFraction > 0 ? Math.round(n * 10) / 10 : Math.round(n);
  const text = Number.isInteger(r) ? String(r) : r.toFixed(1);
  return `${toFaDigits(text).replace('.', '٫')}٪`;
}

export function formatDecimal(value, fraction = 1) {
  const r = Number(Number(value || 0).toFixed(fraction));
  const text = Number.isInteger(r) ? String(r) : r.toFixed(fraction);
  return toFaDigits(text).replace('.', '٫');
}

/** Parses a formatted amount string (Persian or Latin digits) to an integer. */
export function parseAmountInput(text) {
  const latin = String(text ?? '').replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)));
  const digits = latin.replace(/[^\d]/g, '');
  return digits ? Math.min(Number(digits), Number.MAX_SAFE_INTEGER) : 0;
}

/** Groups Latin digits with thousands separators while typing. */
export function groupDigits(text) {
  const parsed = parseAmountInput(text);
  return parsed ? parsed.toLocaleString('en-US') : '';
}

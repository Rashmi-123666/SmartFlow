export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parsePositiveIntId(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

export function cleanText(raw, maxLen = 200) {
  if (raw === null || raw === undefined) return '';
  return String(raw).trim().slice(0, maxLen);
}

export function isValidEmail(email) {
  return EMAIL_REGEX.test(String(email || '').trim());
}

export function validatePassword(password, { label = 'Password' } = {}) {
  if (typeof password !== 'string') {
    return `${label} must be a text value.`;
  }
  if (password.length < 8) {
    return `${label} must be at least 8 characters long.`;
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    return `${label} must be 72 bytes or fewer.`;
  }
  return null;
}

export function isValidTimezone(tz) {
  const candidate = String(tz || '').trim();
  if (!candidate || candidate.length > 80) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return true;
  } catch {
    return false;
  }
}

export function parseNonNegativeAmount(raw, { defaultValue = 0, fieldName = 'Value' } = {}) {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, value: defaultValue };
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    return { ok: false, error: `${fieldName} must be a valid non-negative number.` };
  }
  return { ok: true, value: Number(num.toFixed(2)) };
}

export function validateEnumValue(raw, validSet, { defaultValue, fieldName = 'Value', required = false } = {}) {
  if (raw === undefined || raw === null || raw === '') {
    if (required) {
      return { ok: false, error: `${fieldName} is required.` };
    }
    return { ok: true, value: defaultValue };
  }
  const str = String(raw).trim();
  if (!validSet.has(str)) {
    return {
      ok: false,
      error: `Invalid ${fieldName.toLowerCase()}. Allowed values: ${Array.from(validSet).join(', ')}.`,
    };
  }
  return { ok: true, value: str };
}

const CURRENCY_SYMBOLS = {
  USD: '$',
  INR: '₹',
  EUR: '€',
  GBP: '£',
};

export function formatMoneyWithCurrency(amount, currencyCode = 'USD') {
  const num = Number(amount) || 0;
  const symbol = CURRENCY_SYMBOLS[currencyCode] || '$';
  return `${symbol}${num.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

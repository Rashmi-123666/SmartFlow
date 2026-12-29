const CURRENCY_SYMBOLS = {
  USD: '$',
  INR: '₹',
  EUR: '€',
  GBP: '£',
};

export function getCurrencySymbol(code = 'USD') {
  return CURRENCY_SYMBOLS[code] || '$';
}

export function formatCurrency(amount, currencyCode = 'USD') {
  const num = Number(amount) || 0;
  const symbol = getCurrencySymbol(currencyCode);
  return `${symbol}${num.toLocaleString('en-US', {
    maximumFractionDigits: 0,
  })}`;
}

export function formatCompactCurrency(amount, currencyCode = 'USD') {
  const num = Number(amount) || 0;
  const symbol = getCurrencySymbol(currencyCode);
  if (num >= 1000) {
    const k = num / 1000;
    return `${symbol}${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return `${symbol}${num}`;
}

export function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SF';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatRelativeTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  return `${days}d ago`;
}

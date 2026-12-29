const FORMULA_PREFIX_REGEX = /^[\s]*[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) for string cells
 * and applies RFC 4180 CSV escaping. Finite numbers remain unprefixed so
 * negative currency/delta numbers stay numeric in spreadsheets.
 */
export function sanitizeCsvCell(value) {
  if (value === null || value === undefined) return '';
  let str;
  if (typeof value === 'number') {
    str = Number.isFinite(value) ? String(value) : '';
  } else if (typeof value === 'boolean') {
    str = value ? 'true' : 'false';
  } else {
    str = String(value);
    if (FORMULA_PREFIX_REGEX.test(str)) {
      str = `'${str}`;
    }
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv({ headers, rows }) {
  const headerLine = headers.map((h) => sanitizeCsvCell(h.label)).join(',');
  const dataLines = rows.map((row) =>
    headers
      .map((h) => {
        const val = typeof h.value === 'function' ? h.value(row) : row?.[h.key];
        return sanitizeCsvCell(val);
      })
      .join(',')
  );
  return [headerLine, ...dataLines].join('\r\n');
}

export function sanitizeCsvFilename(name, fallback = 'export.csv') {
  const cleaned = String(name || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!cleaned) return fallback;
  return cleaned.toLowerCase().endsWith('.csv') ? cleaned : `${cleaned}.csv`;
}

export function sendCsvResponse(res, { filename, headers, rows }) {
  const csv = buildCsv({ headers, rows });
  const safeName = sanitizeCsvFilename(filename);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(csv);
}

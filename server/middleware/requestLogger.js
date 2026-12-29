/**
 * Structured request logger that emits safe JSON lines containing only
 * timestamp, level, HTTP method, pathname (query string stripped), status, and duration.
 * Never reads or logs headers, cookies, query parameters, request bodies, passwords, or tokens.
 */
function extractSafePath(req) {
  const raw = String(req.originalUrl || req.url || '/');
  const qIndex = raw.indexOf('?');
  const hIndex = raw.indexOf('#');
  let cut = raw.length;
  if (qIndex !== -1 && qIndex < cut) cut = qIndex;
  if (hIndex !== -1 && hIndex < cut) cut = hIndex;
  const pathname = raw.slice(0, cut).trim() || '/';
  return pathname.slice(0, 200);
}

export function createRequestLogger({ write = (line) => console.log(line), apiOnly = true } = {}) {
  return function requestLogger(req, res, next) {
    const safePath = extractSafePath(req);
    if (apiOnly && !safePath.startsWith('/api')) {
      return next();
    }

    const startNs = process.hrtime.bigint();
    let logged = false;

    const emit = () => {
      if (logged) return;
      logged = true;
      const elapsedNs = process.hrtime.bigint() - startNs;
      const durationMs = Number((Number(elapsedNs) / 1e6).toFixed(2));
      const status = res.statusCode;
      const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';

      const entry = {
        ts: new Date().toISOString(),
        level,
        method: req.method,
        path: safePath,
        status,
        durationMs,
      };
      write(JSON.stringify(entry));
    };

    res.on('finish', emit);
    next();
  };
}

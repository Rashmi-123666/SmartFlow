/**
 * In-memory sliding-window rate limiter factory.
 * Suitable for single-instance deployments; note that limits reset on restart
 * and are not shared across multiple horizontal container instances.
 */
export function createRateLimiter({ windowMs, max, keyFn, message, name = 'default' }) {
  const buckets = new Map();

  function pruneStale(now) {
    if (buckets.size <= 500) return;
    for (const [k, list] of buckets.entries()) {
      const fresh = list.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) buckets.delete(k);
      else buckets.set(k, fresh);
    }
  }

  return function rateLimitMiddleware(req, res, next) {
    const now = Date.now();
    const rawKey = keyFn ? keyFn(req) : req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${name}:${String(rawKey || 'unknown')}`;

    const existing = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (existing.length >= max) {
      const oldest = existing[0];
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: message || `Too many requests. Please wait ${retryAfterSec} seconds and try again.`,
      });
    }

    existing.push(now);
    buckets.set(key, existing);
    pruneStale(now);
    return next();
  };
}

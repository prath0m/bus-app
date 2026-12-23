// Small in-memory fixed-window rate limiter for the login/signup endpoints,
// so a password can't be brute-forced at full speed. In-memory is enough for
// a single server process; put a shared store behind it if you ever run more.
const { sendError } = require('../utils/http');

const createRateLimiter = ({ windowMs, max, keyFn = (req) => req.ip }) => {
  const hits = new Map();

  // Drop expired windows now and then so the map can't grow forever
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }, windowMs);
  sweep.unref?.();

  const middleware = (req, res, next) => {
    const key = keyFn(req);
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return sendError(res, 429, 'Too many attempts. Please wait a few minutes and try again.');
    }
    next();
  };
  middleware.reset = () => hits.clear();
  return middleware;
};

module.exports = { createRateLimiter };

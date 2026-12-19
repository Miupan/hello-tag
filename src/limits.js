// Simple in-memory rate limits (the app runs as one server process).
// Two jobs: stop one person from flooding the bot, and cap Nebius spend.

const hits = new Map(); // key -> recent timestamps (ms)

// True if this call fits in `max` calls per `windowMs` for `key`, and records it.
export function allow(key, max, windowMs, now = Date.now()) {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  const ok = recent.length < max;
  if (ok) recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) sweep(now);
  return ok;
}

function sweep(now) {
  for (const [key, times] of hits) {
    if (!times.length || now - times.at(-1) > 3_600_000) hits.delete(key);
  }
}

// Messages one person (or one network address) may send per minute.
export const perMinute = () => Number(process.env.RATE_LIMIT_PER_MIN) || 10;

// Nebius calls for the whole app per hour. Past this, the bot keeps working
// with the rule-based fallback instead of spending more.
export const nebiusPerHour = () => Number(process.env.NEBIUS_HOURLY_LIMIT) || 300;

export function allowNebiusCall() {
  return allow('nebius', nebiusPerHour(), 3_600_000);
}

// Railway's proxy adds the caller's address as the last X-Forwarded-For entry;
// earlier entries can be written by the caller, so they are not trusted.
export function clientAddress(req) {
  const fwd = String(req.headers['x-forwarded-for'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return fwd.at(-1) || req.socket.remoteAddress || 'unknown';
}

export const SLOW_DOWN = "You're sending messages quickly. Please wait a minute and try again.";

// In-memory sliding-window rate limiter. Per process: good enough for a single
// instance; use a shared store (Redis) if the app is ever scaled horizontally.

const hits = new Map<string, number[]>()
let lastSweep = 0

export interface RateLimitResult {
  ok: boolean
  retryAfterSeconds: number
}

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): RateLimitResult {
  // Occasionally drop stale keys so the map cannot grow without bound
  if (now - lastSweep > 60_000) {
    lastSweep = now
    for (const [k, list] of hits) {
      if (list.length === 0 || now - list[list.length - 1] > 3_600_000) hits.delete(k)
    }
  }
  const fresh = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  if (fresh.length >= limit) {
    hits.set(key, fresh)
    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((fresh[0] + windowMs - now) / 1000)) }
  }
  fresh.push(now)
  hits.set(key, fresh)
  return { ok: true, retryAfterSeconds: 0 }
}

export function resetRateLimits() {
  hits.clear()
}

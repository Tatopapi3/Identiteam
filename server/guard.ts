// Rate limiting for the AI endpoints. They spend the owner's Anthropic and
// voice credits with no sign-in, so each IP gets a bounded number of calls.
import type { NextFunction, Request, Response } from "express";

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

/** Fixed-window limiter in module memory: a speed bump per warm instance, not a global quota. */
export function rateLimit(key: string, limit: number, windowMs: number, now: number = Date.now()): { ok: true } | { ok: false; retryAfterSec: number } {
  if (buckets.size > 5000) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }
  if (bucket.count >= limit) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  bucket.count += 1;
  return { ok: true };
}

export function limitPerIp(name: string, limit: number, windowMs = 10 * 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = rateLimit(`${name}:${req.ip ?? "unknown"}`, limit, windowMs);
    if (result.ok) return next();
    res.set("Retry-After", String(result.retryAfterSec));
    res.status(429).json({ error: "You're going a bit fast. Please wait a moment and try again." });
  };
}

/** A string no longer than `max`, or null. */
export function str(value: unknown, max: number): string | null {
  return typeof value === "string" && value.length <= max ? value : null;
}

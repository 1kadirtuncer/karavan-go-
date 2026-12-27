import { AppError } from "./errors";

/**
 * Bellekte tutulan istek sınırı. API tek sunucuda çalıştığı sürece yeterlidir;
 * birden fazla sunucuya çıkılırsa sayaçlar veritabanına taşınmalı.
 */
export function createLimiter(now: () => number = Date.now) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return function limit(key: string, max: number, windowSeconds: number): void {
    const t = now();
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (v.resetAt <= t) hits.delete(k);
    }
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= t) {
      entry = { count: 0, resetAt: t + windowSeconds * 1000 };
      hits.set(key, entry);
    }
    if (++entry.count > max) {
      const retryAfter = Math.ceil((entry.resetAt - t) / 1000);
      throw new AppError(
        429,
        "rate_limited",
        `Çok fazla deneme yapıldı. ${Math.ceil(retryAfter / 60)} dakika sonra yeniden deneyin.`,
        undefined,
        retryAfter,
      );
    }
  };
}

export type Limiter = ReturnType<typeof createLimiter>;

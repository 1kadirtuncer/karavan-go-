import { and, isNotNull, isNull, lt, or, schema as s } from "@karavan/db";
import type { Context } from "../context";

const DAY = 86_400_000;
/** Aydınlatma metninde yazan süreler; biri değişirse diğeri de değişmeli. */
export const RETENTION_DAYS = { visitorChat: 30, memberChat: 365 };

/** Süresi geçen oturum, doğrulama kodu ve asistan sohbetlerini siler. */
export async function purgeExpired(ctx: Context, now = new Date()) {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  await ctx.db.delete(s.sessions).where(lt(s.sessions.expiresAt, now));
  // SMS sınırı son bir saatin kayıtlarını sayar; kodlar bir gün sonra silinir.
  await ctx.db.delete(s.verificationTokens).where(lt(s.verificationTokens.expiresAt, ago(1)));
  // Mesajlar sohbetle birlikte silinir.
  await ctx.db.delete(s.aiThreads).where(
    or(
      and(isNull(s.aiThreads.userId), lt(s.aiThreads.updatedAt, ago(RETENTION_DAYS.visitorChat))),
      and(isNotNull(s.aiThreads.userId), lt(s.aiThreads.updatedAt, ago(RETENTION_DAYS.memberChat))),
    ),
  );
}

import { and, desc, eq, gt, isNull, lt, or, pgError, schema as s, sql } from "@karavan/db";
import type { Context } from "../../context";
import { codeHash, smsCode } from "../../lib/crypto";
import { AppError } from "../../lib/errors";
import type { User } from "./sessions";

const CODE_MINUTES = 10;
const RESEND_SECONDS = 60;
const MAX_PER_HOUR = 5;
const MAX_ATTEMPTS = 5;

export async function sendPhoneCode(ctx: Context, userId: string): Promise<void> {
  const code = smsCode();
  const phone = await ctx.db.transaction(async (tx) => {
    // Üye satırı kilitlenir; aynı anda gelen istekler sınırı aşamaz.
    const [user] = await tx.select().from(s.users).where(eq(s.users.id, userId)).for("no key update");
    if (!user) throw new AppError(401, "unauthenticated", "Devam etmek için giriş yapın.");
    if (user.phoneVerifiedAt) throw new AppError(409, "already_verified", "Telefonunuz zaten doğrulanmış.");

    // Sınır hem üyeye hem numaraya uygulanır; başkasının numarasına SMS yağdırılamaz.
    const recent = await tx
      .select({ createdAt: s.verificationTokens.createdAt })
      .from(s.verificationTokens)
      .where(
        and(
          eq(s.verificationTokens.purpose, "phone_verify"),
          or(eq(s.verificationTokens.userId, userId), eq(s.verificationTokens.target, user.phone)),
          gt(s.verificationTokens.createdAt, new Date(Date.now() - 3_600_000)),
        ),
      )
      .orderBy(desc(s.verificationTokens.createdAt));
    const wait = recent[0] ? Math.ceil(RESEND_SECONDS - (Date.now() - recent[0].createdAt.getTime()) / 1000) : 0;
    if (wait > 0) {
      throw new AppError(429, "rate_limited", `Yeni kod için ${wait} saniye bekleyin.`, undefined, wait);
    }
    if (recent.length >= MAX_PER_HOUR) {
      throw new AppError(429, "rate_limited", "Bir saat içinde çok fazla kod istendi. Daha sonra deneyin.", undefined, 3600);
    }

    await tx
      .update(s.verificationTokens)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(s.verificationTokens.userId, userId),
          eq(s.verificationTokens.purpose, "phone_verify"),
          isNull(s.verificationTokens.usedAt),
        ),
      );
    await tx.insert(s.verificationTokens).values({
      userId,
      purpose: "phone_verify",
      tokenHash: codeHash(ctx.config.APP_SECRET, userId, code),
      target: user.phone,
      expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
    });
    return user.phone;
  });
  await ctx.messenger.sms(phone, `Karavan Go doğrulama kodunuz: ${code}. ${CODE_MINUTES} dakika geçerlidir. Kimseyle paylaşmayın.`);
}

export async function verifyPhoneCode(ctx: Context, user: User, code: string): Promise<User> {
  const expired = () => new AppError(400, "code_expired", "Kodun süresi doldu. Yeni kod isteyin.");
  // Deneme sayısı tek sorguda artırılır; aynı anda yapılan denemeler sınırı aşamaz.
  const [token] = await ctx.db
    .update(s.verificationTokens)
    .set({ attempts: sql`${s.verificationTokens.attempts} + 1` })
    .where(
      and(
        eq(s.verificationTokens.userId, user.id),
        eq(s.verificationTokens.purpose, "phone_verify"),
        eq(s.verificationTokens.target, user.phone),
        isNull(s.verificationTokens.usedAt),
        gt(s.verificationTokens.expiresAt, new Date()),
        lt(s.verificationTokens.attempts, MAX_ATTEMPTS),
      ),
    )
    .returning();
  if (!token) throw expired();
  if (token.tokenHash !== codeHash(ctx.config.APP_SECRET, user.id, code)) {
    if (token.attempts >= MAX_ATTEMPTS) throw expired();
    throw new AppError(400, "wrong_code", "Kod hatalı.", { code: "Kod hatalı." });
  }
  try {
    return await ctx.db.transaction(async (tx) => {
      await tx.update(s.verificationTokens).set({ usedAt: new Date() }).where(eq(s.verificationTokens.id, token.id));
      const [updated] = await tx
        .update(s.users)
        .set({ phoneVerifiedAt: new Date() })
        .where(and(eq(s.users.id, user.id), eq(s.users.phone, token.target)))
        .returning();
      if (!updated) throw expired();
      return updated;
    });
  } catch (err) {
    if (pgError(err)?.constraint === "users_verified_phone_key") {
      throw new AppError(409, "phone_taken", "Bu numara başka bir üyelikte doğrulanmış.");
    }
    throw err;
  }
}

import { and, eq, gt, isNull, pgError, schema as s } from "@karavan/db";
import {
  CONSENT_VERSIONS,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyPhoneSchema,
} from "@karavan/shared";
import type { FastifyInstance } from "fastify";
import type { Context } from "../../context";
import { hashPassword, randomToken, sha256, verifyPassword } from "../../lib/crypto";
import { AppError } from "../../lib/errors";
import { parse } from "../../lib/validate";
import { sendPhoneCode, verifyPhoneCode } from "./phone-code";
import { endSession, requireUser, startSession, toMe } from "./sessions";

const RESET_MINUTES = 30;

export async function authRoutes(app: FastifyInstance, ctx: Context) {
  // Olmayan hesapta da parola denetimi yapılır; yanıt süresi hesabın varlığını ele vermesin.
  const dummyHash = await hashPassword(randomToken());

  app.post("/auth/register", async (request, reply) => {
    ctx.limit(`register:${request.ip}`, 10, 3600);
    const input = parse(registerSchema, request.body);
    const passwordHash = await hashPassword(input.password);
    let user;
    try {
      user = await ctx.db.transaction(async (tx) => {
        const [created] = await tx
          .insert(s.users)
          .values({
            firstName: input.firstName,
            lastName: input.lastName,
            email: input.email,
            phone: input.phone,
            passwordHash,
          })
          .returning();
        await tx.insert(s.consents).values([
          { userId: created!.id, kind: "terms", version: CONSENT_VERSIONS.terms },
          { userId: created!.id, kind: "privacy_notice", version: CONSENT_VERSIONS.privacyNotice },
        ]);
        return created!;
      });
    } catch (err) {
      if (pgError(err)?.constraint === "users_email_key") {
        const message = "Bu e-posta ile bir üyelik var. Giriş yapın veya parolanızı yenileyin.";
        throw new AppError(409, "email_taken", message, { email: message });
      }
      throw err;
    }
    await startSession(ctx, reply, user.id);
    // Kod gönderilemese de üyelik açılır; üye doğrulama ekranından yeniden isteyebilir.
    await sendPhoneCode(ctx, user.id).catch((err) => request.log.warn({ err }, "doğrulama kodu gönderilemedi"));
    return reply.code(201).send(toMe(user));
  });

  app.post("/auth/login", async (request, reply) => {
    ctx.limit(`login-ip:${request.ip}`, 30, 900);
    const input = parse(loginSchema, request.body);
    ctx.limit(`login-email:${input.email}`, 10, 900);
    const [user] = await ctx.db.select().from(s.users).where(eq(s.users.email, input.email));
    const ok = await verifyPassword(input.password, user?.passwordHash ?? dummyHash);
    if (!user || !ok) throw new AppError(401, "bad_credentials", "E-posta veya parola hatalı.");
    if (user.suspendedAt) throw new AppError(403, "suspended", "Üyeliğiniz askıya alınmış. Destek ile iletişime geçin.");
    await endSession(ctx, request, reply);
    await startSession(ctx, reply, user.id);
    return toMe(user);
  });

  app.post("/auth/logout", async (request, reply) => {
    await endSession(ctx, request, reply);
    return reply.code(204).send();
  });

  app.post("/auth/phone/send-code", async (request, reply) => {
    const user = await requireUser(ctx, request);
    await sendPhoneCode(ctx, user.id);
    return reply.code(204).send();
  });

  app.post("/auth/phone/verify", async (request) => {
    const user = await requireUser(ctx, request);
    const { code } = parse(verifyPhoneSchema, request.body);
    return toMe(await verifyPhoneCode(ctx, user, code));
  });

  app.post("/auth/password/forgot", async (request, reply) => {
    ctx.limit(`forgot-ip:${request.ip}`, 10, 3600);
    const { email } = parse(forgotPasswordSchema, request.body);
    ctx.limit(`forgot-email:${email}`, 3, 3600);
    // Yanıt her durumda aynıdır ve gönderim beklenmez; kimlerin üye olduğu anlaşılmaz.
    void (async () => {
      const [user] = await ctx.db.select().from(s.users).where(eq(s.users.email, email));
      if (!user || user.suspendedAt) return;
      const token = randomToken();
      await ctx.db.insert(s.verificationTokens).values({
        userId: user.id,
        purpose: "password_reset",
        tokenHash: sha256(token),
        target: user.email,
        expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000),
      });
      // Jeton adresin # bölümünde taşınır; sunucu kayıtlarına düşmez.
      const link = `${new URL("/parola-yenile", ctx.config.WEB_URL)}#${token}`;
      await ctx.messenger.email(
        user.email,
        "Karavan Go parola yenileme",
        `Parolanızı yenilemek için ${RESET_MINUTES} dakika içinde bu bağlantıyı açın:\n${link}\nBu isteği siz yapmadıysanız iletiyi dikkate almayın.`,
      );
    })().catch((err) => request.log.error({ err }, "parola yenileme iletisi gönderilemedi"));
    return reply.code(202).send();
  });

  app.post("/auth/password/reset", async (request, reply) => {
    ctx.limit(`reset-ip:${request.ip}`, 20, 3600);
    const input = parse(resetPasswordSchema, request.body);
    const passwordHash = await hashPassword(input.password);
    await ctx.db.transaction(async (tx) => {
      const [token] = await tx
        .update(s.verificationTokens)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(s.verificationTokens.tokenHash, sha256(input.token)),
            eq(s.verificationTokens.purpose, "password_reset"),
            isNull(s.verificationTokens.usedAt),
            gt(s.verificationTokens.expiresAt, new Date()),
          ),
        )
        .returning();
      if (!token) {
        throw new AppError(400, "link_invalid", "Bağlantının süresi dolmuş veya kullanılmış. Yeni bağlantı isteyin.");
      }
      await tx.update(s.users).set({ passwordHash }).where(eq(s.users.id, token.userId));
      // Açık bütün oturumlar ve bekleyen diğer bağlantılar geçersiz olur.
      await tx.delete(s.sessions).where(eq(s.sessions.userId, token.userId));
      await tx
        .update(s.verificationTokens)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(s.verificationTokens.userId, token.userId),
            eq(s.verificationTokens.purpose, "password_reset"),
            isNull(s.verificationTokens.usedAt),
          ),
        );
    });
    return reply.code(204).send();
  });
}

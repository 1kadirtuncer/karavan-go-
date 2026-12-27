import { and, eq, gt, isNull, schema as s } from "@karavan/db";
import type { Me } from "@karavan/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Context } from "../../context";
import { randomToken, sha256 } from "../../lib/crypto";
import { AppError } from "../../lib/errors";

export const SESSION_COOKIE = "karavan_oturum";
const SESSION_DAYS = 30;

export type User = typeof s.users.$inferSelect;

export const toMe = (u: User): Me => ({
  id: u.id,
  firstName: u.firstName,
  lastName: u.lastName,
  email: u.email,
  phone: u.phone,
  phoneVerified: u.phoneVerifiedAt !== null,
  role: u.role,
});

const cookieOptions = (ctx: Context) => ({
  path: "/",
  httpOnly: true,
  sameSite: "lax" as const,
  secure: ctx.config.NODE_ENV === "production",
});

export async function startSession(ctx: Context, reply: FastifyReply, userId: string) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await ctx.db.insert(s.sessions).values({ userId, tokenHash: sha256(token), expiresAt });
  reply.setCookie(SESSION_COOKIE, token, { ...cookieOptions(ctx), expires: expiresAt });
}

export async function endSession(ctx: Context, request: FastifyRequest, reply: FastifyReply) {
  const token = request.cookies[SESSION_COOKIE];
  if (token) await ctx.db.delete(s.sessions).where(eq(s.sessions.tokenHash, sha256(token)));
  reply.clearCookie(SESSION_COOKIE, cookieOptions(ctx));
}

export async function currentUser(ctx: Context, request: FastifyRequest): Promise<User | null> {
  const token = request.cookies[SESSION_COOKIE];
  if (token) {
    const [row] = await ctx.db
      .select({ user: s.users })
      .from(s.sessions)
      .innerJoin(s.users, eq(s.users.id, s.sessions.userId))
      .where(
        and(eq(s.sessions.tokenHash, sha256(token)), gt(s.sessions.expiresAt, new Date()), isNull(s.users.suspendedAt)),
      );
    if (row) return row.user;
  }
  return null;
}

export async function requireUser(ctx: Context, request: FastifyRequest): Promise<User> {
  const user = await currentUser(ctx, request);
  if (!user) throw new AppError(401, "unauthenticated", "Devam etmek için giriş yapın.");
  return user;
}

export async function requireAdmin(ctx: Context, request: FastifyRequest): Promise<User> {
  const user = await requireUser(ctx, request);
  if (user.role !== "admin") throw new AppError(403, "forbidden", "Bu işlem için yetkiniz yok.");
  return user;
}

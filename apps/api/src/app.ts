import cookie from "@fastify/cookie";
import type { ApiError } from "@karavan/shared";
import Fastify, { type FastifyError } from "fastify";
import type { Context } from "./context";
import { AppError } from "./lib/errors";
import { authRoutes } from "./modules/auth/routes";
import { userRoutes } from "./modules/users/routes";

export async function buildApp(ctx: Context) {
  const app = Fastify({
    logger: ctx.config.NODE_ENV === "test" ? false : { level: "info" },
    // Web sunucusu aynı makineden bağlanır ve gerçek istemci adresini iletir.
    trustProxy: "loopback",
    bodyLimit: 100 * 1024,
  });
  await app.register(cookie);

  const webOrigin = new URL(ctx.config.WEB_URL).origin;
  // Başka bir sitenin, üyenin oturumuyla istek göndermesini engeller (CSRF).
  app.addHook("onRequest", async (request) => {
    const { origin } = request.headers;
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method) && origin && origin !== webOrigin) {
      throw new AppError(403, "bad_origin", "Bu adresten istek kabul edilmiyor.");
    }
  });
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    reply.header("x-content-type-options", "nosniff");
  });

  const body = (code: string, message: string, extra: Partial<ApiError["error"]> = {}): ApiError => ({
    error: { code, message, ...extra },
  });
  app.setNotFoundHandler((_request, reply) => reply.code(404).send(body("not_found", "Aradığınız adres bulunamadı.")));
  app.setErrorHandler((error: FastifyError | AppError, request, reply) => {
    if (error instanceof AppError) {
      if (error.retryAfter) reply.header("retry-after", error.retryAfter);
      return reply
        .code(error.status)
        .send(body(error.code, error.message, { fields: error.fields, retryAfter: error.retryAfter }));
    }
    const status = error.statusCode ?? 500;
    if (status < 500) return reply.code(status).send(body("bad_request", "İstek okunamadı."));
    request.log.error({ err: error }, "beklenmeyen hata");
    return reply.code(500).send(body("internal", "Bir şeyler ters gitti. Lütfen yeniden deneyin."));
  });

  app.get("/api/v1/health", async () => ({ ok: true }));
  await app.register(
    async (api) => {
      await authRoutes(api, ctx);
      await userRoutes(api, ctx);
    },
    { prefix: "/api/v1" },
  );
  return app;
}

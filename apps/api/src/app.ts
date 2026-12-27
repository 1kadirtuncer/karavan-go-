import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import websocket from "@fastify/websocket";
import { sql } from "@karavan/db";
import type { ApiError } from "@karavan/shared";
import Fastify, { type FastifyError } from "fastify";
import type { Context } from "./context";
import { AppError } from "./lib/errors";
import { MAX_UPLOAD_BYTES } from "./lib/uploads";
import { adminRoutes } from "./modules/admin/routes";
import { assistantRoutes } from "./modules/assistant/routes";
import { authRoutes } from "./modules/auth/routes";
import { bookingRoutes } from "./modules/bookings/routes";
import { discountRoutes } from "./modules/campsites/discount";
import { campsiteRoutes } from "./modules/campsites/routes";
import { chatRoutes } from "./modules/chat/routes";
import { listingRoutes } from "./modules/listings/routes";
import { ownerRoutes } from "./modules/owners/routes";
import { PROVIDER_PATHS, paymentRoutes } from "./modules/payments/routes";
import { reviewRoutes } from "./modules/reviews/routes";
import { userRoutes } from "./modules/users/routes";
import { vehicleRoutes } from "./modules/vehicles/routes";

export async function buildApp(ctx: Context) {
  const app = Fastify({
    logger: ctx.config.NODE_ENV === "test" ? false : { level: "info" },
    // Ters vekil gerçek istemci adresini iletir; yalnızca tanınan adreslerden gelen başlığa güvenilir.
    trustProxy: ctx.config.TRUST_PROXY.split(","),
    bodyLimit: 100 * 1024,
  });
  await app.register(cookie);
  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 4 } });

  // İstemci yalnızca kısa "yazıyor" bildirimi gönderir.
  await app.register(websocket, { options: { maxPayload: 1024 } });

  const webOrigin = new URL(ctx.config.WEB_URL).origin;
  // Başka bir sitenin, üyenin oturumuyla istek göndermesini engeller (CSRF).
  app.addHook("onRequest", async (request) => {
    const { origin } = request.headers;
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method) && origin && origin !== webOrigin && !PROVIDER_PATHS.includes(request.url)) {
      throw new AppError(403, "bad_origin", "Bu adresten istek kabul edilmiyor.");
    }
  });
  app.addHook("onSend", async (request, reply) => {
    // Yalnızca ilan fotoğrafları önbelleğe alınır.
    reply.header("cache-control", request.url.startsWith("/api/v1/files/") && reply.statusCode === 200 ? "public, max-age=86400" : "no-store");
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

  // İzleme aracı bunu yoklar; veritabanına ulaşılamıyorsa 500 döner.
  app.get("/api/v1/health", async () => {
    await ctx.db.execute(sql`select 1`);
    return { ok: true };
  });
  await app.register(
    async (api) => {
      await authRoutes(api, ctx);
      await userRoutes(api, ctx);
      await vehicleRoutes(api, ctx);
      await listingRoutes(api, ctx);
      await adminRoutes(api, ctx);
      await ownerRoutes(api, ctx);
      await chatRoutes(api, ctx);
      await bookingRoutes(api, ctx);
      await paymentRoutes(api, ctx);
      await reviewRoutes(api, ctx);
      await campsiteRoutes(api, ctx);
      await discountRoutes(api, ctx);
      await assistantRoutes(api, ctx);
    },
    { prefix: "/api/v1" },
  );
  return app;
}

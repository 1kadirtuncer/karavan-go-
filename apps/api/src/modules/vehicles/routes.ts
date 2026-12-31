import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull, schema as s } from "@karavan/db";
import { payoutAccountSchema, vehicleSchema } from "@karavan/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Context } from "../../context";
import { encrypt } from "../../lib/crypto";
import { AppError } from "../../lib/errors";
import { idParam, notFound } from "../../lib/params";
import { readUpload, sniff } from "../../lib/uploads";
import { parse } from "../../lib/validate";
import { requireUser, type User } from "../auth/sessions";
import { toDocument } from "../listings/views";
import { toOwnerVehicle } from "./owner-view";

export async function ownVehicle(ctx: Context, user: User, vehicleId: string) {
  const [v] = await ctx.db
    .select()
    .from(s.vehicles)
    .where(and(eq(s.vehicles.id, vehicleId), eq(s.vehicles.ownerId, user.id)));
  // Başkasının kaydı "yok" sayılır; varlığı da belli edilmez.
  if (!v) throw notFound();
  return v;
}

const editable = (status: string) => status === "draft" || status === "rejected";

export async function vehicleRoutes(app: FastifyInstance, ctx: Context) {
  app.get("/me/vehicles", async (request) => {
    const user = await requireUser(ctx, request);
    const rows = await ctx.db
      .select()
      .from(s.vehicles)
      .where(eq(s.vehicles.ownerId, user.id))
      .orderBy(desc(s.vehicles.createdAt));
    return Promise.all(rows.map((v) => toOwnerVehicle(ctx, v, user)));
  });

  app.get("/me/vehicles/:id", async (request) => {
    const user = await requireUser(ctx, request);
    return toOwnerVehicle(ctx, await ownVehicle(ctx, user, idParam(request.params)), user);
  });

  app.post("/vehicles", async (request, reply) => {
    const user = await requireUser(ctx, request);
    ctx.limit(`vehicle:${user.id}`, 20, 3600);
    const input = parse(vehicleSchema, request.body);
    const [v] = await ctx.db
      .insert(s.vehicles)
      .values({ ...input, ownerId: user.id })
      .returning();
    return reply.code(201).send(await toOwnerVehicle(ctx, v!, user));
  });

  app.patch("/vehicles/:id", async (request) => {
    const user = await requireUser(ctx, request);
    const v = await ownVehicle(ctx, user, idParam(request.params));
    const input = parse(vehicleSchema, request.body);
    const [updated] = await ctx.db
      .update(s.vehicles)
      .set(input)
      .where(and(eq(s.vehicles.id, v.id), inArray(s.vehicles.status, ["draft", "rejected"])))
      .returning();
    if (!updated) {
      throw new AppError(409, "vehicle_locked", "Onaya gönderilmiş karavanın ruhsat bilgileri değiştirilemez.");
    }
    return toOwnerVehicle(ctx, updated, user);
  });

  app.post("/vehicles/:id/submit", async (request) => {
    const user = await requireUser(ctx, request);
    const v = await ownVehicle(ctx, user, idParam(request.params));
    if (!editable(v.status)) throw new AppError(409, "already_submitted", "Karavan zaten onaya gönderilmiş.");
    if (!user.phoneVerifiedAt) {
      throw new AppError(409, "phone_unverified", "Önce telefonunuzu doğrulayın.");
    }
    if (v.type !== "towed" && v.bodyCode !== "SA") {
      throw new AppError(
        409,
        "needs_sa",
        "Motorlu karavanın ruhsatında SA (kamp taşıtı) kodu olmalı. Kodu bu değilse karavan yayınlanamaz.",
      );
    }
    const docs = await ctx.db.select().from(s.documents).where(eq(s.documents.userId, user.id));
    const usable = (status: string) => status !== "rejected";
    if (!docs.some((d) => d.vehicleId === v.id && d.kind === "registration" && usable(d.status))) {
      throw new AppError(409, "needs_registration", "Ruhsat belgesini yükleyin.");
    }
    if (!docs.some((d) => d.kind === "identity" && usable(d.status))) {
      throw new AppError(409, "needs_identity", "Kimlik belgenizi yükleyin.");
    }
    const [updated] = await ctx.db
      .update(s.vehicles)
      .set({ status: "submitted", reviewNote: null })
      .where(eq(s.vehicles.id, v.id))
      .returning();
    return toOwnerVehicle(ctx, updated!, user);
  });

  async function storeDocument(request: FastifyRequest, user: User, kinds: string[], vehicleId: string | null) {
    ctx.limit(`document:${user.id}`, 30, 3600);
    const { data, fields } = await readUpload(request);
    const kind = fields.kind as typeof s.documents.$inferInsert.kind;
    if (!kinds.includes(kind)) throw new AppError(400, "bad_kind", "Belge türünü seçin.");
    const type = sniff(data);
    if (!type) throw new AppError(400, "bad_file", "PDF, JPEG, PNG veya WebP biçiminde bir belge yükleyin.");
    const fileKey = `private/${user.id}/${randomUUID()}.${type.ext}`;
    await ctx.storage.put(fileKey, data);
    const [doc] = await ctx.db.insert(s.documents).values({ userId: user.id, vehicleId, kind, fileKey }).returning();
    return toDocument(doc!);
  }

  app.post("/vehicles/:id/documents", async (request, reply) => {
    const user = await requireUser(ctx, request);
    const v = await ownVehicle(ctx, user, idParam(request.params));
    return reply.code(201).send(await storeDocument(request, user, ["registration", "insurance"], v.id));
  });

  app.get("/me/documents", async (request) => {
    const user = await requireUser(ctx, request);
    const docs = await ctx.db
      .select()
      .from(s.documents)
      .where(and(eq(s.documents.userId, user.id), isNull(s.documents.vehicleId)))
      .orderBy(desc(s.documents.createdAt));
    return docs.map(toDocument);
  });

  app.post("/me/documents", async (request, reply) => {
    const user = await requireUser(ctx, request);
    return reply.code(201).send(await storeDocument(request, user, ["identity", "driver_license"], null));
  });

  // Kimlik ve ruhsat yalnızca yükleyene ve yöneticiye açılır.
  app.get("/documents/:id/file", async (request, reply) => {
    const user = await requireUser(ctx, request);
    const [doc] = await ctx.db.select().from(s.documents).where(eq(s.documents.id, idParam(request.params)));
    if (!doc || (doc.userId !== user.id && user.role !== "admin")) throw notFound();
    const data = await ctx.storage.get(doc.fileKey);
    const type = data && sniff(data);
    if (!data || !type) throw notFound();
    return reply
      .header("content-type", type.mime)
      .header("content-disposition", `attachment; filename="belge.${type.ext}"`)
      .send(data);
  });

  // Araca yapıştırılacak etiket: logo ve araç numarası.
  app.get("/me/vehicles/:id/sticker", async (request, reply) => {
    const user = await requireUser(ctx, request);
    const v = await ownVehicle(ctx, user, idParam(request.params));
    if (!v.code || v.status !== "approved") throw new AppError(409, "not_approved", "Etiket onaydan sonra hazırlanır.");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300mm" height="120mm" viewBox="0 0 300 120">
<rect x="2" y="2" width="296" height="116" rx="10" fill="#2f4a2c" stroke="#fff" stroke-width="2"/>
<g fill="#fff"><path d="M24 34a6 6 0 0 1 6-6h34a22 22 0 0 1 22 22v18H24z"/><rect x="34" y="37" width="18" height="12" rx="2" fill="#2f4a2c"/>
<circle cx="40" cy="72" r="9" stroke="#2f4a2c" stroke-width="4"/><circle cx="72" cy="72" r="9" stroke="#2f4a2c" stroke-width="4"/>
<text x="104" y="48" font-family="Arial, sans-serif" font-size="26" font-weight="700">Karavan Go</text>
<text x="104" y="92" font-family="Arial, sans-serif" font-size="38" font-weight="700">${v.code}</text></g></svg>`;
    return reply
      .header("content-type", "image/svg+xml")
      .header("content-disposition", `attachment; filename="${v.code}.svg"`)
      .send(svg);
  });

  app.get("/me/payout-account", async (request) => {
    const user = await requireUser(ctx, request);
    const [account] = await ctx.db.select().from(s.payoutAccounts).where(eq(s.payoutAccounts.ownerId, user.id));
    return {
      account: account ? { ibanLast4: account.ibanLast4, active: account.active } : null,
      test: ctx.payments.name === "test",
    };
  });

  app.put("/me/payout-account", async (request) => {
    const user = await requireUser(ctx, request);
    ctx.limit(`payout:${user.id}`, 10, 3600);
    if (!user.phoneVerifiedAt) throw new AppError(409, "phone_unverified", "Önce telefonunuzu doğrulayın.");
    const { iban, identityNumber, address } = parse(payoutAccountSchema, request.body);
    const [existing] = await ctx.db.select().from(s.payoutAccounts).where(eq(s.payoutAccounts.ownerId, user.id));
    // T.C. kimlik numarası ve adres ödeme kuruluşuna iletilir, burada saklanmaz.
    const registered = await ctx.payments
      .registerSubMerchant({
        key: existing?.provider === ctx.payments.name ? existing.subMerchantKey : null,
        ownerId: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        address,
        identityNumber,
        iban,
      })
      .catch((err) => {
        request.log.error({ err }, "alt üye kaydı başarısız");
        throw new AppError(502, "payout_failed", "Ödeme kuruluşu kaydı kabul etmedi. Bilgileri kontrol edip yeniden deneyin.");
      });
    const values = {
      provider: ctx.payments.name,
      subMerchantKey: registered.key,
      subMerchantType: "personal" as const,
      ibanEncrypted: encrypt(ctx.config.APP_SECRET, iban),
      ibanLast4: iban.slice(-4),
      active: true,
    };
    await ctx.db.insert(s.ownerProfiles).values({ userId: user.id }).onConflictDoNothing();
    await ctx.db
      .insert(s.payoutAccounts)
      .values({ ownerId: user.id, ...values })
      .onConflictDoUpdate({ target: s.payoutAccounts.ownerId, set: { ...values, updatedAt: new Date() } });
    return { account: { ibanLast4: values.ibanLast4, active: values.active }, test: ctx.payments.name === "test" };
  });
}

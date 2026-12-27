import { randomUUID } from "node:crypto";
import { and, asc, eq, gt, pgError, schema as s, sql } from "@karavan/db";
import {
  addDays,
  type CalendarEntry,
  cityCenter,
  listingSchema,
  nightsBetween,
  periodSchema,
  priceBreakdown,
  priceRuleSchema,
  type Quote,
  searchSchema,
  today,
} from "@karavan/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Context } from "../../context";
import { AppError } from "../../lib/errors";
import { idParam, notFound } from "../../lib/params";
import { processPhoto, readUpload } from "../../lib/uploads";
import { parse } from "../../lib/validate";
import { currentUser, requireUser, type User } from "../auth/sessions";
import { reviewPage } from "../reviews/views";
import { ownVehicle } from "../vehicles/routes";
import { search, visible } from "./search";
import { loadListing, parsePeriod, toDetail, toPeriod } from "./views";

const MAX_PHOTOS = 15;
const MAX_DAYS_AHEAD = 730;

function assertFuture(from: string, to: string) {
  if (from < today() || to > addDays(today(), MAX_DAYS_AHEAD)) {
    throw new AppError(400, "invalid_input", "Tarihler bugünden sonra ve en fazla iki yıl içinde olmalı.");
  }
}

export async function listingRoutes(app: FastifyInstance, ctx: Context) {
  async function ownListing(request: FastifyRequest) {
    const user = await requireUser(ctx, request);
    const row = await loadListing(ctx, { id: idParam(request.params) });
    if (!row || row.v.ownerId !== user.id) throw notFound();
    return { user, row, id: row.l.id };
  }

  /** Yayındaki ilan herkese, diğerleri yalnızca sahibine ve yöneticiye açık. */
  async function readable(id: string, viewer: User | null) {
    const row = await loadListing(ctx, { id });
    if (!row) throw notFound();
    const isPublic =
      (
        await ctx.db
          .select({ id: s.listings.id })
          .from(s.listings)
          .innerJoin(s.vehicles, eq(s.vehicles.id, s.listings.vehicleId))
          .innerJoin(s.users, eq(s.users.id, s.vehicles.ownerId))
          .where(and(eq(s.listings.id, id), visible))
      ).length > 0;
    if (!isPublic && viewer?.id !== row.v.ownerId && viewer?.role !== "admin") throw notFound();
    return row;
  }

  const listingValues = (input: z.output<typeof listingSchema>) => {
    const { title, description, dailyPrice, depositInfo, minDays, rules, city, district, ...specs } = input;
    return {
      listing: {
        title,
        description,
        dailyPrice,
        depositInfo,
        minDays,
        rules,
        city,
        district,
        location: cityCenter(city)!,
      },
      specs,
    };
  };

  app.get("/listings", async (request) => search(ctx, parse(searchSchema, request.query)));

  app.get("/me/favorites", async (request) => {
    const user = await requireUser(ctx, request);
    return search(ctx, parse(searchSchema, request.query), { favoritesOf: user.id });
  });

  app.get("/listings/:id", async (request) => {
    const viewer = await currentUser(ctx, request);
    return toDetail(ctx, await readable(idParam(request.params), viewer), viewer);
  });

  app.get("/listings/:id/reviews", async (request) => {
    const row = await readable(idParam(request.params), await currentUser(ctx, request));
    return reviewPage(ctx, { listingId: row.l.id }, request.query);
  });

  app.post("/listings", async (request, reply) => {
    const user = await requireUser(ctx, request);
    const { vehicleId } = parse(z.object({ vehicleId: z.uuid("Karavanı seçin.") }), request.body);
    const vehicle = await ownVehicle(ctx, user, vehicleId);
    const { listing, specs } = listingValues(parse(listingSchema, request.body));
    const id = await ctx.db.transaction(async (tx) => {
      // Araç satırı kilitlenir; aynı karavana iki ilan açılamaz.
      await tx.select({ id: s.vehicles.id }).from(s.vehicles).where(eq(s.vehicles.id, vehicle.id)).for("no key update");
      const existing = await tx.select({ id: s.listings.id }).from(s.listings).where(eq(s.listings.vehicleId, vehicle.id));
      if (existing.length) throw new AppError(409, "listing_exists", "Bu karavanın zaten bir ilanı var.");
      const [created] = await tx
        .insert(s.listings)
        .values({ ...listing, vehicleId: vehicle.id })
        .returning();
      await tx.insert(s.listingSpecs).values({ listingId: created!.id, ...specs });
      return created!.id;
    });
    return reply.code(201).send(await toDetail(ctx, (await loadListing(ctx, { id }))!, user));
  });

  app.patch("/listings/:id", async (request) => {
    const { user, id } = await ownListing(request);
    const { listing, specs } = listingValues(parse(listingSchema, request.body));
    await ctx.db.transaction(async (tx) => {
      await tx.update(s.listings).set(listing).where(eq(s.listings.id, id));
      await tx.update(s.listingSpecs).set(specs).where(eq(s.listingSpecs.listingId, id));
    });
    return toDetail(ctx, (await loadListing(ctx, { id }))!, user);
  });

  app.post("/listings/:id/publish", async (request, reply) => {
    const { user, id, row } = await ownListing(request);
    if (!user.phoneVerifiedAt) throw new AppError(409, "phone_unverified", "Önce telefonunuzu doğrulayın.");
    if (row.v.status !== "approved") throw new AppError(409, "not_approved", "Karavan henüz onaylanmadı.");
    const [account] = await ctx.db.select().from(s.payoutAccounts).where(eq(s.payoutAccounts.ownerId, user.id));
    if (!account?.active) throw new AppError(409, "needs_payout", "Önce ödeme alacağınız IBAN'ı kaydedin.");
    const photos = await ctx.db.select().from(s.listingPhotos).where(eq(s.listingPhotos.listingId, id)).limit(1);
    if (!photos.length) throw new AppError(409, "needs_photo", "En az bir fotoğraf ekleyin.");
    await ctx.db.update(s.listings).set({ status: "published" }).where(eq(s.listings.id, id));
    return reply.code(204).send();
  });

  app.post("/listings/:id/pause", async (request, reply) => {
    const { id } = await ownListing(request);
    await ctx.db
      .update(s.listings)
      .set({ status: "paused" })
      .where(and(eq(s.listings.id, id), eq(s.listings.status, "published")));
    return reply.code(204).send();
  });

  app.post("/listings/:id/photos", async (request, reply) => {
    const { user, id } = await ownListing(request);
    ctx.limit(`photo:${user.id}`, 100, 3600);
    const image = await processPhoto((await readUpload(request)).data);
    const key = `listings/${id}/${randomUUID()}.webp`;
    await ctx.storage.put(key, image);
    try {
      await ctx.db.transaction(async (tx) => {
        await tx.select({ id: s.listings.id }).from(s.listings).where(eq(s.listings.id, id)).for("no key update");
        const photos = await tx.select().from(s.listingPhotos).where(eq(s.listingPhotos.listingId, id));
        if (photos.length >= MAX_PHOTOS) {
          throw new AppError(409, "too_many_photos", `Bir ilanda en fazla ${MAX_PHOTOS} fotoğraf olabilir.`);
        }
        await tx.insert(s.listingPhotos).values({
          listingId: id,
          fileKey: key,
          position: Math.max(0, ...photos.map((p) => p.position)) + 1,
          isCover: !photos.some((p) => p.isCover),
        });
      });
    } catch (err) {
      await ctx.storage.remove(key);
      throw err;
    }
    return reply.code(201).send();
  });

  app.post("/listings/:id/photos/:photoId/cover", async (request, reply) => {
    const { id } = await ownListing(request);
    const photoId = idParam(request.params, "photoId");
    await ctx.db.transaction(async (tx) => {
      const [photo] = await tx
        .select()
        .from(s.listingPhotos)
        .where(and(eq(s.listingPhotos.id, photoId), eq(s.listingPhotos.listingId, id)));
      if (!photo) throw notFound();
      await tx.update(s.listingPhotos).set({ isCover: false }).where(eq(s.listingPhotos.listingId, id));
      await tx.update(s.listingPhotos).set({ isCover: true }).where(eq(s.listingPhotos.id, photoId));
    });
    return reply.code(204).send();
  });

  app.delete("/listings/:id/photos/:photoId", async (request, reply) => {
    const { id, row } = await ownListing(request);
    const photoId = idParam(request.params, "photoId");
    const all = await ctx.db.select().from(s.listingPhotos).where(eq(s.listingPhotos.listingId, id));
    const photo = all.find((p) => p.id === photoId);
    if (!photo) throw notFound();
    if (all.length === 1 && row.l.status === "published") {
      throw new AppError(409, "needs_photo", "Yayındaki ilanda en az bir fotoğraf kalmalı.");
    }
    await ctx.db.delete(s.listingPhotos).where(eq(s.listingPhotos.id, photoId));
    await ctx.storage.remove(photo.fileKey);
    return reply.code(204).send();
  });

  app.get("/files/listings/:listingId/:name", async (request, reply) => {
    const { name } = request.params as { name: string };
    if (!/^[0-9a-f-]{36}\.webp$/.test(name)) throw notFound();
    const data = await ctx.storage.get(`listings/${idParam(request.params, "listingId")}/${name}`);
    if (!data) throw notFound();
    reply.header("content-type", "image/webp");
    return reply.send(data);
  });

  app.get("/listings/:id/calendar", async (request): Promise<CalendarEntry[]> => {
    const row = await readable(idParam(request.params), await currentUser(ctx, request));
    const blocks = await ctx.db
      .select()
      .from(s.calendarBlocks)
      .where(
        and(
          eq(s.calendarBlocks.listingId, row.l.id),
          sql`upper(${s.calendarBlocks.period}) > ${today()}::date`,
          sql`(${s.calendarBlocks.expiresAt} is null or ${s.calendarBlocks.expiresAt} > now())`,
        ),
      )
      .orderBy(asc(s.calendarBlocks.period));
    return blocks.map((b) => ({ id: b.id, kind: b.kind, ...parsePeriod(b.period) }));
  });

  app.post("/listings/:id/calendar/blocks", async (request, reply) => {
    const { id } = await ownListing(request);
    const { from, to } = parse(periodSchema, request.body);
    assertFuture(from, to);
    try {
      await ctx.db.insert(s.calendarBlocks).values({ listingId: id, kind: "owner", period: toPeriod(from, to) });
    } catch (err) {
      if (pgError(err)?.constraint === "calendar_no_overlap") {
        throw new AppError(409, "dates_taken", "Bu tarihlerin bir kısmı zaten dolu veya kapalı.");
      }
      throw err;
    }
    return reply.code(201).send();
  });

  app.delete("/listings/:id/calendar/blocks/:blockId", async (request, reply) => {
    const { id } = await ownListing(request);
    // Kiralamaya bağlı günler buradan açılamaz.
    const removed = await ctx.db
      .delete(s.calendarBlocks)
      .where(
        and(
          eq(s.calendarBlocks.id, idParam(request.params, "blockId")),
          eq(s.calendarBlocks.listingId, id),
          eq(s.calendarBlocks.kind, "owner"),
        ),
      )
      .returning();
    if (!removed.length) throw notFound();
    return reply.code(204).send();
  });

  app.post("/listings/:id/price-rules", async (request, reply) => {
    const { id } = await ownListing(request);
    const { from, to, dailyPrice } = parse(priceRuleSchema, request.body);
    assertFuture(from, to);
    try {
      await ctx.db.insert(s.priceRules).values({ listingId: id, period: toPeriod(from, to), dailyPrice });
    } catch (err) {
      if (pgError(err)?.constraint === "price_rules_no_overlap") {
        throw new AppError(409, "rule_overlap", "Bu tarihlerde zaten bir sezon fiyatı var.");
      }
      throw err;
    }
    return reply.code(201).send();
  });

  app.delete("/listings/:id/price-rules/:ruleId", async (request, reply) => {
    const { id } = await ownListing(request);
    await ctx.db
      .delete(s.priceRules)
      .where(and(eq(s.priceRules.id, idParam(request.params, "ruleId")), eq(s.priceRules.listingId, id)));
    return reply.code(204).send();
  });

  app.get("/listings/:id/quote", async (request): Promise<Quote> => {
    const row = await readable(idParam(request.params), await currentUser(ctx, request));
    const { from, to } = parse(periodSchema, request.query);
    assertFuture(from, to);
    if (nightsBetween(from, to) > 90) throw new AppError(400, "invalid_input", "En fazla 90 gün seçebilirsiniz.");
    const rules = await ctx.db.select().from(s.priceRules).where(eq(s.priceRules.listingId, row.l.id));
    const nights = priceBreakdown(
      row.l.dailyPrice,
      rules.map((r) => ({ ...parsePeriod(r.period), dailyPrice: r.dailyPrice })),
      from,
      to,
    );
    const taken = await ctx.db
      .select({ id: s.calendarBlocks.id })
      .from(s.calendarBlocks)
      .where(
        and(
          eq(s.calendarBlocks.listingId, row.l.id),
          sql`${s.calendarBlocks.period} && ${toPeriod(from, to)}::daterange`,
          sql`(${s.calendarBlocks.expiresAt} is null or ${gt(s.calendarBlocks.expiresAt, new Date())})`,
        ),
      )
      .limit(1);
    const reason = taken.length
      ? "Seçtiğiniz tarihlerde karavan dolu."
      : nights.length < row.l.minDays
        ? `Bu karavan en az ${row.l.minDays} gün kiralanır.`
        : null;
    return { from, to, nights, total: nights.reduce((a, n) => a + n.price, 0), available: !reason, reason };
  });

  app.put("/me/favorites/:id", async (request, reply) => {
    const user = await requireUser(ctx, request);
    const row = await readable(idParam(request.params), user);
    await ctx.db.insert(s.favorites).values({ userId: user.id, listingId: row.l.id }).onConflictDoNothing();
    return reply.code(204).send();
  });

  app.delete("/me/favorites/:id", async (request, reply) => {
    const user = await requireUser(ctx, request);
    await ctx.db
      .delete(s.favorites)
      .where(and(eq(s.favorites.userId, user.id), eq(s.favorites.listingId, idParam(request.params))));
    return reply.code(204).send();
  });
}

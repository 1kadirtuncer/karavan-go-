import { randomUUID } from "node:crypto";
import { and, desc, eq, lt, or, pgError, schema as s, sql } from "@karavan/db";
import {
  addDays,
  bookingRequestSchema,
  cancellationRefund,
  checkoutSchema,
  handoverSchema,
  MAX_RENTAL_DAYS,
  nightsBetween,
  PAY_HOURS,
  priceBreakdown,
  reasonSchema,
  RESPOND_HOURS,
  today,
} from "@karavan/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Context } from "../../context";
import { codeHash, handoverCode } from "../../lib/crypto";
import { AppError } from "../../lib/errors";
import { idParam, notFound } from "../../lib/params";
import { processPhoto, readUpload } from "../../lib/uploads";
import { parse } from "../../lib/validate";
import { requireUser, type User } from "../auth/sessions";
import { visible } from "../listings/search";
import { parsePeriod, toPeriod } from "../listings/views";
import { notify } from "./notify";
import { applyCheckout, type Booking, livePayment, lockBooking, releaseDates, setPayment, settle, type Tx, updateCompletedRentals } from "./settle";
import { bookingState, detail, summaries } from "./views";

const MAX_PHOTOS = 12;
const hours = (n: number) => new Date(Date.now() + n * 3_600_000);
const notAllowed = () => new AppError(409, "not_allowed", "Bu işlem şu an yapılamıyor. Sayfayı yenileyin.");

export async function bookingRoutes(app: FastifyInstance, ctx: Context) {
  /** Kiralamayı yalnızca iki tarafı (dosyalarda yönetici de) görür. */
  async function own(request: FastifyRequest, { adminToo = false } = {}) {
    const user = await requireUser(ctx, request);
    const [booking] = await ctx.db.select().from(s.bookings).where(eq(s.bookings.id, idParam(request.params)));
    const party = booking && (booking.renterId === user.id || booking.ownerId === user.id);
    if (!booking || (!party && !(adminToo && user.role === "admin"))) throw notFound();
    return { user, booking };
  }

  /** Kilit altında güncel durumu okur; eylem artık mümkün değilse reddeder. */
  async function act<T>(
    user: User,
    id: string,
    allowed: (a: Awaited<ReturnType<typeof bookingState>>["actions"]) => boolean,
    work: (tx: Tx, booking: Booking, state: Awaited<ReturnType<typeof bookingState>>) => Promise<T>,
  ) {
    return ctx.db.transaction(async (tx) => {
      const booking = await lockBooking(tx, id);
      // Aynı bağlantı kullanılır; havuz tükenip istekler birbirini beklemez.
      const state = await bookingState(tx, user, booking);
      if (!allowed(state.actions)) throw notAllowed();
      return work(tx, booking, state);
    });
  }

  app.post("/bookings", async (request, reply) => {
    const user = await requireUser(ctx, request);
    if (!user.phoneVerifiedAt) throw new AppError(409, "phone_unverified", "Önce telefonunuzu doğrulayın.");
    const { listingId, from, to, guests } = parse(bookingRequestSchema, request.body);
    if (from < today() || to <= from || nightsBetween(from, to) > MAX_RENTAL_DAYS || to > addDays(today(), 730)) {
      throw new AppError(400, "invalid_input", `Tarihler bugünden sonra ve en fazla ${MAX_RENTAL_DAYS} gün olmalı.`);
    }
    const [row] = await ctx.db
      .select({ l: s.listings, v: s.vehicles, specs: s.listingSpecs })
      .from(s.listings)
      .innerJoin(s.vehicles, eq(s.vehicles.id, s.listings.vehicleId))
      .innerJoin(s.listingSpecs, eq(s.listingSpecs.listingId, s.listings.id))
      .innerJoin(s.users, eq(s.users.id, s.vehicles.ownerId))
      .where(and(eq(s.listings.id, listingId), visible));
    if (!row) throw notFound();
    const { l, v, specs } = row;
    if (v.ownerId === user.id) throw new AppError(409, "own_listing", "Kendi karavanınızı kiralayamazsınız.");
    const capacity = v.type === "towed" ? specs.beds : Math.min(specs.beds, specs.seats ?? specs.beds);
    if (guests > capacity) throw new AppError(400, "invalid_input", `Bu karavan en fazla ${capacity} kişiliktir.`);
    const rules = await ctx.db.select().from(s.priceRules).where(eq(s.priceRules.listingId, l.id));
    const nights = priceBreakdown(
      l.dailyPrice,
      rules.map((r) => ({ ...parsePeriod(r.period), dailyPrice: r.dailyPrice })),
      from,
      to,
    );
    if (nights.length < l.minDays) {
      throw new AppError(400, "invalid_input", `Bu karavan en az ${l.minDays} gün kiralanır.`);
    }
    const taken = await ctx.db.execute(
      // Süresi dolmuş geçici kayıtlar dolu sayılmaz.
      sql`select 1 from calendar_blocks where listing_id = ${l.id}
        and period && ${toPeriod(from, to)}::daterange and (expires_at is null or expires_at > now()) limit 1`,
    );
    if (taken.rows.length) throw new AppError(409, "dates_taken", "Seçtiğiniz tarihlerde karavan dolu.");
    ctx.limit(`booking:${user.id}`, 20, 86_400);

    const id = await ctx.db.transaction(async (tx) => {
      // Aynı kiracının aynı ilana üst üste talep açması engellenir.
      await tx.select({ id: s.listings.id }).from(s.listings).where(eq(s.listings.id, l.id)).for("no key update");
      const [open] = await tx
        .select({ id: s.bookings.id })
        .from(s.bookings)
        .where(
          and(
            eq(s.bookings.listingId, l.id),
            eq(s.bookings.renterId, user.id),
            or(eq(s.bookings.status, "requested"), eq(s.bookings.status, "awaiting_payment")),
          ),
        );
      if (open) throw new AppError(409, "already_requested", "Bu ilan için bekleyen bir talebiniz var.");
      const [created] = await tx
        .insert(s.bookings)
        .values({
          listingId: l.id,
          renterId: user.id,
          ownerId: v.ownerId,
          startsOn: from,
          endsOn: to,
          guests,
          rentAmount: nights.reduce((a, n) => a + n.price, 0),
          priceBreakdown: nights,
          respondBy: hours(RESPOND_HOURS),
        })
        .returning();
      return created!.id;
    });
    notify(ctx, v.ownerId, id, "Yeni kiralama talebi");
    return reply.code(201).send({ id });
  });

  app.get("/bookings", async (request) => {
    const user = await requireUser(ctx, request);
    const rows = await ctx.db
      .select()
      .from(s.bookings)
      .where(or(eq(s.bookings.renterId, user.id), eq(s.bookings.ownerId, user.id)))
      .orderBy(desc(s.bookings.createdAt))
      .limit(100);
    return summaries(ctx, user, rows);
  });

  app.get("/bookings/:id", async (request) => {
    const { user, booking } = await own(request);
    return detail(ctx, user, booking);
  });

  app.post("/bookings/:id/accept", async (request, reply) => {
    const { user, booking } = await own(request);
    try {
      await act(user, booking.id, (a) => a.accept, async (tx, current) => {
        // Ödeme süresi, teslim gününün sonunu aşamaz.
        const deadline = new Date(Math.min(hours(PAY_HOURS).getTime(), Date.parse(`${current.startsOn}T23:59:00+03:00`)));
        if (current.startsOn < today()) throw notAllowed();
        await tx
          .delete(s.calendarBlocks)
          .where(and(eq(s.calendarBlocks.listingId, current.listingId), lt(s.calendarBlocks.expiresAt, new Date())));
        await tx.insert(s.calendarBlocks).values({
          listingId: current.listingId,
          bookingId: current.id,
          kind: "booking",
          period: toPeriod(current.startsOn, current.endsOn),
          expiresAt: deadline,
        });
        await tx.update(s.bookings).set({ status: "awaiting_payment", respondBy: deadline }).where(eq(s.bookings.id, current.id));
      });
    } catch (err) {
      if (pgError(err)?.constraint === "calendar_no_overlap") {
        throw new AppError(409, "dates_taken", "Bu tarihlerin bir kısmı artık dolu veya kapalı.");
      }
      throw err;
    }
    notify(ctx, booking.renterId, booking.id, "Talebiniz kabul edildi, ödeme bekleniyor");
    return reply.code(204).send();
  });

  app.post("/bookings/:id/reject", async (request, reply) => {
    const { user, booking } = await own(request);
    await act(user, booking.id, (a) => a.accept, async (tx) => {
      await tx.update(s.bookings).set({ status: "rejected", respondBy: null }).where(eq(s.bookings.id, booking.id));
    });
    notify(ctx, booking.renterId, booking.id, "Talebiniz reddedildi");
    return reply.code(204).send();
  });

  app.post("/bookings/:id/cancel", async (request, reply) => {
    const { user, booking } = await own(request);
    // Açık ödeme formundan para çekilmiş olabilir; iptalden önce sonuç işlenir.
    const open = await livePayment(ctx.db, booking.id);
    if (open?.status === "pending" && open.checkoutToken) await applyCheckout(ctx, open.checkoutToken);
    await act(user, booking.id, (a) => a.cancel, async (tx, current, { role, payment }) => {
      let refundDue: number | null = null;
      if (payment?.status === "held") {
        refundDue = cancellationRefund(payment.amount, current.startsOn, today(), role);
      } else if (payment?.status === "pending") {
        await setPayment(tx, payment, "failed", "iptal");
      } else if (payment) {
        throw notAllowed();
      }
      await tx
        .update(s.bookings)
        .set({
          status: "cancelled",
          cancelledBy: user.id,
          cancelReason: role === "owner" ? "Sahip iptal etti" : "Kiracı iptal etti",
          respondBy: null,
          refundDue,
        })
        .where(eq(s.bookings.id, current.id));
      await releaseDates(tx, current.id);
    });
    notify(ctx, user.id === booking.ownerId ? booking.renterId : booking.ownerId, booking.id, "Kiralama iptal edildi");
    // İade başarısız olursa iptal geçerli kalır; arka plan işi yeniden dener.
    await settle(ctx, booking.id).catch((err) => request.log.error({ err }, "iade gönderilemedi"));
    return reply.code(204).send();
  });

  app.post("/bookings/:id/payment", async (request) => {
    const { user, booking } = await own(request);
    const buyer = parse(checkoutSchema, request.body);
    ctx.limit(`pay:${user.id}`, 20, 3600);
    // Önceki form ödenmişse ikinci kez tahsil edilmez.
    const previous = await livePayment(ctx.db, booking.id);
    if (previous?.status === "pending" && previous.checkoutToken) await applyCheckout(ctx, previous.checkoutToken);

    const payment = await act(user, booking.id, (a) => a.pay, async (tx, current, state) => {
      if (state.payment && state.payment.status !== "pending") throw notAllowed();
      if (state.payment) await setPayment(tx, state.payment, "failed", "yeni form");
      const [created] = await tx
        .insert(s.payments)
        .values({
          bookingId: current.id,
          amount: current.rentAmount,
          ownerAmount: current.rentAmount,
          provider: ctx.payments.name,
          idempotencyKey: randomUUID(),
        })
        .returning();
      await tx.insert(s.paymentEvents).values({ paymentId: created!.id, toStatus: "pending", source: "ödeme formu" });
      return created!;
    });
    const [account] = await ctx.db.select().from(s.payoutAccounts).where(eq(s.payoutAccounts.ownerId, booking.ownerId));
    if (!account?.active || !account.subMerchantKey || account.provider !== ctx.payments.name) {
      throw new AppError(409, "owner_unavailable", "Sahibin ödeme hesabı etkin değil.");
    }
    const [summary] = await summaries(ctx, user, [booking]);
    const form = await ctx.payments.startCheckout({
      paymentId: payment.id,
      amount: payment.amount,
      subMerchantKey: account.subMerchantKey,
      itemName: summary!.listing.title,
      callbackUrl: new URL("/api/v1/payments/iyzico/callback", ctx.config.WEB_URL).toString(),
      buyer: {
        ...buyer,
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        ip: request.ip,
      },
    });
    await ctx.db.update(s.payments).set({ checkoutToken: form.token, checkoutUrl: form.url }).where(eq(s.payments.id, payment.id));
    return { url: form.url };
  });

  async function confirmHandover(request: FastifyRequest, kind: "pickup" | "return") {
    const { user, booking } = await own(request);
    const input = parse(handoverSchema, request.body);
    ctx.limit(`handover:${booking.id}`, 8, 900);
    if (input.code !== handoverCode(ctx.config.APP_SECRET, booking.id, kind)) {
      throw new AppError(400, "wrong_code", "Kod hatalı.", { code: "Kod hatalı." });
    }
    await act(user, booking.id, (a) => a[kind], async (tx, current, { payment }) => {
      if (kind === "pickup" && payment?.status !== "held") throw notAllowed();
      const values = {
        odometerKm: input.odometerKm ?? null,
        fuelPercent: input.fuelPercent ?? null,
        confirmedAt: new Date(),
      };
      await tx
        .insert(s.handovers)
        .values({ bookingId: current.id, kind, codeHash: codeHash(ctx.config.APP_SECRET, current.id, input.code), ...values })
        .onConflictDoUpdate({ target: [s.handovers.bookingId, s.handovers.kind], set: values });
      await tx
        .update(s.bookings)
        .set({ status: kind === "pickup" ? "active" : "completed" })
        .where(eq(s.bookings.id, current.id));
      if (kind === "return") await updateCompletedRentals(tx, current.ownerId);
    });
    notify(ctx, booking.renterId, booking.id, kind === "pickup" ? "Teslim kaydedildi" : "İade kaydedildi");
  }

  app.post("/bookings/:id/handover", async (request, reply) => {
    await confirmHandover(request, "pickup");
    return reply.code(204).send();
  });
  app.post("/bookings/:id/return", async (request, reply) => {
    await confirmHandover(request, "return");
    return reply.code(204).send();
  });

  /** Teslim ve iade fotoğrafı; iki taraf da ekleyebilir. */
  app.post("/bookings/:id/photos/:kind", async (request, reply) => {
    const { user, booking } = await own(request);
    const kind = (request.params as { kind: string }).kind;
    if (kind !== "pickup" && kind !== "return") throw notFound();
    ctx.limit(`photo:${user.id}`, 100, 3600);
    const image = await processPhoto((await readUpload(request)).data);
    const key = `bookings/${booking.id}/${randomUUID()}.webp`;
    await ctx.storage.put(key, image);
    try {
      await act(user, booking.id, (a) => a.addPhoto.includes(kind), async (tx, current) => {
        const [row] = await tx
          .select()
          .from(s.handovers)
          .where(and(eq(s.handovers.bookingId, current.id), eq(s.handovers.kind, kind)));
        if (row && row.photoKeys.length >= MAX_PHOTOS) {
          throw new AppError(409, "too_many_photos", `En fazla ${MAX_PHOTOS} fotoğraf eklenebilir.`);
        }
        if (row) {
          await tx.update(s.handovers).set({ photoKeys: [...row.photoKeys, key] }).where(eq(s.handovers.id, row.id));
        } else {
          const code = handoverCode(ctx.config.APP_SECRET, current.id, kind);
          await tx
            .insert(s.handovers)
            .values({ bookingId: current.id, kind, codeHash: codeHash(ctx.config.APP_SECRET, current.id, code), photoKeys: [key] });
        }
      });
    } catch (err) {
      await ctx.storage.remove(key);
      throw err;
    }
    return reply.code(201).send();
  });

  app.post("/bookings/:id/disputes", async (request, reply) => {
    const { user, booking } = await own(request);
    const { reason } = parse(reasonSchema, request.body);
    await act(user, booking.id, (a) => a.dispute, async (tx) => {
      await tx.insert(s.disputes).values({ bookingId: booking.id, openedBy: user.id, reason });
    });
    notify(ctx, user.id === booking.ownerId ? booking.renterId : booking.ownerId, booking.id, "Kiralama için itiraz açıldı");
    return reply.code(201).send();
  });

  app.post("/bookings/:id/disputes/withdraw", async (request, reply) => {
    const { user, booking } = await own(request);
    const withdrawn = await ctx.db
      .update(s.disputes)
      .set({ status: "withdrawn", decidedAt: new Date() })
      .where(and(eq(s.disputes.bookingId, booking.id), eq(s.disputes.openedBy, user.id), eq(s.disputes.status, "open")))
      .returning({ id: s.disputes.id });
    if (!withdrawn.length) throw notAllowed();
    return reply.code(204).send();
  });

  app.post("/bookings/:id/disputes/evidence", async (request, reply) => {
    const { user, booking } = await own(request);
    ctx.limit(`photo:${user.id}`, 100, 3600);
    const image = await processPhoto((await readUpload(request)).data);
    const key = `bookings/${booking.id}/${randomUUID()}.webp`;
    await ctx.storage.put(key, image);
    try {
      await ctx.db.transaction(async (tx) => {
        await lockBooking(tx, booking.id);
        const [dispute] = await tx
          .select()
          .from(s.disputes)
          .where(and(eq(s.disputes.bookingId, booking.id), eq(s.disputes.status, "open")));
        if (!dispute) throw notAllowed();
        if (dispute.evidenceKeys.length >= MAX_PHOTOS) {
          throw new AppError(409, "too_many_photos", `En fazla ${MAX_PHOTOS} fotoğraf eklenebilir.`);
        }
        await tx.update(s.disputes).set({ evidenceKeys: [...dispute.evidenceKeys, key] }).where(eq(s.disputes.id, dispute.id));
      });
    } catch (err) {
      await ctx.storage.remove(key);
      throw err;
    }
    return reply.code(201).send();
  });

  app.get("/bookings/:id/files/:name", async (request, reply) => {
    const { booking } = await own(request, { adminToo: true });
    const { name } = request.params as { name: string };
    if (!/^[0-9a-f-]{36}\.webp$/.test(name)) throw notFound();
    const data = await ctx.storage.get(`bookings/${booking.id}/${name}`);
    if (!data) throw notFound();
    reply.header("content-type", "image/webp");
    return reply.send(data);
  });
}

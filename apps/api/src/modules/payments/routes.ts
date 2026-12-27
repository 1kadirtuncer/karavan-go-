import { and, asc, desc, eq, inArray, lt, schema as s } from "@karavan/db";
import { type AdminPayments, decisionSchema, today } from "@karavan/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { Context } from "../../context";
import type { TestProvider } from "../../integrations/payments/test";
import { AppError } from "../../lib/errors";
import { idParam, notFound } from "../../lib/params";
import { parse } from "../../lib/validate";
import { requireAdmin } from "../auth/sessions";
import { notify } from "../bookings/notify";
import { applyCheckout, livePayment, lockBooking, releaseDates, setPayment, settle } from "../bookings/settle";
import { bookingPhotoUrl } from "../bookings/views";

/** Ödeme kuruluşundan gelen istekler başka bir adresten gelir; Origin denetimi uygulanmaz. */
export const PROVIDER_PATHS = ["/api/v1/payments/iyzico/callback", "/api/v1/webhooks/iyzico"];

export async function paymentRoutes(app: FastifyInstance, ctx: Context) {
  app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_req, body, done) => {
    done(null, Object.fromEntries(new URLSearchParams(body as string)));
  });
  const tokenSchema = z.object({ token: z.string().min(1).max(200) });

  /**
   * Gelen bilgiye güvenilmez: yalnızca jeton alınır, sonuç kuruluşa sorulur.
   * Tarayıcı kiralama sayfasına yönlendirilir.
   */
  async function back(reply: FastifyReply, token: string) {
    const bookingId = await applyCheckout(ctx, token).catch((err) => {
      reply.log.error({ err }, "ödeme sonucu işlenemedi; arka plan işi yeniden soracak");
      return null;
    });
    const path = bookingId ? `/kiralamalarim/${bookingId}` : "/kiralamalarim";
    return reply.redirect(new URL(path, ctx.config.WEB_URL).toString(), 303);
  }

  app.post("/payments/iyzico/callback", async (request, reply) => back(reply, parse(tokenSchema, request.body).token));

  app.post("/webhooks/iyzico", async (request, reply) => {
    const parsed = tokenSchema.safeParse(request.body);
    if (parsed.success) await applyCheckout(ctx, parsed.data.token);
    return reply.code(200).send();
  });

  // Deneme ödeme sayfası; yalnızca deneme sürücüsünde vardır.
  if (ctx.payments.name === "test") {
    const provider = ctx.payments as TestProvider;
    app.get("/payments/test/:token", async (request) => {
      const form = provider.form((request.params as { token: string }).token);
      if (!form) throw notFound();
      return { amount: form.amount };
    });
    app.post("/payments/test/:token", async (request) => {
      const { token } = request.params as { token: string };
      if (!provider.pay(token)) throw notFound();
      const bookingId = await applyCheckout(ctx, token);
      return { bookingId };
    });
  }

  app.get("/admin/payments", async (request): Promise<AdminPayments> => {
    await requireAdmin(ctx, request);
    const disputes = await ctx.db
      .select({ d: s.disputes, b: s.bookings, u: s.users })
      .from(s.disputes)
      .innerJoin(s.bookings, eq(s.bookings.id, s.disputes.bookingId))
      .innerJoin(s.users, eq(s.users.id, s.disputes.openedBy))
      .where(eq(s.disputes.status, "open"))
      .orderBy(asc(s.disputes.createdAt));
    const stuck = await ctx.db
      .select({ b: s.bookings, l: s.listings })
      .from(s.bookings)
      .innerJoin(s.listings, eq(s.listings.id, s.bookings.listingId))
      .where(and(eq(s.bookings.status, "confirmed"), lt(s.bookings.endsOn, today())));
    const pendingRefunds = await ctx.db
      .select({ r: s.refunds, p: s.payments })
      .from(s.refunds)
      .innerJoin(s.payments, eq(s.payments.id, s.refunds.paymentId))
      .where(inArray(s.refunds.status, ["pending", "failed"]))
      .orderBy(desc(s.refunds.createdAt))
      .limit(50);
    const payments = await ctx.db
      .select({ p: s.payments, l: s.listings })
      .from(s.payments)
      .innerJoin(s.bookings, eq(s.bookings.id, s.payments.bookingId))
      .innerJoin(s.listings, eq(s.listings.id, s.bookings.listingId))
      .where(inArray(s.payments.status, ["held", "approved", "transferred", "refunded"]))
      .orderBy(desc(s.payments.createdAt))
      .limit(50);
    return {
      disputes: disputes.map(({ d, b, u }) => ({
        id: d.id,
        bookingId: b.id,
        reason: d.reason,
        openedBy: `${u.firstName} ${u.lastName} (${u.id === b.ownerId ? "sahip" : "kiracı"})`,
        amount: b.rentAmount,
        evidence: d.evidenceKeys.map((k) => bookingPhotoUrl(b.id, k)),
      })),
      stuck: stuck.map(({ b, l }) => ({ bookingId: b.id, title: l.title, from: b.startsOn, to: b.endsOn, amount: b.rentAmount })),
      pendingRefunds: pendingRefunds
        .filter(({ r }) => r.status === "pending")
        .map(({ r, p }) => ({ id: r.id, bookingId: p.bookingId, amount: r.amount, createdAt: r.createdAt.toISOString() })),
      payments: payments.map(({ p, l }) => ({
        bookingId: p.bookingId,
        title: l.title,
        amount: p.amount,
        status: p.status,
        createdAt: p.createdAt.toISOString(),
      })),
    };
  });

  /**
   * Yönetici kararı. "renter": tamamı iade edilir. "owner": ödeme sahibine onaylanır.
   * Hem itirazlarda hem teslim kaydı olmadan süresi geçen kiralamalarda kullanılır.
   */
  app.post("/admin/bookings/:id/decision", async (request, reply) => {
    const admin = await requireAdmin(ctx, request);
    const id = idParam(request.params);
    const { favor, note } = parse(decisionSchema, request.body);
    const booking = await ctx.db.transaction(async (tx) => {
      const booking = await lockBooking(tx, id);
      if (!booking) throw notFound();
      const payment = await livePayment(tx, id);
      const [dispute] = await tx
        .select()
        .from(s.disputes)
        .where(and(eq(s.disputes.bookingId, id), eq(s.disputes.status, "open")));
      const stuck = booking.status === "confirmed" && booking.endsOn < today();
      // Aktarılmamış her ödeme için yönetici iade kararı verebilir.
      const reversal = favor === "renter" && (payment?.status === "held" || payment?.status === "approved");
      if (!payment || !(dispute || stuck || reversal)) {
        throw new AppError(409, "not_allowed", "Bu kiralama için verilecek bir karar yok.");
      }
      if (payment.status === "approved") {
        if (favor !== "renter") throw new AppError(409, "not_allowed", "Ödeme zaten sahibine onaylanmış.");
        await ctx.payments.disapprove(payment.providerTransactionId!);
        await setPayment(tx, payment, "held", "onay geri çekildi");
      }
      if (dispute) {
        await tx
          .update(s.disputes)
          .set({
            status: favor === "renter" ? "renter_favored" : "owner_favored",
            decisionNote: note,
            decidedBy: admin.id,
            decidedAt: new Date(),
          })
          .where(eq(s.disputes.id, dispute.id));
      }
      const notStarted = booking.status === "confirmed";
      await tx
        .update(s.bookings)
        .set({
          ...(notStarted || (favor === "renter" && booking.status === "active")
            ? { status: "cancelled" as const, cancelledBy: admin.id, cancelReason: note }
            : {}),
          // Teslimden sonra sahip haklıysa olağan akış sürer (refundDue boş kalır).
          refundDue: favor === "renter" ? payment.amount : notStarted ? 0 : null,
        })
        .where(eq(s.bookings.id, id));
      if (notStarted) await releaseDates(tx, id);
      return booking;
    });
    for (const userId of [booking.renterId, booking.ownerId]) notify(ctx, userId, id, "Kiralamanız için karar verildi");
    await settle(ctx, id).catch((err) => request.log.error({ err }, "karar uygulanamadı; arka plan işi yeniden deneyecek"));
    return reply.code(204).send();
  });

  /** Ağ hatasıyla sonucu bilinmeyen iade: yönetici kuruluş panelinden bakıp işaretler. */
  app.post("/admin/refunds/:id/outcome", async (request, reply) => {
    await requireAdmin(ctx, request);
    const { succeeded } = parse(z.object({ succeeded: z.boolean() }), request.body);
    const [refund] = await ctx.db
      .update(s.refunds)
      .set({ status: succeeded ? "succeeded" : "failed" })
      .where(and(eq(s.refunds.id, idParam(request.params)), eq(s.refunds.status, "pending")))
      .returning();
    if (!refund) throw notFound();
    const [payment] = await ctx.db.select().from(s.payments).where(eq(s.payments.id, refund.paymentId));
    await settle(ctx, payment!.bookingId);
    return reply.code(204).send();
  });
}

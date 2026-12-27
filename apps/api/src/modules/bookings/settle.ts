import { randomUUID } from "node:crypto";
import { and, eq, type Db, inArray, ne, schema as s, sql } from "@karavan/db";
import { DISPUTE_HOURS, PAYMENT_TRANSITIONS, type PaymentStatus, today } from "@karavan/shared";
import type { Context } from "../../context";
import { ProviderRejected } from "../../integrations/payments/types";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Booking = typeof s.bookings.$inferSelect;
export type Payment = typeof s.payments.$inferSelect;

/** Kiralamaya ait bütün para ve durum işlemleri bu kilitle sıraya girer. */
export async function lockBooking(tx: Tx, id: string): Promise<Booking> {
  const [booking] = await tx.select().from(s.bookings).where(eq(s.bookings.id, id)).for("no key update");
  return booking!;
}

export async function setPayment(
  tx: Tx,
  payment: Payment,
  to: PaymentStatus,
  source: string,
  set: Partial<typeof s.payments.$inferInsert> = {},
  raw?: unknown,
) {
  if (!(PAYMENT_TRANSITIONS[payment.status] as readonly string[]).includes(to)) {
    throw new Error(`Geçersiz ödeme geçişi: ${payment.status} → ${to}`);
  }
  await tx.update(s.payments).set({ ...set, status: to }).where(eq(s.payments.id, payment.id));
  await tx
    .insert(s.paymentEvents)
    .values({ paymentId: payment.id, fromStatus: payment.status, toStatus: to, source, rawResponse: raw ?? null });
  payment.status = to;
}

export const livePayment = async (tx: Tx | Db, bookingId: string) =>
  (
    await tx
      .select()
      .from(s.payments)
      .where(and(eq(s.payments.bookingId, bookingId), ne(s.payments.status, "failed")))
  )[0];

export async function releaseDates(tx: Tx, bookingId: string) {
  await tx.delete(s.calendarBlocks).where(eq(s.calendarBlocks.bookingId, bookingId));
}

/** İade toplamı; sonucu bilinmeyen (pending) iadeler de sayılır ki ikinci kez gönderilmesin. */
export async function refundTotals(tx: Tx | Db, paymentId: string) {
  const rows = await tx.select().from(s.refunds).where(eq(s.refunds.paymentId, paymentId));
  const sum = (status: string) => rows.filter((r) => r.status === status).reduce((a, r) => a + r.amount, 0);
  return { succeeded: sum("succeeded"), pending: sum("pending"), failures: rows.filter((r) => r.status === "failed").length };
}

const MAX_REFUND_ATTEMPTS = 5;

/** Kiracıya borçlu olunan iadeyi gönderir. Kayıt, istekten önce yazılır. */
async function sendRefund(ctx: Context, bookingId: string) {
  const prepared = await ctx.db.transaction(async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    const payment = await livePayment(tx, bookingId);
    if (!booking.refundDue || payment?.status !== "held") return null;
    const totals = await refundTotals(tx, payment.id);
    const amount = booking.refundDue - totals.succeeded - totals.pending;
    if (amount <= 0 || totals.pending || totals.failures >= MAX_REFUND_ATTEMPTS) return null;
    const [refund] = await tx
      .insert(s.refunds)
      .values({ paymentId: payment.id, amount, reason: booking.cancelReason ?? "İptal", idempotencyKey: randomUUID() })
      .returning();
    return { payment, refund: refund! };
  });
  if (!prepared) return;
  const { payment, refund } = prepared;
  try {
    const { refundId } = await ctx.payments.refund(payment.providerTransactionId!, refund.amount, "127.0.0.1");
    await ctx.db.update(s.refunds).set({ status: "succeeded", providerRefundId: refundId }).where(eq(s.refunds.id, refund.id));
  } catch (err) {
    // Açık ret dışındaki hatalarda iade "pending" kalır; yönetici kuruluştan teyit eder.
    if (!(err instanceof ProviderRejected)) throw err;
    await ctx.db.update(s.refunds).set({ status: "failed" }).where(eq(s.refunds.id, refund.id));
    throw err;
  }
}

/**
 * Ödemeyi kiralamanın durumuna getirir. Kaç kez çağrılırsa çağrılsın aynı sonucu verir:
 * - karar varsa (refundDue) önce kiracının payı iade edilir, kalan sahibine onaylanır;
 * - karar yoksa teslimden 24 saat sonra, açık itiraz olmadan onaylanır.
 */
export async function settle(ctx: Context, bookingId: string, now = new Date()) {
  await sendRefund(ctx, bookingId);
  await ctx.db.transaction(async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    const payment = await livePayment(tx, bookingId);
    if (payment?.status !== "held") return;
    const [open] = await tx
      .select({ id: s.disputes.id })
      .from(s.disputes)
      .where(and(eq(s.disputes.bookingId, bookingId), eq(s.disputes.status, "open")));
    if (open) return;

    if (booking.refundDue !== null) {
      const totals = await refundTotals(tx, payment.id);
      if (totals.succeeded < booking.refundDue) return;
      if (totals.succeeded === payment.amount) return setPayment(tx, payment, "refunded", "iade");
    } else {
      const [pickup] = await tx
        .select()
        .from(s.handovers)
        .where(and(eq(s.handovers.bookingId, bookingId), eq(s.handovers.kind, "pickup")));
      if (!pickup?.confirmedAt || now.getTime() < pickup.confirmedAt.getTime() + DISPUTE_HOURS * 3_600_000) return;
    }
    // Kilit tutulurken onaylanır; araya itiraz veya iptal giremez.
    await ctx.payments.approve(payment.providerTransactionId!);
    await setPayment(tx, payment, "approved", "onay", { approvedAt: now });
  });
}

export async function updateCompletedRentals(tx: Tx, ownerId: string) {
  await tx.insert(s.ownerProfiles).values({ userId: ownerId }).onConflictDoNothing();
  await tx
    .update(s.ownerProfiles)
    .set({
      completedRentals: sql`(select count(*)::int from bookings where owner_id = ${ownerId} and status = 'completed')`,
    })
    .where(eq(s.ownerProfiles.userId, ownerId));
}

/** Ödeme formunun sonucunu kuruluştan sorar ve kiralamaya işler. Tekrar çağrılabilir. */
export async function applyCheckout(ctx: Context, token: string): Promise<string | null> {
  const [found] = await ctx.db.select().from(s.payments).where(eq(s.payments.checkoutToken, token));
  if (!found) return null;
  const result = await ctx.payments.checkout(token);
  if (!result.paid) return found.bookingId;

  const references = {
    providerPaymentId: result.paymentId,
    providerTransactionId: result.transactionId,
    providerFee: result.fee,
  };
  // Vazgeçilmiş bir formdan sonradan gelen ödeme geri gönderilir. İade başarılı olmadan
  // kayda işlenmez; böylece arka plan işi yeniden dener.
  if (found.status === "failed") {
    if (!found.providerPaymentId) {
      await ctx.payments.refund(result.transactionId, result.amount, "127.0.0.1");
      await ctx.db.update(s.payments).set(references).where(eq(s.payments.id, found.id));
    }
    return found.bookingId;
  }

  await ctx.db.transaction(async (tx) => {
    const booking = await lockBooking(tx, found.bookingId);
    const [payment] = await tx.select().from(s.payments).where(eq(s.payments.id, found.id));
    // Daha önce işlendiyse veya bu arada vazgeçildiyse (sonraki çağrı iade eder) dokunulmaz.
    if (payment!.status !== "pending") return;
    if (result.reference !== payment!.id || result.amount !== payment!.amount) {
      throw new Error(`Ödeme kaydı kuruluş yanıtıyla uyuşmuyor: ${payment!.id}`);
    }
    await setPayment(tx, payment!, "held", "ödeme", { ...references, heldAt: new Date() }, result.raw);
    if (booking.status === "awaiting_payment") {
      await tx.update(s.bookings).set({ status: "confirmed", respondBy: null }).where(eq(s.bookings.id, booking.id));
      await tx.update(s.calendarBlocks).set({ expiresAt: null }).where(eq(s.calendarBlocks.bookingId, booking.id));
    } else {
      await tx.update(s.bookings).set({ refundDue: payment!.amount }).where(eq(s.bookings.id, booking.id));
    }
  });
  await settle(ctx, found.bookingId);
  return found.bookingId;
}

/** Aktarımı tamamlanan onaylı ödemeleri işaretler. */
export async function reconcileTransfers(ctx: Context, now = new Date()) {
  const waiting = await ctx.db.select({ id: s.payments.id }).from(s.payments).where(eq(s.payments.status, "approved")).limit(1);
  if (!waiting.length) return;
  // Bugün ve önceki iki gün sorulur; kaçan bir çalışma sonraki günde kapanır.
  const ids = new Set<string>();
  for (const back of [0, 1, 2]) {
    for (const id of await ctx.payments.paidOut(today(new Date(now.getTime() - back * 86_400_000)))) ids.add(id);
  }
  if (!ids.size) return;
  const done = await ctx.db
    .select()
    .from(s.payments)
    .where(and(eq(s.payments.status, "approved"), inArray(s.payments.providerTransactionId, [...ids])));
  for (const found of done) {
    await ctx.db.transaction(async (tx) => {
      await lockBooking(tx, found.bookingId);
      const [payment] = await tx.select().from(s.payments).where(eq(s.payments.id, found.id));
      if (payment?.status === "approved") await setPayment(tx, payment, "transferred", "mutabakat", { transferredAt: now });
    });
  }
}

import { and, eq, gt, isNotNull, isNull, lt, or, schema as s } from "@karavan/db";
import { addDays, today } from "@karavan/shared";
import type { Context } from "../../context";
import {
  applyCheckout,
  livePayment,
  lockBooking,
  reconcileTransfers,
  releaseDates,
  setPayment,
  settle,
  updateCompletedRentals,
} from "./settle";

/** Dakikada bir çalışır; her adım tekrar edilebilir. */
export async function runJobs(ctx: Context, onError: (err: unknown) => void, now = new Date()) {
  const attempt = async (work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (err) {
      onError(err);
    }
  };

  // Geri dönmeyen ödeme formları (tarayıcı kapandıysa) kuruluştan sorulur. Vazgeçilen formlar da
  // bir gün boyunca izlenir; sonradan ödenirse para geri gönderilir.
  const pending = await ctx.db
    .select()
    .from(s.payments)
    .where(
      and(
        isNotNull(s.payments.checkoutToken),
        or(
          eq(s.payments.status, "pending"),
          and(
            eq(s.payments.status, "failed"),
            isNull(s.payments.providerPaymentId),
            gt(s.payments.createdAt, new Date(now.getTime() - 86_400_000)),
          ),
        ),
      ),
    );
  for (const p of pending) await attempt(() => applyCheckout(ctx, p.checkoutToken!));

  // Süresi dolan talepler ve ödenmeyen kabuller.
  const stale = await ctx.db
    .select({ id: s.bookings.id })
    .from(s.bookings)
    .where(
      and(
        or(eq(s.bookings.status, "requested"), eq(s.bookings.status, "awaiting_payment")),
        lt(s.bookings.respondBy, now),
      ),
    );
  for (const { id } of stale) {
    await attempt(() =>
      ctx.db.transaction(async (tx) => {
        const booking = await lockBooking(tx, id);
        if (!["requested", "awaiting_payment"].includes(booking.status) || booking.respondBy! >= now) return;
        const payment = await livePayment(tx, id);
        if (payment?.status === "pending") await setPayment(tx, payment, "failed", "süre doldu");
        else if (payment) return;
        await tx.update(s.bookings).set({ status: "expired" }).where(eq(s.bookings.id, id));
        await releaseDates(tx, id);
      }),
    );
  }

  // Sahip iadeyi kaydetmediyse kiralama, bitişten iki gün sonra tamamlanmış sayılır.
  const overdue = await ctx.db
    .select({ id: s.bookings.id })
    .from(s.bookings)
    .where(and(eq(s.bookings.status, "active"), lt(s.bookings.endsOn, addDays(today(now), -1))));
  for (const { id } of overdue) {
    await attempt(() =>
      ctx.db.transaction(async (tx) => {
        const booking = await lockBooking(tx, id);
        if (booking.status !== "active") return;
        await tx.update(s.bookings).set({ status: "completed" }).where(eq(s.bookings.id, id));
        await updateCompletedRentals(tx, booking.ownerId);
      }),
    );
  }

  const held = await ctx.db
    .select({ id: s.payments.bookingId })
    .from(s.payments)
    .where(eq(s.payments.status, "held"));
  for (const { id } of held) await attempt(() => settle(ctx, id, now));

  await attempt(() => reconcileTransfers(ctx, now));
}

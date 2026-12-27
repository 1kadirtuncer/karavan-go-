import { type Db, eq, inArray, schema as s, sql } from "@karavan/db";
import {
  type BookingDetail,
  type BookingRole,
  type BookingSummary,
  cancellationRefund,
  DISPUTE_HOURS,
  estimatedPayout,
  today,
} from "@karavan/shared";
import type { Context } from "../../context";
import { handoverCode } from "../../lib/crypto";
import type { User } from "../auth/sessions";
import { displayName, photoUrl } from "../listings/views";
import { toReview } from "../reviews/views";
import { type Booking, livePayment, refundTotals, type Tx } from "./settle";

export const bookingPhotoUrl = (bookingId: string, key: string) =>
  `/api/v1/bookings/${bookingId}/files/${key.split("/").at(-1)}`;

export async function summaries(ctx: Context, user: User, rows: Booking[]): Promise<BookingSummary[]> {
  if (!rows.length) return [];
  const [listings, people] = await Promise.all([
    ctx.db
      .select({
        id: s.listings.id,
        title: s.listings.title,
        code: s.vehicles.code,
        cover: sql<string | null>`(select file_key from listing_photos p where p.listing_id = ${s.listings.id}
          order by p.is_cover desc, p.position, p.created_at limit 1)`,
      })
      .from(s.listings)
      .innerJoin(s.vehicles, eq(s.vehicles.id, s.listings.vehicleId))
      .where(inArray(s.listings.id, rows.map((b) => b.listingId))),
    ctx.db
      .select()
      .from(s.users)
      .where(inArray(s.users.id, rows.flatMap((b) => [b.renterId, b.ownerId]))),
  ]);
  return rows.map((b) => {
    const role: BookingRole = b.ownerId === user.id ? "owner" : "renter";
    const listing = listings.find((l) => l.id === b.listingId)!;
    const other = people.find((p) => p.id === (role === "owner" ? b.renterId : b.ownerId))!;
    return {
      id: b.id,
      role,
      status: b.status,
      from: b.startsOn,
      to: b.endsOn,
      amount: b.rentAmount,
      listing: {
        id: listing.id,
        title: listing.title,
        vehicleCode: listing.code ?? "",
        coverUrl: listing.cover ? photoUrl(listing.cover) : null,
      },
      otherName: displayName(other),
    };
  });
}

/** Hangi işlemlerin yapılabileceği tek yerde belirlenir; API uçları da bunu kullanır. */
export async function bookingState(db: Db | Tx, user: User, booking: Booking, now = new Date()) {
  const role: BookingRole = booking.ownerId === user.id ? "owner" : "renter";
  const [payment, handovers, disputes, reviews] = await Promise.all([
    livePayment(db, booking.id),
    db.select().from(s.handovers).where(eq(s.handovers.bookingId, booking.id)),
    db.select().from(s.disputes).where(eq(s.disputes.bookingId, booking.id)).orderBy(s.disputes.createdAt),
    db.select().from(s.reviews).where(eq(s.reviews.bookingId, booking.id)),
  ]);
  const pickup = handovers.find((h) => h.kind === "pickup");
  const dispute = disputes.at(-1);
  const review = reviews[0];
  const day = today(now);
  const { status } = booking;
  const disputeWindow =
    !pickup?.confirmedAt || now.getTime() < pickup.confirmedAt.getTime() + DISPUTE_HOURS * 3_600_000;
  const started = day >= booking.startsOn;
  const actions = {
    accept: role === "owner" && status === "requested" && booking.respondBy! > now,
    cancel:
      dispute?.status !== "open" &&
      (status === "requested" ? role === "renter" : status === "awaiting_payment" || status === "confirmed"),
    pay: role === "renter" && status === "awaiting_payment" && booking.respondBy! > now,
    pickup: role === "owner" && status === "confirmed" && started && day < booking.endsOn && dispute?.status !== "open",
    return: role === "owner" && status === "active",
    dispute:
      ["confirmed", "active", "completed"].includes(status) &&
      started &&
      disputeWindow &&
      payment?.status === "held" &&
      booking.refundDue === null &&
      !dispute,
    addPhoto: (status === "confirmed" && started ? ["pickup"] : status === "active" ? ["return"] : []) as (
      | "pickup"
      | "return"
    )[],
    review: role === "renter" && status === "completed" && !review,
    reply: role === "owner" && !!review && review.ownerReply === null,
  };
  return { role, payment, handovers, pickup, dispute, review, actions };
}

export async function detail(ctx: Context, user: User, booking: Booking): Promise<BookingDetail> {
  const [summary] = await summaries(ctx, user, [booking]);
  const { role, payment, handovers, dispute, review, actions } = await bookingState(ctx.db, user, booking);
  const otherId = role === "owner" ? booking.renterId : booking.ownerId;
  const [other] = await ctx.db.select().from(s.users).where(eq(s.users.id, otherId));
  const paid = payment && payment.status !== "pending";
  const totals = paid ? await refundTotals(ctx.db, payment.id) : null;
  const kind = booking.status === "confirmed" ? "pickup" : booking.status === "active" ? "return" : null;
  const showCode = role === "renter" && kind && today() >= booking.startsOn;
  return {
    ...summary!,
    guests: booking.guests,
    nights: booking.priceBreakdown,
    respondBy: booking.respondBy?.toISOString() ?? null,
    cancelReason: booking.cancelReason,
    otherId,
    otherPhone: ["confirmed", "active"].includes(booking.status) ? other!.phone : null,
    payment: paid
      ? {
          status: payment.status,
          refunded: totals!.succeeded,
          refundPending: totals!.pending > 0 || (booking.refundDue ?? 0) > totals!.succeeded,
          estimatedPayout:
            role === "owner" && payment.heldAt && ["held", "approved"].includes(payment.status)
              ? estimatedPayout(today(payment.heldAt))
              : null,
        }
      : null,
    code: showCode ? { kind, value: handoverCode(ctx.config.APP_SECRET, booking.id, kind) } : null,
    handovers: handovers.map((h) => ({
      kind: h.kind,
      confirmedAt: h.confirmedAt?.toISOString() ?? null,
      odometerKm: h.odometerKm,
      fuelPercent: h.fuelPercent,
      photos: h.photoKeys.map((k) => bookingPhotoUrl(booking.id, k)),
    })),
    dispute: dispute
      ? {
          id: dispute.id,
          status: dispute.status,
          reason: dispute.reason,
          mine: dispute.openedBy === user.id,
          decisionNote: dispute.decisionNote,
          evidence: dispute.evidenceKeys.map((k) => bookingPhotoUrl(booking.id, k)),
        }
      : null,
    review: review ? toReview(review, role === "renter" ? user : other!) : null,
    actions,
    refundIfCancelled:
      actions.cancel && booking.status === "confirmed" && payment?.status === "held"
        ? cancellationRefund(payment.amount, booking.startsOn, today(), role)
        : null,
  };
}

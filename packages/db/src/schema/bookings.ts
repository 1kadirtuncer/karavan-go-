import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { id, time, timestamps } from "./columns";
import { users } from "./users";
import { listings } from "./vehicles";

export const bookingStatus = pgEnum("booking_status", [
  "requested",
  "awaiting_payment",
  "confirmed",
  "active",
  "completed",
  "rejected",
  "expired",
  "cancelled",
]);
export const paymentStatus = pgEnum("payment_status", [
  "pending",
  "held",
  "approved",
  "transferred",
  "refunded",
  "failed",
]);
export const handoverKind = pgEnum("handover_kind", ["pickup", "return"]);
export const refundStatus = pgEnum("refund_status", ["pending", "succeeded", "failed"]);
export const disputeStatus = pgEnum("dispute_status", ["open", "owner_favored", "renter_favored", "withdrawn"]);

export const bookings = pgTable(
  "bookings",
  {
    id: id(),
    listingId: uuid("listing_id")
      .notNull()
      .references((): AnyPgColumn => listings.id),
    renterId: uuid("renter_id")
      .notNull()
      .references(() => users.id),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    guests: smallint("guests").notNull(),
    /** Kiralama anında dondurulan toplam kira, kuruş */
    rentAmount: integer("rent_amount").notNull(),
    priceBreakdown: jsonb("price_breakdown").$type<{ date: string; price: number }[]>().notNull(),
    status: bookingStatus("status").notNull().default("requested"),
    respondBy: time("respond_by"),
    /** İptal veya karar sonrası kiracıya dönmesi gereken tutar; karar yoksa boş */
    refundDue: integer("refund_due"),
    cancelledBy: uuid("cancelled_by").references(() => users.id),
    cancelReason: text("cancel_reason"),
    ...timestamps,
  },
  (t) => [
    index("bookings_listing_idx").on(t.listingId),
    index("bookings_renter_idx").on(t.renterId),
    index("bookings_owner_idx").on(t.ownerId),
    check("bookings_dates", sql`${t.endsOn} > ${t.startsOn}`),
    check("bookings_parties", sql`${t.renterId} <> ${t.ownerId}`),
    check("bookings_guests", sql`${t.guests} > 0`),
    check("bookings_amount", sql`${t.rentAmount} > 0`),
    check("bookings_refund_due", sql`${t.refundDue} between 0 and ${t.rentAmount}`),
  ],
);

export const handovers = pgTable(
  "handovers",
  {
    id: id(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id),
    kind: handoverKind("kind").notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    odometerKm: integer("odometer_km"),
    fuelPercent: smallint("fuel_percent"),
    photoKeys: jsonb("photo_keys").$type<string[]>().notNull().default([]),
    confirmedAt: time("confirmed_at"),
    ...timestamps,
  },
  (t) => [
    unique("handovers_booking_kind").on(t.bookingId, t.kind),
    check("handovers_fuel", sql`${t.fuelPercent} between 0 and 100`),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: id(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id),
    /** Kiracının ödediği tutar, kuruş */
    amount: integer("amount").notNull(),
    /** Sahibin IBAN'ına gidecek tutar. %0 komisyon: her zaman ödenen tutara eşittir. */
    ownerAmount: integer("owner_amount").notNull(),
    /** Ödeme kuruluşunun platformdan aldığı ücret */
    providerFee: integer("provider_fee"),
    status: paymentStatus("status").notNull().default("pending"),
    provider: text("provider").notNull().default("iyzico"),
    providerPaymentId: text("provider_payment_id").unique(),
    providerTransactionId: text("provider_transaction_id").unique(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    /** Ödeme formunun jetonu; sonuç bununla sorulur */
    checkoutToken: text("checkout_token").unique(),
    checkoutUrl: text("checkout_url"),
    heldAt: time("held_at"),
    approvedAt: time("approved_at"),
    transferredAt: time("transferred_at"),
    ...timestamps,
  },
  (t) => [
    index("payments_booking_idx").on(t.bookingId),
    index("payments_status_idx").on(t.status),
    check("payments_amount", sql`${t.amount} > 0`),
    check("payments_zero_commission", sql`${t.ownerAmount} = ${t.amount}`),
  ],
);

/** Yalnızca ekleme yapılır; değiştirme ve silmeyi veritabanı reddeder. */
export const paymentEvents = pgTable(
  "payment_events",
  {
    id: id(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id),
    fromStatus: paymentStatus("from_status"),
    toStatus: paymentStatus("to_status").notNull(),
    source: text("source").notNull(),
    rawResponse: jsonb("raw_response"),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [index("payment_events_payment_idx").on(t.paymentId, t.createdAt)],
);

export const refunds = pgTable(
  "refunds",
  {
    id: id(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id),
    amount: integer("amount").notNull(),
    reason: text("reason").notNull(),
    status: refundStatus("status").notNull().default("pending"),
    providerRefundId: text("provider_refund_id").unique(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    ...timestamps,
  },
  (t) => [index("refunds_payment_idx").on(t.paymentId), check("refunds_amount", sql`${t.amount} > 0`)],
);

export const disputes = pgTable(
  "disputes",
  {
    id: id(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id),
    openedBy: uuid("opened_by")
      .notNull()
      .references(() => users.id),
    reason: text("reason").notNull(),
    evidenceKeys: jsonb("evidence_keys").$type<string[]>().notNull().default([]),
    status: disputeStatus("status").notNull().default("open"),
    decisionNote: text("decision_note"),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: time("decided_at"),
    ...timestamps,
  },
  (t) => [index("disputes_booking_idx").on(t.bookingId)],
);

export const reviews = pgTable(
  "reviews",
  {
    id: id(),
    bookingId: uuid("booking_id")
      .notNull()
      .unique()
      .references(() => bookings.id),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listings.id),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id),
    renterId: uuid("renter_id")
      .notNull()
      .references(() => users.id),
    rating: smallint("rating").notNull(),
    comment: text("comment").notNull().default(""),
    ownerReply: text("owner_reply"),
    ownerRepliedAt: time("owner_replied_at"),
    ...timestamps,
  },
  (t) => [
    index("reviews_listing_idx").on(t.listingId, t.createdAt),
    index("reviews_owner_idx").on(t.ownerId),
    check("reviews_rating", sql`${t.rating} between 1 and 5`),
  ],
);

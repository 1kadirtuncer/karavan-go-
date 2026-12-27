import { sql } from "drizzle-orm";
import {
  check,
  date,
  geometry,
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
import { bookings } from "./bookings";
import { id, time, timestamps } from "./columns";
import { users } from "./users";
import { listings } from "./vehicles";

export const campsiteStatus = pgEnum("campsite_status", ["draft", "active", "ended"]);
export const aiRole = pgEnum("ai_role", ["user", "assistant"]);

export const conversations = pgTable(
  "conversations",
  {
    id: id(),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listings.id),
    renterId: uuid("renter_id")
      .notNull()
      .references(() => users.id),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id),
    lastMessageAt: time("last_message_at"),
    ...timestamps,
  },
  (t) => [
    unique("conversations_listing_renter").on(t.listingId, t.renterId),
    index("conversations_renter_idx").on(t.renterId, t.lastMessageAt),
    index("conversations_owner_idx").on(t.ownerId, t.lastMessageAt),
    check("conversations_parties", sql`${t.renterId} <> ${t.ownerId}`),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: id(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => users.id),
    body: text("body").notNull(),
    readAt: time("read_at"),
    ...timestamps,
  },
  (t) => [
    index("messages_conversation_idx").on(t.conversationId, t.createdAt),
    check("messages_body", sql`length(${t.body}) between 1 and 4000`),
  ],
);

export const campsites = pgTable(
  "campsites",
  {
    id: id(),
    operatorId: uuid("operator_id").references(() => users.id),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    location: geometry("location", { type: "point", mode: "xy", srid: 4326 }).notNull(),
    city: text("city").notNull(),
    district: text("district").notNull(),
    amenities: text("amenities").array().notNull().default(sql`'{}'::text[]`),
    discountPercent: smallint("discount_percent").notNull(),
    photoKeys: jsonb("photo_keys").$type<string[]>().notNull().default([]),
    phone: text("phone"),
    agreementEndsOn: date("agreement_ends_on"),
    status: campsiteStatus("status").notNull().default("draft"),
    ...timestamps,
  },
  (t) => [
    index("campsites_location_idx").using("gist", t.location),
    check("campsites_discount", sql`${t.discountPercent} between 1 and 100`),
  ],
);

export const discountUses = pgTable(
  "discount_uses",
  {
    id: id(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id),
    campsiteId: uuid("campsite_id")
      .notNull()
      .references(() => campsites.id),
    vehicleCode: text("vehicle_code").notNull(),
    discountPercent: smallint("discount_percent").notNull(),
    usedOn: date("used_on").notNull(),
    verifiedBy: uuid("verified_by")
      .notNull()
      .references(() => users.id),
    ...timestamps,
  },
  (t) => [unique("discount_uses_once_a_day").on(t.bookingId, t.campsiteId, t.usedOn)],
);

export const aiThreads = pgTable(
  "ai_threads",
  {
    id: id(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    /** Giriş yapmamış ziyaretçinin çerezindeki jetonun özeti */
    visitorHash: text("visitor_hash"),
    title: text("title"),
    preferences: jsonb("preferences")
      .$type<{ route?: string; guests?: number; from?: string; to?: string; budget?: number }>()
      .notNull()
      .default({}),
    ...timestamps,
  },
  (t) => [
    index("ai_threads_user_idx").on(t.userId),
    check("ai_threads_has_owner", sql`${t.userId} is not null or ${t.visitorHash} is not null`),
  ],
);

export const aiMessages = pgTable(
  "ai_messages",
  {
    id: id(),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => aiThreads.id, { onDelete: "cascade" }),
    role: aiRole("role").notNull(),
    content: jsonb("content").notNull(),
    listingIds: uuid("listing_ids").array().notNull().default(sql`'{}'::uuid[]`),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    ...timestamps,
  },
  (t) => [index("ai_messages_thread_idx").on(t.threadId, t.createdAt)],
);

import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  geometry,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { bookings } from "./bookings";
import { daterange, id, time, timestamps } from "./columns";
import { users } from "./users";

export const vehicleType = pgEnum("vehicle_type", [
  "alcove",
  "campervan",
  "integrated",
  "semi_integrated",
  "towed",
]);
export const vehicleStatus = pgEnum("vehicle_status", ["draft", "submitted", "approved", "rejected", "suspended"]);
export const listingStatus = pgEnum("listing_status", ["draft", "published", "paused", "archived"]);
export const transmission = pgEnum("transmission", ["manual", "automatic"]);
export const fuelType = pgEnum("fuel_type", ["diesel", "petrol", "lpg", "hybrid", "electric"]);
export const calendarBlockKind = pgEnum("calendar_block_kind", ["booking", "owner"]);

export const vehicles = pgTable(
  "vehicles",
  {
    id: id(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id),
    /** KRV-0042. Onay anında veritabanı tarafından verilir, sonra değişmez. */
    code: text("code").unique(),
    plate: text("plate").notNull(),
    type: vehicleType("type").notNull(),
    brand: text("brand").notNull(),
    model: text("model").notNull(),
    modelYear: smallint("model_year").notNull(),
    /** Ruhsattaki gövde kodu. Kamp taşıtı için "SA" olmalı. */
    bodyCode: text("body_code"),
    maxMassKg: integer("max_mass_kg").notNull(),
    status: vehicleStatus("status").notNull().default("draft"),
    reviewNote: text("review_note"),
    approvedAt: time("approved_at"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("vehicles_plate_key").on(t.plate).where(sql`${t.status} in ('approved', 'suspended')`),
    index("vehicles_owner_idx").on(t.ownerId),
    index("vehicles_status_idx").on(t.status),
    check("vehicles_mass", sql`${t.maxMassKg} between 100 and 20000`),
    check("vehicles_approved_has_code", sql`${t.status} <> 'approved' or ${t.code} is not null`),
    check(
      "vehicles_motor_needs_sa",
      sql`${t.status} <> 'approved' or ${t.type} = 'towed' or ${t.bodyCode} is not distinct from 'SA'`,
    ),
  ],
);

/** Bütün para alanları kuruş cinsindendir. */
export const listings = pgTable(
  "listings",
  {
    id: id(),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    dailyPrice: integer("daily_price").notNull(),
    depositInfo: integer("deposit_info"),
    minDays: smallint("min_days").notNull().default(1),
    rules: text("rules").notNull().default(""),
    location: geometry("location", { type: "point", mode: "xy", srid: 4326 }).notNull(),
    city: text("city").notNull(),
    district: text("district").notNull(),
    status: listingStatus("status").notNull().default("draft"),
    ratingAverage: numeric("rating_average", { precision: 3, scale: 2 }),
    ratingCount: integer("rating_count").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("listings_one_published").on(t.vehicleId).where(sql`${t.status} = 'published'`),
    index("listings_location_idx").using("gist", t.location),
    index("listings_status_price_idx").on(t.status, t.dailyPrice),
    check("listings_price", sql`${t.dailyPrice} > 0`),
    check("listings_deposit", sql`${t.depositInfo} >= 0`),
    check("listings_min_days", sql`${t.minDays} between 1 and 90`),
  ],
);

export const listingSpecs = pgTable("listing_specs", {
  listingId: uuid("listing_id")
    .primaryKey()
    .references(() => listings.id, { onDelete: "cascade" }),
  beds: smallint("beds").notNull(),
  seats: smallint("seats"),
  transmission: transmission("transmission"),
  fuel: fuelType("fuel"),
  freshWaterL: integer("fresh_water_l"),
  greyWaterL: integer("grey_water_l"),
  solarW: integer("solar_w"),
  batteryAh: integer("battery_ah"),
  hasHeating: boolean("has_heating").notNull().default(false),
  hasAirConditioning: boolean("has_air_conditioning").notNull().default(false),
  hasToilet: boolean("has_toilet").notNull().default(false),
  hasShower: boolean("has_shower").notNull().default(false),
  hasKitchen: boolean("has_kitchen").notNull().default(false),
  petsAllowed: boolean("pets_allowed").notNull().default(false),
  ...timestamps,
});

export const listingPhotos = pgTable(
  "listing_photos",
  {
    id: id(),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    fileKey: text("file_key").notNull(),
    position: smallint("position").notNull().default(0),
    isCover: boolean("is_cover").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index("listing_photos_listing_idx").on(t.listingId, t.position),
    uniqueIndex("listing_photos_one_cover").on(t.listingId).where(sql`${t.isCover}`),
  ],
);

export const priceRules = pgTable(
  "price_rules",
  {
    id: id(),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    period: daterange("period").notNull(),
    dailyPrice: integer("daily_price").notNull(),
    ...timestamps,
  },
  (t) => [check("price_rules_price", sql`${t.dailyPrice} > 0`)],
);

/** Dolu günler. Çakışmayı veritabanındaki calendar_no_overlap kısıtı engeller. */
export const calendarBlocks = pgTable(
  "calendar_blocks",
  {
    id: id(),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    bookingId: uuid("booking_id")
      .unique()
      .references((): AnyPgColumn => bookings.id, { onDelete: "cascade" }),
    period: daterange("period").notNull(),
    kind: calendarBlockKind("kind").notNull(),
    /** Ödeme beklenirken tutulan tarihlerin bırakılacağı an */
    expiresAt: time("expires_at"),
    ...timestamps,
  },
  (t) => [
    check("calendar_blocks_booking", sql`(${t.kind} = 'booking') = (${t.bookingId} is not null)`),
    check("calendar_blocks_period", sql`not isempty(${t.period}) and not lower_inf(${t.period}) and not upper_inf(${t.period})`),
  ],
);

export const favorites = pgTable(
  "favorites",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.userId, t.listingId] })],
);

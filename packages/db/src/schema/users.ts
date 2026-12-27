import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { id, time, timestamps } from "./columns";
import { vehicles } from "./vehicles";

export const userRole = pgEnum("user_role", ["member", "campsite", "admin"]);
export const reviewStatus = pgEnum("review_status", ["none", "pending", "approved", "rejected"]);
export const tokenPurpose = pgEnum("token_purpose", ["phone_verify", "password_reset"]);
export const consentKind = pgEnum("consent_kind", ["terms", "privacy_notice", "marketing"]);
export const documentKind = pgEnum("document_kind", ["identity", "driver_license", "registration", "insurance"]);
export const subMerchantType = pgEnum("sub_merchant_type", ["personal", "private_company", "limited_company"]);
export const licenseClass = pgEnum("license_class", ["B", "BE", "C1", "C1E", "C", "CE"]);

export const users = pgTable(
  "users",
  {
    id: id(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone").notNull(),
    phoneVerifiedAt: time("phone_verified_at"),
    passwordHash: text("password_hash").notNull(),
    role: userRole("role").notNull().default("member"),
    suspendedAt: time("suspended_at"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("users_email_key").on(t.email),
    // Doğrulanmamış numara başkasının üyeliğini engellememeli.
    uniqueIndex("users_verified_phone_key").on(t.phone).where(sql`${t.phoneVerifiedAt} is not null`),
    check("users_email_lowercase", sql`${t.email} = lower(${t.email})`),
    check("users_phone_format", sql`${t.phone} ~ '^\\+905[0-9]{9}$'`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: time("expires_at").notNull(),
    ...timestamps,
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** SMS kodları ve parola yenileme bağlantıları. Kodun kendisi değil özeti saklanır. */
export const verificationTokens = pgTable(
  "verification_tokens",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: tokenPurpose("purpose").notNull(),
    tokenHash: text("token_hash").notNull(),
    /** Kodun gönderildiği telefon veya e-posta */
    target: text("target").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: time("expires_at").notNull(),
    usedAt: time("used_at"),
    ...timestamps,
  },
  (t) => [
    index("verification_tokens_user_idx").on(t.userId, t.purpose, t.createdAt),
    index("verification_tokens_hash_idx").on(t.tokenHash),
  ],
);

export const ownerProfiles = pgTable(
  "owner_profiles",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    bio: text("bio").notNull().default(""),
    status: reviewStatus("status").notNull().default("none"),
    verifiedAt: time("verified_at"),
    responseMinutes: integer("response_minutes"),
    ratingAverage: numeric("rating_average", { precision: 3, scale: 2 }),
    ratingCount: integer("rating_count").notNull().default(0),
    completedRentals: integer("completed_rentals").notNull().default(0),
    ...timestamps,
  },
  (t) => [check("owner_verified_has_date", sql`${t.status} <> 'approved' or ${t.verifiedAt} is not null`)],
);

export const payoutAccounts = pgTable("payout_accounts", {
  ownerId: uuid("owner_id")
    .primaryKey()
    .references(() => ownerProfiles.userId, { onDelete: "cascade" }),
  provider: text("provider").notNull().default("iyzico"),
  subMerchantKey: text("sub_merchant_key").unique(),
  subMerchantType: subMerchantType("sub_merchant_type").notNull(),
  ibanEncrypted: text("iban_encrypted").notNull(),
  ibanLast4: text("iban_last4").notNull(),
  active: boolean("active").notNull().default(false),
  ...timestamps,
});

export const documents = pgTable(
  "documents",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    vehicleId: uuid("vehicle_id").references(() => vehicles.id, { onDelete: "cascade" }),
    kind: documentKind("kind").notNull(),
    fileKey: text("file_key").notNull(),
    status: reviewStatus("status").notNull().default("pending"),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    reviewNote: text("review_note"),
    ...timestamps,
  },
  (t) => [index("documents_user_idx").on(t.userId), index("documents_status_idx").on(t.status)],
);

export const driverLicenses = pgTable(
  "driver_licenses",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    class: licenseClass("class").notNull(),
    issuedOn: date("issued_on").notNull(),
    expiresOn: date("expires_on").notNull(),
    documentId: uuid("document_id").references(() => documents.id, { onDelete: "set null" }),
    status: reviewStatus("status").notNull().default("pending"),
    ...timestamps,
  },
  (t) => [
    index("driver_licenses_user_idx").on(t.userId),
    check("driver_licenses_dates", sql`${t.expiresOn} > ${t.issuedOn}`),
  ],
);

/** Onaylanan metnin sürümü saklanır; kayıtlar silinmez, geri çekme ayrıca işaretlenir. */
export const consents = pgTable(
  "consents",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: consentKind("kind").notNull(),
    version: text("version").notNull(),
    withdrawnAt: time("withdrawn_at"),
    ...timestamps,
  },
  (t) => [index("consents_user_idx").on(t.userId)],
);

import { sql } from "drizzle-orm";
import { type AnyPgColumn, bigint, boolean, check, doublePrecision, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { Distributor } from "../schemas/seller";

/**
 * Database tables. Every module's tables are declared in this one file so
 * migrations see the whole schema, but a module only QUERIES its own tables
 * (through its repository). Other modules go through the owning module's
 * public functions.
 */

// ---------------------------------------------------------------- auth

export const userRole = pgEnum("user_role", ["buyer", "seller", "admin"]);
/**
 * Sellers only (developer decision, 6 Dec 2026, replaces "one seller type"):
 * chosen at sign-up and fixed. A manufacturer lists products as a catalogue
 * and talks to buyers in chat (bulk orders, meetings), but never sends
 * quotations or takes orders on Muhrak.
 */
export const sellerKind = pgEnum("seller_kind", ["seller", "manufacturer"]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  fullName: text("full_name").notNull(),
  role: userRole("role").notNull(),
  /** Sellers only: "seller" (parts seller) or "manufacturer"; null for buyers and admins. */
  sellerKind: sellerKind("seller_kind"),
  /**
   * Set when the user opens the link in the verification email (or resets
   * their password, which also proves they own the inbox). Null = cannot
   * sign in yet (developer decision, 14 Nov 2026). Admins are created
   * verified from the command line.
   */
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  /**
   * Admins only: the authenticator-app key for two-factor login (22 Nov
   * 2026), AES-256-GCM encrypted with a key derived from JWT_SECRET (see
   * `auth/totp.ts`). Set from the command line (`pnpm admin 2fa`). An admin
   * without it cannot log in.
   */
  totpSecret: text("totp_secret"),
  /**
   * Buyers only (3 Dec 2026): the Google account ("sub", stable even if the
   * Gmail address changes) linked by "Continue with Google". Unique, so one
   * Google account belongs to one Muhrak account.
   */
  googleSub: text("google_sub").unique(),
  /** The 30-second step of the last accepted code, so a code works only once. */
  totpLastStep: bigint("totp_last_step", { mode: "number" }),
  /**
   * Set by an admin (29 Nov 2026): the account cannot sign in or use any
   * session, and a suspended seller is hidden from buyers. Cleared when
   * reinstated. The reasons and who did it are in the audit log too.
   */
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  /**
   * Access tokens issued before this moment are refused (Day 17, 2 Dec
   * 2026): set whenever every session of the account is ended.
   */
  sessionsValidAfter: timestamp("sessions_valid_after", { withTimezone: true }),
  suspendedReason: text("suspended_reason"),
  suspendedBy: uuid("suspended_by"),
  /**
   * A manufacturer Muhrak adds and manages from the admin console (11 Dec
   * 2026, the old muhrak.com data): no sign-in ever (a placeholder email no
   * one receives, a password hash nothing matches, refused by login, reset
   * and verification anyway), no emails, no chat, no inquiries. Hidden from
   * buyers with suspended_at.
   */
  managedAt: timestamp("managed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  // Admin "Users" list: newest first, page by (created_at, id).
  index("users_created_idx").on(table.createdAt, table.id),
  // Suspended accounts (few): the public pages leave their sellers out.
  index("users_suspended_idx").on(table.id).where(sql`${table.suspendedAt} is not null`),
  // Manufacturers (few): the Sellers directory filter.
  index("users_manufacturer_idx").on(table.id).where(sql`${table.sellerKind} = 'manufacturer'`),
  check("users_seller_kind", sql`(${table.role} = 'seller') = (${table.sellerKind} IS NOT NULL)`),
  check("users_managed_manufacturer", sql`${table.managedAt} IS NULL OR ${table.sellerKind} = 'manufacturer'`),
  // Managed manufacturers (few): left out of the admin Users and Sellers lists, listed under Manufacturers.
  index("users_managed_idx").on(table.createdAt, table.id).where(sql`${table.managedAt} is not null`),
]);

/**
 * LEGACY (10 Dec 2026): the first, one-per-buyer saved address. Replaced the
 * same day by `buyer_delivery_addresses` (up to 3, Oman format). No longer
 * read or written; kept so no saved data is lost. Drop in a later cleanup.
 */
export const buyerAddresses = pgTable(
  "buyer_addresses",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id),
    recipientName: text("recipient_name").notNull(),
    phone: text("phone").notNull(),
    addressLine: text("address_line").notNull(),
    notes: text("notes"),
    city: text("city").notNull(),
    country: text("country").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check("buyer_addresses_country", sql`${table.country} IN ('OM','AE','SA','QA','KW','BH')`)],
);

/**
 * A buyer's saved delivery addresses (Account page, 10 Dec 2026), owned by
 * the auth module: up to 3 per buyer (checked in the service under a lock on
 * the user row), at most one default (unique index). Oman only for now
 * (country 'OM'). Not a business record: orders keep their own copy of the
 * address, so the buyer may change or remove these freely.
 */
export const buyerDeliveryAddresses = pgTable(
  "buyer_delivery_addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    label: text("label"),
    recipientName: text("recipient_name").notNull(),
    /** "+968" and 8 digits. */
    phone: text("phone").notNull(),
    governorate: text("governorate").notNull(),
    wilayat: text("wilayat").notNull(),
    area: text("area").notNull(),
    way: text("way"),
    building: text("building").notNull(),
    landmark: text("landmark"),
    country: text("country").notNull().default("OM"),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The buyer's list (at most 3 rows each).
    index("buyer_delivery_addresses_user_idx").on(table.userId, table.createdAt),
    uniqueIndex("buyer_delivery_addresses_one_default").on(table.userId).where(sql`${table.isDefault}`),
    check("buyer_delivery_addresses_country", sql`${table.country} IN ('OM','AE','SA','QA','KW','BH')`),
  ],
);

/**
 * Mobile numbers a buyer has verified by SMS code (10 Dec 2026), owned by
 * the auth module. A delivery address can be saved, and used for an order,
 * only with a number its buyer verified here (when SMS_PROVIDER is on).
 */
export const buyerVerifiedPhones = pgTable(
  "buyer_verified_phones",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** "+968" and 8 digits. */
    phone: text("phone").notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.phone] })],
);

/**
 * One row per verification code sent (10 Dec 2026): the limits (cooldown,
 * per number and per buyer per day) and the monthly cap are counted from
 * here, so they hold across restarts. No code is stored (the provider keeps
 * it). Outcome: "pending" while the provider is called, then "sent" or "failed".
 */
export const phoneVerificationSends = pgTable(
  "phone_verification_sends",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    phone: text("phone").notNull(),
    outcome: text("outcome").notNull().default("pending"),
    provider: text("provider").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("phone_verification_sends_user_idx").on(table.userId, table.createdAt),
    index("phone_verification_sends_phone_idx").on(table.phone, table.createdAt),
    index("phone_verification_sends_created_idx").on(table.createdAt),
    check("phone_verification_sends_outcome", sql`${table.outcome} IN ('pending','sent','failed')`),
  ],
);

/**
 * Refresh tokens are stored as SHA-256 hashes, never in plain text.
 * A token is used once: refreshing revokes it and issues a new one.
 */
export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    /**
     * When the sign-in that started this chain of tokens happened (copied on
     * every refresh). Admin sessions end a fixed time after it, however
     * often they refresh.
     */
    sessionStartedAt: timestamp("session_started_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("refresh_tokens_user_id_idx").on(table.userId)],
);

/**
 * One-time password reset links. Only the SHA-256 hash of the token is
 * stored; the token itself exists only in the email. A token works once and
 * expires after a short time.
 */
export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("password_reset_tokens_user_id_idx").on(table.userId)],
);

/**
 * Email verification codes (6 digits, sent by email at sign-up). Stored only
 * as an HMAC bound to the user, never in plain text. Single use; only the
 * newest code of a user works (older ones are marked used when a new one is
 * sent); `attempts` counts wrong guesses and the code dies after five.
 * (The table name stays from the first version, which sent links.)
 */
export const emailVerificationTokens = pgTable(
  "email_verification_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** HMAC of "<userId>:<code>". Not unique: a 6-digit code can repeat for one user over time. */
    tokenHash: text("token_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("email_verification_tokens_user_id_idx").on(table.userId)],
);

// ---------------------------------------------------------------- background jobs

/**
 * Background jobs (emails now; AI and RFQ expiry later), kept in PostgreSQL
 * instead of Redis (developer decision, 14 Nov 2026: no Redis for now).
 * Requests only ADD a row; the worker in src/worker claims due rows with
 * FOR UPDATE SKIP LOCKED, so several API copies never run the same job.
 * `dedupeKey` is unique: adding the same job twice is a no-op. `payload` can
 * hold one-time links, so it is cleared once the job is done or has failed.
 */
export const jobStatus = pgEnum("job_status", ["pending", "running", "done", "failed"]);

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    queue: text("queue").notNull(),
    name: text("name").notNull(),
    dedupeKey: text("dedupe_key").notNull().unique(),
    payload: jsonb("payload"),
    status: jobStatus("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // The worker's query: due pending jobs, oldest first.
  (table) => [index("jobs_status_run_at_idx").on(table.status, table.runAt)],
);

// ---------------------------------------------------------------- upload

/**
 * "seller_cover" (dropped on 12 Nov 2026, back on 6 Dec 2026 at the
 * developer's request) is the store cover photo on the directory card.
 * "part_photo" (Day 8) is a buyer's private photo for Muhrak AI photo search.
 */
export const uploadPurpose = pgEnum("upload_purpose", ["seller_logo", "seller_cover", "seller_document", "product_photo", "part_photo", "chat_photo", "store_document"]);
export const uploadStatus = pgEnum("upload_status", ["pending", "ready", "rejected"]);

/**
 * Every file a user sends to storage. The browser uploads to `pending/…`
 * with a signed link; only after the API has checked the stored bytes is the
 * file copied to `files/…` and marked ready. A ready upload is attached to
 * exactly one record (attachedAt), by its owner only.
 */
export const uploads = pgTable(
  "uploads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id),
    purpose: uploadPurpose("purpose").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    /** Where the checked file lives (`files/…`); the pending key is derived from the id. */
    storageKey: text("storage_key").notNull().unique(),
    status: uploadStatus("status").notNull().default("pending"),
    /** Why the stored file was refused (wrong type, wrong size). Server-side only. */
    rejectedReason: text("rejected_reason"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    attachedAt: timestamp("attached_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("uploads_owner_created_idx").on(table.ownerUserId, table.createdAt)],
);

// ---------------------------------------------------------------- seller

export const verificationStatus = pgEnum("verification_status", ["draft", "pending", "approved", "rejected"]);
export const documentType = pgEnum("document_type", [
  "commercial_registration",
  "vat_certificate",
  "owner_id",
  "bank_proof",
]);
export const documentStatus = pgEnum("document_status", ["pending", "approved", "rejected"]);

/** One per seller account. Created the first time the seller saves the profile. */
export const sellerProfiles = pgTable(
  "seller_profiles",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id),
    companyName: text("company_name").notNull(),
    country: text("country").notNull(),
    city: text("city").notNull(),
    phone: text("phone").notNull(),
    website: text("website"),
    about: text("about").notNull().default(""),
    /** Company location, a street address shown on the store's Overview (optional, 8 Dec 2026). */
    address: text("address"),
    /**
     * Google Maps link to the company (optional, 8 Dec 2026) and the pin read
     * from it. The pin is null while a short link is read in the background,
     * or when the link had no pin. Coordinates, not money: floats are fine.
     */
    mapUrl: text("map_url"),
    mapLat: doublePrecision("map_lat"),
    mapLng: doublePrecision("map_lng"),
    brands: text("brands").array().notNull().default([]),
    /** The store's Distributor list (8 Dec 2026): validated by `distributorListSchema` before every write. */
    distributors: jsonb("distributors").$type<Distributor[]>().notNull().default([]),
    vatRegistered: boolean("vat_registered").notNull(),
    logoUploadId: uuid("logo_upload_id").references(() => uploads.id),
    /** Store cover photo on the directory card (6 Dec 2026). Required to submit for verification. */
    coverUploadId: uuid("cover_upload_id").references(() => uploads.id),
    verificationStatus: verificationStatus("verification_status").notNull().default("draft"),
    rejectionReason: text("rejection_reason"),
    // Millisecond precision (like JavaScript dates) so admin list cursors are exact.
    submittedAt: timestamp("submitted_at", { withTimezone: true, precision: 3 }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    /**
     * When a VERIFIED seller's oldest update still waiting for review was sent
     * (a replaced document or new company details, 21 Nov 2026); null when
     * nothing waits. The admin "Updates" queue, oldest first.
     */
    updateSubmittedAt: timestamp("update_submitted_at", { withTimezone: true, precision: 3 }),
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  // The admin review queue (Day 4) lists sellers by status, oldest submission first.
  (table) => [
    // A pin has both halves and belongs to a link.
    check(
      "seller_profiles_map_pin",
      sql`(${table.mapLat} is null and ${table.mapLng} is null) or (${table.mapUrl} is not null and ${table.mapLat} between -90 and 90 and ${table.mapLng} between -180 and 180)`,
    ),
    index("seller_profiles_update_queue_idx")
      .on(table.updateSubmittedAt, table.userId)
      .where(sql`${table.updateSubmittedAt} is not null`),
    index("seller_profiles_status_submitted_idx").on(table.verificationStatus, table.submittedAt),
    // Admin lists: one status, most recently changed first; and all sellers, newest first.
    index("seller_profiles_status_updated_idx").on(table.verificationStatus, table.updatedAt),
    index("seller_profiles_created_idx").on(table.createdAt),
    // Public Sellers directory: verified sellers by name.
    index("seller_profiles_status_name_idx").on(table.verificationStatus, table.companyName),
  ],
);

/**
 * Verification documents. Never deleted: uploading a new file for a type
 * marks the old row superseded, so the review history is kept. At most one
 * current (not superseded) document per seller and type.
 *
 * Updates after verification (developer decision, 21 Nov 2026): a verified
 * seller's new file is an UPDATE (`is_update`), reviewed by an admin while
 * the current approved document stays in force and the seller stays
 * verified. At most one open update per type (pending, or rejected until the
 * seller sends another). Approving it supersedes the old document and makes
 * the update the current one.
 */
export const sellerDocuments = pgTable(
  "seller_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sellerUserId: uuid("seller_user_id")
      .notNull()
      .references(() => users.id),
    type: documentType("type").notNull(),
    uploadId: uuid("upload_id")
      .notNull()
      .unique()
      .references(() => uploads.id),
    documentNumber: text("document_number"),
    status: documentStatus("status").notNull().default("pending"),
    rejectionReason: text("rejection_reason"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    supersededAt: timestamp("superseded_at", { withTimezone: true }),
    /** True while this file is an update of a verified seller's document, not yet approved. */
    isUpdate: boolean("is_update").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("seller_documents_current_idx")
      .on(table.sellerUserId, table.type)
      .where(sql`${table.supersededAt} is null and not ${table.isUpdate}`),
    uniqueIndex("seller_documents_open_update_idx")
      .on(table.sellerUserId, table.type)
      .where(sql`${table.supersededAt} is null and ${table.isUpdate}`),
    index("seller_documents_seller_idx").on(table.sellerUserId, table.createdAt),
  ],
);

/**
 * New company name, country or VAT status asked for by a VERIFIED seller
 * (21 Nov 2026). The approved values stay in force (store, products,
 * quotations) until an admin approves the change. At most one open request
 * per seller (pending, or rejected until the seller changes it again).
 * Never deleted: a newer request supersedes it.
 */
export const sellerProfileUpdates = pgTable(
  "seller_profile_updates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sellerUserId: uuid("seller_user_id")
      .notNull()
      .references(() => users.id),
    companyName: text("company_name").notNull(),
    country: text("country").notNull(),
    vatRegistered: boolean("vat_registered").notNull(),
    status: documentStatus("status").notNull().default("pending"),
    rejectionReason: text("rejection_reason"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    supersededAt: timestamp("superseded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("seller_profile_updates_open_idx")
      .on(table.sellerUserId)
      .where(sql`${table.supersededAt} is null`),
    check("seller_profile_updates_country", sql`${table.country} IN ('OM','AE','SA','QA','KW','BH')`),
  ],
);

export type SellerProfileUpdateRow = typeof sellerProfileUpdates.$inferSelect;

/** Every change of a seller's verification status, who made it and why. Append only. */
export const sellerVerificationEvents = pgTable(
  "seller_verification_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sellerUserId: uuid("seller_user_id")
      .notNull()
      .references(() => users.id),
    fromStatus: verificationStatus("from_status").notNull(),
    toStatus: verificationStatus("to_status").notNull(),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("seller_verification_events_seller_idx").on(table.sellerUserId, table.createdAt)],
);

// ---------------------------------------------------------------- audit

/**
 * Every admin action: who, what, on which record, from where. Append only:
 * the code never updates or deletes a row here.
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id),
    /** e.g. "seller.approved", "seller.rejected", "seller.document_viewed". */
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    details: jsonb("details").notNull().default({}),
    ip: text("ip"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("audit_log_entity_idx").on(table.entityType, table.entityId, table.createdAt),
    index("audit_log_actor_idx").on(table.actorUserId, table.createdAt),
  ],
);

// ---------------------------------------------------------------- maintenance

/** What a maintenance window takes offline. The admin console never goes offline. */
export const maintenanceScope = pgEnum("maintenance_scope", ["whole_site", "buyer", "seller"]);

/**
 * Maintenance windows: "turn on now" (starts_at = the moment it was
 * turned on) or scheduled ahead. A window is in effect from starts_at
 * until ends_at (null = until an admin ends it), unless ended or
 * cancelled earlier. At most one window is open (running or upcoming) at
 * a time; the service enforces it under a lock. Rows are never deleted:
 * they are the history shown in the console ("Past windows").
 */
export const maintenanceWindows = pgTable(
  "maintenance_windows",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    scope: maintenanceScope("scope").notNull(),
    /** Shown to users on the maintenance page and the warning banner. Plain text. */
    message: text("message").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Turned off by an admin before ends_at (or with no ends_at). */
    endedAt: timestamp("ended_at", { withTimezone: true }),
    endedBy: uuid("ended_by").references(() => users.id),
    /** Cancelled before it started. */
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledBy: uuid("cancelled_by").references(() => users.id),
  },
  (table) => [
    // History, newest first (keyset cursor on starts_at, id).
    index("maintenance_windows_starts_idx").on(table.startsAt, table.id),
    // The gate's lookup: windows not ended or cancelled.
    index("maintenance_windows_open_idx")
      .on(table.startsAt)
      .where(sql`${table.endedAt} is null and ${table.cancelledAt} is null`),
    check("maintenance_windows_ends_after_start", sql`${table.endsAt} IS NULL OR ${table.endsAt} > ${table.startsAt}`),
    check("maintenance_windows_message_length", sql`char_length(${table.message}) BETWEEN 1 AND 300`),
    check("maintenance_windows_ended_pair", sql`(${table.endedAt} IS NULL) = (${table.endedBy} IS NULL)`),
    check("maintenance_windows_cancelled_pair", sql`(${table.cancelledAt} IS NULL) = (${table.cancelledBy} IS NULL)`),
    check("maintenance_windows_one_close", sql`${table.endedAt} IS NULL OR ${table.cancelledAt} IS NULL`),
  ],
);

export type MaintenanceWindowRow = typeof maintenanceWindows.$inferSelect;

// ---------------------------------------------------------------- catalog

/** Product categories. Starting list in migration 0008; edited by admins later. */
export const categories = pgTable("categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const productStatus = pgEnum("product_status", ["draft", "published", "archived"]);
export const productCondition = pgEnum("product_condition", ["new", "used", "refurbished"]);
export const productPartSource = pgEnum("product_part_source", ["genuine", "aftermarket", "other"]);
export const productUnit = pgEnum("product_unit", ["piece", "pair", "set", "kit", "box", "carton", "metre", "litre"]);
export const productAvailability = pgEnum("product_availability", ["in_stock", "on_order", "on_request"]);

/**
 * A seller's product. Never deleted: archived instead (business record).
 * Price: whole minor units with currency (money rules), or both null for
 * "price on request". Status changes only through the transitions in
 * catalog.service.ts; `version` guards against two tabs overwriting each
 * other (an edit must name the version it started from).
 */
export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sellerUserId: uuid("seller_user_id")
      .notNull()
      .references(() => users.id),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    name: text("name").notNull(),
    /** Who made the part (not the seller). */
    brand: text("brand"),
    /** Part type: genuine (OEM), aftermarket or other (required since 8 Dec 2026). */
    partSource: productPartSource("part_source").notNull().default("other"),
    condition: productCondition("condition").notNull().default("new"),
    /** The seller's own stock code. PRIVATE: only in seller responses (8 Dec 2026). */
    sku: text("sku"),
    priceAmount: bigint("price_amount", { mode: "number" }),
    priceCurrency: text("price_currency"),
    unit: productUnit("unit").notNull().default("piece"),
    /** Items in one unit of sale (a box of 12); 1 unless the unit is a pack. */
    unitsPerPack: integer("units_per_pack").notNull().default(1),
    /** Smallest quantity a buyer may ask for (checked on quote requests). */
    minOrderQuantity: integer("min_order_quantity").notNull().default(1),
    stockQuantity: integer("stock_quantity"),
    availability: productAvailability("availability").notNull().default("in_stock"),
    /** Days to ship when availability is on_order ("Ships in X days"). */
    leadTimeDays: integer("lead_time_days"),
    /** 0 = no warranty, null = not stated. */
    warrantyMonths: integer("warranty_months"),
    /** ISO 3166-1 alpha-2. */
    originCountry: text("origin_country"),
    /** Shipping details (8 Dec 2026, for shipping costs later): whole grams and millimetres, never floats. */
    weightGrams: integer("weight_grams"),
    lengthMm: integer("length_mm"),
    widthMm: integer("width_mm"),
    heightMm: integer("height_mm"),
    description: text("description"),
    status: productStatus("status").notNull().default("draft"),
    version: integer("version").notNull().default(1),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The seller's list: their products by status, newest change first (keyset cursor on updated_at, id).
    index("products_seller_status_updated_idx").on(table.sellerUserId, table.status, table.updatedAt, table.id),
    index("products_category_status_idx").on(table.categoryId, table.status),
    // Public part search: live products, newest first.
    index("products_status_published_idx").on(table.status, table.publishedAt),
    check("products_price_pair", sql`(${table.priceAmount} IS NULL) = (${table.priceCurrency} IS NULL)`),
    check("products_price_positive", sql`${table.priceAmount} IS NULL OR ${table.priceAmount} > 0`),
    check("products_price_currency", sql`${table.priceCurrency} IS NULL OR ${table.priceCurrency} IN ('OMR','KWD','BHD','SAR','AED','QAR')`),
    check("products_stock", sql`${table.stockQuantity} IS NULL OR ${table.stockQuantity} >= 0`),
    check("products_lead_time", sql`${table.leadTimeDays} IS NULL OR ${table.leadTimeDays} BETWEEN 1 AND 90`),
    check("products_units_per_pack", sql`${table.unitsPerPack} BETWEEN 1 AND 10000`),
    check("products_moq", sql`${table.minOrderQuantity} BETWEEN 1 AND 1000000`),
    check("products_warranty", sql`${table.warrantyMonths} IS NULL OR ${table.warrantyMonths} IN (0, 3, 6, 12, 24)`),
    check("products_origin_country", sql`${table.originCountry} IS NULL OR ${table.originCountry} ~ '^[A-Z]{2}$'`),
    check("products_weight", sql`${table.weightGrams} IS NULL OR ${table.weightGrams} BETWEEN 1 AND 100000000`),
    check(
      "products_dimensions",
      sql`(${table.lengthMm} IS NULL AND ${table.widthMm} IS NULL AND ${table.heightMm} IS NULL) OR (${table.lengthMm} BETWEEN 1 AND 100000 AND ${table.widthMm} BETWEEN 1 AND 100000 AND ${table.heightMm} BETWEEN 1 AND 100000)`,
    ),
    check("products_sku", sql`${table.sku} IS NULL OR char_length(${table.sku}) BETWEEN 1 AND 60`),
    // Brand autocomplete on the product form: brands starting with what was typed.
    index("products_brand_lower_idx").on(sql`lower(${table.brand}) text_pattern_ops`),
  ],
);

/** Part numbers of a product: the main one first, then alternatives / cross references. */
export const productPartNumbers = pgTable(
  "product_part_numbers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    value: text("value").notNull(),
    /** Upper case, letters and digits only ("6020/F4" -> "6020F4"): what search matches on. */
    normalized: text("normalized").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [
    index("product_part_numbers_normalized_idx").on(table.normalized),
    uniqueIndex("product_part_numbers_product_value_idx").on(table.productId, table.normalized),
  ],
);

/** Machines a product fits, e.g. make "Kobelco", model "SK380". */
export const productFitments = pgTable(
  "product_fitments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    make: text("make").notNull(),
    model: text("model").notNull(),
    /** Model year or range (8 Dec 2026), optional: year_to only with year_from. */
    yearFrom: integer("year_from"),
    yearTo: integer("year_to"),
    /** Lower case make + model, letters and digits only: what search matches on. */
    normalized: text("normalized").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [
    index("product_fitments_normalized_idx").on(table.normalized),
    index("product_fitments_product_idx").on(table.productId),
    check(
      "product_fitments_years",
      sql`(${table.yearFrom} IS NULL AND ${table.yearTo} IS NULL) OR (${table.yearFrom} BETWEEN 1950 AND 2100 AND (${table.yearTo} IS NULL OR ${table.yearTo} BETWEEN ${table.yearFrom} AND 2100))`,
    ),
  ],
);

/** Photos of a product, in order (position 0 is the cover). Each upload belongs to one product. */
export const productPhotos = pgTable(
  "product_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    uploadId: uuid("upload_id")
      .notNull()
      .unique()
      .references(() => uploads.id),
    position: integer("position").notNull(),
  },
  (table) => [index("product_photos_product_idx").on(table.productId, table.position)],
);

// ---------------------------------------------------------------- rfq

export const rfqStatus = pgEnum("rfq_status", ["open", "quoted", "declined", "cancelled", "expired"]);
export const rfqNeededBy = pgEnum("rfq_needed_by", ["asap", "one_week", "two_weeks", "one_month", "flexible"]);

/**
 * Quote requests: one buyer asks one seller about one of the seller's
 * products (developer decision, 15 Nov 2026), or (Garage, 30 Nov 2026) a
 * seller replies to a buyer's Garage post with "I have this part". Never deleted (business
 * record); closed requests keep their final status. Status changes only
 * through RFQ_TRANSITIONS in rfq.service.ts, as conditional updates.
 *
 * - (buyer, request_key) is unique: a double submit returns the first request.
 * - A buyer has at most one OPEN request per product.
 * - The seller and unit come from the product at the time of the request.
 */
export const rfqs = pgTable(
  "rfqs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Human reference "RQ-<number>". */
    number: integer("number").notNull().generatedAlwaysAsIdentity({ startWith: 1001 }),
    buyerUserId: uuid("buyer_user_id")
      .notNull()
      .references(() => users.id),
    sellerUserId: uuid("seller_user_id")
      .notNull()
      .references(() => users.id),
    /** The seller's product asked about; null for a Garage reply. */
    productId: uuid("product_id").references(() => products.id),
    /**
     * Garage (30 Nov 2026): the buyer's post a seller replied to ("I have this
     * part"). Exactly one of product_id and garage_post_id is set.
     */
    garagePostId: uuid("garage_post_id").references((): AnyPgColumn => garagePosts.id),
    requestKey: uuid("request_key").notNull(),
    partName: text("part_name").notNull(),
    partNumber: text("part_number"),
    fitment: text("fitment"),
    quantity: integer("quantity").notNull(),
    unit: productUnit("unit").notNull(),
    neededBy: rfqNeededBy("needed_by").notNull(),
    deliveryCountry: text("delivery_country").notNull(),
    deliveryCity: text("delivery_city").notNull(),
    note: text("note"),
    /**
     * The buyer's own photo from Muhrak AI (Day 9 follow-up, 19 Nov 2026): a
     * cleaned, PRIVATE part_photo, attached only when the buyer asked from a
     * photo search and kept sharing on. Only this request's buyer and seller
     * can view it, through a short-lived link.
     */
    buyerPhotoUploadId: uuid("buyer_photo_upload_id").references(() => uploads.id),
    /** When its buyer–seller chat was opened (Day 10); null until the background job has done it. */
    chatOpenedAt: timestamp("chat_opened_at", { withTimezone: true }),
    status: rfqStatus("status").notNull().default("open"),
    sellerSeenAt: timestamp("seller_seen_at", { withTimezone: true }),
    /**
     * Garage reply (2 Dec 2026): when the seller sent their first message and
     * what it said. Until then the buyer cannot see the request, no chat is
     * opened and no quotation can be sent; null on product requests.
     */
    sellerIntroAt: timestamp("seller_intro_at", { withTimezone: true }),
    sellerIntro: text("seller_intro"),
    declineReason: text("decline_reason"),
    expiresAt: timestamp("expires_at", { withTimezone: true, precision: 3 }).notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    // Millisecond precision (like JavaScript dates) so list cursors are exact.
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("rfqs_number_idx").on(table.number),
    uniqueIndex("rfqs_buyer_request_key_idx").on(table.buyerUserId, table.requestKey),
    uniqueIndex("rfqs_one_open_per_product_idx")
      .on(table.buyerUserId, table.productId)
      .where(sql`${table.status} = 'open'`),
    // Lists, newest first (keyset cursor on created_at, id).
    index("rfqs_buyer_created_idx").on(table.buyerUserId, table.createdAt, table.id),
    index("rfqs_seller_created_idx").on(table.sellerUserId, table.createdAt, table.id),
    index("rfqs_seller_status_created_idx").on(table.sellerUserId, table.status, table.createdAt, table.id),
    // The expiry sweep: open requests by expiry time.
    index("rfqs_open_expires_idx")
      .on(table.expiresAt)
      .where(sql`${table.status} = 'open'`),
    // Garage: one reply per seller and post (also counts a post's replies).
    uniqueIndex("rfqs_garage_seller_idx")
      .on(table.garagePostId, table.sellerUserId)
      .where(sql`${table.garagePostId} IS NOT NULL`),
    check("rfqs_source", sql`(${table.productId} IS NULL) <> (${table.garagePostId} IS NULL)`),
    check("rfqs_quantity", sql`${table.quantity} BETWEEN 1 AND 100000`),
    check("rfqs_country", sql`${table.deliveryCountry} IN ('OM','AE','SA','QA','KW','BH')`),
    check("rfqs_buyer_not_seller", sql`${table.buyerUserId} <> ${table.sellerUserId}`),
    check("rfqs_closed_at", sql`(${table.status} IN ('open','quoted')) = (${table.closedAt} IS NULL)`),
    check("rfqs_decline_reason", sql`${table.declineReason} IS NULL OR ${table.status} = 'declined'`),
  ],
);

export type RfqRow = typeof rfqs.$inferSelect;

/**
 * More photos of the buyer's part on a quote request (developer request,
 * 19 Nov 2026: up to 4 photos in Muhrak AI). Photo 1 stays in
 * rfqs.buyer_photo_upload_id; photos 2-4 are here at positions 1-3. Same
 * privacy: only the request's buyer and seller, through short-lived links.
 * Never deleted.
 */
export const rfqBuyerPhotos = pgTable(
  "rfq_buyer_photos",
  {
    rfqId: uuid("rfq_id")
      .notNull()
      .references(() => rfqs.id),
    uploadId: uuid("upload_id")
      .notNull()
      .references(() => uploads.id),
    position: integer("position").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.rfqId, table.position] }), check("rfq_buyer_photos_position", sql`${table.position} BETWEEN 1 AND 3`)],
);

export type RfqBuyerPhotoRow = typeof rfqBuyerPhotos.$inferSelect;

// ---------------------------------------------------------------- quotation (Day 11)

export const quotationStatus = pgEnum("quotation_status", ["active", "withdrawn", "superseded", "expired", "accepted"]);

/**
 * A seller's priced answer to a quote request (Day 11, 21 Nov 2026). Never
 * deleted and never edited after it is sent: a revision is a NEW row and
 * the old one becomes "superseded". Status changes only through
 * QUOTE_TRANSITIONS in quotation.service.ts, as conditional updates.
 *
 * - Money: whole baisa (bigint) with the currency; every amount computed by
 *   the server. total = subtotal + shipping + vat (checked here too).
 * - (seller, quote_key) is unique: a double submit returns the first one.
 * - At most one ACTIVE quotation per request.
 * - Names and places are copied when it is sent, so the document (and its
 *   PDF) never changes afterwards. No email or phone of either side.
 */
export const quotations = pgTable(
  "quotations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Human reference "QT-<number>". */
    number: integer("number").notNull().generatedAlwaysAsIdentity({ startWith: 1001 }),
    rfqId: uuid("rfq_id")
      .notNull()
      .references(() => rfqs.id),
    sellerUserId: uuid("seller_user_id")
      .notNull()
      .references(() => users.id),
    buyerUserId: uuid("buyer_user_id")
      .notNull()
      .references(() => users.id),
    quoteKey: uuid("quote_key").notNull(),
    status: quotationStatus("status").notNull().default("active"),
    currency: text("currency").notNull(),
    subtotalAmount: bigint("subtotal_amount", { mode: "number" }).notNull(),
    shippingAmount: bigint("shipping_amount", { mode: "number" }).notNull(),
    vatRateBp: integer("vat_rate_bp").notNull(),
    vatAmount: bigint("vat_amount", { mode: "number" }).notNull(),
    totalAmount: bigint("total_amount", { mode: "number" }).notNull(),
    deliveryDays: integer("delivery_days").notNull(),
    validDays: integer("valid_days").notNull(),
    validUntil: timestamp("valid_until", { withTimezone: true, precision: 3 }).notNull(),
    terms: text("terms"),
    notes: text("notes"),
    /** Copies taken when it was sent (the document never changes). */
    sellerCompanyName: text("seller_company_name").notNull(),
    sellerCity: text("seller_city").notNull(),
    sellerCountry: text("seller_country").notNull(),
    buyerName: text("buyer_name").notNull(),
    deliveryCity: text("delivery_city").notNull(),
    deliveryCountry: text("delivery_country").notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true, precision: 3 }),
    // Millisecond precision (like JavaScript dates) so list cursors are exact.
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("quotations_number_idx").on(table.number),
    uniqueIndex("quotations_seller_key_idx").on(table.sellerUserId, table.quoteKey),
    uniqueIndex("quotations_one_active_per_rfq_idx")
      .on(table.rfqId)
      .where(sql`${table.status} = 'active'`),
    // A request's quotations, newest first (keyset cursor on created_at, id).
    index("quotations_rfq_created_idx").on(table.rfqId, table.createdAt, table.id),
    // The expiry sweep: active quotations by end of validity.
    index("quotations_active_valid_idx")
      .on(table.validUntil)
      .where(sql`${table.status} = 'active'`),
    check("quotations_currency", sql`${table.currency} = 'OMR'`),
    check(
      "quotations_amounts",
      sql`${table.subtotalAmount} > 0 AND ${table.shippingAmount} >= 0 AND ${table.vatAmount} >= 0 AND ${table.totalAmount} = ${table.subtotalAmount} + ${table.shippingAmount} + ${table.vatAmount} AND ${table.totalAmount} <= 10000000000`,
    ),
    check("quotations_vat_rate", sql`${table.vatRateBp} IN (0, 500)`),
    check("quotations_delivery_days", sql`${table.deliveryDays} BETWEEN 1 AND 365`),
    check("quotations_valid_days", sql`${table.validDays} BETWEEN 1 AND 30`),
    check("quotations_closed_at", sql`(${table.status} = 'active') = (${table.closedAt} IS NULL)`),
    check("quotations_buyer_not_seller", sql`${table.buyerUserId} <> ${table.sellerUserId}`),
  ],
);

export type QuotationRow = typeof quotations.$inferSelect;

/** The items of a quotation, in order (positions 1-50). Written once with the quotation; never changed. */
export const quotationItems = pgTable(
  "quotation_items",
  {
    quotationId: uuid("quotation_id")
      .notNull()
      .references(() => quotations.id),
    position: integer("position").notNull(),
    partNumber: text("part_number"),
    description: text("description").notNull(),
    details: text("details"),
    quantity: integer("quantity").notNull(),
    unitPriceAmount: bigint("unit_price_amount", { mode: "number" }).notNull(),
    amount: bigint("amount", { mode: "number" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.quotationId, table.position] }),
    check("quotation_items_position", sql`${table.position} BETWEEN 1 AND 50`),
    check("quotation_items_quantity", sql`${table.quantity} BETWEEN 1 AND 100000`),
    check("quotation_items_amount", sql`${table.unitPriceAmount} > 0 AND ${table.amount} = ${table.unitPriceAmount} * ${table.quantity}`),
  ],
);

export type QuotationItemRow = typeof quotationItems.$inferSelect;

// ---------------------------------------------------------------- order (Day 12)

export const orderStatus = pgEnum("order_status", [
  "awaiting_payment",
  "paid",
  "packed",
  "shipped",
  "delivered",
  "completed",
  "cancelled",
  "refunded",
  // Cash on delivery (Day 13, 29 Nov 2026).
  "placed",
  "confirmed",
  "refused",
]);

/**
 * A buyer's order for one accepted quotation (Day 12, 22 Nov 2026). Never
 * deleted (business record). Status changes only through ORDER_TRANSITIONS
 * in order.service.ts, as conditional updates.
 *
 * - Amounts are copied from the quotation by the server; Muhrak's fee is
 *   computed on the items subtotal at the rate in force when ordered.
 *   total = subtotal + shipping + vat = platform_fee + seller_amount.
 * - (buyer, order_key) is unique: confirming twice returns the first order.
 * - At most one order per quotation that is not cancelled.
 * - Delivery city and country are the quotation's; the seller sees the
 *   address only once the order is paid.
 */
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Human reference "OR-<number>". */
    number: integer("number").notNull().generatedAlwaysAsIdentity({ startWith: 1001 }),
    buyerUserId: uuid("buyer_user_id")
      .notNull()
      .references(() => users.id),
    sellerUserId: uuid("seller_user_id")
      .notNull()
      .references(() => users.id),
    rfqId: uuid("rfq_id")
      .notNull()
      .references(() => rfqs.id),
    quotationId: uuid("quotation_id")
      .notNull()
      .references(() => quotations.id),
    orderKey: uuid("order_key").notNull(),
    status: orderStatus("status").notNull().default("awaiting_payment"),
    /**
     * How the buyer pays (Day 13, 29 Nov 2026): "cash_on_delivery" (the
     * launch: the buyer pays the seller when the parts arrive) or "online"
     * (phase 2, through the gateway). Fixed when the order is made.
     */
    paymentMethod: text("payment_method").notNull().default("online"),
    currency: text("currency").notNull(),
    subtotalAmount: bigint("subtotal_amount", { mode: "number" }).notNull(),
    shippingAmount: bigint("shipping_amount", { mode: "number" }).notNull(),
    vatRateBp: integer("vat_rate_bp").notNull(),
    vatAmount: bigint("vat_amount", { mode: "number" }).notNull(),
    totalAmount: bigint("total_amount", { mode: "number" }).notNull(),
    /** Muhrak's commission rate in basis points when ordered (500 = 5%). */
    platformFeeBp: integer("platform_fee_bp").notNull(),
    platformFeeAmount: bigint("platform_fee_amount", { mode: "number" }).notNull(),
    sellerAmount: bigint("seller_amount", { mode: "number" }).notNull(),
    deliveryDays: integer("delivery_days").notNull(),
    /** Copies taken when ordered. */
    sellerCompanyName: text("seller_company_name").notNull(),
    buyerName: text("buyer_name").notNull(),
    recipientName: text("recipient_name").notNull(),
    recipientPhone: text("recipient_phone").notNull(),
    addressLine: text("address_line").notNull(),
    deliveryNotes: text("delivery_notes"),
    deliveryCity: text("delivery_city").notNull(),
    deliveryCountry: text("delivery_country").notNull(),
    /** Online orders only: when an unpaid order is cancelled. */
    paymentDueAt: timestamp("payment_due_at", { withTimezone: true, precision: 3 }),
    paidAt: timestamp("paid_at", { withTimezone: true, precision: 3 }),
    /** Cash orders: while placed, when the order is cancelled if the seller has not confirmed it. Cleared once answered. */
    sellerRespondBy: timestamp("seller_respond_by", { withTimezone: true, precision: 3 }),
    /** Cash orders: when the seller confirmed it. */
    confirmedAt: timestamp("confirmed_at", { withTimezone: true, precision: 3 }),
    // Fulfilment (Day 14, 30 Nov 2026): when each step happened (the order timeline).
    packedAt: timestamp("packed_at", { withTimezone: true, precision: 3 }),
    shippedAt: timestamp("shipped_at", { withTimezone: true, precision: 3 }),
    /** Optional, typed by the seller when shipping. */
    courier: text("courier"),
    trackingNumber: text("tracking_number"),
    /** Cash orders: the seller delivered and received the cash. */
    deliveredAt: timestamp("delivered_at", { withTimezone: true, precision: 3 }),
    /** While delivered with no problem reported: when the order completes by itself. Cleared otherwise. */
    completeAfter: timestamp("complete_after", { withTimezone: true, precision: 3 }),
    completedAt: timestamp("completed_at", { withTimezone: true, precision: 3 }),
    /** Who completed it (7 Dec 2026): the buyer ("received"), the system (no problem reported in time) or admin (problem closed). */
    completedBy: text("completed_by"),
    /** The buyer refused the parts at the door (seller's note). */
    refusedAt: timestamp("refused_at", { withTimezone: true, precision: 3 }),
    refuseReason: text("refuse_reason"),
    /** The buyer reported a problem (stops auto-complete; the admin follows up). */
    problemReportedAt: timestamp("problem_reported_at", { withTimezone: true, precision: 3 }),
    problemNote: text("problem_note"),
    /** An admin closed the problem report (admin "Orders", 29 Nov 2026): when, who and the note both sides read. */
    problemResolvedAt: timestamp("problem_resolved_at", { withTimezone: true, precision: 3 }),
    problemResolvedBy: uuid("problem_resolved_by"),
    problemResolution: text("problem_resolution"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true, precision: 3 }),
    /** buyer, seller (declined), system (time ran out) or admin (Muhrak stepped in). */
    cancelledBy: text("cancelled_by"),
    cancelReason: text("cancel_reason"),
    // Millisecond precision (like JavaScript dates) so list cursors are exact.
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("orders_number_idx").on(table.number),
    uniqueIndex("orders_buyer_key_idx").on(table.buyerUserId, table.orderKey),
    uniqueIndex("orders_one_live_per_quotation_idx")
      .on(table.quotationId)
      .where(sql`${table.status} <> 'cancelled'`),
    // Lists, newest first (keyset cursor on created_at, id).
    index("orders_buyer_created_idx").on(table.buyerUserId, table.createdAt, table.id),
    index("orders_seller_created_idx").on(table.sellerUserId, table.createdAt, table.id),
    // The unpaid-order sweep.
    index("orders_awaiting_due_idx")
      .on(table.paymentDueAt)
      .where(sql`${table.status} = 'awaiting_payment'`),
    check("orders_currency", sql`${table.currency} = 'OMR'`),
    check(
      "orders_amounts",
      sql`${table.subtotalAmount} > 0 AND ${table.shippingAmount} >= 0 AND ${table.vatAmount} >= 0 AND ${table.totalAmount} = ${table.subtotalAmount} + ${table.shippingAmount} + ${table.vatAmount} AND ${table.totalAmount} <= 10000000000`,
    ),
    check(
      "orders_split",
      sql`${table.platformFeeAmount} >= 0 AND ${table.platformFeeAmount} <= ${table.subtotalAmount} AND ${table.sellerAmount} = ${table.totalAmount} - ${table.platformFeeAmount}`,
    ),
    check("orders_fee_bp", sql`${table.platformFeeBp} BETWEEN 0 AND 3000`),
    check("orders_vat_rate", sql`${table.vatRateBp} IN (0, 500)`),
    check("orders_country", sql`${table.deliveryCountry} IN ('OM','AE','SA','QA','KW','BH')`),
    check("orders_buyer_not_seller", sql`${table.buyerUserId} <> ${table.sellerUserId}`),
    // The seller-answer sweep (cash orders still placed; the time is cleared once answered).
    // The auto-complete sweep (delivered orders; the time is cleared once completed or a problem is reported).
    index("orders_complete_after_idx")
      .on(table.completeAfter)
      .where(sql`${table.completeAfter} IS NOT NULL`),
    index("orders_respond_by_idx")
      .on(table.sellerRespondBy)
      .where(sql`${table.sellerRespondBy} IS NOT NULL`),
    check("orders_payment_method", sql`${table.paymentMethod} IN ('cash_on_delivery','online')`),
    // Only online orders have a time to pay, and only they are ever "paid" through Muhrak.
    check("orders_payment_due", sql`(${table.paymentMethod} = 'online') = (${table.paymentDueAt} IS NOT NULL)`),
    check("orders_cash_not_paid_online", sql`${table.paymentMethod} = 'online' OR ${table.paidAt} IS NULL`),
    check("orders_cancelled_by", sql`${table.cancelledBy} IS NULL OR ${table.cancelledBy} IN ('buyer','seller','system','admin')`),
    check("orders_completed_by", sql`${table.completedBy} IS NULL OR ${table.completedBy} IN ('buyer','system','admin')`),
    // A problem is resolved only after it was reported.
    check("orders_problem_resolved", sql`${table.problemResolvedAt} IS NULL OR ${table.problemReportedAt} IS NOT NULL`),
    // Admin "Orders": every order, newest first; and the open problem reports.
    index("orders_created_idx").on(table.createdAt, table.id),
    index("orders_open_problems_idx")
      .on(table.problemReportedAt)
      .where(sql`${table.problemReportedAt} IS NOT NULL AND ${table.problemResolvedAt} IS NULL`),
    // Online orders: paid ones carry the payment time; unpaid ones do not (a cancelled order may be either).
    check("orders_paid_at", sql`${table.paymentMethod} = 'cash_on_delivery' OR ${table.status} = 'cancelled' OR (${table.status} = 'awaiting_payment') = (${table.paidAt} IS NULL)`),
    check("orders_cancelled", sql`(${table.status} = 'cancelled') = (${table.cancelledAt} IS NOT NULL)`),
  ],
);

export type OrderRow = typeof orders.$inferSelect;

/**
 * Every status change of an order, in order (append-only: the database
 * refuses UPDATE and DELETE, see migration 0019). The buyer's timeline and
 * the trail for disputes.
 */
export const orderEvents = pgTable(
  "order_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    fromStatus: orderStatus("from_status"),
    toStatus: orderStatus("to_status").notNull(),
    /** buyer, seller, admin or system. */
    actor: text("actor").notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id),
    note: text("note"),
    /** An admin's internal note (29 Nov 2026): only admins ever see it. */
    internal: boolean("internal").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    index("order_events_order_idx").on(table.orderId, table.createdAt),
    check("order_events_actor", sql`${table.actor} IN ('buyer','seller','admin','system')`),
  ],
);

export type OrderEventRow = typeof orderEvents.$inferSelect;

// ---------------------------------------------------------------- payment (Day 12)

export const paymentStatus = pgEnum("payment_status", ["pending", "succeeded", "failed", "expired", "refunded", "partially_refunded"]);

/**
 * One attempt to pay an order through the gateway (Day 12). Never deleted.
 * Status changes only through PAYMENT_TRANSITIONS in payment.service.ts.
 * Only the gateway's signed webhook marks a payment succeeded.
 *
 * - The amount and currency are the order's total, set by the server.
 * - At most one PENDING attempt per order, and at most one counted success
 *   per order. A second success (paid twice, or paid after the order was
 *   cancelled) is kept with a refund_reason so it is paid back, never counted.
 * - No card data: the gateway's hosted page takes the card.
 */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    buyerUserId: uuid("buyer_user_id")
      .notNull()
      .references(() => users.id),
    provider: text("provider").notNull(),
    /** The gateway's id for this payment (its checkout or charge id); set once the checkout exists. */
    providerPaymentId: text("provider_payment_id"),
    status: paymentStatus("status").notNull().default("pending"),
    currency: text("currency").notNull(),
    amount: bigint("amount", { mode: "number" }).notNull(),
    /** Set when the money must go back (paid twice, or paid after the order was cancelled). */
    refundReason: text("refund_reason"),
    checkoutUrl: text("checkout_url"),
    checkoutExpiresAt: timestamp("checkout_expires_at", { withTimezone: true, precision: 3 }),
    succeededAt: timestamp("succeeded_at", { withTimezone: true, precision: 3 }),
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("payments_provider_id_idx").on(table.provider, table.providerPaymentId),
    uniqueIndex("payments_one_pending_per_order_idx")
      .on(table.orderId)
      .where(sql`${table.status} = 'pending'`),
    uniqueIndex("payments_one_success_per_order_idx")
      .on(table.orderId)
      .where(sql`${table.status} IN ('succeeded','refunded','partially_refunded') AND ${table.refundReason} IS NULL`),
    index("payments_order_created_idx").on(table.orderId, table.createdAt),
    check("payments_currency", sql`${table.currency} = 'OMR'`),
    check("payments_amount", sql`${table.amount} > 0 AND ${table.amount} <= 10000000000`),
    check("payments_succeeded_at", sql`(${table.status} IN ('pending','failed','expired')) = (${table.succeededAt} IS NULL)`),
  ],
);

export type PaymentRow = typeof payments.$inferSelect;

/**
 * Webhook events from the gateway, each stored ONCE (unique provider +
 * event id): a retried or replayed webhook changes nothing. Only the fields
 * we act on are kept, never the raw body (no card or personal data).
 */
export const paymentEvents = pgTable(
  "payment_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    type: text("type").notNull(),
    providerPaymentId: text("provider_payment_id").notNull(),
    amount: bigint("amount", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    paymentId: uuid("payment_id").references(() => payments.id),
    /** What we did with it, e.g. "applied", "ignored: already succeeded", "mismatch: amount". */
    outcome: text("outcome"),
    receivedAt: timestamp("received_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true, precision: 3 }),
  },
  (table) => [uniqueIndex("payment_events_provider_event_idx").on(table.provider, table.eventId), index("payment_events_payment_idx").on(table.paymentId)],
);

export type PaymentEventRow = typeof paymentEvents.$inferSelect;

// ---------------------------------------------------------------- ledger (Day 12)

export const ledgerAccount = pgEnum("ledger_account", ["gateway", "platform", "seller", "buyer"]);
export const ledgerKind = pgEnum("ledger_kind", ["payment", "refund", "payout"]);

/**
 * Every money movement, append-only (the database refuses UPDATE and
 * DELETE, see migration 0019). Amounts in the smallest unit, signed.
 * Accounts: gateway = money Muhrak holds at the gateway; platform = Muhrak's
 * fees; seller = owed to a seller; buyer = owed back to a buyer. Every group
 * (one movement) balances: gateway = platform + seller + buyer. A seller's
 * balance is the sum of their rows, never a stored number.
 */
export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The rows of one movement share a group id. */
    groupId: uuid("group_id").notNull(),
    kind: ledgerKind("kind").notNull(),
    account: ledgerAccount("account").notNull(),
    sellerUserId: uuid("seller_user_id").references(() => users.id),
    buyerUserId: uuid("buyer_user_id").references(() => users.id),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    paymentId: uuid("payment_id").references(() => payments.id),
    currency: text("currency").notNull(),
    amount: bigint("amount", { mode: "number" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    // A payment is written to the ledger once.
    uniqueIndex("ledger_payment_once_idx")
      .on(table.paymentId, table.account)
      .where(sql`${table.kind} = 'payment'`),
    index("ledger_group_idx").on(table.groupId),
    index("ledger_seller_idx").on(table.sellerUserId, table.createdAt),
    index("ledger_order_idx").on(table.orderId),
    check("ledger_currency", sql`${table.currency} = 'OMR'`),
    check("ledger_seller_account", sql`(${table.account} = 'seller') = (${table.sellerUserId} IS NOT NULL)`),
    check("ledger_buyer_account", sql`(${table.account} = 'buyer') = (${table.buyerUserId} IS NOT NULL)`),
  ],
);

export type LedgerEntryRow = typeof ledgerEntries.$inferSelect;

// ---------------------------------------------------------------- ai

/**
 * The admin's on/off switch for AI (2 Dec 2026, Day 15). One row (id 1).
 * AI runs only when this AND the server setting (AI_ENABLED, a key) are on.
 * Every change is in the audit log too.
 */
export const aiSettings = pgTable(
  "ai_settings",
  {
    id: integer("id").primaryKey(),
    switchedOn: boolean("switched_on").notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid("updated_by").references(() => users.id),
  },
  (table) => [check("ai_settings_single_row", sql`${table.id} = 1`)],
);

export const aiIdentificationStatus = pgEnum("ai_identification_status", ["pending", "running", "done", "failed"]);

/**
 * Every AI part identification (Day 6). Also the AI log and the budget
 * ledger: tokens and cost of every model call are stored here, and the
 * monthly cap is checked against their sum. One identification per photo
 * (upload_id unique), so a double submit never pays twice. Never deleted.
 *
 * Cost is in micro US dollars (1 USD = 1,000,000), an integer: the
 * provider bills in USD, and this is our own spend, not a user's money.
 */
export const aiIdentifications = pgTable(
  "ai_identifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    uploadId: uuid("upload_id")
      .notNull()
      .unique()
      .references(() => uploads.id),
    status: aiIdentificationStatus("status").notNull().default("pending"),
    /** Validated suggestion (aiModelOutputSchema), set when done. */
    result: jsonb("result"),
    /** Why it failed. Server-side only; the user just sees the manual form. */
    error: text("error"),
    provider: text("provider"),
    model: text("model"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costMicroUsd: bigint("cost_micro_usd", { mode: "number" }).notNull().default(0),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    // Daily limit per user.
    index("ai_identifications_user_created_idx").on(table.userId, table.createdAt),
    // Monthly budget: spend since the start of the month.
    index("ai_identifications_created_idx").on(table.createdAt),
    check("ai_identifications_cost", sql`${table.costMicroUsd} >= 0`),
    check("ai_identifications_finished", sql`(${table.status} IN ('done','failed')) = (${table.finishedAt} IS NOT NULL)`),
  ],
);

export type AiIdentificationRow = typeof aiIdentifications.$inferSelect;

/**
 * More photos of the same part in one buyer photo search (developer request,
 * 19 Nov 2026: up to 4 photos, all read in ONE model call). Photo 1 stays in
 * ai_identifications.upload_id; photos 2-4 are here at positions 1-3. A photo
 * belongs to one search only. Never deleted.
 */
export const aiIdentificationPhotos = pgTable(
  "ai_identification_photos",
  {
    identificationId: uuid("identification_id")
      .notNull()
      .references(() => aiIdentifications.id),
    uploadId: uuid("upload_id")
      .notNull()
      .unique()
      .references(() => uploads.id),
    position: integer("position").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.identificationId, table.position] }),
    check("ai_identification_photos_position", sql`${table.position} BETWEEN 1 AND 3`),
  ],
);

export type CategoryRow = typeof categories.$inferSelect;
export type ProductRow = typeof products.$inferSelect;
export type ProductPartNumberRow = typeof productPartNumbers.$inferSelect;
export type ProductFitmentRow = typeof productFitments.$inferSelect;
export type ProductPhotoRow = typeof productPhotos.$inferSelect;

export type UploadRow = typeof uploads.$inferSelect;
export type SellerProfileRow = typeof sellerProfiles.$inferSelect;
export type SellerDocumentRow = typeof sellerDocuments.$inferSelect;

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
export type RefreshTokenRow = typeof refreshTokens.$inferSelect;
export type PasswordResetTokenRow = typeof passwordResetTokens.$inferSelect;
export type BuyerDeliveryAddressRow = typeof buyerDeliveryAddresses.$inferSelect;
export type PhoneVerificationSendRow = typeof phoneVerificationSends.$inferSelect;
export type EmailVerificationTokenRow = typeof emailVerificationTokens.$inferSelect;
export type JobRow = typeof jobs.$inferSelect;

// ---------------------------------------------------------------- chat

/**
 * Photos sent in a buyer–seller chat (Day 10). Each belongs to exactly one
 * quote request's conversation; the API gives a short-lived link only to that
 * request's buyer or seller. Never deleted.
 */
export const chatPhotos = pgTable(
  "chat_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    rfqId: uuid("rfq_id")
      .notNull()
      .references(() => rfqs.id),
    uploadId: uuid("upload_id")
      .notNull()
      .unique()
      .references(() => uploads.id),
    senderUserId: uuid("sender_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("chat_photos_rfq_idx").on(table.rfqId, table.createdAt)],
);
export type ChatPhotoRow = typeof chatPhotos.$inferSelect;


// ---------------------------------------------------------------- garage (30 Nov 2026)

export const garagePostStatus = pgEnum("garage_post_status", ["open", "closed", "expired", "removed"]);
export const garageCondition = pgEnum("garage_condition", ["any", "new", "used"]);

/**
 * Garage posts (developer request, 30 Nov 2026): a buyer who could not find a
 * part posts it on the public /garage board. Never deleted (business record);
 * status changes only through GARAGE_TRANSITIONS in garage.service.ts, as
 * conditional updates. An open post past expires_at counts as expired.
 *
 * - (buyer, post_key) is unique: a double submit returns the first post.
 */
export const garagePosts = pgTable(
  "garage_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Human reference "GP-<number>". */
    number: integer("number").notNull().generatedAlwaysAsIdentity({ startWith: 1001 }),
    buyerUserId: uuid("buyer_user_id")
      .notNull()
      .references(() => users.id),
    postKey: uuid("post_key").notNull(),
    /** The buyer's own line above the photo, e.g. "Does anyone have this?" (12 Dec 2026). */
    caption: text("caption"),
    partName: text("part_name").notNull(),
    partNumber: text("part_number"),
    fitment: text("fitment"),
    quantity: integer("quantity").notNull(),
    condition: garageCondition("condition").notNull(),
    neededBy: rfqNeededBy("needed_by").notNull(),
    deliveryCountry: text("delivery_country").notNull(),
    deliveryCity: text("delivery_city").notNull(),
    note: text("note"),
    status: garagePostStatus("status").notNull().default("open"),
    expiresAt: timestamp("expires_at", { withTimezone: true, precision: 3 }).notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true, precision: 3 }),
    /** An admin removed it (2 Dec 2026): why (emailed to the buyer) and who. */
    removedReason: text("removed_reason"),
    removedBy: uuid("removed_by").references(() => users.id),
    // Millisecond precision (like JavaScript dates) so list cursors are exact.
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("garage_posts_number_idx").on(table.number),
    // The admin list: every post, newest first.
    index("garage_posts_created_idx").on(table.createdAt, table.id),
    uniqueIndex("garage_posts_buyer_key_idx").on(table.buyerUserId, table.postKey),
    // The buyer's own posts, newest first (keyset cursor on created_at, id).
    index("garage_posts_buyer_created_idx").on(table.buyerUserId, table.createdAt, table.id),
    // The public board: open posts, newest first.
    index("garage_posts_open_created_idx")
      .on(table.createdAt, table.id)
      .where(sql`${table.status} = 'open'`),
    check("garage_posts_quantity", sql`${table.quantity} BETWEEN 1 AND 100000`),
    check("garage_posts_country", sql`${table.deliveryCountry} IN ('OM','AE','SA','QA','KW','BH')`),
    check("garage_posts_closed_at", sql`(${table.status} = 'open') = (${table.closedAt} IS NULL)`),
    check("garage_posts_removed", sql`(${table.status} = 'removed') = (${table.removedReason} IS NOT NULL AND ${table.removedBy} IS NOT NULL)`),
  ],
);
export type GaragePostRow = typeof garagePosts.$inferSelect;

/**
 * A post's photos (1-4), the buyer's own cleaned part photos, at positions
 * 0-3. Kept private in storage; shown through short-lived links. Never deleted.
 */
export const garagePostPhotos = pgTable(
  "garage_post_photos",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => garagePosts.id),
    uploadId: uuid("upload_id")
      .notNull()
      .unique()
      .references(() => uploads.id),
    position: integer("position").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.postId, table.position] }), check("garage_post_photos_position", sql`${table.position} BETWEEN 0 AND 3`)],
);
export type GaragePostPhotoRow = typeof garagePostPhotos.$inferSelect;

/**
 * Sellers' activity on a post (12 Dec 2026), for the counts on the board:
 * one row per seller and post. `viewed_at`: the first time a signed-in
 * seller opened the post; `replied_at`: when that seller sent their first
 * message on it (set by the rfq module through `recordGarageReply`). Only
 * counts are shown, never who.
 */
export const garagePostSellerActivity = pgTable(
  "garage_post_seller_activity",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => garagePosts.id),
    sellerUserId: uuid("seller_user_id")
      .notNull()
      .references(() => users.id),
    viewedAt: timestamp("viewed_at", { withTimezone: true }).notNull(),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.postId, table.sellerUserId] })],
);

// ---------------------------------------------------------------- store documents

export const storeDocumentType = pgEnum("store_document_type", ["catalogue", "manual", "certificate", "warranty", "other"]);
export const storeDocumentLanguage = pgEnum("store_document_language", ["en", "ar", "other"]);

/**
 * Store documents (8 Dec 2026): PUBLIC PDFs in the store's Data Room
 * (catalogues, manuals, certificates, warranty terms). Deliberately a separate
 * table from `seller_documents` (PRIVATE verification files): nothing here
 * ever points at a verification upload (the upload must have purpose
 * `store_document`, checked when it is attached and again when served).
 * At most 50 per seller (checked by the document module under a lock).
 * Deleting a row removes its links; the file stays in private storage,
 * unreachable (the API has no delete permission on the bucket).
 */
export const storeDocuments = pgTable(
  "store_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sellerUserId: uuid("seller_user_id")
      .notNull()
      .references(() => users.id),
    uploadId: uuid("upload_id")
      .notNull()
      .unique()
      .references(() => uploads.id),
    title: text("title").notNull(),
    type: storeDocumentType("type").notNull(),
    language: storeDocumentLanguage("language").notNull(),
    fileSizeBytes: integer("file_size_bytes").notNull(),
    originalFilename: text("original_filename").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    index("store_documents_seller_created_idx").on(table.sellerUserId, table.createdAt),
    check("store_documents_title", sql`char_length(${table.title}) BETWEEN 1 AND 120`),
    check("store_documents_size", sql`${table.fileSizeBytes} BETWEEN 1 AND 10485760`),
  ],
);
export type StoreDocumentRow = typeof storeDocuments.$inferSelect;

/** Which of the seller's products a store document is linked to (many to many). */
export const storeDocumentProducts = pgTable(
  "store_document_products",
  {
    documentId: uuid("document_id")
      .notNull()
      .references(() => storeDocuments.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.documentId, table.productId] }), index("store_document_products_product_idx").on(table.productId)],
);
export type StoreDocumentProductRow = typeof storeDocumentProducts.$inferSelect;

// ---------------------------------------------------------------- manufacturers (admin-managed)

/**
 * What an import already created (11 Dec 2026): one row per imported
 * manufacturer or product, keyed by its id in the source (e.g.
 * "muhrak.com:brand:48", "muhrak.com:product:812"). Running an import
 * again skips what is here, so nothing is created twice. Never deleted.
 */
export const manufacturerImportKind = pgEnum("manufacturer_import_kind", ["manufacturer", "product"]);
export const manufacturerImports = pgTable(
  "manufacturer_imports",
  {
    importKey: text("import_key").primaryKey(),
    kind: manufacturerImportKind("kind").notNull(),
    /** The manufacturer's user id, or the product id. */
    targetId: uuid("target_id").notNull(),
    /** The manufacturer the row belongs to (itself for a manufacturer). */
    manufacturerUserId: uuid("manufacturer_user_id")
      .notNull()
      .references(() => users.id),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("manufacturer_imports_manufacturer_idx").on(table.manufacturerUserId, table.kind),
    check("manufacturer_imports_key", sql`char_length(${table.importKey}) BETWEEN 1 AND 120`),
  ],
);
export type ManufacturerImportRow = typeof manufacturerImports.$inferSelect;

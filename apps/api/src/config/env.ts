import "dotenv/config";
import { z } from "zod";

/**
 * All environment variables are read and validated here, once, at startup.
 * The rest of the code imports `env` and never touches process.env.
 * If a value is missing or wrong, the API refuses to start.
 */
/** "2.50" -> 2_500_000 micro US dollars, without floating point. */
const usdSchema = z
  .string()
  .trim()
  .regex(/^\d{1,6}(\.\d{1,6})?$/, "Enter an amount in US dollars, e.g. 5 or 0.30")
  .transform((value) => {
    const [whole = "0", fraction = ""] = value.split(".");
    return Number(whole) * 1_000_000 + Number(fraction.padEnd(6, "0"));
  });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  /**
   * Admin sessions are short (22 Nov 2026): signed out after this long
   * without use (no refresh), and in any case this long after logging in.
   */
  ADMIN_SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(24 * 60).default(60),
  ADMIN_SESSION_MAX_HOURS: z.coerce.number().int().min(1).max(24).default(8),
  /**
   * The admin console's own web origin (e.g. https://muhrak-admin.vercel.app).
   * When set, admin login, refresh and logout are accepted only from it,
   * and buyer and seller ones never from it, so a script on the public
   * site can never reach an admin session. Must also be in CORS_ORIGINS.
   * Unset locally: one origin for everything.
   */
  ADMIN_WEB_ORIGIN: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined)
    .refine((value) => value === undefined || /^https?:\/\/[a-z0-9.-]+(:\d+)?$/.test(value), "ADMIN_WEB_ORIGIN must be an origin like https://admin.example.com (no path)"),
  /** Public URL of the web app, used to build links in emails (no trailing slash). */
  WEB_APP_URL: z
    .string()
    .url()
    .default("http://localhost:3000")
    .transform((value) => value.replace(/\/+$/, "")),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(30),
  /** How long an email verification code works. */
  EMAIL_CODE_TTL_MINUTES: z.coerce.number().int().positive().max(60).default(10),
  /**
   * How many proxies sit in front of the API and add to X-Forwarded-For
   * (Express `trust proxy`). Used to find the real client IP for rate
   * limits. 0 locally. Too high a value lets clients fake their IP.
   */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  /**
   * Shared with the web app's /api proxy, which forwards the visitor's IP
   * in x-muhrak-client-ip. The header is trusted only with this secret.
   * Unset locally (the API then uses the connection IP).
   */
  API_PROXY_SECRET: z.string().min(32).optional(),
  /**
   * Path of the refresh-token cookie as the BROWSER sees it. The web app
   * proxies /api/* to this API, so /v1/auth here is /api/v1/auth there.
   */
  AUTH_COOKIE_PATH: z.string().startsWith("/").default("/api/v1/auth"),
  /**
   * Private file storage (Amazon S3). All four are needed for uploads; if
   * any is missing the upload endpoints answer 503 and nothing else breaks.
   * The IAM user should only have s3:PutObject and s3:GetObject on this bucket.
   */
  AWS_REGION: z.string().regex(/^[a-z]{2}(-[a-z]+)+-\d$/, "AWS_REGION must be a region code, e.g. eu-north-1").optional(),
  AWS_ACCESS_KEY_ID: z.string().min(16).optional(),
  AWS_SECRET_ACCESS_KEY: z.string().min(16).optional(),
  S3_BUCKET_PRIVATE: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/).optional(),
  /**
   * Email through Resend, sent by the background worker (src/worker).
   * Unset locally: emails are printed to the terminal instead. Unset in
   * production: emails wait in the queue (never printed) until it is set.
   */
  RESEND_API_KEY: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined)
    .refine((value) => value === undefined || value.length >= 10, "RESEND_API_KEY looks too short"),
  EMAIL_FROM: z.string().min(3).default("Muhrak <onboarding@resend.dev>"),
  /**
   * AI part identification (Day 6; Google Gemini, developer decision
   * 16 Nov 2026). Off unless AI_ENABLED=true AND a key is set; when off,
   * the AI endpoints answer `ai_unavailable` and the web app shows the
   * manual form.
   */
  AI_ENABLED: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  /**
   * Stream Chat (Day 10, buyer–seller chat). Chat is off without all three;
   * the secret never leaves the server (it signs chat tokens).
   */
  STREAM_APP_ID: z.string().trim().optional().transform((value) => value || undefined),
  STREAM_API_KEY: z.string().trim().optional().transform((value) => value || undefined),
  STREAM_API_SECRET: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined)
    .refine((value) => value === undefined || value.length >= 32, "STREAM_API_SECRET looks too short"),
  /**
   * "Continue with Google" for buyers (3 Dec 2026). Both empty = the button
   * leads back to the login page with "not available". The secret never
   * leaves the server.
   */
  GOOGLE_CLIENT_ID: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined)
    .refine((value) => value === undefined || /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(value), "GOOGLE_CLIENT_ID looks wrong"),
  GOOGLE_CLIENT_SECRET: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined)
    .refine((value) => value === undefined || value.length >= 20, "GOOGLE_CLIENT_SECRET looks too short"),
  GEMINI_API_KEY: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined)
    .refine((value) => value === undefined || value.length >= 20, "GEMINI_API_KEY looks too short"),
  GEMINI_MODEL: z.string().regex(/^[a-z0-9.-]{3,64}$/, "GEMINI_MODEL must be a model id, e.g. gemini-3.8-flash").default("gemini-3.8-flash"),
  /**
   * "free": Google may use free-tier data to improve its products, so AI
   * then works ONLY for the accounts in AI_TEST_USER_IDS (the developer's
   * own test photos, never real users' photos). "paid" for everyone.
   */
  GEMINI_TIER: z.enum(["free", "paid"]).default("free"),
  AI_TEST_USER_IDS: z
    .string()
    .default("")
    .transform((value) => value.split(",").map((id) => id.trim().toLowerCase()).filter(Boolean))
    .pipe(z.array(z.string().uuid("AI_TEST_USER_IDS must be user ids (uuid), comma separated"))),
  /** Hard monthly cap on AI spend, in US dollars, e.g. "5" or "5.00". When reached, AI is off until next month. */
  AI_MONTHLY_BUDGET_USD: usdSchema.prefault("5"),
  /** The model's prices in US dollars per million tokens (check Google's pricing page when changing GEMINI_MODEL). */
  GEMINI_INPUT_USD_PER_MTOK: usdSchema.prefault("1.50"),
  GEMINI_OUTPUT_USD_PER_MTOK: usdSchema.prefault("7.50"),
  /** Identifications per user per 24 hours. */
  AI_DAILY_LIMIT_PER_USER: z.coerce.number().int().min(1).max(1000).default(30),
  /** Origins allowed to call the API from a browser (CORS and the auth origin check). Comma separated. */
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:3000")
    .transform((value) => value.split(",").map((origin) => origin.trim()).filter(Boolean)),
  /**
   * Muhrak's commission on the items subtotal of each order, in basis points
   * (500 = 5%; developer default, 22 Nov 2026). Taken from the seller's
   * payout; the buyer pays the quotation total. Applies to new orders only.
   */
  PLATFORM_FEE_BP: z.coerce.number().int().min(0).max(3000).default(500),
  /**
   * Payment gateway (Day 12). "none": buyers can confirm orders but cannot
   * pay yet. "fake": a TEST gateway that never moves money, for local runs
   * and tests; with it, anyone can mark their own order paid, so it is
   * refused in production unless ALLOW_FAKE_PAYMENTS=true (staging only,
   * never on the live site). Real gateways are added on Day 13.
   */
  PAYMENT_PROVIDER: z.enum(["none", "fake"]).default("none"),
  ALLOW_FAKE_PAYMENTS: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  /** Signs the fake gateway's webhooks (at least 32 characters). Required with PAYMENT_PROVIDER=fake. */
  FAKE_PAYMENT_SECRET: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined)
    .refine((value) => value === undefined || value.length >= 32, "FAKE_PAYMENT_SECRET must be at least 32 characters"),
  /**
   * Mobile number verification by SMS (10 Dec 2026, developer request:
   * a buyer verifies the mobile of a delivery address before it can be
   * saved). "none": verification is off (addresses save without it).
   * "twilio": Twilio Verify sends and checks the code (Muhrak never sees
   * it). "fake": local runs and tests only (sends nothing; the code is
   * 000000); refused in production.
   */
  SMS_PROVIDER: z.enum(["none", "twilio", "fake"]).default("none"),
  TWILIO_ACCOUNT_SID: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined)
    .refine((value) => value === undefined || /^AC[0-9a-f]{32}$/.test(value), "TWILIO_ACCOUNT_SID must start with AC and have 32 hex characters"),
  /** A Twilio API key (restricted to Verify), not the account's main Auth Token. */
  TWILIO_API_KEY_SID: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined)
    .refine((value) => value === undefined || /^SK[0-9a-f]{32}$/.test(value), "TWILIO_API_KEY_SID must start with SK and have 32 hex characters"),
  TWILIO_API_KEY_SECRET: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined)
    .refine((value) => value === undefined || value.length >= 32, "TWILIO_API_KEY_SECRET looks too short"),
  TWILIO_VERIFY_SERVICE_SID: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined)
    .refine((value) => value === undefined || /^VA[0-9a-f]{32}$/.test(value), "TWILIO_VERIFY_SERVICE_SID must start with VA and have 32 hex characters"),
  /** The most verification codes sent per calendar month (UTC); past it, sending pauses until next month. */
  SMS_MONTHLY_CAP: z.coerce.number().int().min(0).max(100000).default(500),
});

const parsed = envSchema
  .superRefine((value, ctx) => {
    if (value.ADMIN_WEB_ORIGIN && !value.CORS_ORIGINS.includes(value.ADMIN_WEB_ORIGIN)) {
      ctx.addIssue({ code: "custom", path: ["ADMIN_WEB_ORIGIN"], message: "Add ADMIN_WEB_ORIGIN to CORS_ORIGINS too" });
    }
    if (value.SMS_PROVIDER === "twilio") {
      for (const key of ["TWILIO_ACCOUNT_SID", "TWILIO_API_KEY_SID", "TWILIO_API_KEY_SECRET", "TWILIO_VERIFY_SERVICE_SID"] as const) {
        if (!value[key]) ctx.addIssue({ code: "custom", path: [key], message: "Required when SMS_PROVIDER=twilio" });
      }
    }
    if (value.SMS_PROVIDER === "fake" && value.NODE_ENV === "production") {
      ctx.addIssue({ code: "custom", path: ["SMS_PROVIDER"], message: "The fake SMS provider (code 000000) is refused in production." });
    }
    if (value.PAYMENT_PROVIDER !== "fake") return;
    if (!value.FAKE_PAYMENT_SECRET) ctx.addIssue({ code: "custom", path: ["FAKE_PAYMENT_SECRET"], message: "Required when PAYMENT_PROVIDER=fake" });
    if (value.NODE_ENV === "production" && !value.ALLOW_FAKE_PAYMENTS) {
      ctx.addIssue({ code: "custom", path: ["PAYMENT_PROVIDER"], message: "The fake (test) gateway is refused in production. Set ALLOW_FAKE_PAYMENTS=true only on staging." });
    }
  })
  .safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:");
  for (const issue of parsed.error.issues) {
    console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;

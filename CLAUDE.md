# Muhrak: project instructions

Muhrak is an AI-powered spare parts marketplace for the GCC (heavy equipment
and vehicle parts). Buyers upload a photo of a part, AI identifies it, matched
sellers receive a quote request, and buyer and seller agree a quotation in
chat. Prices are in OMR by default.

**Start every session by reading `docs/PROGRESS.md`**: what is built, the
developer's design and colour rules, staging, open items and what is next.
Update it whenever work is committed.

Read `docs/PLAN.md` for the 20-day build plan and `docs/ARCHITECTURE.md` for
the folder structure and rules before making changes.

## Current goal

An MVP for a market test, built in 20 days starting Tue 10 Nov 2026:
limited features, every one working properly (cut scope, never quality).
Web only. No mobile app.

**Launch with cash on delivery (developer decision, 28 Nov 2026).** The
buyer confirms a quotation and pays the seller in cash on delivery;
Muhrak records the order. No commission on orders for now (developer
decision, 29 Nov 2026; may come later). Follow the "Cash on delivery rules"
in `docs/PLAN.md`. Launch moved to Sun 6 Dec 2026.

**Online payment is phase 2** (after launch, or earlier if the gateway is
approved in time). The Day 12 foundation stays in the code, switched off.
When it is built and switched on, the strict "Payment rules" in
`docs/PLAN.md` apply in full (set by the developer on 13 Nov 2026): no
card data on our servers, server-computed amounts, idempotent signed
webhooks, one payment per order, append-only ledger, audited refunds and
payouts, daily reconciliation.

The architecture below stays as it is (confirmed by the developer on
13 Nov 2026; on 14 Nov 2026 the developer moved the admin console into
the web app for the start). Do not propose further merges or splits.

## Decisions already made (do not reopen without asking the developer)

- Two standalone apps in one Git repo (developer decision, 14 Nov 2026;
  replaces the pnpm workspace + Turborepo + `packages/`): `apps/api`
  (all backend) and `apps/web` (all frontend). Each has its own
  `package.json`, `pnpm-lock.yaml` and tsconfig, and is installed, run and
  deployed from its own folder. Nothing is shared between them as code.
- Backend: Express 5 + TypeScript, one modular monolith, REST under `/v1`.
- Database: PostgreSQL with Drizzle. Background jobs use a `jobs` table in
  PostgreSQL. No Redis for now (developer decision, 14 Nov 2026, after the
  free Upstash plan ran out); add a shared store later where needed.
- Frontend: Next.js (App Router), TypeScript, Tailwind, shadcn/ui, TanStack Query,
  React Hook Form + Zod.
- Chat: Stream Chat. Email: Resend. AI: Google Gemini (vision) over its REST
  API with plain fetch, no SDK (developer decision, 16 Nov 2026; replaces the
  Claude API, which can come back later as another provider), always through
  the `ai` module and a queue job.
- Background jobs run inside the API process (`apps/api/src/worker`), not a
  separate worker app (developer decision, 14 Nov 2026).
- Roles: `buyer`, `seller`, `admin`. A seller account has a kind, chosen at
  sign-up and fixed (developer decision, 6 Dec 2026; replaces "one seller
  type"): `seller` (parts seller: quotations, orders) or `manufacturer` (a
  catalogue and chat with buyers; no quotations, Garage replies or orders,
  refused by the API). Stored in `users.seller_kind`. No further sub-types.
  Muhrak can also list manufacturers itself (developer request, 10-11 Dec
  2026: the muhrak.com import): `users.managed_at` set, no login, added and
  edited only from the admin console (`/admin/manufacturers`), shown to
  buyers as "Listed by Muhrak", no chat or inquiries.
- Admin is part of the web app (`apps/web`, pages under `/admin`), not a
  separate app (developer decision, 14 Nov 2026; replaces the separate
  `apps/admin` of 12 Nov). It is a third, fully isolated side: own login,
  own session note, own refresh cookie (`muhrak_rt_admin`), no sign-up.
- Design source: Figma file "Muhrak" (Buyer Side, Seller Side, Platform Admin).
  Light theme and English first (changed from dark on 11 Nov 2026 by the
  developer). Use the Figma "(Light)" frames; where a screen exists only in
  dark, convert it using the "Seller – Dashboard (Light)" palette.

## Architecture rules

1. All business logic lives in `apps/api`. Web and admin only call the API.
2. Every API module follows the shape of `apps/api/src/modules/auth`:
   - `x.routes.ts`: HTTP only. Validate, call the service, respond.
   - `x.service.ts`: business rules. No `req`/`res`, no SQL.
   - `x.repository.ts`: database queries only. No business rules.
   - `index.ts`: the only file other modules may import from.
3. A module queries only its own tables. Other modules use its exported
   functions or events.
4. Request and response shapes are Zod schemas in `apps/api/src/schemas`
   (the source). `apps/web/src/schemas` is an exact copy: after changing a
   schema, copy the file to the web app. The API test
   `src/schemas/web-copy.test.ts` fails if the two differ.
5. Outside services (AI, chat, storage, email) sit behind a small interface
   with implementations in a `providers/` folder.
6. Slow or retryable work (AI calls, emails, RFQ expiry) is a background
   job (`enqueueJob` in `apps/api/src/shared/jobs.ts`), never inline in a
   request. Jobs live in the PostgreSQL `jobs` table (unique dedupe key,
   retries with backoff, payload cleared when finished) and run inside the
   API process (`apps/api/src/worker`, started by `server.ts`).
7. Every list endpoint is paginated. Every query used in a list has an index.
8. Orders and RFQs are state machines; allowed transitions are defined in one
   place in the service.

## Money rules

- Amounts are whole numbers in the smallest unit, stored with their currency.
  OMR, KWD and BHD have three decimals. Use `src/schemas/money.ts` (API; same file in web).
- Never use floats for money. Database columns for money are `bigint`.

## Security rules

- Never log passwords, tokens or API keys. Never commit `.env`.
- **Buyer and seller are fully isolated (strict rule, set by the developer
  on 12 Nov 2026).** They never share a session or affect each other. The
  web app keeps a separate session per side (`muhrak.session.buyer`,
  `muhrak.session.seller`, and `admin` for the console under `/admin`);
  every auth helper takes the side explicitly;
  a buyer signed in counts as a visitor on the seller side and the other
  way round; logging out of one side leaves the other alone. Login sends
  the side and the API refuses an account from another side (403). Any
  new auth, session, nav or data-fetching code must keep this.
- Every endpoint that returns user data checks ownership: a buyer sees only
  their own RFQs, quotes and orders; a seller only theirs.
- AI: per-user daily limits, a monthly budget cap, an on/off switch, validated
  uploads, and Zod-validated model output. The model fills fields; it never
  takes actions. If AI fails, fall back to the manual form.
- Rate-limit login, sign-up, AI and messaging endpoints before any public deploy.
  Rate-limit counters are in memory (one API copy); move them to a shared
  store before running several copies.
- **Email verification (14 Nov 2026):** buyers and sellers cannot sign in
  until they enter the 6-digit code from the verification email (a right
  code signs them in). Sign-up answers the same for new and existing emails
  (no enumeration).

## Security standard (STRICT, set by the developer on 12 Nov 2026)

Muhrak moves real money between buyers, sellers and the platform. Build
with the maximum security available in every aspect. Every line of code
and every feature must pass this checklist before it is called done; no
loopholes, no financial risk, no data loss for buyers, sellers or the
company. Actively try to break each feature (wrong user, wrong side,
tampered IDs and amounts, replay, double submit, races), not only the
happy path, and report any remaining risk honestly.

1. **Authentication and sessions:** every protected endpoint requires a
   valid token; short-lived access tokens; refresh tokens single use and
   revocable; logout and password reset end sessions.
2. **Authorisation:** check role AND ownership on the server for every
   read and write (a buyer sees only their RFQs, quotes, orders; a seller
   only theirs). Never trust IDs, roles or prices sent by the client.
   Admin actions need the admin role and go in the audit log.
3. **Buyer/seller isolation:** separate sessions and logins per side (see
   Security rules). No feature may let one side act as the other.
4. **Input:** validate every request body, query and param with Zod;
   limit lengths and sizes; parameterised queries only (Drizzle), never
   string-built SQL.
5. **Money and orders:** integer amounts with currency, never floats;
   amounts and totals computed on the server; state-machine transitions
   only from the allowed list; database transactions for multi-step
   writes; idempotency for anything that must not happen twice; row locks
   or conditional updates against races.
6. **Abuse:** rate limits on login, sign-up, password reset, AI,
   messaging and uploads; same error for "no such user" and "wrong
   password"; no user enumeration.
7. **Uploads:** type and size checked on the server, private storage with
   short-lived signed URLs, random file names, no executable content.
8. **Web:** escape all user content (no `dangerouslySetInnerHTML` with user
   data); no open redirects; security headers (CSP, HSTS, frame-ancestors,
   nosniff); CORS limited to our own origins.
9. **Secrets and logs:** no secrets in code or the repo; never log
   passwords, tokens, keys or full personal data; generic error messages
   to clients, details only in server logs.
10. **Data safety:** no hard deletes of business records (orders, quotes,
    payments, audit log); migrations reviewed for data loss; database
    backups on.
11. **Dependencies:** ask before adding one; prefer well-maintained
    packages; check for known vulnerabilities.
12. **Tests:** service tests include the abuse cases (forbidden access,
    wrong side, invalid transition), not only the success path.

## How to work in this repo

- Build one module or one screen at a time. Run it and test it before starting
  the next.
- Add or update tests for service-layer logic.
- After changing `apps/api/src/db/schema.ts`, run `pnpm db:generate` then
  `pnpm db:migrate` (in `apps/api`).
- Ask the developer before adding a new dependency, changing a decision listed
  above, or building anything outside the current day's scope in `docs/PLAN.md`.

## Git branches

- `main` is production; `develop` is development (staging). Commit and push
  to `develop` (or a `feature/*` branch off it). Never commit to `main`
  directly; releases are a pull request `develop` → `main`.

## Commands

Run each command inside its app folder.

```bash
# apps/api
pnpm install
pnpm db:generate      # create a migration from schema changes
pnpm db:migrate       # apply migrations
pnpm test             # includes the schema copy check against apps/web
pnpm typecheck
pnpm dev              # API + background workers on http://localhost:4000

# apps/web
pnpm install
pnpm typecheck
pnpm lint
pnpm dev              # http://localhost:3000 (admin console at /admin)
```

## Known state of the scaffold

Installed, typechecked and tested. Each app has its own committed
`pnpm-lock.yaml` (since 14 Nov 2026, when the workspace was split into two
standalone apps).

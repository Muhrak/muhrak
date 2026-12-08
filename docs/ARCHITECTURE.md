# Architecture

## Overview

```
        Next.js web app (public, buyer, seller, admin under /admin)
                              |
                  Express API  /v1  (modular monolith)
                 /              |              \
          Workers           PostgreSQL         File storage + CDN
     (inside the API      (data + job queue)
        process)
             |
   External services: Stream Chat, Google Gemini (AI), email provider
```

- Clients hold no business logic; they call the API.
- The API keeps no session state: tokens for auth, object storage for files,
  PostgreSQL for data and the job queue. Exception: rate-limit counters are
  in memory, so before running several copies they need a shared store
  (Redis was removed on 14 Nov 2026; add one back when that day comes).
- Slow work runs as background jobs (PostgreSQL `jobs` table, claimed with
  FOR UPDATE SKIP LOCKED), processed by the worker inside the API process
  (`apps/api/src/worker`), never inside a request.
- Modules communicate through their `index.ts` exports or through events.

## Folder structure (20-day scope)

```
muhrak/
├── apps/
│   ├── api/
│   │   └── src/
│   │       ├── server.ts, app.ts
│   │       ├── config/env.ts
│   │       ├── db/            client.ts, schema.ts, seed.ts
│   │       ├── shared/        errors, http, logger, events, queue,
│   │       │                  rate-limit, pagination
│   │       └── modules/
│   │           ├── auth/          Day 1-2
│   │           ├── health/
│   │           ├── upload/        Day 3
│   │           ├── seller/        Day 3-4
│   │           ├── document/      store documents (public Data Room PDFs, 8 Dec)
│   │           ├── admin/         Day 4, 17
│   │           ├── audit/         Day 4
│   │           ├── catalog/       Day 5, 9
│   │           ├── ai/            Day 6-8
│   │           ├── rfq/           Day 10
│   │           ├── chat/          Day 11
│   │           ├── quotation/     Day 11 (quotations, PDF)
│   │           ├── order/         Day 12, 14
│   │           ├── payment/       Day 12-13 (gateway behind providers/)
│   │           ├── ledger/        Day 12, 15 (append-only money entries)
│   │           ├── payout/        Day 15
│   │           └── notification/  Day 2, ongoing
│   │       ├── schemas/       Zod request/response schemas, money helpers
│   │       │                  (source; copied to apps/web/src/schemas)
│   │       └── worker/        background jobs, run in the API process
│   │           ├── index.ts       startWorkers / closeWorkers (server.ts)
│   │           ├── jobs/          send-email; later ai-identify, expire-rfqs
│   │           └── email/         templates, providers/ (resend, console)
│   ├── web/
│   │   └── src/
│   │       ├── app/
│   │       │   ├── (public)/  landing, sell, sellers, products, search, legal
│   │       │   ├── buyer/
│   │       │   │   ├── (auth)/    BUYER auth: login, signup (+ signup/company),
│   │       │   │   │              reset-password  → /buyer/login, /buyer/signup
│   │       │   │   └── (portal)/  dashboard, find-part, requests, messages,
│   │       │   │                  orders, settings  (layout.tsx = buyer guard)
│   │       │   ├── admin/     ADMIN console (own side, own session):
│   │       │   │   ├── login/     → /admin/login (no sign-up, no reset)
│   │       │   │   └── (console)/ sellers, sellers/[id], soon/[slug]
│   │       │   │                  (layout.tsx = admin guard)
│   │       │   └── seller/
│   │       │       ├── (auth)/    SELLER auth: login, signup, reset-password
│   │       │       │              → /seller/login, /seller/signup
│   │       │       └── (portal)/  dashboard, onboarding, products, rfq-inbox,
│   │       │                      quotations, messages, orders, settings
│   │       │                      (layout.tsx = seller guard)
│   │       ├── features/      one folder per API module name
│   │       ├── components/    ui/, layout/
│   │       ├── schemas/       exact copy of apps/api/src/schemas
│   │       └── lib/
└── docs/
```

No `packages/` and no workspace tooling (developer decision, 14 Nov 2026):
each app has its own `package.json`, `pnpm-lock.yaml` and tsconfig. The Zod
schemas live in `apps/api/src/schemas` (source) and are copied to
`apps/web/src/schemas`; an API test fails if the copies differ.

## Module shape

```
modules/<name>/
├── <name>.routes.ts       HTTP only
├── <name>.service.ts      business rules
├── <name>.repository.ts   database queries
├── <name>.events.ts       events published or handled (when needed)
└── index.ts               public exports
```

Modules that call an outside service add an interface file and a `providers/`
folder: `ai`, `chat`, `upload`, `notification`.

## Store documents vs verification documents

Two kinds of seller files, kept apart in every layer (8 Dec 2026):

| | Verification documents | Store documents (Data Room) |
|---|---|---|
| What | CR, VAT, owner ID, bank proof | catalogues, manuals, certificates, warranty terms |
| Who sees them | the seller and admins only | anyone, while the store is live |
| Module / table | `seller` / `seller_documents` | `document` / `store_documents`, `store_document_products` |
| Upload purpose / folder | `seller_document` / `files/seller_document/` | `store_document` (PDF only, 10 MB) / `files/store_document/` |
| Routes | `/v1/seller/documents…`, admin | `/v1/seller/store-documents…` (seller), `/v1/sellers/:id/store-documents…`, `/v1/sellers/:id/products/:productId/store-documents` (public) |

Store document files stay in the private bucket: a public download goes
through the API (`…/store-documents/:id/file`), which checks the store is
live and redirects to a 5-minute signed link that opens the PDF inline on
the storage site (never our origin). `upload.getStoreDocumentLink` refuses
any upload that is not a ready `store_document` in its folder, so no public
endpoint can serve a verification file. At most 50 documents per seller
(checked under an advisory lock); a document links only to its seller's own
products. Deleting a document removes its row and links; the file stays in
private storage, unreachable (the API's AWS key has no delete permission).

## Product fields (8 Dec 2026)

- One schema file holds the rules: `schemas/catalog.ts` (input, seller
  response, helpers such as `unitSuffix`, `parseYearRange`,
  `availabilityLabel`) and `schemas/storefront.ts` (public shapes,
  `productFiltersSchema`, `productSpecRows`). ISO country codes are in
  `schemas/countries.ts`.
- **SKU is private.** It is in the seller's own product responses only.
  Public shapes (`publicProductCard`, `publicProductDetail`,
  `partSearchResult`) have no `sku` key, and a test checks that.
- No floats: price in minor units, weight in whole grams, dimensions in
  whole millimetres (the form converts kg and cm).
- Part numbers are matched on their normalised form (letters and digits,
  upper case), so dashes, spaces and dots do not matter.
- Minimum order is enforced by `rfq` on quote requests (from
  `catalog.getLiveProductForRfq`). There is no cart: an order exists only
  from an accepted quotation.
- Buyer filters (part type, condition, availability, brand prefix, machine
  make prefix) are bound parameters in `catalog.repository` `filterSql`;
  LIKE wildcards in the brand are escaped. `products_brand_lower_idx`
  serves the brand prefix.
- Any text a user typed that goes into LIKE / ILIKE passes through
  `shared/like.ts` `escapeLike` first.

## Store tabs (8 Dec 2026)

- **Distributor list**: `seller_profiles.distributors` (jsonb), entered on
  the company profile and saved with it; `distributorListSchema` checks it
  on write and read. Public in `publicSellerSchema.distributors`. Seller
  websites are https only and open with `noopener noreferrer nofollow ugc`.
- **Model list**: `GET /v1/sellers/:id/models` (storefront checks the store
  is public, catalog `listSellerModels` reads live products with their main
  part number by category).
- Overview, Product list, Data Room, Distributor list, Model list; a tab
  with nothing to show is hidden.

## Core workflow

1. Buyer uploads a photo. `ai` identifies the part (queued job) and returns
   editable fields with a confidence level per field.
2. `catalog` matches the part to seller products.
3. Buyer sends a quote request. `rfq` stores it and assigns matched sellers.
4. `chat` opens a Stream conversation and posts a card that carries only the
   RFQ id. The card renders from the API. Postgres is the source of truth.
5. Seller sends a quotation (`quotation`); a quotation card is posted.
6. Buyer accepts the quotation. `order` creates the order in
   `awaiting_payment` with the amounts copied from the quotation.
7. `payment` sends the buyer to the gateway's hosted checkout. Only the
   gateway's signed webhook (stored once, idempotent) marks the payment
   succeeded; `ledger` then records the charge, platform fee and seller
   credit in one transaction, and the order becomes `paid`.
8. Seller fulfils: paid -> packed -> shipped -> delivered -> completed
   (or cancelled / refunded). Buyer confirms delivery or it auto-confirms.
9. After the hold period, with no open problem report, `payout` pays the
   seller's available balance to their verified bank account (admin
   action, audited). Refunds go back through the gateway and the ledger.
10. A daily worker job reconciles the gateway's records with the ledger.
11. `notification` listens to events and sends emails.

## Notifications

A module publishes an event (for example `quote.sent`). The `notification`
module subscribes, checks the user's settings, and adds a job to the queue.
The email worker (inside the API) renders the template and calls the email
provider. Each job has a
unique key so a retry cannot send twice.

## AI safety

Per-user daily limits, a monthly budget cap, an on/off switch per feature,
validated and resized uploads, caching by image hash, Zod-validated output,
timeouts and limited retries, a manual fallback, and a row in `ai_jobs` for
every call. The API key stays on the server.

## Scaling path (change only when measured)

| Trigger | Change |
|---|---|
| API CPU stays high | Add API instances |
| Jobs wait too long | Add workers; split queues by type |
| Heavy read load | Add a database read replica |
| Search slow or Arabic results poor | Add a search engine fed by events |
| Very large tables | Partition by month |
| In-region hosting required | Move containers to AWS Middle East |

## Hosting for launch

API (with its background workers) on a managed platform, web app on Vercel, managed Postgres
(plus a shared store for rate limits once there are several API copies), object storage with a CDN. Two API instances for reliability. No
Dockerfiles are required for this setup; add them when moving to AWS.

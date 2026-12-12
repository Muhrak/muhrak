# Progress and handoff

Read this first in every new session, then `CLAUDE.md`, `docs/PLAN.md` and
`docs/ARCHITECTURE.md`. Update it whenever a piece of work is committed.

Last updated: Mon 7 Dec 2026 (Day 19: local real run, two fixes, staging checklist). Branch `develop`.

## Status

**Testing phase (developer decision, Mon 7 Dec 2026):** one environment
only, the current Vercel + Railway setup deployed from `develop`. No
separate production environment until the developer asks for one (see the
note on Day 18 in `docs/PLAN.md`). The UI-only sample cards and sample
manufacturer were removed on 7 Dec (developer request): testers see only
real sellers and manufacturers.

Days 1 to 5 are done (Day 5 on Sat 14 Nov, after the restructuring of the
same day), and the landing pages are done early. Maintenance mode in the
admin console was added on Sun 15 Nov at the developer's request (outside
the day plan).

**Mon 16 Nov (developer decision): Day 6 (AI) is built on Google Gemini**
instead of waiting for a Claude key; another provider can replace it later
(one file in `modules/ai/providers`). See "AI module (Day 6)" below.

**Sun 15 Nov (developer decision): Day 6 (AI) was on hold** until the
company had a Claude API key and had settled its payment procedures. Done
instead the same day: the non-AI half of Day 8 (part search by text and
matching) and all of Day 9 (quote requests, buyer "Inquiries & RFQs",
seller "RFQ Inbox", expiry, email to the seller). Still to do from Days
6-8: the AI module, AI fill on Add product, and the buyer photo upload.

**Replanned on Fri 13 Nov 2026 (developer decisions):**
- MVP = limited features, each working properly. Scope and the "after
  launch" list are in `docs/PLAN.md`.
- **Payment inside the platform, strict.** Buyer pays Muhrak online, the
  order goes live on the gateway's confirmed payment, Muhrak pays sellers
  out after delivery. Days 12-16 are payment, orders, refunds, payouts
  and admin. The gateway is not chosen; decisions 1-3 in `docs/PLAN.md`
  are due Tue 17 Nov. Launch waits for a working live gateway.
- Architecture stays as it is (no merge into one app); production stays
  on Railway + Vercel.

**Sat 14 Nov 2026 (developer decision):** the admin console is no longer a
separate app. It moved from `apps/admin` into the web app under `/admin`
(see "Admin console moved into the web app" below). The worker is no
longer a separate app either: the background jobs run inside the API
(see "Worker moved into the API" below). Then the repo was split into two
standalone apps, all frontend in `apps/web`, all backend in `apps/api`
(see "Two standalone apps" below).

## Done

### Day 1: accounts
- API `auth` module: register, login, refresh (single-use refresh tokens,
  reuse revokes every session), logout, `GET /me`.
- Web: buyer sign-up (individual and company), login.

### Day 2: sessions, password reset, dashboards, staging
- Web session: stored in `localStorage` and synced across tabs; access token
  refreshes automatically, serialised across tabs with a Web Lock
  (`features/auth/authed-request.ts`); logout signs out every tab.
- Route guards (`features/auth/guards.tsx`): `/buyer/*` and `/seller/*` need
  that role. Logged-out users go to login and come back via `?next=`; the
  wrong role goes to its own area.
- Password reset: `POST /v1/auth/forgot-password` (always 202) and
  `/reset-password`. One-time hashed tokens, 30 min, 60 s cooldown, newest
  link only, all sessions signed out on reset. 9 service tests.
- Email: `notification` module puts jobs on the BullMQ `email` queue; the
  worker renders the template and sends through Resend (prints to the
  terminal locally when `RESEND_API_KEY` is not set).
- Seller login and sign-up pages (one seller type, no sub-type switch).
- Buyer Centre and Seller Centre shells: sidebars from Figma, empty
  dashboards, mobile drawer, "Coming soon" pages for menu items not built.
- Staging on Railway (API, worker, Postgres, EU West) and Vercel (web).
  (Since 14 Nov the worker runs inside the API; see below.)

### Day 3: uploads, company profile, verification (Thu 12 Nov)
- Storage: private Amazon S3 bucket (setup and variables in
  `docs/DEPLOY.md`). `upload` module: signed 5-minute PUT links with type
  and size in the signature; after the upload the API checks the real file
  type from its bytes (`file-type`) and copies exactly that version from
  `pending/` to `files/`. An upload is attached once, by its owner, for its
  purpose only. PDF, JPG, PNG; documents 10 MB, logo 2 MB.
- `seller` module: company profile (name, GCC country, city, phone,
  website, about, brands, VAT registered, logo; no cover photo, the
  developer dropped it) and documents (CR,
  VAT certificate only if VAT registered, owner ID, bank proof). Documents
  are never deleted: a new file marks the old one superseded.
- Verification state machine in `seller.service.ts`: draft → pending →
  approved / rejected; approved → pending when the company name, country,
  VAT status or a document changes; rejected → pending on resubmit. Every
  change is recorded in `seller_verification_events`. While pending, the
  documents and those fields are locked (checked again under a row lock).
- Web: `/seller/company-profile` and `/seller/verification` from Figma
  "Seller – Company Profile" (179:797) and "Seller – Verification"
  (396:6512), both dark only, converted to light. Status chips use the
  Figma tint with dark text and a coloured dot (green text on white was
  unreadable). The dashboard step "Complete company profile" turns done
  once a profile exists. "Why verify" text changed: the Figma item "Faster
  payouts" does not apply (no online payment), and the UAE trade licence
  row is left out (not one of the agreed documents).
- Tests: 18 seller and 10 upload service tests (abuse cases included), 5
  schema tests, and a 40-check run against the real bucket (another
  seller's files, reused uploads, renamed .exe, wrong size or type at S3,
  buyer on seller endpoints, locked fields).
- `drizzle-orm` upgraded to 0.45 (SQL injection advisory in identifier
  escaping; Muhrak never passed user input there, fixed anyway).

### Day 4: admin console and seller review (Thu 12 Nov, a day early)
- Built as a separate app `apps/admin` (port 3002); moved into the web app
  under `/admin` on 14 Nov 2026 (see below). Admin session cookie
  `muhrak_rt_admin`, `X-Robots-Tag: noindex`.
  Pages: `/login`, `/sellers` (Figma "Admin – Sellers" 405:1892, light),
  `/sellers/[id]` (review page, no Figma frame; same style). Other Figma
  sidebar items open "Coming soon".
- First admin: `pnpm admin` (in `apps/api`) asks for email, name and
  password (hidden, 14+ characters). The same script sets a new password
  and signs that admin out everywhere. There is no admin sign-up, and admin
  passwords cannot be reset by email.
- API `admin` module (`/v1/admin/*`, admin role only, per-user rate
  limits): seller stats, paginated lists (keyset cursors; queue oldest
  first), seller detail with history, document links, review.
- Review rules (`reviewSeller` in `seller.service.ts`): only while
  pending, under a row lock (a double click or two admins cannot decide
  twice: tested, exactly one of two simultaneous reviews succeeds); the
  admin must decide on exactly the current documents, else 409; approve
  needs every document approved; reject needs a message and a reason per
  rejected document. Documents, status, history and the audit row are one
  transaction; the email is queued after it ("You're verified" or "Changes
  needed" with the reasons; a failed email never undoes a decision).
- `audit` module and `audit_log` table (append only): `seller.approved`,
  `seller.rejected`, and `seller.document_viewed` (every time an admin
  opens a seller's document), each with admin, seller, details and IP.
- Admin list timestamps on `seller_profiles` are stored to the millisecond
  so page cursors are exact.
- Opening a document: if the browser blocks the new tab, a link appears
  instead (the page is never replaced, so a half-done review is not lost).
  Same fix on the seller Verification page.
- Tests: 7 review tests (abuse cases), 27-check API run (wrong side, wrong
  role, tampered cursor, stale review, race), browser run of the console.

### Seller profile header made compact (Mon 16 Nov, developer request)
- The Figma 600 px top band left about 300 px of empty gradient above the
  company card. Developer decision: the identity block now follows the nav
  (band as tall as its content, about 315 px at 1440), with a soft fade
  into the page. Phone layout unchanged apart from less top space.

### Public Sellers directory and seller profile (Sat 14 Nov, early)
- Developer decisions: "Manufacturers" renamed "Sellers" (nav -> `/sellers`,
  page title, footer: one "Sellers" link replaces Manufacturers and
  Distributors). Figma "Buyer – Manufacturers v2" (244:6812) and "Buyer –
  Manufacturer Profile v2" (245:6812) are dark only: built LIGHT with the
  buyer palette (landing aurora and dome, ink text, white cards), layout
  and sizes from the frames. Profile shows only Overview and Products tabs;
  no "Established" / "Replies within" lines, no Send inquiry / How to order
  (they come with quote requests); only a "New" label (verified or
  published in the last 30 days), no "Top supplier" yet.
- API `storefront` module (public, no sign-in, 300 requests / 5 min per
  IP): `GET /v1/sellers` (search by company, brand, machine model or part
  number; category tabs with seller counts; sort A–Z or newest; 8 per
  page, numbered pages), `GET /v1/sellers/:id`, `GET /v1/sellers/:id/products`.
  It owns no tables: verified sellers come from the seller module, live
  products from the catalog. Only VERIFIED sellers and PUBLISHED products;
  an unverified or unknown seller is a 404, products included; never
  email, phone, website, CR or VAT (buyers deal through Muhrak).
- Seller logos are now public too, so they are re-encoded like product
  photos (metadata dropped, 512 px WebP, transparency kept) into
  `public/logos/`. Logos uploaded before today are converted the first time
  a public page needs them.
- Index `seller_profiles_status_name_idx` (migration `0009`).
- Company profile "Preview store" now opens the seller's public page.
- Tested: 7 storefront service tests (404 for unverified, no private
  fields, filters only among verified sellers, New label) and a browser run
  with 12 checks (nav/footer rename, directory, search by part number,
  category tab, profile, overview, 404s, no private data), desktop and
  phone. The bucket's `public/` folder answers publicly now (photos load).

### Day 5: categories and products (Sat 14 Nov)
- Fields shaped by real buyer requests (developer's WhatsApp examples):
  buyers ask by machine ("Kobelco 380", "Doosan 300") and by part number
  ("6020/F4", "AL2528SEG"), in many units ("5 carton", "4 set"), and care
  about lead time. So a product has: name, category, part numbers (main +
  alternatives, matched ignoring punctuation), brand, genuine/aftermarket,
  condition (new/used/refurbished), price in OMR or "price on request",
  unit, stock, availability (in stock / on order + days), description,
  machines it fits (make + model), up to 6 photos (first = cover).
- 17 starting categories (migration `0008`), incl. Bearings, Belts & Hoses,
  Fasteners, Welding & Cutting, Workshop Tools & Safety.
- API `catalog` module: `GET /v1/catalog/categories` (public),
  `/v1/seller/products` list (tabs All/Live/Draft/Out of stock/Archived,
  search by name or part number, keyset pages), create, get, update,
  `POST /:id/status` (publish/unpublish/archive/restore). Rules: own
  products only (another seller's = 404); drafts for every seller, publish
  only when verified and with at least one photo; status transitions in
  one table (`STATUS_TRANSITIONS`); never deleted, archived; edits carry
  the version they started from (stale edit = 409); price typed as text
  and converted to integer baisa on the server (OMR only); category and
  photos checked; 5,000 products per seller cap; per-user rate limits.
- Photos: new upload purpose `product_photo` (JPG/PNG/WebP, 10 MB). On
  upload check the API re-encodes the pixels with `sharp` 0.35.5 (new
  dependency, approved; patched version, audit clean): EXIF/GPS/camera
  data dropped, rotation applied, 1600 px + 480 px WebP, 50 MP limit
  against decompression bombs, too-small and broken files refused. Only
  these copies are written to `public/products/` in the bucket.
- Web: `/seller/products` (Figma "Seller – Products", dark, converted to
  light; no Import CSV, theme toggle or Views column),
  `/seller/products/new` and `/seller/products/[id]` (Figma "Seller – Add
  product (Light)" card exactly, plus a "Details buyers search by" card in
  the same style). Unverified sellers can save drafts; Publish is
  disabled with a link to verification.
- Tested: 33 new API tests (abuse cases: other seller, unverified, no
  photo, illegal transitions, stale edit and race, double click, tampered
  price/category/photo, cursor) plus 6 photo tests on real images (GPS
  removed, rotation, resize, not-an-image, tiny, truncated); browser + API
  run with 29 checks (upload → publish → list; every abuse case); the
  stored public copy verified free of metadata.
- **Developer action:** allow public reads of `public/*` only (steps in
  `docs/DEPLOY.md`, "Public product photos"). Until then photos upload and
  save fine, but their URLs answer 403 (broken thumbnails).
- Not built yet (later days): buyer-side product pages and search (Day 8),
  AI fill from a photo (Day 7), product views count, CSV import.

### Day 8 (text half): part search (Sun 15 Nov)
- Public `GET /v1/parts?q=&category=&page=` (storefront module; 120
  requests / 5 min per IP; 20 per page, up to 50 pages). Only PUBLISHED
  products of VERIFIED sellers; seller shown by public name and place only.
- Matching (catalog repository, one parameterised query), strongest first,
  then newest: **Exact match** (main part number, punctuation ignored),
  **Cross reference** (another part number, or one starting with the
  search), **Fits your machine** (make + model contains it), **Related
  part** (every word in the name, brand or machines). LIKE wildcards in
  the search are escaped. Machine matching per word needs 3+ characters.
- Index `products_status_published_idx` (migration `0011`). Word and
  machine matches are substring searches that read all live products of
  verified sellers: fine for the market test; add a trigram index (needs
  the `pg_trgm` extension, ask first) when the catalogue grows.
- Web `/search` (public): hero like the Sellers page, results in the row
  style of Figma "Muhrak AI – Results v2" › "Recommended sellers"
  (248:6895), dark only, converted to light. The landing "Find a part" and
  the buyer dashboard "Browse parts" now open `/search`; "Ask Muhrak AI"
  still opens the Coming soon page (photo route, after the AI module).
- Fixed in passing: the Sellers directory's brand search escaped `%` and
  `_` wrongly (it searched for a literal placeholder text instead).

### Day 8 (photo half): Muhrak AI photo search (Wed 18 Nov)
- **API.** New upload purpose `part_photo` (buyer only; JPG/PNG/WebP up to
  10 MB). Re-encoded like product photos (GPS and other metadata dropped)
  but kept PRIVATE at `files/part_photo/<id>.webp`, never under `public/`.
  Migration `0013` only adds the enum value.
- `/v1/buyer/ai` router (buyer role): `status`, `POST identifications`,
  `GET identifications/:id`, and `GET identifications/:id/photo` (a
  10-minute signed link to the buyer's own photo, `no-store`). Each side
  can only send its own photo kind (`getOwnedPhotoForAi(user, upload,
  purpose)`); limits and budget are shared with the seller side.
- Part search (`GET /v1/parts`) also takes `partNumber` and `machine`
  (photo search: each matched only as itself; a machine match then also
  needs the part name). `category` now narrows name and machine matches
  only: a part-number match shows whatever its category.
- **Web `/ai` (Muhrak AI), redesigned the same day at the developer's
  request** from `refs/muhrak ai/muhrak ai design .jpeg` (the dark Figma
  "Muhrak AI – Upload/Results v2" frames are no longer used). A standalone
  full-screen page: no site nav or footer; its own slim bar (logo → `/`,
  Home / Sellers / My requests, account button, phone menu). Serif question
  (Gloock), Manrope text, chips, a bottom input pill + round camera button,
  soft glow in the buyer blues only (the reference's pink/green were not used).
- Chat-like flow on one page: the buyer's photo (or typed text) on the
  right; one status line under it with the Muhrak mark turning like a
  ratchet (`public/ai/muhrak-mark.svg`, `.ai-mark` / `.ai-shimmer` in
  globals.css) whose text changes: Uploading your photo → Identifying the
  part → Finding matching sellers. Then the identified part (name,
  confidence, part no. / fits / category), "Edit details" in a modal, and
  the matching parts; a part opens the quote request modal. AI guesses
  marked "low" are left out, as on Add product.
- State in the URL (`?id=` photo search, `?q=` typed search, edited
  details, page, `quote`), so reload, Back and "log in, then come back"
  work (`afterLoginPath` allows `/ai`). `/buyer/find-part` redirects to
  `/ai`. Landing "Find a part" (hero and bottom banner), "Try Muhrak AI",
  the nav/footer "Muhrak AI" and the dashboard "Ask Muhrak AI" open `/ai`.
- No "sellers notified" (one seller per quote request, 15 Nov decision).
- Tested: 275 API tests (new: buyer photo kind, private storage, photo
  link ownership, search field mapping, query schema); live abuse checks
  with temporary accounts (seller on buyer routes 403 and back; wrong
  photo kind or someone else's photo 404; cleaned photo not publicly
  readable); one real photo by the developer (AC compressor, high
  confidence). Result, edit modal and progress checked on screen, desktop
  and phone.
- Not checked on screen: a result list with real matches (the local
  database has no published products of verified sellers).
- Two small test files from the abuse check stay in the staging bucket
  (`pending/b6531a02…` and `files/part_photo/b6531a02….webp`; the API
  cannot delete). Remove in the AWS console if wanted.

### Muhrak AI: up to 4 photos of one part, with previews (Thu 19 Nov, developer request)

- Developer decisions (19 Nov): the AI reads ALL photos in one call (better
  identification; about US$0.004 per photo, so up to ~US$0.016 a search);
  the seller gets ALL photos on the quote request.
- Web (`/ai`): photos chosen, dropped or taken wait in a tray above the
  composer (preview by tapping, remove, "+" to add, up to 4), then
  "Identify part". A full-size viewer with previous/next (arrows, Escape)
  for the tray and for the photos in the conversation. The quote form
  shows all photos ("Share my 3 photos"); the buyer's request and the
  seller's RFQ Inbox show all of them.
- API: `moreUploadIds` (max 3, distinct) on POST identifications, buyers
  only (a seller's product photo stays one). Every photo must be the
  caller's own ready part photo (else 404); a photo belongs to one search
  only (checked under the budget lock). Photo 1 stays in
  `ai_identifications.upload_id` / `rfqs.buyer_photo_upload_id`; photos
  2-4 in the new `ai_identification_photos` / `rfq_buyer_photos`
  (migration 0016, only adds tables). `photoCount` on an identification;
  `GET /v1/buyer/ai/identifications/:id/photos` (all links, owner only);
  `buyerPhotoUrls` on a single request (owner-checked buyer or seller).
- Budget: an unfinished call now counts at the cost of a 4-photo call
  (input estimate 1000 + 4 x 3000 tokens). The daily limit still counts
  searches, not photos. Uploads are limited to 40 an hour per user.
- Tests: abuse cases (5 photos, the same photo twice, extra photos on a
  product photo, someone else's photo, a photo from another search, another
  user's links) and the one-call job; 313 API tests pass.
- Checked locally with an INVALID Gemini key (no paid call): 3 photos in
  the tray, preview, upload, one search with 2 extra photos, clean failure
  message; reload shows all 3 from private links; the search marked done in
  the DB, a quote request sent with 3 photos, the seller saw all 3, desktop
  and phone. Test data removed (DB, Stream). NOT removed: 12 test files
  (6 photos) in the private staging bucket, because the API key may not
  delete; nothing links to them. Not run with a real Gemini call yet.

### Part matching fixed + recommended sellers on a Muhrak AI result (Thu 19 Nov, developer report)

- Report: an air filter photo was identified, but the seller's live "Air
  Filter" (Filters, Volvo 2021) was not offered. Cause, found on staging:
  every word of the AI's name had to appear ("Air filter element" and
  "Engine air filter" found nothing), and the AI's category was a hard
  filter for name and machine matches.
- Fix (`searchPublishedProducts` and `searchLiveProducts` in the catalog
  module): one or two words must all match; three or more need at least
  half (`minWordsFor`). Plural "s" and small words ("for", "the") are
  dropped (`searchWords`). Within a rank, parts with more matching words
  come first, then the searched category, then newest; the category no
  longer hides parts. "Hydraulic oil filter" still does not bring up an air
  filter. Checked on the local Postgres with temporary products (removed)
  and in service tests.
- Muhrak AI result: a "Recommended sellers" section under the matching
  parts: sellers with a matching part first, then other verified sellers
  in the identified category (public directory, up to 6), each opening the
  seller's page. Not checked on screen with a real photo (that needs a paid
  Gemini call); typecheck and lint pass.

### Buyer landing in the Muhrak AI theme (Wed 18 Nov, developer request)
- `/` (buyer landing only) now looks like the Muhrak AI page: white page
  (not grey) and the soft blue glow (`components/landing/soft-glow.tsx`)
  rising from the lower edges, instead of the aurora arcs, in the hero,
  under the "What's in it for you?" cards and in the bottom banner. Buyer
  blues only. The seller landing (`/sell`) and other pages are unchanged:
  the shared sections take a `soft` prop that only the buyer landing sets.
- Desktop hero fills the window (`max(720px, 100svh)`), so the glow
  reaches the bottom edge; the stats strip has thin lines above and below.
- Glass parts (white on black) are inverted and multiplied on the white
  page, so they read as clear glass.
- Sparkles twinkle around "What's in it for you?" (`twinkles.tsx`): 2 to 4
  copies of the star at random spots every 1.8 s, fading in and out; none
  for reduced motion.
- This departs from the Figma "Buyer – Landing v2 (Light)" frame on
  purpose (developer request).
- Phone fixes (same day): footer uses the soft glow (the strong mobile
  band drew a grey edge on white) and stacks icons + copyright on the
  left; glass parts use ready-made see-through copies
  (`public/landing/glass-*-light.png`, no CSS blend modes, which failed on
  phones); the bearing has its own phone spot (`GlassObject.phone`); the
  glow under the cards fades out; even phone spacing between sections;
  stars on phones only above the heading and at the edges.
- Phone menu (`nav-actions.tsx`) is opaque now (a see-through panel let
  the page show through): white with the soft glow on the buyer side,
  solid canvas with the orange bands on the seller side.

### Seller dashboard with real data (Wed 18 Nov, developer report)
- The "Finish setting up your store" checklist now ticks "Add your first
  product" when the seller has any product (draft included) and is hidden
  once all three steps are done.
- Stat cards: live (published) products and open quote requests from the
  API ("Store views" stays 0 until views are counted). The two panels list
  the newest 4 quote requests and products (`useSellerRfqsPreview`,
  `useProductsPreview`, cached under the list keys so changes refresh them).
- Seller Centre pages at 85% on `lg`+ like the Buyer Centre (`portal-shell.tsx`).
  Neither Centre may get pop-up dialogs inside the zoomed page.
- The seller's name and email sit in a black welcome card with "View my
  store" and "Add product"; the "Seller account" tag is gone (like the
  Buyer Centre welcome card).

### Sellers pages in the Muhrak AI style (Wed 18 Nov, developer request)
- `/sellers` and `/sellers/[id]` redesigned (replaces the Figma
  "Manufacturers v2" / "Manufacturer Profile v2" layouts): white page, soft
  glow, Gloock headings, Manrope text, grey chips, white rounded cards
  (`features/storefront/soft.tsx`). The nav is the landing nav (the search
  box moved from the nav into the page, the AI page's search pill).
- Seller cards lead with the company logo (initials without one), not a
  product photo; verified mark, place, main category, product count.
- Seller page: identity card (logo, serif name, verified mark, about,
  live products / verified since / on Muhrak since), Products and About
  chips; product cards show the product photo.
- Landing: headline is now "Any part. Found." (was "find any Spares.");
  nav links are centred on the page (they sat ~70 px right because the
  logo is wider than the account button), except when the nav carries a
  search box.

### Fix: Back on a Muhrak AI result showed "Identifying" again (Thu 19 Nov, developer report)
- Cause: the page kept the "photo being sent" state in memory; Back to an
  earlier `/ai` entry (e.g. a typed search) showed it as still identifying.
  No AI call was made (the API keeps one identification per photo and the
  page only asks the AI on a new photo), but the screen looked stuck.
- Fix (`muhrak-ai-page.tsx`, `features/ai/api.ts`): Back/Forward drops the
  in-memory run; a finished identification is never fetched again
  (`staleTime: Infinity`) and is kept for the tab in sessionStorage, so
  Forward and reloads show it at once; the local photo preview is kept per
  identification. A result opened from a link with nothing cached says
  "Loading your result" (a plain fetch), not "Identifying the part".
- Checked in a real browser, desktop and phone: open → Back → Forward →
  reload: no identification request after the first load, no AI call.

### Buyer dashboard with real data (Thu 19 Nov, Day 9 follow-up)
- "Open requests" and "Quotes received" come from the buyer's own quote
  requests; the "My requests" panel lists the newest 4 (part, reference,
  seller, quantity, status) and opens each in `/buyer/requests`.
  `useBuyerRfqsPreview`, kept under the buyer request key so sending or
  cancelling refreshes it. "Orders in progress" stays 0 until orders exist
  (Day 12). The list panel and row moved to `components/dashboard/parts.tsx`
  (shared with the seller dashboard).
- Checked on screen with a temporary buyer, seller and two requests
  (deleted afterwards).

### "Request quote" on a seller's page (Thu 19 Nov, Day 9 follow-up)
- Each product card on `/sellers/[id]` has "Request quote", opening the
  same request form as search and Muhrak AI (`QuoteRequestDialog`, whose
  input is now `QuoteTarget`: only the fields it shows and sends). Visitors
  (and a seller signed in, who is a visitor here) go to the buyer login and
  come back with the form open (`?quote=`; `afterLoginPath` allows
  `/sellers/<id>`). Only a product of that seller on the current page can
  be opened (a tampered `?quote=` opens nothing).
- Public product cards (`GET /v1/sellers/:id/products`) now carry the first
  machine (`fitment`, pre-fills "Fits") and stock / availability / lead
  time (shown on the card and in the form). Additive schema change, copied
  to the web app; 2 new catalog tests.
- Checked in a real browser, desktop and phone: visitor → login → back
  with the form open and pre-filled → sent (RQ-…) → saved with the right
  seller and product; a second request for the same part is refused
  ("You already have an open request…"). Test data removed.

### Verified sellers stay verified when they update (Sat 21 Nov, developer decision)
- Before: a verified seller who replaced a document or changed the company
  name, country or VAT status went back to "In review" and so disappeared
  from the directory, could not publish and could not quote. Now
  (`VERIFICATION_TRANSITIONS.approved` is empty): the change is an UPDATE
  reviewed by an admin, and the seller stays verified. The approved
  document and details stay in force (store, products, quotations) until
  the admin approves.
- Seller side: "Replace" on a verified company first shows an alert
  ("Your company stays verified…"; for bank proof: "Payouts are paused
  until the new bank details are approved"), then the upload panel. Each
  document shows "Update in review" or "Update not accepted: reason".
  Company profile: a new name/country/VAT status asks for confirmation,
  then shows "being reviewed" with the values in force; becoming VAT
  registered lets the seller send a VAT certificate for the same review.
- Admin: "Updates to review" queue on Sellers (oldest first) and an
  "Updates to review" panel on the seller page (company details from → to,
  new files with View, approve/reject with reason, "Save decisions").
  Exactly the waiting updates or 409; becoming VAT registered needs a VAT
  certificate in force or approved with it. Audit `seller.update_reviewed`
  (with from/to details); email `seller-update-reviewed`.
- Data: `seller_documents.is_update` (one open update per type),
  table `seller_profile_updates` (one open per seller),
  `seller_profiles.update_submitted_at` (queue). Migration `0018`
  (additive; the unique "current document" index is recreated with the
  update condition in the same migration). Nothing is deleted: replaced
  files and requests are kept, marked superseded.
- Payouts (Day 15) must check `hasPendingBankProofUpdate` (noted in PLAN).
- Tests: 362 API tests (new: update flow, no status change, VAT
  certificate rule, stale/double decisions, wrong status). Screens in
  headless Chrome with temporary accounts and a temporary local admin
  (removed afterwards): alert, upload panel, profile request, admin queue
  and decision, DB checks (name and bank proof switched, old file kept,
  still verified, audit row, email).

### Seller sidebar trimmed to the MVP (Sun 22 Nov, developer request)
- Menu now: Workspace (Dashboard, RFQ Inbox, Messages, Orders, Products),
  Finance (Payouts, "coming soon" until Day 15), Company (Company Profile,
  Verification). Removed: Quotations (inside each request), Categories
  (set by Muhrak), Inventory and Pricing (product fields), Transactions,
  Analytics (after launch), Team Members (one account per seller),
  Settings, Help & Support. Removed paths are a real 404; nothing linked
  to them. The message-sound switch is now visible without scrolling.

### Day 12: payment foundation (Sun 22 Nov, one day late; API only)
- **Order module** (`modules/order`): the buyer confirms an ACTIVE, still
  valid quotation (`POST /v1/buyer/orders`, with an `orderKey` for double
  submits and the delivery recipient, phone, address and notes). Amounts
  are copied from the quotation on the server; city and country are the
  quotation's. Muhrak's fee = `PLATFORM_FEE_BP` (default 500 = 5%) of the
  items subtotal, half up, taken from the seller's share. Order
  `OR-<number>`, `awaiting_payment` for 24 h. `ORDER_TRANSITIONS` (one
  place) lists every status change through Day 15; `order_events` keeps
  each change. Buyer: list, read, cancel before paying, last address
  (`GET /v1/buyer/orders/last-delivery`). Seller: list, read; the address
  and phone only once paid; the seller sees their share and the fee, the
  buyer never does.
- **Quotations**: new status `accepted` (`QUOTE_TRANSITIONS.accept` /
  `release`). Confirming locks the request row (as sending a quotation
  does) and accepts the quotation in the same transaction; while accepted
  the seller cannot revise or withdraw it. Cancelling or expiring an
  unpaid order makes it valid again (or expired if its time has passed).
- **Payment module** (`modules/payment`): `PaymentProvider` interface
  (hosted checkout + signed webhook) and a FAKE test gateway. `POST
  /v1/buyer/orders/:id/pay` opens a checkout for the order total from the
  database (one open checkout per order; paying again returns it).
  Webhook `POST /v1/payments/webhook/:provider` is mounted before the JSON
  parser (signature over the raw bytes) and outside the maintenance gate.
  Every event is stored once (unique provider + event id); event, payment,
  order and ledger are written in one transaction with the payment row
  locked. Wrong amount or currency: kept as a mismatch, nothing changes,
  error logged. Money for an order already paid or cancelled: payment
  kept with `refund_reason`, ledger "owed to buyer" (refund itself Day 15).
  Unique indexes: one pending attempt and one counted success per order.
- **Ledger module** (`modules/ledger`): append-only `ledger_entries`;
  each movement balances (gateway = platform + seller + buyer), checked
  before writing; a payment is written once.
- **Database** (migration `0019`, additive): `orders`, `order_events`,
  `payments`, `payment_events`, `ledger_entries`, enums, `accepted` quote
  status. Triggers refuse UPDATE/DELETE on `ledger_entries` and
  `order_events`, and DELETE on `orders`, `payments`, `payment_events`.
- **Worker sweep**: unpaid orders past their time are cancelled (quotation
  valid again); checkouts abandoned for an hour are closed (a late success
  still counts, or is owed back).
- **Settings**: `PLATFORM_FEE_BP` (500), `PAYMENT_PROVIDER` (`none`
  default: orders work, paying says "not switched on yet"; `fake` for
  local tests, needs `FAKE_PAYMENT_SECRET` and is refused in production
  unless `ALLOW_FAKE_PAYMENTS=true`). Fake checkout page:
  `/buyer/orders/:id/test-checkout` (web page still to build) with
  `POST /v1/buyer/payments/:id/test-complete`, which sends a signed
  webhook through the normal path.
- **Tests**: 424 API tests (order 26, payment 26, ledger 7, quotation +2):
  wrong buyer/seller/side, tampered amounts, forged/tampered/replayed
  webhooks, amount and currency mismatch, paid twice, paid after cancel,
  late success, double submit, races. End to end on the local database
  (47 checks): 5 simultaneous confirms -> one order; 3 simultaneous
  replays -> stored once; ledger 20.500 = 0.925 + 19.575; the database
  refuses ledger edits; cancel -> confirm again; expiry sweep. That run
  found a real bug the mocks could not (a date parameter typed as text in
  the quotation release), fixed.
- **Developer defaults used** (change any time): fee 5% of items, address
  typed per order (filled from the last one), no "decline" button, 24 h to
  pay. Emails come with Day 13.
- **Web (same day, developer request)**: buyer quotation card has "Confirm
  order · <total>" (active quotes) or "View order" (accepted).
  `/buyer/orders/new?quote=…` Confirm order: delivery form (filled from the
  last order; city and country read-only from the quotation) beside the
  quotation summary; "Confirm and pay" makes the order (form key against
  double clicks) and goes straight to the gateway; if payments are off it
  opens the order instead. `/buyer/orders` and `/seller/orders`: one
  full-height panel (WorkspacePanel), list + order. Buyer: Pay, Cancel, the
  24 h deadline, "Checking your payment…" (polls every 2 s after
  `checking=1`, slower message after 30 s), paid / failed / cancelled
  notices. Seller: "Buyer pays / Muhrak fee / You receive", address only
  once paid. `/buyer/orders/test-checkout?order=…&payment=…`: the fake
  gateway's page ("Pay (test)" / "Make it fail (test)"). The gateway
  returns to `/buyer/orders?id=…&checking=1`.
- **Checked in headless Chrome (14 checks)**: quote -> Confirm order ->
  empty form errors -> test checkout shows 20.500 -> Pay -> back, paid ->
  quote reads accepted; seller sees paid, share 19.575 and the address; no
  page scroll on desktop, phone and the zoomed Seller Centre.

### Day 14: fulfilment (Sun 29 Nov, a day early) · Checkpoint 2
- Seller (cash orders): Mark packed (optional) -> Mark shipped (courier and
  tracking optional) -> "Delivered and cash received" (asked twice:
  "Did you receive <total> in cash?"), or "Buyer refused" with a note.
  The buyer can cancel until it ships.
- Buyer: "Did you receive the parts?" -> Confirm receipt (completes), or
  Report a problem (note 10-1000 chars, once, while shipped or delivered):
  stops auto-complete, emails the seller AND every admin (alert links to
  the admin console). Admin pages to resolve problems are Day 15.
- Auto-complete: `ORDER_LIMITS.autoCompleteDays` = 3 (decision 9 default)
  after delivered, unless a problem was reported (worker sweep, SKIP
  LOCKED). Order timeline on both sides (placed, confirmed, packed,
  shipped with courier/tracking, delivered, completed; or cancelled/refused).
- API: `ORDER_TRANSITIONS` pack/ship/deliver/refuse/receive/complete;
  routes `/v1/seller/orders/:id/{pack,ship,deliver,refuse}`,
  `/v1/buyer/orders/:id/{receive,problem}`; migration `0022` (additive):
  step times, courier, tracking, refuse reason, problem note,
  `complete_after` with a partial index. Emails: shipped, delivered,
  refused (buyer), completed (seller), problem (seller and admins).
- Checked: API 521 tests (each step, wrong user/side, skipped steps,
  double clicks, problem once, sweep, email text). End to end in Chrome on
  the local database (29 checks): the full loop packed -> shipped ->
  delivered -> confirmed; a problem report; a refusal; auto-complete; phone
  width; no page errors. Every email job was queued once and sent (some
  were sent by the developer's own `pnpm dev` worker on port 4000, which
  shares the local job queue; to test emails locally, stop it first).
  Test data removed.

### Product page and simpler product cards (Sun 29 Nov, developer request)
- New public page `/sellers/[id]/products/[productId]`: photos (arrows and
  thumbnails when several), name, price and availability, facts (part
  number, brand, category, condition, part type, machines it fits),
  description, the seller (logo, name, verified mark, place, link), and
  one action: "Request quote" (buyer login, then back with the form open,
  `?quote=1`). API `GET /v1/sellers/:id/products/:productId`: only a
  PUBLISHED product of a VERIFIED seller, read through its own seller (a
  product id under another seller, a draft or a bad id: 404); public facts
  only. Login now also returns buyers to a product page (strict UUID path).
- Seller page product cards kept simple: photo, name, part number, price;
  the whole card opens the product page (the card's "Request quote" button
  and the seller page's ?quote= flow are gone).
- Sellers directory heading in the landing heading style (dark, medium,
  tight) with a short line under it.
- Checked: API 496 tests (catalog and storefront guards); end to end in
  Chrome 16 checks (card opens the page, one action, visitor to login and
  back with the form open, a real quote request sent, another seller's
  path and a bad address are 404, phone width, no page errors). Test data
  removed.

### Day 13: cash on delivery orders (done 28 Nov, a day early)
- Developer decision 28 Nov: launch with cash on delivery; online payment
  is phase 2. Orders now have `payment_method` (`cash_on_delivery` default;
  `online` refused while `PAYMENT_PROVIDER=none`).
- Cash order: `placed` (no payment deadline) -> seller `confirm` ->
  `confirmed`, or seller `decline` (reason 3-300 chars) -> `cancelled`
  (cancelled_by seller; the quotation is WITHDRAWN so the same quote
  cannot be ordered again). Seller has 48 h
  (`ORDER_LIMITS.sellerConfirmHours`, default) or the worker sweep cancels
  it (cancelled_by system; quotation valid again). Buyer cancels before
  shipping (placed, confirmed, packed; quotation valid again). The seller
  sees the address once they confirm. Paying online refuses cash orders.
- `ORDER_TRANSITIONS` now also lists Day 14 cash steps (pack from
  confirmed, deliver by the seller, `refused`). Status changes lock the
  order row, check the transition, then update (one event each).
- Migration `0021` (additive; uses no new enum value in the same
  transaction): enum `placed`, `confirmed`, `refused`; columns
  `payment_method`, `seller_respond_by`, `confirmed_at`, `cancelled_by`
  (back-filled for Day 12 cancellations); `payment_due_at` now nullable;
  checks: only online orders have a time to pay or a paid time.
- Routes: `POST /v1/seller/orders/:id/confirm`, `/decline`.
- Tests: API 477 (order tests rewritten for cash: wrong seller/buyer/side,
  double click, races, cancel after shipping, declined then cancelled,
  online refused, lapse sweep). End to end on the local database: 32
  checks (5 simultaneous confirms -> one event; cancel vs decline race ->
  one winner and the matching quotation state; lapse sweep; database
  refuses a cash order marked paid and edits to events). Test data removed.
- **Part 2, web:** buyer Confirm order: "Cash on delivery. You pay <seller>
  when the parts arrive", button "Place order · <total>", "Nothing to pay
  now. The seller confirms within 48 hours; you can cancel until it
  ships"; opens the order (no payment step). Orders (both sides): cash
  status chips ("Waiting for the seller" / "New · to confirm"),
  "Cash on delivery" in the header. Buyer: waiting (deadline), confirmed
  ("have <total> ready in cash"), Cancel order until shipping, why it was
  cancelled (seller's reason, timed out, or you). Seller: "New order:
  confirm it if you can supply it" with Confirm order / Decline (reason
  required, shown to the buyer), address hidden until confirmed, amounts
  "Buyer pays you in cash / Muhrak commission (you owe) / Your share".
  Delivery time now reads "after the order is confirmed" everywhere
  (quote card, PDF, email). Online pay screens kept for phase 2.
- Checked in headless Chrome (32 checks, desktop and phone): place order,
  empty form errors, one order made, seller decline without a reason
  refused, confirm shows the address, buyer sees confirmed, buyer cancels,
  seller sees it, re-order, seller declines with a reason, buyer sees it,
  declined quote cannot be confirmed again; no page scroll; no page errors.
- **Part 3, emails:** one "order-update" email (worker template), queued in
  the same transaction as the change, one per order, kind and reader:
  placed -> seller ("please confirm", deadline in Oman time), confirmed ->
  buyer ("have <total> ready in cash"), declined -> buyer (with the
  reason), buyer cancelled a cash order -> seller ("do not send the
  parts"), lapsed -> both. The quotation email footer now says "Confirm
  the order on Muhrak, so it is on record and you can report a problem"
  (was "Pay only on Muhrak"). API tests 488 (emails per action, none on
  double click or refused changes, template subjects and HTML escaping).
  End to end on the local database: 40 checks, including every email and
  5 simultaneous confirms -> exactly one email. Test data removed.
- On staging, Resend still has no verified domain, so these emails reach
  only the Resend account owner until a domain is set up (Day 18).
- **Fix (29 Nov, developer report):** the buyer dashboard's "My orders"
  was still the empty placeholder from before orders existed, and "Orders
  in progress" was fixed at 0. Both now read the buyer's orders: the 5
  newest (cancelled ones included as history, with their status chip),
  and the count of orders placed, confirmed or on the way. Checked in
  Chrome (9 checks).

### Security fixes 8, 9, 10 (Sun 22 Nov, developer request)
- **Admin on its own host.** Web: with `ADMIN_HOST` set (Vercel), `/admin`
  is served only on that host (the public host redirects there; the admin
  host redirects everything else to `/admin`; the public host answers 404
  for `/api/v1/admin/*`). API: with `ADMIN_WEB_ORIGIN` (Railway), admin
  login/refresh/logout only from that origin and buyer/seller never from
  it (`requireSideOrigin`); `/v1/admin/*` refuses any other Origin. The
  admin cookie lives on the admin host only. Unset locally (one host).
- **Short admin sessions.** `refresh_tokens.session_started_at` (copied on
  every refresh): admin sessions end after 1 h without use and 8 h after
  login (`ADMIN_SESSION_IDLE_MINUTES`, `ADMIN_SESSION_MAX_HOURS`).
- **Two-factor login for admins.** TOTP (RFC 6238, 6 digits, 30 s, one
  step of drift) on node:crypto, no dependency (`auth/totp.ts`). Key
  AES-256-GCM encrypted in `users.totp_secret` (key derived from
  JWT_SECRET); `users.totp_last_step` makes each code single use (checked
  in the UPDATE, so racing logins cannot both pass). Wrong codes count as
  failed logins (5 per email+IP per 15 min); the failure count is cleared
  only after the code. Admin without a key: 403, cannot log in. Set up with
  `pnpm admin 2fa` (shows a QR code in the terminal plus the typed key;
  saves the key only after a right code; signs the admin out); a new admin
  is asked right after creation. Dependency `qrcode` 1.5.4 (developer OK,
  22 Nov; CLI only, audit clean). Login form has an
  "Authenticator code" field. Migration `0020` (additive) also signs every
  admin out once.
- **CSP without `'unsafe-inline'` for scripts.** `src/proxy.ts` makes a
  fresh nonce per request (`src/lib/csp.ts`), `'strict-dynamic'`; Next.js
  puts it on its scripts. Styles keep `'unsafe-inline'`. The admin host's
  CSP has no Stream Chat origin. Cost: every page is rendered per request
  (`cacheComponents` / partial prefetching off, root layout
  `await connection()`, the 24 `instant = false` lines removed).
- Checked end to end locally (30 checks, two hosts `localhost` and
  `admin.localhost`): CLI setup (wrong code saves nothing), admin login
  from the public origin 403, no code / old code / replayed code refused,
  cookie ~1 h and only on the admin host, refresh only from the admin
  origin, buyer login from the admin origin 403, every `<script>` has the
  nonce (new one per request), an injected `onerror` handler is blocked,
  buyer and seller pages still interactive, redirects both ways. API tests
  453. Test admins removed.
- **Developer actions (staging):** see `docs/DEPLOY.md`, "Admin console":
  delete the old `muhrak-admin` Vercel project, add the
  `muhrak-admin.vercel.app` domain to project `muhrak`, set `ADMIN_HOST`
  (Vercel) and `ADMIN_WEB_ORIGIN` + both origins in `CORS_ORIGINS`
  (Railway), then `admin.ts 2fa` over `railway ssh`. Until 2FA is set up
  the admin cannot log in.

### New-message bell (Sat 21 Nov, developer request)
- The chat connection now lives in the Buyer and Seller Centre layout
  (`features/chat/chat-provider.tsx`, one per side, kept between pages);
  the Messenger uses it (`useChat`), so it opens already connected.
- A short two-note chime (`features/chat/bell.ts`, Web Audio, no sound
  file) plays for every message from the other side, on any Centre page.
  Not for your own messages, not for the conversation you are reading,
  at most once per 1.5 s.
- Browsers allow sound in a tab only after a click there since it loaded
  (developer saw no ring on staging for that reason). So: a message that
  could not ring shows a corner prompt "New message · Turn on sound" (one
  click turns sound on and rings once); the sidebar has a "Message sound"
  switch (on / off / "Turn on message sound" when blocked), remembered in
  this browser.
- Checked end to end (13 checks): blocked → prompt → one click rings;
  rings on the dashboard and RFQ Inbox; silent for own messages and when
  muted; mute remembered after reload; Messenger still loads.
- Not built yet (discussed): Messages unread badge, live RFQ updates
  (SSE), chat email after a delay.

### Muhrak AI page touches (Sat 21 Nov, developer requests)
- Search box: only the black send button, shown once something is typed
  (no browser "x", hidden site-wide in `globals.css`; no grey icon).
- Header: the Muhrak logo, a divider and "Muhrak AI" in the Muhrak blue.
  (A sparkle logo was tried on 21 Nov and removed on 22 Nov: the developer
  wants Muhrak's own style, never a copy of another brand's look.)

### Staging data (Sat 21 Nov, developer request)
- 10 filter products added to DQC (dqc@gmail.com) through the API,
  15-FB-04 to 15-FB-13, with AI-made photos (Figma file "Muhrak product
  photos"); replace with real photos before real buyers.

### Inquiries & RFQs and RFQ Inbox: same full-height workspace (Sat 21 Nov, developer request)
- Shared layout in `components/layout/workspace.tsx`: `WorkspacePanel`
  (one panel filling the screen, compact title + description, header
  actions; buttons wrap under the title on phones), `WorkspaceSplit` (list
  left, detail right, each scrolls on its own; phones show one at a time),
  `FilterChips` (small chips with counts) and `workspaceButton`.
- Used by buyer Inquiries & RFQs, seller RFQ Inbox and the Messenger.
  Checked with no page scroll at 1920×911, 1440×900, 1366×768, phone and
  the 85%-zoomed Seller Centre; long request details scroll inside.
- Use `WorkspacePanel` for any new list + detail tool screen.

### Messenger redesign: one full-height panel, WhatsApp-style thread (Sat 21 Nov, developer request)
- One panel filling the screen (no page scroll; checked 1920×911,
  1440×900, 1366×768, phone, and the 85%-zoomed Seller Centre): compact
  "Messenger" title and description in its header, conversations and chat
  inside. Conversation rows: initials, name, RQ · part, last message,
  time, unread badge (accent colour).
- Thread opens at the newest message (`flex-col-reverse`): the newest 30
  load first (the list's last message shows at once), older pages load on
  scroll up ("Start of the conversation" at the end); date chips (Today,
  Yesterday, date); consecutive messages grouped, time inside the bubble;
  after sending, the thread jumps to the bottom; a reader who scrolled up
  is not pulled down by new messages. Composer with an icon send button.
- Design rule saved for all screens: tool screens use the full space with
  compact titles (no 40 px headings there).

### Loading states: logo for pages, spinner inside pages (Sat 21 Nov, developer rule)
- The Muhrak logo loader looked cheap repeated in every panel. Rule now:
  a whole page or tab loading shows the logo, centred in the free space
  (`PageLoader` in `components/ui/logo-loader.tsx`; the session check keeps
  the full-screen logo); anything loading inside a page (lists, panels,
  request details, search results, chat photos) shows a small spinner
  (`components/ui/spinner.tsx`). Applied on buyer, seller, admin and
  public pages (messenger connect, admin seller and maintenance pages,
  public seller page, edit product, company profile and verification use
  the page loader). Use the same rule for new screens.

### Seller company profile and buyer dashboard fixes (Sat 21 Nov, developer report)
- Company profile: the store card's "Products" was hard-coded to 0; it now
  shows the seller's live (published) products. "Store views" removed (not
  tracked yet; no made-up numbers). "Save changes" is disabled until a
  field, the brands or the logo actually changes (Enter does nothing too).
- Buyer dashboard: on desktop (lg+) it fits one screen with no page scroll
  (checked at 1920×911, 1440×900, 1366×768); the request list scrolls
  inside its panel when long. Phones unchanged (normal page scroll).

### Day 11: quotations (Sat 21 Nov, one day late)
- Reference: `refs/seller quotation .pdf` (developer, 21 Nov 2026): the
  quotation layout, laid out exactly in the PDF. Developer decisions (21 Nov):
  **pdfkit** on the API (new dependency, pinned 0.20.2; 0.21.0 was 1 day
  old; audit clean; `@types/pdfkit` 0.17.7 dev); **several items per
  quotation** (first filled in from the request); **Muhrak contact details
  only** in From/To (`info@muhrak.com`, `+968 799 833 13`, from the
  reference; no buyer or seller email/phone); **VAT 5% of items + shipping
  only when the seller is VAT registered**, computed by the server. My
  defaults (not yet confirmed): one ACTIVE quotation per request, a revision
  replaces it (old one "superseded"); valid 15 days by default, 30 max;
  Muhrak's standard terms first (validity, 100% advance payment through
  Muhrak, delivery days, VAT), then the seller's own lines; numbers QT-1001+.
- API module `quotation` (`/v1/seller/quotes`: send, list by request, get,
  PDF, withdraw; `/v1/buyer/quotes`: list, get, PDF). Tables `quotations`
  + `quotation_items` (migration `0017`, additive). Integer baisa (bigint)
  with currency (OMR only); amounts in BigInt then capped at 10,000,000 OMR;
  DB checks: total = subtotal + shipping + VAT, item amount = rate × qty,
  VAT rate 0 or 500, one active per request (partial unique index), form
  key unique per seller. Names/places copied when sent, so the document never
  changes. `QUOTE_TRANSITIONS` in one place (withdraw, supersede, expire);
  sweep closes expired quotations every minute (worker).
- Sending locks the request row (rfq `markRfqQuoted`, same transaction):
  `RFQ_TRANSITIONS.quote` is now open|quoted → quoted (an open request only
  before it expires). Twin submits wait for the lock and return the first
  quotation; a key reused for another request undoes the transaction.
  Only the request's own VERIFIED seller can send (`getSellerForQuote`).
  20 quotations per request cap; 30/hour and 200/day per seller; PDF 60 per
  15 min per user.
- Same transaction queues the buyer's email (`quote-new`, "Revised
  quotation" for a revision) and the chat job `post-quote-card`: the card
  is posted from the seller with only `{ type: "muhrak_quote", quote_id }`;
  the web draws it from the API (owner check; a card from another
  conversation is ignored). Retries until the conversation is open.
- PDF (`quotation.pdf.ts`): A4, measurements and colours read from the
  reference PDF (blue #2544AF, rows tinted 20%, Open Sans in
  `apps/api/assets/fonts` (OFL licence included), Muhrak "Part Source" logo
  taken from the reference); long items continue on the next page; table
  header repeated; dashed footer with "Page x of y". Drawn from the saved
  quotation on every download; a withdrawn/replaced/expired one gets a red
  stamp. `Cache-Control: private, no-store`. Latin script only (Open Sans).
  The sample with the reference's 15 items gives exactly the reference
  totals (VAT OMR 105.689, total OMR 2,219.474).
- Web: seller RFQ Inbox "Send quote" (dialog: items with part number,
  description, extra lines, qty, rate; shipping; delivery days; valid days;
  terms; notes; live total preview, VAT from the company profile) and the
  quotation under the request (items, totals, delivery, terms, notes, PDF,
  Withdraw, "Send revised quotation", earlier quotations folded). Buyer
  "Inquiries & RFQs": the same quotation view with PDF. Messenger: the
  quotation card on both sides. `authedFile` downloads with the side's own
  session.
- Tested: 351 API tests (34 new quotation tests incl. the reference totals,
  half-up VAT, cap, wrong seller/buyer/side, closed request, unverified
  seller, double submit, key race, revision, withdraw rules, expiry, PDF
  owner check; 3 chat card tests). Live run against the local API (37
  checks: 401/403/404 for no token, wrong side, other buyer/seller; tampered
  totals/currency ignored; two identical submits at once → one quotation;
  two revisions at once → one active; DB refuses a wrong total; email and
  real Stream card). Screens in headless Chrome, desktop and phone (two
  phone layout fixes made). All test data removed from the local DB and
  the Stream app; quotation numbers reset to 1001 locally.
- Not built (later days): buyer "Accept and pay" (Day 12), the seller
  "Quotations" sidebar page (still "Coming soon"), a buyer "decline quote".

### Day 10: buyer–seller chat (Thu 19 Nov)
- Developer decisions (19 Nov): **Stream Chat** kept (Stream app "Muhrak",
  app id 1734996; keys in `apps/api/.env` as `STREAM_APP_ID`,
  `STREAM_API_KEY`, `STREAM_API_SECRET`); web dependency `stream-chat`
  9.54.4 (exact; the 10.x major was 2 days old); **photos through our own
  private uploads**; **warn** (not block) on phone numbers / emails /
  messenger names. The secret was pasted in chat: rotate it before launch.
- API module `chat` (Stream over plain REST, no SDK). One conversation per
  quote request (channel id = request id) with exactly that buyer and
  seller, opened by a background job (`chat` queue) queued in the same
  transaction as the request; the card is posted from the buyer with only
  `{ type: "muhrak_rfq", rfq_id }`. Older requests get their conversation
  when their user connects. `rfqs.chat_opened_at`, `chat_photos` table,
  upload purpose `chat_photo` (buyer and seller; cleaned, private
  `files/chat_photo/`). Migration `0015`, additive.
- Security: Muhrak's own Stream channel type `rfq` (set up by the API):
  normal users cannot create conversations, add members, upload files or
  post attachments; members can read, write, react, reply, flag and mute.
  Uploads and link previews off, 2,000 characters max. Each side gets its
  own 1-hour chat token for its own user (`/v1/{buyer|seller}/chat/token`);
  buyer and seller use separate chat clients. Photos: `POST
  /v1/{side}/chat/:rfqId/photos` (owner's ready chat photo, used once, tied
  to that request; the API posts it), links `GET .../photos/:uploadId` only
  for that request's buyer or seller and only for its own photos. Names on
  screen come from our API (Stream names can be changed by their owner).
- Web: `/buyer/messages` and `/seller/messages` (Figma "Buyer – Messenger
  (Dark)" 380:690 and the flow frames, converted to light): All / Unread,
  search, conversation list with unread counts, thread with the quote
  request card (from the API), text, photos, the contact-details warning
  bar (no pop-ups in the zoomed Centres), "View request". Phones: list and
  thread swap; the thread scrolls inside. "Go to messenger" on the Request
  sent screen; "Open chat with …" in the RFQ inbox and My requests. CSP
  allows `chat.stream-io-api.com` (https and wss).
- Tested: 299 API tests (new: token for own user only, wrong side, chat off,
  job opens the conversation with exactly the two members and posts the card
  once, refused vs. retried failures, photos from outside the conversation
  or of another conversation = 404, unusable upload refused, contact
  pattern). Live in two real browsers against the Stream app: a real request
  opened its conversation by itself; text both ways live (~2 s); a seller
  photo through our uploads reached the buyer; the warning showed and "Send
  anyway" delivered; desktop and phone. Test data removed (our DB and Stream).
- Fixed while testing: Stream's client gives up after 3 s by default (the
  first load timed out); now 15 s. The messenger pages needed
  `instant = false` like the other Centre pages.
- Railway (service `muhrak`): `STREAM_APP_ID`, `STREAM_API_KEY`,
  `STREAM_API_SECRET` set on 19 Nov (developer OK); staging redeployed with
  migrations 0014 and 0015. Not tested end to end on staging yet (no staging
  buyer/seller accounts while sign-up emails need a verified Resend domain).
- Fix (19 Nov, developer report from staging: "Could not load your
  conversations" next to "All 1", conversation only after ~10 s): requests
  sent before chat existed get their conversation when the user connects,
  but Stream does not send "added to channel" for conversations created
  with their members, and a slow first load overwrote the newer result.
  Now: the token says how many conversations are still being opened
  (`pending`) and the list checks again every 2 s (up to 30 s); only the
  newest load counts; the chat profile is sent once per API process (token
  endpoint ~1.2 s -> ~10 ms); the list loads only the last message per
  conversation (a thread loads its history when opened); the Stream setup
  runs at API startup. Local: list ~8 s -> ~4 s; old conversation appears
  by itself; thread history 0.26 s. The rest is the distance to Stream's
  servers (see "Open items").
- Not built: a sidebar unread badge for chat (it would need a chat
  connection on every Centre page); Muhrak support conversations.

### Day 9 finished: the buyer's photo on a request + end-to-end check (Thu 19 Nov)
- A request started from a Muhrak AI result can carry the buyer's OWN
  photo (developer decision, 19 Nov 2026: shared only with that request's
  seller, cleaned copy, short-lived link, buyer can untick it). Form: "Share
  my photo with <seller>" (on by default). API: `identificationId` on
  `POST /v1/buyer/rfqs`; the AI module checks it is the buyer's own finished
  photo search (`getIdentificationPhotoUpload`, else 404 and nothing
  saved). Column `rfqs.buyer_photo_upload_id` (migration `0014`, additive).
  `hasBuyerPhoto` on every request; `buyerPhotoUrl` (10-minute link) only
  on a single request (GET by id) for its own buyer or seller, never in
  lists. Seller inbox: "Buyer's photo of the part"; buyer: "Your photo,
  shared with the seller". 7 new tests (284 API tests).
- End-to-end in a real browser (temporary accounts, a real photo through
  the normal upload, a copy of a real AI answer; no AI call): Muhrak AI
  result → matching part listed (first time on screen with a real match) →
  request sent with the photo (RQ-…) → seller dashboard and sidebar show
  1 unread → inbox shows the request and the buyer's photo, marks it seen →
  seller declines with a reason → buyer sees "Declined", the reason and
  their photo (phone) → buyer dashboard open requests back to 0. Test
  data removed (the uploaded test photo stays private in the staging bucket).
- Day 9 is complete. Remaining outside code: staging emails need a
  verified Resend domain.

### Day 9: quote requests (Sun 15 Nov)
- Developer decisions (15 Nov): **one seller per request** (Figma "Request
  sent to Korvex Hydraulics"; to ask three sellers the buyer sends three
  requests) and **7-day expiry** for unanswered requests.
- API module `rfq`, table `rfqs` (migration `0011`, additive only).
  Reference `RQ-<number>` (identity from 1001). Status machine in
  `RFQ_TRANSITIONS` (rfq.service.ts): open -> quoted (Day 11) / declined
  (seller) / cancelled (buyer) / expired (sweep); every change is a
  conditional update scoped to the owner and refused after expiry.
- Create (`POST /v1/buyer/rfqs`): buyer only; seller, product and unit
  come from the LIVE product of a VERIFIED seller on the server (the client
  sends only the product id); fields part, part number, machine, quantity
  (1-100,000), needed by, delivery city + GCC country, note (1,000).
  Idempotent: the browser makes a `requestKey` when the form opens, unique
  per buyer, so a double click or retry returns the first request (tested
  with two simultaneous submits). One OPEN request per buyer and product
  (partial unique index); 50 open per buyer; 20 sends an hour and 60 a day
  per buyer.
- The seller's "New quote request" email is queued in the SAME transaction
  as the request (`enqueueJob` now takes an optional transaction), so it
  exists only if the request does; dedupe key `rfq-new-<id>`.
- Expiry: the worker closes open requests past `expires_at` once a minute
  (`FOR UPDATE SKIP LOCKED`, batches of 500; index `rfqs_open_expires_idx`).
  Until the sweep runs, an open request past its time already shows and
  acts as expired. The sweep also runs when no email key is set.
- Buyer endpoints `/v1/buyer/rfqs` (list with tabs All/Open/Quoted/Closed
  and counts, keyset pages; get; cancel). Seller endpoints
  `/v1/seller/rfqs` (list with tabs and an unseen count; get, which marks
  it seen; decline with an optional reason). Another user's request is a
  404. The seller sees the buyer's NAME only; the buyer sees the seller's
  public name and place only. Maintenance gate: `/buyer*` and `/parts*`
  belong to the buyer side.
- Web: quote form and "sent" dialog on `/search` (Figma "Request quote –
  Review v2" 249:7023 and "Sent v2" 249:8013, converted to light; AI chips
  left out; added delivery city/country and a note; "Go to messenger"
  became "See my requests" until Day 10). A visitor (or a seller signed in,
  who counts as a visitor on the buyer side) goes to the buyer login and
  comes back with the form open (`/search` is now an allowed return page
  for buyer login). Buyer `/buyer/requests` (Figma "Buyer – Inquiries &
  RFQs (Dark)" 304:12, light) and seller `/seller/rfq-inbox` (Figma
  "Seller – RFQ Inbox (Dark)" 177:731, light) with an orange unread count
  on the sidebar. On desktop the inbox opens the newest request, which
  marks it read. Not built yet: the "Send quote" fields (Day 11), the buyer
  photo (AI route), "Condition" (requests do not ask for one).
- Tested: 21 rfq service tests + 2 search tests (abuse cases: other buyer
  or seller, wrong side, tampered seller/unit/status, draft or unverified
  product, double submit and race, request key reused, illegal and racing
  transitions, expired, tampered cursor; no emails in responses); live API
  run of 35 checks; search checks (part number with punctuation, cross
  reference, machine, words, `%` and `_`, injection text, page past the
  end); browser run of 25 checks at 1440 and 390 px (search, login on the
  way, form, sent, my requests, seller badge, inbox, decline, buyer sees
  the reason, both sessions kept). Test accounts and data removed from the
  local database afterwards.
- Fixed while testing: a maintenance test failed from 15 Nov 11:00 UTC on
  (it used a fixed end time); it now uses an open-ended window.

### Maintenance mode (Sun 15 Nov, developer request)
- Admin console `/admin/maintenance`, from Figma "Admin – Maintenance Mode
  (Dark)" (414:5122) converted to light. Turn on now (optional end time),
  schedule a window (start/end in Gulf time), end, cancel; what goes
  offline: Whole site, Buyer app or Seller Centre; message shown to users;
  preview; past windows (paged). Left out (developer, 15 Nov): "Payments
  only", "Pause payouts" (no payments yet), "Email sellers 24 h before"
  (the site banner warns everyone), theme toggle, "Super admin" badge.
  "Admins can still log in" is always on, not a toggle.
- API module `maintenance` (table `maintenance_windows`, migration `0010`,
  additive only). One open window at a time, enforced under a Postgres
  advisory lock; end/cancel are conditional updates (double click or two
  admins: one wins, the other gets 409). Windows are never deleted. Times
  checked on the server: no past start, 5 min to 72 h long, at most 90
  days ahead. Every change needs the admin's password again
  (`confirmPassword` in auth: 403 `password_incorrect`, 5 wrong per
  admin per 15 min then 429, every attempt counted before the check) and
  is audit logged in the same transaction (`maintenance.started`,
  `.scheduled`, `.ended`, `.cancelled`); 30 changes per admin per 15 min.
- Gate (`maintenance.gate.ts`) before every `/v1` route: 503 `maintenance`
  with the admin's message and Retry-After to the part of the site the
  window covers. Always open: `/admin/*`, `/status`, `/auth/logout`, admin
  login/refresh, and requests with a valid admin token (signature
  checked). Side of a request: path first (`/seller*` seller, `/sellers*`
  buyer, `/catalog*` shared), then the login side, then the token. Paths
  compared lower-cased without trailing slash, as Express routes them.
  Open windows cached in memory for 5 s, cleared at once on a change; a
  read that started before a change never stores the old state; if the
  database cannot be read, the last known state is kept (stays in
  maintenance).
- Public `GET /v1/status` (no ids, no admin names). Web: an overlay next
  to every page (root layout) shows "We will be right back" over the
  covered side (page underneath `inert`, scroll locked) and a sticky
  warning bar within 24 h of a scheduled window. It re-checks every
  minute, on tab focus, and at once when any API call answers 503
  `maintenance`. A 503 never signs anyone out (refresh keeps the session).
  Background jobs (emails) keep running during maintenance.
- Tested: 38 new API tests (service rules, gate per scope and side, case
  and trailing-slash tricks, forged tokens, races, stale cache, DB down,
  password confirmation and lock-out); 51 live API checks + lock-out
  check; 33 headless-browser checks (desktop 1440 and phone 390: turn on
  with a wrong then right password, buyer and seller pages covered, admin
  login never covered, turn off, schedule a Seller Centre window, warning
  bar only on the seller side, preview, cancel). Test admin and its data
  removed from the local database afterwards.
- **Rule for later days:** payment-gateway webhooks (Days 12-16) must be
  added to the gate's always-open list: they report money that already
  moved and must never get a 503.
- Not built: emails before a window, payments-only scope, payout pause,
  maintenance across several API copies faster than the 5 s cache.

### Bug fix: login stuck after logout (Sat 14 Nov)
- After logging out (buyer, seller or admin), the login page showed
  "Logging in…" forever, with the email and password still filled in.
  Cause: Next.js (`cacheComponents`) keeps visited pages alive, and the
  login form's state sat above `SignedOutOnly`, so it survived sign-out.
- Fix: the form and its state now live inside `SignedOutOnly`
  (`LoginFormBody` in `features/auth/login-form.tsx` and
  `features/admin/login-form.tsx`); each sign-in or sign-out remounts an
  empty form. Sign-up forms already worked this way.
- Tested in the browser on all three sides: log in → move around without
  reloading → log out → empty form, working button → log in again.
- Rule for new forms: keep state that must not outlive a session inside
  the auth gate, not above it.

### Two standalone apps (Sat 14 Nov)
- Removed `packages/schemas`, `pnpm-workspace.yaml`, `turbo.json`, the root
  `package.json` and lockfile, `tsconfig.base.json` and `docker-compose.yml`.
  The repo root now holds only `apps/`, `docs/`, `CLAUDE.md`, `README.md`,
  `.gitignore` (and the local, uncommitted `refs/`).
- Each app has its own `package.json` (with `packageManager` and
  `engines`), `pnpm-lock.yaml` and tsconfig. Direct dependency versions are
  exactly the ones locked before the split.
- Schemas: `apps/api/src/schemas` is the source (with the money and seller
  schema tests); `apps/web/src/schemas` is an exact copy. The API test
  `web-copy.test.ts` fails if they differ (checked by changing a copy).
- Commands now run inside each app folder (`pnpm dev`, `pnpm test`, ...).
- Tested: API typecheck and 87 tests; web typecheck, lint, production build;
  both apps run from their own folders and the full admin browser test
  passes (login, isolation, review, document link, emails via the queue).
- **Deploy change (developer, before or right after the push):** Railway
  service `muhrak` → Settings → Root Directory `apps/api`, and variable
  `RAILPACK_START_CMD=pnpm db:migrate && pnpm start`. Vercel is unchanged
  (Root Directory `apps/web`); its first build after the push should be
  checked.

### Email verification by code (Sat 14 Nov)
- Developer decision: buyers and sellers cannot sign in until they enter
  the 6-digit code from the verification email (strict; admins are created
  verified from the command line). A first version sent a link; the
  developer switched to a code the same day.
- Sign-up answers `202` with no body, the same for a new or an existing
  email, before doing the work (no enumeration, also by timing). New email:
  unverified account + code. Existing email: nothing changes; the owner
  gets "You already have a Muhrak account" (log in / reset links).
- After sign-up the same page asks for the code. A right code verifies the
  email and signs in on that side (buyer/seller isolation kept: the code
  works only with the account's own side). Logging in before verifying
  (right password) switches the login form to the code step and sends a
  fresh code (none if one went out under a minute ago).
- Codes: `crypto.randomInt`, 10 minutes (`EMAIL_CODE_TTL_MINUTES`), stored
  only as an HMAC (server key derived from JWT_SECRET) bound to the user,
  single use, only the newest works, 5 wrong guesses kill it. Limits: 15
  code checks per address per 15 min, 1 new code a minute and 5 sign-up
  emails an hour per address, plus per-IP limits. Every failure (wrong,
  expired, used, unknown email, other side, already verified) gets the
  same answer.
- A completed password reset also verifies the email (the link proves the
  inbox). This is how a real owner recovers an email that someone else
  signed up with first (that account could never sign in).
- Migrations: `0005` (`users.email_verified_at`, table
  `email_verification_tokens`; existing accounts marked verified) and
  `0007` (codes: `attempts`, hash no longer unique).
- Tested: 29 service tests (enumeration, guessing, wrong side, expired and
  used codes, double submit, per-address limits, flooding, admin never
  emailed, reset verifies); browser run: seller sign-up → code step → wrong
  code refused → right code signs in; buyer sign-up, later login → code
  step → signed in; used code refused.
- Staging note: until a Resend domain is verified, codes only reach
  `teammuhrak@gmail.com`, which is the staging ADMIN's email (an admin is
  never emailed from sign-up), so no new sign-up can be completed there.

### Redis removed; job queue in PostgreSQL (Sat 14 Nov)
- The free Upstash plan ran out (500,000 requests a month): the always-on
  BullMQ worker polled it day and night, local and staging shared it, and
  staging stopped sending emails. Developer decision: no Redis for now.
- Background jobs now use the PostgreSQL `jobs` table (`shared/jobs.ts`,
  migration `0006`): unique dedupe key, claimed with FOR UPDATE SKIP LOCKED
  (several API copies never take the same job), retries with backoff
  (10 s, 20 s, 40 s, ... up to 5 attempts), permanent errors stop at once,
  jobs left running by a stopped process are released after 5 minutes,
  payload (it can hold one-time links) cleared when done or failed. The
  worker wakes when a job is added and polls every 5 s. Resend's
  idempotency key is the job id, so a retry after a crash never sends twice.
- Rate limits: in-memory counters only (exact with the one staging API
  copy; a restart resets them). Need a shared store before several copies.
- `bullmq` and `ioredis` removed; `REDIS_URL` and `QUEUE_PREFIX` no longer
  read (delete them on Railway when convenient).
- Tested: 12-check queue run against the local database (parallel claims
  never overlap, dedupe, retry and backoff, permanent failure, payload
  cleared, stale release); all API tests.

### Worker moved into the API (Sat 14 Nov)
- `apps/worker` is gone. Its code is in `apps/api/src/worker` (email
  templates, Resend and console providers, the send-email job). `server.ts`
  starts the workers after the API listens and closes them on shutdown
  (running jobs finish first). Still BullMQ: requests only add jobs; retries,
  backoff and idempotent job ids are unchanged.
- New API variables: `RESEND_API_KEY` (unset locally: emails print to the
  terminal; unset in production: emails wait in the queue, never printed),
  `EMAIL_FROM`, `QUEUE_PREFIX`.
- **Found and fixed:** local development and staging use the SAME Upstash
  Redis, so they shared one email queue. The staging worker had been
  sending local test emails (they failed at Resend's sandbox, 403), and
  with workers in every API a local API could have taken a staging user's
  email. Queues now have a per-environment prefix: `bull` in production
  (unchanged, so queued staging jobs stay), `muhrak-dev` locally. Tested:
  a local reset email went through the `muhrak-dev` queue and printed.
- Note: `apps/api/.env` has a real `RESEND_API_KEY`, so local emails now
  go to Resend (sandbox: only to the account owner). Empty it locally to
  print emails instead.

### Admin console moved into the web app (Sat 14 Nov)
- `apps/admin` is gone. Pages: `/admin/login`, `/admin/sellers`,
  `/admin/sellers/[id]`, `/admin/soon/[slug]`; `/admin` redirects to
  `/admin/sellers`. Same look as before (screenshots compared, desktop and
  390 px). Code in `apps/web/src/features/admin/`.
- Admin is a third side in the web auth layer (`AuthSide` in
  `features/auth/paths.ts`): own note `muhrak.signedIn.admin`, own cookie
  `muhrak_rt_admin`, own refresh lock, admin role only. Buyer and seller
  are unchanged. Buyer, seller and admin can be signed in at once in one
  browser; logging out of one leaves the others.
- `/admin` pages send `X-Robots-Tag: noindex, nofollow` and robots meta.
- Tested in the browser: signed-out and buyer-signed-in visits go to
  `/admin/login`; a seller account is refused (403); `next=https://evil…`
  is ignored; list, review, document link (S3), approve, reject (reasons
  required), logout; buyer session survives admin logout; no console or
  CSP errors. Typecheck, lint, build and all 78 tests pass.
- Risk to know: the console now shares an origin with the public site, so
  an XSS bug anywhere on the site could reach an admin's session in that
  browser (before, the separate domain isolated it). Mitigations stay
  (React escaping, lint ban on raw HTML, CSP connect-src 'self'). Before
  launch, consider serving `/admin` from its own subdomain, shorter admin
  sessions and two-factor login.

### Landing pages (P1, done early)
- Buyer landing `/` from Figma "Buyer – Landing v2 (Light)" (423:1138).
- Seller landing `/sell` from Figma "Seller – Landing" (285:12), built light.
- Shared sections in `apps/web/src/components/landing/sections.tsx`.
- Nav: logged out shows Sign in; logged in shows a profile button that opens
  the dashboard. Full-screen hamburger menu below `lg`.
- Buyer nav links: Manufacturers, Muhrak AI, Garage. "Distributors" was
  removed on 13 Nov 2026 at the developer's request (it is still in the footer).
- No light/dark theme toggle anywhere: the site is light only (developer
  decision, 13 Nov 2026; the Figma moon button is left out).
- Buyers land on `/` after login or sign-up, sellers on `/sell`, unless they
  were sent to login from a protected page (then they go back there).
- Seller hero email box opens seller sign-up with the email filled in.
  A signed-in seller sees "Signed in as <name>" and "Go to Seller Centre"
  in the same pill instead (14 Nov 2026; phone shows just the name). A
  signed-in buyer still sees the email box (visitor on the seller side).
- Mobile has its own hero style (developer reference `refs/mobile view ref.jpg`).

### Bug fixes (Thu 12 Nov)
- Signed-in users no longer see the login or sign-up form (typed URL, link
  or Back). `SignedOutOnly` in `features/auth/guards.tsx` keeps the form
  invisible until the session is read; signed-in users see "You're signed
  in. Taking you to your account…" and are redirected. Buyer and seller.
- Buyer and seller are now fully isolated (developer's strict rule): one
  session per side in `features/auth/session.ts`, every auth helper takes
  the side, login sends `role` and the API refuses an account from the
  other side with 403 ("This is a buyer account. Log in on the buyer
  side."). Both can be signed in at once in one browser; logging out of
  one leaves the other. 5 new service tests (`login.test.ts`). The old
  shared session key is dropped, so everyone logs in once more.

### AI module (Day 6, Mon 16 Nov, Google Gemini)
- Provider: Google Gemini over REST with plain fetch (no SDK, no new
  dependency), behind `AiProvider` (`modules/ai/ai-provider.ts`); swapping
  provider = one new file in `modules/ai/providers`. Key in a header, never
  in the URL or logs. 45 s timeout. Model and prices from env.
- API (seller side): `GET /v1/seller/ai/status` ({available}),
  `POST /v1/seller/ai/identifications` {uploadId} (202, queued),
  `GET /v1/seller/ai/identifications/:id` (polled). Answer: name, brand,
  part numbers, category, fitments, description, each with a confidence,
  plus `isPart`. Errors with code `ai_unavailable` mean "show the manual form".
- The model call is a job on the `ai` queue (worker in the API, 2 at a
  time, 3 tries for rate limits and outages only).
- Safety: off unless `AI_ENABLED=true` and a key; on `GEMINI_TIER=free`
  only the user ids in `AI_TEST_USER_IDS` may use it (Google may use
  free-tier data: never real users' photos). Only the owner's own READY
  product photo; the model gets the cleaned WebP (no metadata), never the
  raw upload. One identification per photo (double submit returns the
  first). Per-user limit per 24 h (`AI_DAILY_LIMIT_PER_USER`, 30). Hard
  monthly cap (`AI_MONTHLY_BUDGET_USD`, US$5): calls still running count at
  their highest cost, checked and inserted under one advisory lock, so
  parallel requests cannot overshoot. Answer validated with Zod
  (`aiModelOutputSchema`), text clipped to the form's limits, unknown
  category dropped; text in the photo is treated as data. The model never
  saves or publishes anything.
- Log and ledger: table `ai_identifications` (migration 0012): status,
  validated result, server-side error, provider, model, tokens, cost in
  micro US dollars (integer), duration. Every billed call is costed, even
  an unusable answer. Never deleted.
- `pnpm ai:try --yes <photos>` (apps/api): tries real photos with the
  real categories, prints answer, tokens and cost. NOT counted in the
  in-app budget; real calls only with the developer's OK.
- Tests: service (switch off, free tier, someone else's photo or result,
  daily limit, budget with calls in flight, double submit, bad and hostile
  answers, retries, cost recording), Gemini provider (fake fetch), upload
  ownership for AI. No real call was made.
- **Done Wed 18 Nov (paid tier):** real photo (bearing stamped 6020/F4):
  name, part number 6020/F4, category Bearings & Bushings, all "high";
  1.6k in / 0.2k out tokens, **about US$0.004 per photo**, 5 s. Prompt
  change: the description describes the product, not the condition of the
  item in the photo (it said "grease residue and surface wear" while the
  form's Condition was "New").

### Day 7: AI fill on Add product (Mon 16 Nov; tested on screen Wed 18 Nov)
- `/seller/products/new`: a "Fill in from a photo" card above the form,
  shown only when `GET /v1/seller/ai/status` says AI is available. No
  Figma frame exists; built in the Add product card style, seller palette.
- Phones and tablets (coarse pointer): "Take photo" (rear camera,
  `capture="environment"`) and "Choose from gallery". Computers: "Browse a
  photo". The photo is uploaded as a normal product photo and becomes the
  cover; the form polls the identification (every 1.5 s, up to 75 s).
- Fills only EMPTY fields (never overwrites the seller's typing); part
  numbers, category and machines are skipped when the AI only guessed
  ("low"). Filled fields show "Filled in from your photo" (": check it"
  when not sure). Not a part, failure, limit or AI off: a short message,
  the manual form stays as it was.
- Gemini: `gemini-2.5-flash` is closed to new accounts (404), so the
  default model is now `gemini-3.8-flash`, priced at its January 2027
  rates ($1.50 in / $7.50 out per million tokens, higher than the
  introductory rates, so the budget never under-counts), "low" thinking,
  90 s timeout.
- Real test on 16 Nov did NOT get an answer: `gemini-3.8-flash` on the
  free tier answered 503 "high demand" or timed out. US$0 billed. Retry on
  the paid tier (17 Nov), 1 photo at a time (developer's rule).
- **Tested Wed 18 Nov** (local, headless Chrome, 1 real photo): desktop
  shows "Browse a photo", phone (touch) "Take photo" + "Choose from
  gallery"; photo became the cover; 5 fields filled (name, part number,
  category, description, other part number "6020") with "Filled in from
  your photo" under each; brand left empty (not on the part); nothing
  saved. About 20 s from pick to filled (upload, cleaning, queue, model).
  Logged in `ai_identifications` with its cost.
- Fix 18 Nov (developer report): a second photo left the first photo's
  AI details in the form (the "only empty fields" rule). Now picking a new
  photo first clears what the AI filled in and the seller has not changed
  (fields, added part numbers, machines); the seller's own typing stays.
  Tested with two photos in a row (bearing, then relay AUX2024+L).
- **Gemini budget (developer, 18 Nov): US$5 of credit must last to Day 20.**
  Caps: local `AI_MONTHLY_BUDGET_USD=1`, staging `2.50` (+ 10 photos per
  user per day), leaving ~US$1.50 for `pnpm ai:try` (not counted in the
  in-app cap). At ~US$0.004 a photo that is over 1,000 photos. Real calls
  stay 1 photo at a time.
- Railway `muhrak` (staging): AI variables set 18 Nov (`AI_ENABLED`,
  `GEMINI_API_KEY`, `GEMINI_TIER=paid`, `GEMINI_MODEL`, budget, daily
  limit); redeployed fine. The prompt change reaches staging with the next push.
- Railway warns that `railway.json` (Config as Code) stops working on
  1 Dec 2026; migrate with `railway config migrate` before production.

### Buyer Centre zoomed out (Mon 16 Nov, developer request, NOT checked on screen yet)
- On `lg` and up, the buyer Centre page content (not the sidebar) is shown
  at 85% (`zoom: 0.85` on `<main>` in `portal-shell.tsx`), like a
  zoomed-out browser. Buyer Centre pages have no pop-up dialogs (a zoomed
  parent would misplace them); keep it that way or revisit.
- **Undone on Thu 19 Nov (developer request):** the Buyer Centre is at
  full size again. The zoom stays on the Seller Centre only (`side ===
  "seller"` in `portal-shell.tsx`); the messenger's height formula is per
  side (seller divided by 0.85, buyer not). Checked on screen at 1440:
  dashboard and messenger fit.

### Sellers page arranged like a shop listing (Tue 17 Nov, developer request)
- `/sellers`: the aurora hero, shortened to 320 px on desktop by squashing
  the aurora to 68% height (`AuroraBand` `decorClassName`), so the whole
  signature shape stays; "Sellers" centred at 88 px (56/72 px smaller)
  and no label; the search is a
  rectangle in the nav on desktop (`SiteNav` `search` slot, only this
  page uses it) and under the title below `lg`. Page padding = nav
  padding (`sm:px-12`). Smaller cards: 2 / 3 / 4 / 5 / 6 per row (phone,
  sm, lg, xl, 1600 px+).
- Site nav, signed in (all landing pages): the round avatar only, no
  first name or chevron.
- Buyer dashboard: a white welcome card (name, email, Browse parts, Ask
  Muhrak AI) and the black Muhrak AI card share one row (half each from
  `lg`); the "Buyer account" badge is gone (17 Nov, developer request).
- After login, buyers land on `/` and sellers on `/sell` even when the
  login came from logging out on the dashboard (`afterLoginPath` ignores
  a `next` that is the side's dashboard). The Muhrak logo in the buyer
  and seller Centres (sidebar and phone top bar) opens the landing page
  (`LANDING_PATH`), not the dashboard.

### Logo loader and toasts (Tue 17 Nov, developer request)
- `components/ui/logo-loader.tsx` (`LogoLoader`): the Muhrak logo as a CSS
  mask with a white reflection sweeping across (`.logo-shine` in
  globals.css; static for reduced motion). Replaces every "Loading…" text:
  Centre/admin page gate (156 px), lists, details, search, seller pages.
  "Load more" buttons keep their text.
- `components/ui/toast.tsx` (`ToastProvider` in `app/providers.tsx`,
  `useToast().success/error/info(title, description?)`): dark card,
  tone icon, bottom centre on phones, bottom right from `sm`, max 3,
  4 s (errors 6 s), paused on hover, dismiss button. Form errors stay
  inline; toasts are for results of actions. Used for: product saved /
  published / unpublished / archived / restored (list and form; replaces
  the green "?saved=" banner and the "Saved" text), company profile
  saved (info + review note when an approved seller's change sends them
  back to review), verification sent, RFQ cancelled (buyer) / declined
  (seller), admin approve/reject, maintenance start/schedule/end/cancel,
  and logout. The quote request dialog keeps its own "sent" screen.

### Store cover photo + new seller card (Sun 6 Dec, developer request)
- Developer request (from a reference screenshot): directory seller cards
  show a cover photo full width with the logo on a white tab at its bottom
  left, then name + verified mark and two lines about the seller. The
  cover is **asked at verification and required to submit** (it fills the
  space a logo alone cannot).
- API: upload purpose `seller_cover` (JPG/PNG/WebP, 5 MB; the enum value
  already existed from Day 3). `processCover` in `upload/photo.ts` refuses
  any shape but 3:2 (2% tolerance, judged after EXIF rotation) and anything
  under 900 × 600, then re-encodes to exactly 1200 × 800 WebP at
  `public/covers/<id>.webp`. `seller_profiles.cover_upload_id` (migration
  `0031`, additive). `PUT /v1/seller/cover {uploadId}` (own ready upload,
  attached once; allowed in every status like the logo; it does not start a
  review; cannot be removed, only replaced). `verification.coverMissing`;
  `canSubmit` and `submitForReview` (400 `cover_missing`) need it. Directory
  card: `coverPhotoUrl` is now the seller's cover (no longer the newest
  product photo) and `summary` (start of "about", 160 chars, cut at a word).
- Web: Verification page "Store cover photo" section (`seller/cover-photo.tsx`):
  the seller frames the photo inside a live copy of their card (drag,
  arrow keys, zoom slider / +-; zoom stops before the framed part drops
  under 900 px wide), the browser draws exactly that part at 1200 × 800 and
  uploads it. Photos too small are refused before upload. Card pieces
  `SellerCover` / `SellerCardFace` in `storefront/soft.tsx` (used by the
  directory and the preview). Sellers without a cover keep the pale tile
  with the logo in the middle. Admin review page shows the cover.
- Tests: processCover (shape, size, rotation, non-image), upload (buyer
  refused, wrong shape never published), seller setCover (no profile,
  someone else's upload, double submit, every status), submit without
  cover. Local e2e 26/26 against the real bucket (test accounts deleted;
  the API key cannot delete S3 objects, so ~10 small test files remain in
  the staging bucket under `public/covers/`, `files/seller_document/`,
  `pending/`).
- **Moved the same day (developer request):** the cover is on **Company
  profile**, inside the store preview card itself (no section of its own):
  the card's top is the cover with the logo on its white tab, then "Change
  logo" / "Add cover photo"; framing happens in that cover area
  (`StoreCoverEditor`, `#store-cover`). The cover saves on its own, not
  with "Save changes". Not on Verification, which is about documents. Verification still needs it:
  the status card text mentions it while it is missing (no link; developer
  request, 6 Dec 2026).
- **Icon-only badges (developer rule, 6 Dec 2026):** the Verification
  page's long pills (location "Oman", status, document and update
  states) and the cover's Required/Added are now icon marks
  (`StatusChip compact`, words on hover; `tip="right"` after a heading).
- Verified status card (developer request): the company logo instead of
  the green tick, the blue verified mark after "Verified seller", and the
  city and country as a plain text label (no location icon). Other
  statuses keep their status icon. No icon next to "Add cover photo" (the
  button says it; the line under it says it is needed for verification).
- Verification documents (developer request): no separate upload card.
  Upload / Replace on a row opens the upload area right under that row
  (document number, drop zone, Browse files, Cancel), one row at a time;
  verified sellers confirm the replacement first, as before. The right
  column keeps only "Why verify".
- Fix: without a cover the logo tile stretched the card tall (a percentage
  height in an aspect-ratio box); it is now sized by width.
- **Existing verified sellers have no cover**: their cards show the old
  logo tile until they add one on Company profile.
- Buyer landing: the "How Muhrak works" chip above "What's in it for you?"
  now reads "Why buy on Muhrak" (developer request).

### Admin login redesigned (Sun 6 Dec, developer request)
- `/admin/login` now uses the buyer/seller login layout (`AuthShell`,
  new `side="admin"`): site font, light canvas, form on the right; the left
  panel is the admin sidebar's near-black with a soft light in the Admin
  Console gradient, a faint grid and dome edge, the white logo with the
  "Admin Console" label (not a link to the public site). Phones: the form
  with an admin-gradient glow on top.
- Admin-purpose details: the panel lists how access is protected (password
  + authenticator code, separate admin session with blocked repeated tries,
  every action in the audit log; `highlights` prop on AuthShell); the
  authenticator code is six boxes over one invisible input (typing, pasting
  "123 456" and one-time-code autofill work; the code is cleared after each
  try as before); Caps Lock warning on the password; a note that there is
  no sign-up or reset here and lost access goes to the platform owner.
  No change to the API or the login rules.
- Same day, follow-up (developer request): the whole page in the admin
  black. The panel shows only the logo and "Admin Console", centred (no
  highlights list); the form has no description, no placeholder, no code
  hint and no staff-only note. Dark fields (email, password with show/hide,
  six dark code boxes), white "Log In" button. The `highlights` prop was
  removed from AuthShell; Caps Lock warning kept.

### Admin "Muhrak AI" page redesigned (Sun 6 Dec, developer request)
- In the console's own style, like Orders: the standard page header (no
  Muhrak AI logo, AI font, glow or turning AI mark), a status panel (icon
  mark, "AI is on/off", the switch button; the server-off warning), four
  number tiles (spent this month with a thin bar against the cap, photos
  in the last 24 hours, photos this month, limit per user), then Setup and
  Changes side by side (each change with an on/off icon mark, who, reason
  and time). The switch rules are unchanged (password + reason, audited).

### New icon pack for status icons, badges and alerts (Sun 6 Dec, developer request)
- Source: `refs/muhrak ai/icon packs.jpeg` ("Essential, Outline (Stroke)").
  It is only a picture, so the icons are redrawn as SVG in
  `src/components/icons/status-icons.tsx`: 24 grid, 1.5 stroke, round
  ends, circles r 8.75. Traced from the pack: clock, info, warning
  triangle, shield, file, archive, eye, pencil, minus circle, broadcast.
  The pack has no check, thumbs up, box, truck, wallet, receipt, inbox or
  user icons, so those are drawn on the same grid and shapes (about 36 in all).
- **Status icons and status badges:** `StatusIcon` / `StatusChip` /
  `Badge` take the new icons (type `IconComponent`). Every status map uses
  them: orders (waiting = clock, confirmed = thumbs up, completed = check
  circle, cancelled = ban, packed/delivered/refused = box, shipped = truck,
  to pay = wallet), requests, quotations, products, verification and
  documents, users, garage posts, AI on/off, toasts, maintenance. Role chips
  (buyer cart, seller store) stay lucide (they are not statuses).
- **Inline alerts:** new shared `InlineAlert` (`src/components/ui/alert.tsx`):
  a soft tinted box with a hairline edge like the badges, plus the tone's icon:
  success, error, warning, info, wait (clock), loading (turning). `size="sm"`
  is a one-line message; `action` is a button at the end; `dark` is for the
  admin login. It replaces the order page's `Notice` ("Order complete."),
  `FormError` / `FormNotice` and every hand-made alert box (admin pages,
  product form, chat safety warning, company profile notes, verify email,
  password reset). Fix: "This order was refunded." showed a turning loader
  (old `info` tone); "Checking your payment…" now uses `loading`.
- Typecheck and lint pass. Not yet checked on screen.
- Same day, follow-up (developer request): the status icon in lists is only
  the icon (22 px) in its tone's colour, with no round, tint or edge. On
  photos (Garage cards) the frosted glass ring stays so the icon can be seen.
- Same day, follow-up (developer request, from rubber-stamp pictures): a
  real rubber stamp, `Stamp` (`components/ui/stamp.tsx`), Muhrak's own drawing.
  It has heavy spaced capitals inside a thick ink border with a thin second
  line inside, no fill, a slight tilt, and worn ink (`stamp-worn` in
  globals.css: a streaky noise mask built in an SVG, no image file). Every
  status shown with words uses it (`StatusIcon withLabel`, `RfqChip`; the
  "sm" stamp is 196 x 26 px, all the same size). The finished order shows a
  large green "ORDER COMPLETED" stamp (buyer: with "Thank you for ordering
  on Muhrak."). Other messages (form errors, notices) stay plain
  `InlineAlert` tinted boxes, and `Badge` stays the pill (only the
  maintenance "Back by" uses it). Production build passes; not yet checked
  on screen.

### Sellers page: catalog placement + sample cards (Sun 6 Dec, developer request)
- Placement from `refs/muhrak ai/elements placement.jpeg` (placement only,
  our own design kept): the site nav, then only the title "Sellers" centred
  (no subtitle, no search box for now; `?q=` links still filter), the
  category chips with the sort on the right above a thin line, three cards
  a row with a small capitals label above each card ("New on Muhrak" for
  new sellers, empty otherwise so rows line up), the pages centred below.
  The NEW tag on the cover is gone from these cards (the label replaces it).
- No seller description on these cards (developer request): only the
  cover, logo, name with tick, and place and product count; the description
  stays on the seller's own page.
- Header now laid out like the Garage page (developer request): title
  "Sellers", a short line ("Every seller is checked by Muhrak before they
  can sell. Find one by name or brand."), and the search box (`SearchPill`)
  under it, on every screen size. The nav search was removed.
- **Nine sample cards, UI only** (`SAMPLE_SELLERS` in
  `sellers-directory.tsx`), shown on the first page of "All": "Sample
  Seller 1-9", no logo or cover, no blue tick, not links, labelled "Sample"
  above each card. **Remove them before this goes to main/production.**

### Oman only in the UI (Sun 6 Dec, developer decision)
- Muhrak works in Oman for now. All copy says Oman instead of the GCC or
  the Gulf: page titles and descriptions, buyer and seller landing (stat
  "COVERAGE: All of Oman", the "Across Oman" card, seller headline "sell
  across Oman", eyebrow), both FAQs ("Where does Muhrak work?"), terms,
  verification benefits, the email footer ("Spare parts across Oman"), and
  maintenance times ("Oman time"; same Asia/Muscat zone as before).
- Country selects (company profile, quote request, garage post) offer only
  Oman (`MARKET_COUNTRIES` in `src/lib/market.ts`), plus a country already
  saved on an older record so it still shows. New seller profiles start
  with Oman. The API and database still accept all six GCC countries
  (no schema change), so adding a country later is a change to that file
  and the copy. Sample seller cards moved to Omani cities.

### Product page photo no longer sticky (Sun 6 Dec, developer request)
- On product pages and Garage posts (shared `DetailPage`), the photo stays
  in its place and scrolls with the page instead of following the scroll.
- Same day, follow-up: the photo is smaller (at most 460 px; columns 460 + 500,
  centred together), its top is level with the text beside it, and the photo
  background is white by default (buyer and seller side, products and Garage posts).

### Logos fitted automatically (Mon 7 Dec, developer report)
A logo of any shape or size is fitted on the server (`processLogo`): the
plain border is trimmed, then the logo is centred on a 512 × 512 square
filled with its own background colour (top-left pixel; transparent stays
transparent), at most 440 px across; small logos are enlarged. A wide
logo no longer leaves grey bands in the square tiles. Logos uploaded
before this keep their old file until the seller uploads them again.
Tests in `photo.test.ts`.

### Product photos: plain background turned white (Mon 7 Dec, developer rule)
White is the platform's standard background for product photos. When a
seller uploads a product photo (`product_photo` only; buyer part photos and
chat photos are untouched), `processProductPhoto(…, { whiteBackground: true })`
looks at the edge pixels. If at least 85% of them share one plain colour
(within a tolerance of 48), the area of that colour joined to the edges is
filled with white and its border softened. Nothing changes when the
background is already white, busy (not one colour), or the same colour as
the part (more than 92% of the photo would be filled). Built with sharp's raw
pixels, no new dependency, no AI call. Photos uploaded before this keep
their background. Tests in `photo.test.ts`.
The seller Products list shows each thumbnail on a white tile with a thin
border (was grey), to match.

### Seller Centre: pages stacked like books (Mon 7 Dec, developer request, trial)
On laptops and desktops the other menu pages lie under the open page as up
to 4 rounded sheets (`components/layout/page-stack.tsx`), each a little
lower and narrower, fading into the dark frame. Picking a page in the
sidebar makes it come up from under the pile, tilted back, and settle on
top (0.68 s, Web Animations API, no new dependency); the pile dips a little
as it lands. The pile follows the menu order. Moving inside a page
(Products → New product) does not animate. Off below `lg` and with
reduced motion. Seller Centre only (parts sellers and manufacturers); the
Buyer Centre and admin console get it if the developer likes it.

### Order timeline says how an order completed (Mon 7 Dec, developer request)
New column `orders.completed_by` (migration 0033; `buyer`, `system` or
`admin`, checked), set where an order completes: the buyer confirming
receipt, the auto-complete sweep (3 days after delivery with no problem
reported), or Muhrak closing a problem report. Past orders are filled from
`order_events` in the migration. The timeline's last step reads "Received,
confirmed by you" (buyer) / "by the buyer" (seller), "Completed (no problem
reported)" or "Completed by Muhrak". The "Muhrak pays you…" line on the
seller side shows only for paid online orders (phase 2), never for cash, so
it stays.

### Stacked pages on every side; Buyer Centre at 85% again (Mon 7 Dec, developer request)
- The pile of pages and the rise from it (page-stack.tsx, `usePageStack`)
  now run in the Seller Centre, the Buyer Centre and the admin console
  (`features/admin/shell.tsx`, menu order from `nav.ts`).
- The Buyer Centre page content is zoomed to 85% on desktop like the Seller
  Centre (it felt zoomed in). Full-height screens (WorkspacePanel, the
  buyer dashboard, the product form) use
  `(100dvh - 24px - var(--pile)) / 0.85`: the sheet less its margins and
  the pile, in zoomed units. Checked on screen at 1440 × 900: buyer
  dashboard, Messenger and Orders fit with no extra scrollbar; admin Orders.

### Seller landing: the hero wordmarks are back (Mon 7 Dec, developer request)
The 10 seller wordmarks under the hero (each in its own font, Figma
positions) are restored as they were before 1e76a69: all 10 on desktop,
9 on tablets, 4 on phones.

### Styled scrollbars everywhere (Tue 8 Dec, developer request)
`globals.css` (base layer): thin, rounded soft-grey thumb on a clear track,
no arrow buttons, darker under the pointer. Chrome, Edge and Safari use the
`::-webkit-scrollbar` rules; Firefox gets `scrollbar-width: thin` and
`scrollbar-color` (inside `@supports (-moz-appearance: none)`, because the
standard properties make Chrome on Windows draw arrow buttons again). The
dark sidebars use `.scrollbar-on-dark` (light thumb). The old per-element
`[scrollbar-color]` / `[scrollbar-width]` classes on the sheets and the
product form were removed. Checked on screen in Chrome at 1440 × 900.

### Buyer Centre actions in buyer blue (Tue 8 Dec, developer request)
`[data-side="buyer"] { --side-accent: #2c6db3 }` in globals.css: every main
button in the Buyer Centre that uses `bg-side-accent` (Ask Muhrak AI,
confirm quotation, confirm order, received, settings, workspace buttons)
is now blue instead of navy, as the Seller Centre uses orange. #2c6db3
gives white text 5.3:1. "Open chat with <seller>" on a request is now a
solid blue button. "Send anyway" (contact-details warning) stays dark on
purpose: it should not look like the main action.

### Order alerts and browser pop-ups (Tue 8 Dec, developer request)
- **Order alerts** (`features/order/order-alerts.tsx`, mounted in the
  ChatProvider of both Centres): the newest 20 orders are read every 20 s,
  also with the tab in the background. A change made by the OTHER side
  rings the bell, refreshes the order queries, and shows a toast (tab in
  front) or a system pop-up (tab in the background). Seller: new order,
  paid, cancelled (buyer / Muhrak / not confirmed in time), received,
  completed, problem reported or closed. Buyer: confirmed, packed, shipped,
  delivered, refused, declined or cancelled, completed automatically or by
  Muhrak, problem closed. Own actions never alert; the first read after the
  tab opens only notes the state. Orders past the newest 20 are not watched.
- **Pop-ups** (`features/chat/popup.ts`): the Notification API, no service
  worker or push service. Shown only when the Muhrak tab is not in front,
  and only while the account menu's switch (now "Notifications": bell and
  pop-ups) is on. Turning the switch on asks "Allow notifications?"; the
  hint under it says "Click to allow pop-ups" (not asked yet) or that they
  are blocked in the browser's site settings. New chat messages get a
  pop-up too (sender's name and the first 140 characters). Clicking a
  pop-up opens the chat or the order. With every Muhrak tab closed there
  are no alerts; Chrome on Android shows no pop-ups (needs a service
  worker), the bell still rings there.
- The corner prompt when sound is still blocked says "Order update" or
  "New message" to match.
- Checked in headless Chrome with fake order lists (CDP Fetch): the toast
  for a new order (tab in front) and the pop-up for a buyer cancelling
  (tab in the background).

### Emails in the Muhrak look, per side (Tue 8 Dec, developer request)
All emails still come from our code (`worker/email/templates.ts`); Resend
dashboard templates are not used (the developer's "Email Verification"
template there was only the design reference and can be deleted). The
shared `layout()` now draws the developer's design: a 4 px colour line
across the top of the card, the MUHRAK wordmark with a short underline,
the Centre's name on the right, and the main button in the side's colour.
Buyer emails: buyer blue (#2c6db3); seller emails: orange (#ff5a1f);
admin/operations emails and account emails with no side: neutral (blue
into orange line, near-black button). The side comes from the template
(quote-new, garage-* → buyer; rfq-new, seller-* → seller), `order-update`'s
`side`, or a new optional `side` on the six account emails (verification
code, password reset/changed, account exists/suspended/reinstated), passed
from the user's role. Gradients have a plain colour first for Outlook.
Tests in `templates.test.ts`.

### Sidebar count badges: messages and orders (Tue 8 Dec, developer request)
Both Centres. A count in a circle in the side's colour (seller orange,
buyer blue; "99+" past 99; nothing at 0), shared `CountBadge` in
portal-sidebar.tsx (RFQ Inbox's badge uses it too).
- **Messages / Messenger:** unread chat messages, live (no polling): Stream
  sends `total_unread_count` over the chat connection with each new message
  and each read (opening a chat marks it read). `useUnreadMessages` in
  chat-provider.tsx. On the buyer's "Messages" group the count shows when
  the group is closed.
- **Orders:** orders waiting for this person: seller, new orders to confirm
  (placed or paid); buyer, delivered orders to confirm receipt (no problem
  reported). From the same 20 s order read as the alerts (`useOrderWatch`,
  one request per tab), so the badge and the alerts agree.
- Checked in headless Chrome with a fake order list: Orders shows 1 for a
  new order. The messages badge was not checked on screen (needs two
  accounts chatting).

### Seller dashboard: welcome card split in two (Tue 8 Dec, developer request)
The long black welcome card is now two cards side by side (stacked on
phones), like the Buyer Centre: **left (white)** the company logo (or
initials), "Welcome, <name>", email, and one line with the account kind,
city and country, and verification (icon + word, no pill); **right
(black) "Quick actions"**: View my store and Add product (verified only),
then quick links with the same live counts as the sidebar: RFQ Inbox,
Orders, Messages, Products (manufacturers: Messages, Products, Company
profile). On phones the two buttons share a row. Checked at 1440 × 900 and
390 × 844.

### Sign-up and login: the left panel stays still (Tue 8 Dec, developer report)
On desktop the page scrolled as a whole when the form was taller than the
screen, so the left panel slid up. Now the auth layout (`auth-shell.tsx`,
buyer, seller and admin) is locked to the screen height: only the form
column scrolls, the panel never moves. The panel's spacing scales with the
height (top 3 parts, bottom 1 part), and below 760 px tall the title and
steps get smaller so they always fit. Phones unchanged. Checked at
1920 × 900, 1440 × 820 and 1366 × 650 (scrolled to the bottom).

### Sign-up and login on phones: bigger logo (Tue 8 Dec, developer request)
The Muhrak logo above the form on phones is a little bigger (156 to 180 px
wide); the desktop panel logo is unchanged. Checked at 390 × 844.

### Sign-up: confirm password (Tue 8 Dec, developer request)
Every sign-up form (buyer Individual and Company, seller Parts seller and
Manufacturer) has a "Confirm password" field under Password. Checked in the
browser only: a mismatch shows "Passwords do not match" on that field and
nothing is sent; the API still receives the password once (no API or
schema change). Checked at 1440 × 900 and 390 × 844.

### Buyer sign-up: one form, no Individual / Company switch (Tue 8 Dec, developer decision)
Buyers are all treated the same: the Individual / Company tabs are gone and
every buyer signs up with first name, last name, email, password and
confirm password (plus Continue with Google). The old
`/buyer/signup/company` link redirects (308) to `/buyer/signup`. The
company form in `signup-form.tsx` is now seller-only. No API change (a
buyer never had a company field there).

### Store pages: five tabs, about text moved to About (Tue 8 Dec, developer request, UI only)
The public store page (`/sellers/[id]`, `features/storefront/seller-profile.tsx`),
the same for parts sellers and manufacturers: tabs **Product list** (was
Products, with the count), **About**, **Data Room**, **Model list**,
**Distributor list**. The company's introduction is no longer in the top
card; it shows only on About. Data Room, Model list and Distributor list
are UI only: each shows "Nothing here yet" with what will appear there (no
sample data); no API or database yet, the developer will say what comes
next. Later the same day the About tab was renamed **Overview** (developer
request; its card heading still reads "About <company>"). URLs: `?tab=overview` (About, kept for old links), `data-room`,
`models`, `distributors`. On phones the tab row scrolls sideways. Checked
at 1440 × 900 and 390 × 844 with a faked store response (no local sellers).

### Company location; store Overview first (Tue 8 Dec, developer request)
- **Company location (optional):** new `seller_profiles.address` (migration
  0034, one nullable column, no data touched). Plain single-line text, up
  to 300 characters, empty means none; not reviewed by Muhrak (like About).
  It is public on the store page (`PublicSeller.address`); still never
  email, phone, website, CR or VAT. Tests: schema rules, a verified
  seller's new address saves at once with no review request, the public
  field list (API 721).
- **Company profile page:** the store card on the left no longer shows the
  about text; it has the **Location** field there instead (About stays in
  the details form on the right).
- **Store page tabs in the new order:** Overview, Product list, Data Room,
  Distributor list, Model list. A store opens on **Overview** (no `?tab`);
  Product list is `?tab=products`. Overview: a "Company overview" card
  (about, brands, what they sell), the **Location** card under it (address
  with city and country, Copy address, Open in Google Maps; without an
  address, the city and "No street address added yet"), the facts on the
  right. **No embedded map on purpose:** a Google map frame would load
  Google (and its cookies) on every visit and needs a looser CSP; the
  Google Maps link only leaves the site when the buyer clicks.
- Checked: a local seller typed an address and saved (DB and public API
  return it; the test account was deleted afterwards); the store Overview
  at 1440 and 390 wide.

### Company map from a Google Maps link (Tue 8 Dec, developer decisions)
Developer choices: **a map without cookies**, and **both fields** (written
address + Google Maps link).
- **Company profile:** under Location, an optional **Google Maps link**
  field ("Open your company in Google Maps, tap Share, copy the link").
  Its hint says when the pin was found, or that it is still being read.
- **API:** `seller_profiles.map_url`, `map_lat`, `map_lng` (migration 0035,
  new nullable columns, check: a pin has both halves and a link). Only
  https Google Maps links are accepted (`isGoogleMapsUrl`: maps.app.goo.gl,
  goo.gl/maps, google.<country>/maps, maps.google.*; no look-alikes,
  credentials or ports). A full link's pin is read at once
  (`modules/seller/map-link.ts`: the place pin `!3d!4d` first, then typed
  coordinates, `q=`, the view centre). A **short share link** is read by a
  background job (queue `seller-map`, added in the save's transaction):
  `providers/map-link-resolver.ts` follows redirects by hand, at most 4,
  each checked to stay on Google Maps (so a link cannot make the API call
  another server), 5 s timeout, no page body read; the pin is stored only
  if the seller still has that same link. A link without a pin: no map.
  Changing the link is not reviewed by Muhrak. Tests: 14 new (API 735).
- **Store Overview, Location card:** a map of the pin (`static-map.tsx`):
  OpenStreetMap tile images placed around the pin, + and - zoom, the
  OpenStreetMap credit; no frame, no map script, no package, **no
  cookies** (CSP `img-src` now allows `https://tile.openstreetmap.org`).
  Then the address, Copy address and Open in Google Maps (the seller's own
  link). The privacy page says map images come from OpenStreetMap.
- Checked on screen with a faked store (desktop and phone). **Not yet
  checked:** a real maps.app.goo.gl link end to end (needs the live
  site); OpenStreetMap's tile policy suits light use, so a busy launch may
  need a tile provider later.

### Page titles that stand out (Tue 8 Dec, developer request)
New `components/layout/page-title.tsx` (`PageTitle`): the page's sidebar
icon on a tile in the side colour (seller orange, buyer blue), the menu
section as a small coloured label ("COMPANY", "WORKSPACE", "FINANCE",
"ACCOUNT"), a bolder title and the short description. Used on every Centre
page except Dashboard, RFQ Inbox, Orders and Messages (as asked): Company
profile, Verification, Products, Add/Edit product (status chip beside the
title), Settings (both sides), and the "Coming soon" pages (Payouts,
buyer Payments; icon and group from the menu via `sectionInfo`). Checked
at 1440 × 900 and 390 × 844 with a local seller (deleted afterwards).

### Unsaved changes ask before leaving; written address field removed (Tue 8 Dec, developer request)
- **Leave guard** (`components/layout/leave-guard.tsx`, both Centres): a
  form with unsaved changes registers with `useLeaveGuard(dirty, save)`;
  one `LeaveGuardHost` in the Centre frame catches link clicks (sidebar,
  breadcrumbs, Cancel, account menu, any in-page link; window capture, so
  before Next.js follows them) and shows **"Save your changes?"** with Keep
  editing, Discard, Save. Save runs the page's own save (with its checks
  and error messages; if it fails the seller stays) and then goes where
  they clicked. Closing or reloading the tab gets the browser's own "Leave
  site?" question. New tab clicks (Ctrl/Cmd) are not stopped. **Not
  caught:** the browser Back button (Next.js cannot hold it).
- Used on: Company profile (fields, brands, logo, cover; a verified
  seller's company-details change still asks for its review confirmation),
  Add/Edit product (fields, part numbers, machines, photos, an upload in
  progress; Save on a new product saves a draft), Settings on both sides
  (name: Save; a half-typed password change: Discard or Keep editing only).
- **Company profile:** the written "Location" address box is gone (the
  Google Maps link is the location); saves now send no address. The
  `address` column and API field stay (no data removed).
- Checked in the browser with a local seller: untouched page leaves
  freely; Discard leaves without saving; Save saved (database) and went to
  the clicked page; Keep editing stays with the typed value; the product
  form asks too. Test account deleted.

### Seller Documents: the store's Data Room (Tue 8 Dec, developer spec)

Public PDFs per seller (catalogues, manuals, certificates, warranty terms),
linked to any of the seller's products. Developer choices: tables named
`store_documents` / `store_document_products` (the verification table is
already `seller_documents`), shown in the existing **Data Room** tab, files
private behind 5-minute links. No S3 delete permission was added, so a
deleted document's file stays in the private bucket, unreachable.

- **API**: new `document` module. Migration 0036 (two tables, two enums,
  upload purpose `store_document`). Seller routes under
  `/v1/seller/store-documents` (list, create, edit, delete, open, link and
  unlink one product); public routes under `/v1/sellers/:id/…` (store list,
  product list, download redirect), live stores and published products only.
  PDF only (type checked from the bytes), 10 MB, 50 per seller (advisory
  lock), title 120 characters, file name cleaned. Catalog exports
  `getOwnedProductNames` and `isPublishedProductOf`; upload exports
  `getStoreDocumentLink` (store documents only, inline). S3 Content-Disposition
  now has a safe ASCII name plus the exact UTF-8 name.
- **Tests** (760 API): bad input (missing or long title, wrong type), the
  51st document, non-PDF type, over 10 MB, PNG bytes named .pdf, ownership
  (seller B cannot edit, delete, link, unlink or open A's document; A cannot
  link B's product), verification files never served or listed, nothing for
  a store that is not live or a draft product.
- **Seller Centre**: Company → Documents (`/seller/documents`, between
  Company Profile and Verification, both seller kinds): table (title, type,
  language, products, size, date, Edit, Delete with confirmation), Add/Edit
  dialog (file, title, type, language, searchable product multi-select),
  empty state. Edit product: a "Documents · Optional" card under "Details
  buyers search by" with unlink (✕), Attach existing (picker) and Upload new
  (same dialog, this product ticked); new products say "save first".
- **Buyer side**: store page Data Room tab lists the documents with a type
  filter (when there is more than one type) and Download (new tab); the tab
  is hidden when a store has none. Product page: a Documents section, hidden
  when nothing is linked.
- Checked in the browser end to end with two temporary local sellers
  (deleted after): fake PDF refused, add, link, unlink, attach, delete,
  Data Room, product page, download 302 → S3 200 inline, another store's
  path 404, deleted document 404. One test PDF is left in the staging
  bucket's private `files/store_document/` folder (no delete permission).

### Product fields: a fuller product format (Tue 8 Dec, developer spec)

The seller product form and the buyer pages carry the fields of a real
parts listing. Developer direction: existing products are dummy data, so
"do what is best for the platform". My choices from that: no cart (orders
still come only from an accepted quotation, so a price-on-request product
cannot be ordered at a price nobody set; the quotation sets it); MOQ is
enforced on quote requests; all 8 units kept, "units per pack" only for set,
kit, box and carton; the "Manufacturer" label stays for manufacturer
accounts only; old rows get simple defaults, no review flags.

- **Form sections** (Add and Edit): Basics (name, brand with suggestions
  from the seller's own and live brands, category, part type required:
  Genuine (OEM) / Aftermarket / Other, condition, description),
  Identification (part number, other part numbers, SKU: private, never
  public), Fitment (make, model, year or range "2018-2022"), Price and
  selling terms (price on request, price OMR 3 decimals, unit of sale,
  units per pack, minimum order, stock, availability: In stock / Ships in
  1–90 days / On request), Warranty and origin (none / 3 / 6 / 12 / 24
  months, ISO country), Shipping (weight kg, L × W × H cm; stored as whole
  grams and millimetres), Photos, Documents.
- **API**: migration 0037 (part type `other`, NOT NULL with `other` for old
  rows; new columns `sku`, `units_per_pack`, `min_order_quantity`,
  `warranty_months`, `origin_country`, `weight_grams`, `length_mm`,
  `width_mm`, `height_mm`; fitment `year_from` / `year_to`; checks on every
  range; lead times over 90 cut to 90; a model that was only a year moved
  to the year columns). `GET /v1/seller/products/brands?q=`. Buyer filters
  on the store list and part search: part type, condition, brand (starts
  with), machine make, availability. Search results carry the minimum order.
  A quote request below the minimum order is refused (400).
- **Buyer side**: part type badge on cards and AI results; price with unit
  ("5.250 OMR / box of 12", or "Request a quote"); product page header
  (category, badge, brand · condition, price, availability, "Minimum order"
  when above 1); a Specifications table (empty rows left out, never "-",
  Copy on the part number, never the SKU or an ID); the quote form starts
  at the minimum order. Filter bar on the store's product list and on
  Muhrak AI results (kept in the URL; one scrolling row on phones).
- **Fix found while testing**: opening Edit product directly showed the
  first category in the dropdown until a change (the list arrived after
  the form); the select now remounts when the list arrives.
- **Tests** (772 API): SKU never in any public response or schema,
  part-number search with and without dashes, spaces and dots, empty spec
  rows hidden, MOQ refused, years and pack size rules, filters normalised.
- Checked end to end with temporary local accounts (deleted after): create
  with every field, bad inputs refused (pack size on a piece, 91 days,
  unknown country, reversed years, no part type), SKU absent from public
  detail, list and search, search by 15FB02 / 15-FB-02 / "15 fb 02" /
  15.FB.02, each filter, MOQ 400, Edit form loads and saves every field,
  product page, store and AI results on desktop and phone.

### Store Distributor list and Model list (Tue 8 Dec, developer request)

The two store tabs that were empty states now show real data. A tab with
nothing to show is hidden (like the Data Room), and an old link to it opens
the Overview.

- **Distributor list**: the seller adds distributors on Company Profile,
  under "Brands you carry" (saved with the profile, like the brands):
  company name and country (any country) required; city, phone, email and
  website optional. Up to 30, no duplicates (name + country). Stored as
  `seller_profiles.distributors` (jsonb, migration 0038, additive),
  validated by `distributorListSchema` on every write and read back
  through it. Changes go live at once (no admin review; the seller stays
  verified). Store page: cards by country, with tel / mailto links and the
  website opened with `rel="noopener noreferrer nofollow ugc"` (https only).
- **Model list**: `GET /v1/sellers/:id/models?q=&page=` (verified stores
  only, 300 a page): each live product by its code (main part number, or
  its name when it has none), grouped by category, each code opening its
  product. Search finds a code with or without dashes, or a word of the
  name. Drafts and archived products are left out.
- **Fix found while testing**: the new search line had lost its LIKE
  escaping, so "%" listed everything. All four LIKE escapes in the catalog
  repository now use one helper, `shared/like.ts` `escapeLike`, with a test.
- **Tests** (786 API): distributor input (blank contacts to null, phone,
  email and website cleaned, non-GCC country allowed, bad email / phone /
  country / `javascript:` website / too long / control characters / 31
  entries / duplicates refused), a verified seller's list saved with no
  review, public store shows it, Model list 404 for a store that is not
  public, code falls back to the name, search normalised, `escapeLike`.
- Checked end to end with a temporary local manufacturer (deleted after):
  API refusals, add with a bad email (error under the field), add by Enter
  without saving the whole profile, Save, store tabs, Model list search,
  desktop and phone.

**Tidy filter rows (8 Dec 2026, developer request).** Chip rows that scroll
sideways (store section tabs, store categories, Sellers/Manufacturers
categories, Data Room types, the product filter row) use `ChipRow` in
`features/storefront/soft.tsx`: no visible scrollbar, the overflowing edge
fades out, and a small round arrow scrolls the row on pointer screens (swipe
on touch). Category and filter chips use the smaller `Chip size="sm"`. The
product filter bar (store and Muhrak AI) is now pill dropdowns with their own
chevron ("Part type", "Condition", "Availability"; dark when set) and text
pills with a search mark; "Clear all" when any filter is set.
**Replaced 10 Dec 2026 (developer: five pills in a row were confusing):**
one **Filters** button (sliders icon, count of filters in use) opens a
small panel: Part type, Condition and Availability as option chips (click
the chosen one again for "any"), Brand and Machine make as text boxes;
"Clear all" and "Show results" apply together (a draft until then; Escape
or a click outside closes it unchanged). The filters in use show under the
row as chips with an x, plus "Clear all" when there are two or more. On a
store's Product list the category chips and the Filters button share one
row (button at the end). Same URL keys as before. Checked on desktop and
phone.

**Add / Edit product on phones (11 Dec 2026, developer request).** Below 768 px
the actions sit in a bar fixed to the bottom of the screen (safe-area aware,
frosted): "Save draft" and a wide "Publish product" (Edit: one wide "Save
changes" or "Restore as draft"). Tablet and desktop keep the actions next
to the title. "Cancel" is removed on every screen size (developer decision,
11 Dec 2026): "Products" in the breadcrumb goes back, and leaving with
unsaved changes already asks to save or discard (useLeaveGuard; the
browser Back button is not caught). Checked at 390 px and 1440 px with a
temporary local seller (deleted afterwards).

**Manufacturer contact buttons (11 Dec 2026, developer request).** On a
manufacturer's store page, under the name: **Website**, **Phone** (+968 xxxx
xxxx, a `tel:` link) and **Chat**, outlined in the buyer blue
(`features/storefront/contact-buttons.tsx`). One the company has not added
shows greyed and dashed, not clickable, with the reason on hover ("No website
added"); same row shape always. API: `PublicSeller.website`, `.phone` and
`.canChat`, published for manufacturers only; a parts seller's stay null
(their contact stays private; quote requests are the way in). Chat is on for
every manufacturer with a Muhrak account and at least one live product; it
opens the Product list with a hint ("open a product and press Send inquiry"),
because a chat still starts from a product's inquiry. Company Profile: a
manufacturer's Phone and Website fields say "Shown to buyers on your store
page." 3 storefront tests (manufacturer shows, parts seller private, no
website). **Open:** a direct company chat with no product needs a new API;
admin-managed manufacturers (legacy import) will have `canChat: false`.

**Store page contact row for every store (11 Dec 2026, developer request).**
The identity card no longer has the three key-fact boxes (Live products,
Verified since, On Muhrak since; the Overview tab already lists them). In
their place the contact row, in the buyer blue: manufacturer = Website,
Phone, Chat; parts seller = Website, Chat and a filled "How to order"
(dialog: find the part and Request quote, get a quotation, Place order,
pay in cash on delivery; "See products"). A parts seller's website is now
public (API `getSeller`); its phone stays private. `canChat` is true for
every store (each has an account); Chat opens the Product list with a hint
("press Request quote" for parts sellers). Website without one is greyed.
Checked at 1440 px and 390 px.
Manufacturers got "How to order" too (developer request, same day), as a
4th button: two ways, "Contact <name> directly" (bulk orders, prices; lists
only the ways they added; "Send an inquiry" opens the Product list with the
chat hint) or "Buy through Muhrak" from sellers who stock the brand ("Find
sellers" = /sellers?q=<name>, which matches product brands; cash on
delivery). The manufacturer's "For bulk orders…" line under the name moved
into this dialog.

**UI fixes (12 Dec 2026, developer requests).**
- Buyer landing hero: the blue "AI-powered spare parts marketplace" line is
  in the page font (upright, medium) instead of bold italic Albert Sans.
- "Why buy / Why sell on Muhrak" labels: a shopping bag icon for buyers, a
  store icon for sellers (the buyer one had a link icon). The Benefits
  heading is per side: buyers "The right part, faster.", sellers "Sell
  more, chase less." (was "What's in it for you?" on both).
- Login, sign-up and reset pages: the Muhrak logo goes to the home of that
  side (`/sell` for sellers, `/` for buyers).
- Buyer sign-up panel: two steps (Sign up, Find your first part); adding
  vehicles is not on the platform.
- **No rows of filter chips anywhere; only the Filters button.** Store
  product list: categories are the first section of the Filters panel.
  Sellers / Manufacturers directory: a Filters button with Category. Data
  Room: a Filters button with Document type. The choice in use shows as a
  chip with an x (`ChoiceFilter`, `ProductFilterBar` in
  `features/storefront/product-filters.tsx`).
- ~~Garage post card in the product card's design~~ replaced the same day by
  the Garage feed below.

**Garage as a feed of posts (12 Dec 2026, developer request: "feel of a
post, icons not labels, how many sellers viewed it, how many replied").**
- *Board (buyer `/garage`, seller `/sell/garage`):* one column of posts
  (divider lines, no cards) plus a right rail on desktop ("About the
  Garage", icon legend, Post a part button; on phones the button stays in
  the hero). Each post: avatar initial, buyer name · city, country · time
  (and a status icon on my posts), title, fitment · part number, icon facts
  (quantity, condition, needed by), the photo, then pills: eye = sellers
  who viewed, speech bubble = sellers who replied, photos count, Share
  (system share sheet or copy link). Words only on hover and for screen
  readers. Shared pieces in `features/garage/parts.tsx` (`PostCardView`,
  `PostFacts`, `PostStats`), rail `GarageRail` in `garage-board.tsx`.
- *Post page:* "Posted by X · city · time", the same icon facts and pills
  under the heading.
- *Counts (API):* new table `garage_post_seller_activity` (one row per post
  and seller: `viewed_at`, `replied_at`), owned by the garage module;
  migration 0043 (additive; backfills replies from existing garage RFQs).
  A seller opening an open post records a view: `POST
  /v1/seller/garage/:id/view` (seller role only, 204, 300 per 15 min per
  user, 404 for closed / expired / removed / suspended-buyer posts; the web
  app sends it once per post per session). The seller's first garage
  message records the reply inside the same transaction
  (`recordGarageReply`, called by `rfq.sendGarageIntro`). Cards return
  `sellerViewCount` and `replyCount` (distinct sellers; no names, so a buyer
  never learns who looked). Buyer views are not counted.
- *Caption (same day):* an optional line of the buyer's own ("e.g. Does
  anyone have this?", up to 200 characters, one line, no contact details),
  first field of the post form. On the board it sits above the photo and
  the part (name, fits, part number, icon facts) moves under the photo. The
  post page shows it under the heading; the admin post page shows it too.
  `garage_posts.caption`, nullable (migration 0044, additive); older posts
  have none. The API accepts a post without it.
- **Staging:** migrations 0043 and 0044 must run on Railway with this deploy.

**Quote request and Garage post: field rules (12 Dec 2026, developer
request: "Deliver to" took numbers; close every loophole of this kind).**
Shared in `schemas/text-rules.ts`, used by the API schemas
(`rfqCreateSchema`, `garagePostCreateSchema`) and by both forms, so the
form and the server say the same thing.
- *Deliver to (city):* letters only (any script, Arabic too), spaces and
  . ' ’ -, starting with a letter, at least 3 letters (the shortest
  wilayats: Sur, Adam, Liwa), no digits, not one letter repeated. The field
  suggests every Oman wilayat (`OmanCityList`, a browser list; other towns
  can still be typed).
- *Part name:* at least 2 letters (not only numbers or symbols). *Machine
  (fits):* at least 2 letters when given. *Part number:* Latin letters,
  digits and space . / - _ # ( ), starting with a letter or digit.
  *Garage caption:* at least 2 letters when given.
- *No contact details* (phone numbers, emails, links) in the quote
  request's part name, machine and note, as the Garage post already had.
- *Quantity:* the field no longer takes e, +, -, a decimal point or
  scroll-wheel changes (whole numbers were already checked; the seller's
  minimum order is checked on the server).
- *Send a quotation (seller), same day:* part number (same characters as
  above), item description needs at least 2 letters, and no phone numbers,
  emails or links in the description, item lines, terms or notes (the PDF
  and card show Muhrak's contact details only). Rate and shipping fields
  take only digits and one decimal point (12 characters); quantity and
  days fields only whole numbers; scrolling never changes them. The
  "Delivery (days)" hint says "After the order is confirmed" (was "After
  payment"; cash on delivery). Key guards in
  `components/forms/number-keys.ts`, shared with the quote request and
  Garage forms. Amounts, VAT and totals were already computed and capped
  on the server.
- Requests sent before these rules keep what was typed (e.g. "Deliver to
  33"); only new ones are checked.

**Admin-managed manufacturers and the muhrak.com import (11 Dec 2026,
developer request).** The ~630 brands of the old muhrak.com site come in as
manufacturers that Muhrak manages; first batch = 10 brands for the developer
to check before the rest.
- *Data model:* a managed manufacturer is a normal seller account
  (`seller_kind` manufacturer) with `users.managed_at` set (migration 0042,
  additive): placeholder email `managed-<uuid>@managed.muhrak.invalid`, no
  usable password. Login, verification, password reset and admin Users /
  Sellers lists and actions refuse or skip it. Its profile is `approved`,
  reviewed by the admin who added it. Hiding it uses `suspended_at`.
  `manufacturer_imports` maps each legacy key (`muhrak.com:brand:<id>`,
  `muhrak.com:product:<id>`) to what it created, so an import can be run
  again safely (advisory lock per key; already imported = skipped).
- *API:* new module `manufacturers`, `/v1/admin/manufacturers` (admin only,
  audited): list, add, edit, hide/show, logo and product photos (raw image
  bytes, checked and re-encoded like any upload), products (through the
  catalog, published when they have a photo) and their status. Managed
  manufacturers get no inquiries (RFQ 403) and no chat.
- *Admin console:* "Manufacturers" in the sidebar: list with search, Add,
  a page per manufacturer (details, logo, visibility, products), and
  Import (pick a batch folder with `manifest.json` + images; runs step by
  step with a log, can be stopped and run again).
- *Buyer side:* missing data shows "Location not available" / "Not
  available"; "Listed by Muhrak" instead of the verified tick; product page
  has "Contact the manufacturer" (store page: website, How to order)
  instead of Send inquiry.
- *Batch 01* (outside the repo: `Muhrak root/import-batches/batch-01`): HPS
  International, SIMEX, AUSTEM, Graco, Habaek, Liming, UNICO GLOBAL,
  NARADRIVE, PowerHandling, Samjin Special Steel: 178 products, all with
  photos, prices "on request". Left out: 4 CCTV cameras/NVR under
  NARADRIVE (not parts), 4 exact duplicates. NARADRIVE's old "website" was a
  parts-shop listing (faparts.net), so it shows Not available. Text cleaned
  from the old HTML (spec table → "Key: value" lines; junk values such as
  "not detailed" dropped); photos under 240 px placed on a white canvas.
  Tested locally end to end (178/178, second run skipped all).
- Same day: batch-01 was imported on staging, then removed again at the
  developer's request (10 manufacturers, 178 products, 310 upload rows;
  audit log rows kept; no RFQs, quotations or orders pointed at them). The
  app's AWS key cannot delete files, so 610 image files stay in the bucket;
  their keys are in `Muhrak root/import-batches/staging-orphan-files-batch-01.txt`.
- Import page guard (developer report: switching pages or tabs lost the
  import): while it runs, links to other pages ask "Stay" or "Cancel import";
  closing or reloading gets the browser's "Leave site?"; a Web Lock keeps
  Chrome from freezing or discarding the tab; if a run is cut off anyway,
  the page says so on the next visit (start the same folder again to go on).
- Missing data (website, phone, country, city) filled from the web in
  rounds of 100, all done 11 Dec. Result: `Muhrak root/manufacturers-enriched.csv`
  (586 to import: website 85%, country 81%, phone 49%, city 34%; duplicates
  and non-manufacturers marked). Details, rules and files:
  **`docs/MANUFACTURER-MIGRATION.md`** (the migration's own status file).
- **Next:** developer re-runs batch-01 on staging and checks it; then the
  remaining brands in batches built from the enriched file (see
  `docs/MANUFACTURER-MIGRATION.md`, Next steps).

**Buyer landing hero text (10 Dec 2026, developer request).** Only the
words and the button changed; the soft blue glow stays. An italic Albert
Sans line in the buyer blues ("AI-powered spare parts marketplace"),
headline "Find any spare part / from sellers on **Muhrak**" (84 px desktop,
ink, "Muhrak" bold), one line "Snap a photo and Muhrak AI identifies the
part. Get quotes from verified sellers across Oman.", and a
"Find a part" button instead of the glowing
outline button (`GlowButton` removed); later the same day a black pill
like the other primary buttons (48 px high, 15 px, no arrow), then (developer:
"black is not matching") the buyer blues, sky blue to periwinkle, white text.
**All filled buttons on the buyer landing are buyer blue** (`landing/buttons.ts`
`buyerFill`): hero "Find a part", the "Compare" card button and "Sign in" /
"Log out" in the buyer phone menu. The "Are you a seller?" card's "Start
selling" is the seller orange (`Cta buttonTone="orange"`, `orangePill`), as
the card points to the seller side; on the seller landing the "Looking for a
part?" card's "Find a part" is the buyer blue (`buttonTone="blue"`). The landing nav logo is 122 px on phones
on both sides (was 100). Outline buttons and the seller pages stay as they
were. **Headline fonts as the "Are you a seller?" card** (same day): regular
weight, -0.02em, first line ink, second line grey ("from sellers on
Muhrak.", no bold), grey text under it. Was "Any part. Found." Checked at
1920, 1440, 1366 and 390. (A new seller hero the same day was reverted
at the developer's request; `/sell` is unchanged.)

**Buyer Account page (10 Dec 2026, developer request).** The buyer's
profile menu has **Account** above Settings (buyer side only), opening
`/buyer/account` (`features/account/account-page.tsx`): Profile (name; email
read-only), Password (change, plus "Forgot your password? Email me a reset
link", which sends the normal reset email to the account's own address; useful
after Continue with Google), and a saved **Delivery address** (recipient,
phone, address, city, GCC country, notes; save or remove). The buyer's
Settings now shows a link to Account and Signed-in devices; the seller's
Settings is unchanged. API: `GET/PUT/DELETE /v1/auth/account/address`
(buyers only, own row, trusted origin on writes, rate-limited), table
`buyer_addresses` (one row per buyer, migration 0039), schema
`schemas/account.ts`. The order confirm form fills from the saved address
first (street and notes only when it is in the quotation's city and
country), else from the last order as before. Orders keep their own copy,
so changing or removing the saved address never changes a placed order.
Tests: `auth/saved-address.test.ts` (wrong side, admin, validation).

**Delivery addresses, Oman lock, notifications, favicon (10 Dec 2026, developer requests).**
- **Up to 3 delivery addresses per buyer** (Account page), Oman format:
  governorate (the 11) then wilayat (list per governorate, checked on the
  server), area or village, way (optional), house or building, landmark
  (optional), an optional name ("Home"), recipient and a +968 mobile (8
  digits starting with 7 or 9, stored `+968XXXXXXXX`). One is the default
  (the first one added; removing the default promotes the next). Table
  `buyer_delivery_addresses` (migration 0040; unique index = one default;
  the limit of 3 is checked under a lock on the user row, so parallel adds
  cannot exceed it). API `GET/POST /v1/auth/account/addresses`,
  `PUT/DELETE /v1/auth/account/addresses/:id`, `POST …/:id/default`
  (buyers only, own rows, trusted origin on writes, rate-limited). Schemas
  `schemas/account.ts`, `schemas/oman.ts`. The single-address table
  `buyer_addresses` (migration 0039, same morning) is LEGACY: unused, kept
  so no data is lost; drop it in a later cleanup.
- **Checkout picks a saved address.** The order confirm page shows the
  buyer's addresses as cards (default selected) and "Add new address" (up
  to 3). `POST /v1/buyer/orders` now takes `addressId` instead of address
  text; the server copies that buyer's own address into the order (another
  buyer's id: 400). The order keeps its own copy. `GET
  /v1/buyer/orders/last-delivery` is no longer used by the web app.
- **Mobile verification by SMS (Twilio Verify, SMS only; developer
  request, 10 Dec 2026).** A buyer can save a delivery address only after
  verifying its mobile number with a 6-digit SMS code, and an order cannot
  use an address whose mobile is not verified (both refused by the API:
  400 `phone_not_verified`). Flow: in the address form, "Verify and save"
  (or "Verify this number") opens the code screens; once the code is right
  the address saves. The checkout picker marks unverified addresses and
  offers "Verify" for the chosen one. API `POST
  /v1/auth/account/phone/send-code` and `…/check-code` (buyers only,
  trusted origin, rate-limited per IP and per user). Twilio holds and
  checks the code (we store none); `providers/twilio-verify.ts` is plain
  fetch with an API key. Limits, counted in `phone_verification_sends`
  under the user-row lock: one code per number per 60 s, 5 per number and
  10 per buyer per 24 h, and `SMS_MONTHLY_CAP` (default 500) sends a month
  for everyone, after which sending pauses (503). A verified number is
  stored per buyer (`buyer_verified_phones`, migration 0041): one buyer
  verifying a number does not verify it for another. Logs mask the number.
  Env: `SMS_PROVIDER` = `none` (verification off, addresses save without
  it), `twilio` (needs `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`,
  `TWILIO_API_KEY_SECRET`, `TWILIO_VERIFY_SERVICE_SID`) or `fake` (local
  only, code always 000000, refused in production). Open: Oman sender ID
  registration with Twilio (without it delivery to Oman is best effort);
  Twilio Geo permissions set to Oman only.
  **Switched OFF for now (developer decision, 10 Dec 2026):** staging has
  no `SMS_PROVIDER` (= `none`), so buyers save addresses and order without
  verifying; no verify buttons show. Switch it on only once the developer
  has Twilio approval (sender ID): set `SMS_PROVIDER=twilio` and the four
  `TWILIO_*` values on Railway (service `muhrak`).
- **Country locked to Oman** in every form (Garage post, quote request,
  seller company profile, address): shown as a locked "Oman" field. The API
  and database still accept the six GCC countries. `lib/market.ts` removed.
  The seller company phone has a fixed +968 too (landline 2… or mobile).
- **Notifications** moved out of the profile menu: a "Sound and pop-ups"
  switch on Settings (both sides) and a bell button on the buyer and seller
  dashboards (`features/chat/notification-toggle.tsx`).
- **Favicon**: the Muhrak mark (black on white, rounded; developer request) replaces the Next.js
  icon: `app/icon.svg`, `app/favicon.ico` (16/32/48), `app/apple-icon.png`.

### Day 20: launch check (Tue 8 Dec)
- Code side ready: no placeholder numbers left, legal pages (terms,
  privacy, cancellation) live, logos and covers re-encoded on upload.
- **No cookie banner needed (developer question):** only essential
  cookies (one sign-in cookie per side, the 10-minute Google sign-in
  cookie) and small browser settings; no analytics, ad pixels or trackers.
  The privacy page's Cookies section now names the Google cookie and the
  Notifications switch. Adding analytics or an ad pixel later means a
  consent banner first (or a cookie-free tool).
- Left for the developer before opening the site: the actions in "Open
  items" (rotate the Stream and Google secrets, Railway backups, DMARC,
  the Day 19 run on the live site from `docs/DAY19-CHECKLIST.md`), then
  load the first sellers and watch the error emails, orders and AI cost.

### Rubber stamps only for orders and Inquiries & RFQs (Mon 7 Dec, developer rule)
The stamp status (components/ui/stamp.tsx) stays on order detail pages
(buyer, seller and admin), Inquiries & RFQs, the seller RFQ inbox,
quotations and the RFQ cards in Messenger. Everywhere else it is the
icon-only mark with the words on hover: seller `StatusChip` (company
profile, verification), admin `StatusChip` (seller review, users, Garage
post, maintenance) and the Garage post page.

### Sample sellers and sample manufacturer removed (Mon 7 Dec, developer request)
The nine "Sample Seller" cards, the "Sample Manufacturer N" cards and the
clickable "Sample Manufacturer Co." (its products and photos) are gone:
`sample-manufacturer.ts`, `public/sample/manufacturer` and their uses in
`api.ts`, `sellers-directory.tsx` and `product-page.tsx`. The Sellers and
Manufacturers pages show only real, verified companies (or "No sellers /
manufacturers here yet").
Same day: the made-up seller wordmarks under the seller landing hero
(GULFLINE, al noor parts, HYDRAX, ...) are removed on every screen size,
with their five Google fonts; the desktop hero content moved down to sit
in the middle of the hero (top padding 150 px instead of 86).

### Manufacturer Centre label; admins emailed on verification requests (Mon 7 Dec, developer request)
- The sidebar under the logo says "Manufacturer Centre" for a
  manufacturer account (`portal-sidebar.tsx`, from `user.sellerKind`);
  parts sellers keep "Seller Centre". Browser tab titles are unchanged.
- When a seller or manufacturer sends their company for verification
  (first time or again after "changes needed"), every admin gets an email
  ("seller-review-requested": company name, kind, country, link to
  `/admin/sellers/<id>`), queued in the same transaction as the status
  change, one per admin (dedupe key with the hashed address). No
  documents or personal details in the email. Service and template tests.

### Cover photo: any size, and before the first save (Mon 7 Dec, developer report)
- A cover smaller than the card (900 × 600) is no longer refused: the
  browser frames it and scales it to 1200 × 800 as before, with a note
  that a small photo may look a little soft. Only a tiny photo (framed
  part under 300 × 200) is refused. Zoom stops at a 600 px wide crop.
  The API rule is unchanged (it always receives the 1200 × 800 render).
- A new seller can add the logo AND the cover before the profile is first
  saved: the framed cover waits ("Use this cover") and "Save changes"
  saves the profile, then uploads and sets the cover.
- Product photos were already fitted automatically on the server (any
  shape, max 1600 px, 480 px thumbnail; refused only under 200 × 200).

### Seller setup steps in verification order (Mon 7 Dec, developer report)
Products come after company verification, so the dashboard's "Finish
setting up your store" now reads: 01 Account created, 02 Get your company
verified (Complete profile / Start verification / under review / See what
to change, from the verification status), 03 Add your first product
(no button until verified: "You can add products once your company is
verified"). The orange "Add product" in the welcome card shows only once
the company is verified. The API rule is unchanged (an unverified seller
can still keep drafts; only verified sellers publish).

### Smaller Muhrak logo (Mon 7 Dec, developer request)
Navbar logo on the buyer and seller sides (and in the phone menu):
132px wide from `sm` up (was 156), 100px on phones (was 112). Admin
login: 190px on the left panel (was 234, "Admin Console" 18px), 132px on
phones (was 156).

### Muhrak AI page in the "muhrak ai theme" reference (Mon 7 Dec, developer request)
`/ai` now follows `refs/muhrak ai/muhrak ai theme.jpeg` exactly, as asked
("don't touch the colours, position of the elements"): the logo
and a short line at the top left; under them one white panel with
the reference's pastel glow (colours sampled from the image: pink edges,
yellow and green low left, cyan, blue and violet low right, white middle,
soft rim); at its bottom the grey serif question (Gloock, loaded on `/ai`
only), grey chips without icons, a white input pill and a round white
photo button beside it (camera in the reference's blue-violet). The "+"
in the pill moved to that round button. Results and the photo flow are
unchanged and sit in the same panel. Muhrak's own logo and words replace
the reference's. Same day, developer request: no card; the glow covers
the whole page (`PageGlow`, fixed behind everything), the content keeps
the same positions. Then (developer: "everything very big") standard
sizes: logo 22px, question 28px, chips 36px high at 14px, input and
photo button 56px (52px on phones), column 760px. Last change: no
"Which part do you need?"; the Muhrak AI logo and its line sit in its
place above the chips (after a search a small centred logo stays at the
top). The Gloock serif is no longer loaded. Then: the logo and its
line sit in the exact centre of the screen on the start screen (above
the chips on very short screens, max-height 600px), and there is no logo
after a search. Last: the glow is light blue only (the buyer sky
blues), not the reference's many colours; the camera button is blue too. Then, developer request: everything at standard sizes (logo 22 px,
question 28 px, 36 px chips with 14 px text, 56 px input and round
button, 760 px column; smaller on phones).

### Admin Muhrak AI page on the new logo (Mon 7 Dec, developer request)
Sidebar icon (`public/portal/muhrak-ai.svg`, used as a mask) is now the
dot mark. The status panel on `/admin/ai` leads with the mark in a soft
tile: animated (`AiMark working`) while AI runs, faded when it is off.
On phones the tile is smaller and the switch button takes its own
full-width line. Checked signed in locally (desktop and phone).

### Part search page removed (Mon 7 Dec, developer request)
`/search` ("Find a part") is gone: Muhrak AI searches by part number or
name too. `/search` (with its `?q=`) redirects to `/ai` (next.config).
Buyer dashboard and "Inquiries & RFQs": "Browse parts" became "Browse
sellers" (`/sellers`; "Ask Muhrak AI" sits beside it); "Find a part",
"Find another seller" and "Search again" open `/ai` (with the part
number). The search API and `features/search/api.ts` stay (Muhrak AI uses them).

### New Muhrak AI logo and working animation; smaller nav logo on phones (Mon 7 Dec, developer request)
The developer's reference (`refs/muhrak ai/`) is another company's logo
(Parasail), so by the developer's choice the new mark is our own in the
same spirit, not a copy: six dots forming a hex nut, growing around the
ring, with loose dots trailing in from the left, and a lowercase
"muhrak ai" wordmark in Manrope semibold. One colour (`currentColor`):
black, white on the dark buyer-dashboard card. `features/ai/ai-mark.tsx`
(`AiMark`, `AiLogo`) replaces the blue gear mark (`public/ai/muhrak-mark.svg`
and the `.ai-mark` CSS are gone) on the Muhrak AI page, its status line,
the buyer dashboard card and the seller's "Fill in from a photo". Working
animation (`ai-mark-working`): the nut's dots pulse one after another
around the ring and the loose dots drift into it; still for reduced
motion. The main MUHRAK logo is unchanged, but in the navbar and the
phone menu it is 112 px wide on phones (156 px from `sm`).

### Muhrak AI start screen: logo in the centre, tidy on phones (Mon 7 Dec, developer request)
The "| Muhrak AI" name left the navbar (plain Muhrak logo now) and sits
centred above "Which part do you need?": the blue Muhrak mark (`ai-mark`)
and "Muhrak AI". Phones: 24 px question, a 56 px search box, and the quick
actions as small chips in a row with short labels ("Upload photos", "Part
number", "Verified sellers"; "Take a photo" on touch screens). From `sm`
up the quick actions stay a list with the full labels.

### Seller landing hero on phones: essentials only, desktop colours (Mon 7 Dec, developer request)
On phones (below `sm`) the /sell hero shows only the headline, one line of
text, the "Start selling now" button (the email box was squeezed; sign-up
asks for the email) and four seller wordmarks; the eyebrow, the second
sentence, the note line and six wordmarks are hidden. Phones and tablets
now use the desktop glow images themselves (orange #FF5A1F, amber, blue
#2B7BD8, deep blue) laid out like desktop: light top, blue on the right,
orange rising from the bottom (was the washed-out `MobileGlow` bands).
Tablets show nine wordmarks in a 3×3 grid (no name alone on a row).
Same day, follow-ups: the glows are one component (`SellerHeroGlow`), also
used by the seller menu (hamburger) and the seller login and sign-up pages
on phones, so all three match the hero. The buyer landing's last card
("Are you a seller?") on phones uses the soft card glow of the seller
landing's last card, in the seller colours (`SoftGlow palette="seller"`),
instead of the aurora image that shrank to a blob.
The "New to selling on Muhrak?" / "Already selling on Muhrak?" lines under
the login and sign-up forms are near-black (`text-ink/80`), readable on
the orange.
Also: the twinkling stars on the buyer landing ("What's in it for you?")
are removed (`twinkles.tsx` and its CSS; the still star icon stays). In
the phone menus, "Sign in" and "Log out" are solid black on both sides
(tried in the side colours, reverted by the developer the same day). On
phones the hero's "Start selling now" is the black button alone, without
the frosted white pill around it.
Desktop unchanged (checked side by side at 1440, 768, 390 and 360 px).

### Day 19: real run, local half (Mon 7 Dec)
Every flow run over HTTP against the local API and database (emails
printed, chat and AI off, no uploads to S3): two buyers, a parts seller, a
manufacturer and an admin with two-factor login. **118 of 118 checks
pass** after two fixes. Covered: sign-up and email codes, side isolation,
a cash order completed, cancelled by the buyer, declined by the seller,
refused at the door, cancelled by an admin; a problem report closed by an
admin ("complete" and "continue"); a manufacturer inquiry; RFQ cancel and
decline; price tampering, other users' ids, double submits, wrong
transitions; refresh token reuse, logout, password reset (ends that
side's sessions only). The test accounts were deleted from the local
database afterwards.
- **Fix: only the first admin was told about a problem report.** Every
  admin's copy had the same job key (`order-problem-admin-<order>`); the
  key now ends with a hash of that admin's email (no raw email in the jobs
  table). `notification.service.test.ts` (3 tests).
- **Fix: a buyer could confirm receipt while their problem report was
  open.** The page hides the button, but the API took it, leaving a
  completed order with a report that never closes. Now 409 until Muhrak
  resolves it ("continue" lets the buyer confirm again). 1 test.
- Noted, not changed: declining a quote request emails nobody (the buyer
  sees it in the app); a repeated Confirm answers with the order unchanged
  (double click), by design.
- **Developer next:** the same run on the test environment with real
  inboxes, uploads and chat, from `docs/DAY19-CHECKLIST.md`; then load the
  first sellers' products.

### Day 18 remaining, on the one environment (Mon 7 Dec, developer choices)
- **Error alerts by email** (no outside service): the error handler counts
  unhandled server errors (`shared/ops-alerts.ts`, route pattern only, ids
  removed, no error text or user); every 15 minutes the worker
  (`worker/ops-alerts.ts`) also counts jobs that failed for good
  (`countFailedJobs`) and, if anything happened, emails every admin once
  (template `ops-alert`). Failed alert emails are not counted (no loop).
  Counts are per API copy and lost on a restart. 6 tests.
- **Uptime check**: `.github/workflows/uptime.yml`, every 15 minutes on
  `develop` (the default branch): API `/health/ready` (database ok),
  website, admin login page; one retry after 30 s. GitHub emails the
  person who last changed the file when a run fails. Tested here against
  the live URLs, passing and with a forced failure.
- Already done: admin two-factor (the API refuses an admin without it),
  Resend domain `mail.muhrak.com`, HTTPS (Vercel and Railway).
- **Backups: later (developer decision).** None today: the Postgres volume
  (500 MB, which suggests a trial or free Railway plan) has no backups, and
  the database has no public address. Risk: losing the volume loses all
  data. Developer: turn on backups in the Railway dashboard when ready.
- Still for the developer: DMARC TXT record for `mail.muhrak.com`
  (GoDaddy); a custom domain if wanted (testing stays on vercel.app).

### Sample manufacturer, UI only (Mon 7 Dec, developer request)
"Sample Manufacturer Co." (Sohar) with three products, three photos each
(alternator, track bolts and nuts, fabricated crusher frame), so the
Manufacturers listing, store page and product pages can be reviewed. Not an
account and not in the API or database: `features/storefront/sample-manufacturer.ts`
answers the storefront hooks for its id only; it is not in part search or
Muhrak AI, and "Send inquiry" is off on its products. On /manufacturers it
replaces the plain sample cards (shown even with no real manufacturer).
Photos: the developer's own part photos (refs/ai-test-images), resized to
WebP with metadata stripped, in `public/sample/manufacturer`.
**Remove before production:** that file, its photos, and its uses in
`api.ts`, `sellers-directory.tsx` and `product-page.tsx` (with the sample
seller cards).

### Fix: Muhrak AI result opened the quote form for visitors (Mon 7 Dec, developer report)
A visitor (not signed in) clicking a Muhrak AI result got the quote form,
which then failed on submit with "Your session has ended". Now the click
goes to the buyer login and comes back with that result's form open (like
part search and product pages); the form only opens for a signed-in buyer.
If a buyer's session ends while the form is open, submitting goes to the
login and back to the form instead of showing the error.

### Manufacturer accounts (Sun 6 Dec, developer decision)
Replaces "one seller type". A seller chooses **Parts seller** or
**Manufacturer** when signing up; the kind is fixed after that. A manufacturer
is a catalogue for buyers: buyers message them about bulk orders, prices or a
meeting.
- Database: `users.seller_kind` (`seller` | `manufacturer`, sellers only,
  check constraint), migration 0032 (existing sellers set to `seller`).
- API (auth module owns it): `register` stores the kind (a buyer's is
  ignored); `PublicUser.sellerKind` (on login, `/me`); `getSellerKinds`,
  `isManufacturer`, `listManufacturerIds`.
- Refused on the server for manufacturers (403): sending a quotation
  (`createQuote`, so no order can follow) and Garage replies.
- A buyer's request on a manufacturer's product is an **inquiry**: same
  request + chat, `BuyerRfq.seller.isManufacturer`, the email to the
  manufacturer says "New inquiry" and links to Messages.
- Storefront: `isManufacturer` on directory cards, store page, product page
  and part search; `GET /v1/sellers?kind=seller|manufacturer` (counts,
  category tabs and search over that kind only).
- **Manufacturers page** (developer request, same day): `/manufacturers` in
  the buyer nav and footer, the same page as Sellers
  (`SellersDirectory kind="manufacturer"`); `/sellers` now lists parts
  sellers only. Store and product pages stay at `/sellers/[id]`, with the
  nav on "Manufacturers" and "All manufacturers" as the back link. The UI-only
  sample cards show on both pages ("Sample Manufacturer N"): remove both
  before production.
- Admin: "Manufacturer" on the seller lists and review page.
- Web: sign-up switch; Seller Centre menu for manufacturers is Dashboard,
  Messages, Products, Company Profile, Verification (RFQ Inbox and Orders
  redirect: `features/seller/kind.tsx`); dashboard without sales and money,
  "Inquiries" open their conversation; messenger shows "Inquiry" cards and no
  RFQ Inbox link; "Send inquiry" in place of "Request quote"; buyer's
  Inquiries & RFQs shows an inquiry with no quotations or cancel.
- Tests: manufacturer quote and Garage reply refused, kind stored at sign-up,
  directory filter. Checked against the local API: sign-up stores the kind,
  quotation and Garage reply 403, wrong kind 400 (test accounts deleted).
- Open: sellers who want to reach a manufacturer for bulk buying have no
  seller-to-manufacturer chat (chat is buyer–seller only); for now they would
  need a buyer account. Company profile, verification and products are the
  same as for parts sellers.

### Seller dashboard: sales and money (Sun 6 Dec, developer request)
- API: `GET /v1/seller/orders/summary?range=30d|90d|12m` (seller session
  only, `requireRole("seller")`, rate-limited; the seller is the signed-in
  user, the request carries only the range). Service
  `getSellerSalesSummary` + three seller-scoped repository sums
  (`sellerReceivedByDay`, `sellerOpenOrders`, `sellerOutcomes`), bigint sums
  as text checked to be exact whole baisa (an inexact sum fails instead of
  showing a wrong amount), OMR only so currencies never mix.
- Definitions: **received** = delivered or completed orders, by the day
  delivered (cash on delivery: cash received), in Oman days; **still to
  come** = placed (to confirm) and confirmed/packed/shipped, any date;
  **delivered rate** = delivered / (delivered + cancelled + refused +
  refunded) for orders placed in the range. Chart periods: 30 days by day,
  90 days by week (13), 12 months by month; empty periods included.
- Web: `features/order/seller-sales.tsx` on the seller dashboard: range
  switch; tiles (received with change against the period before, orders
  delivered, average order, delivered rate); bar chart of money received
  (one series in the seller orange, hover/focus tooltip, a screen-reader
  table); "Where the money goes" (paid by buyers, items and delivery, VAT
  collected, Muhrak fee "No fee for now", you keep) and "Still to come".
- Tests: `order.sales.test.ts` (Oman day edges, periods across the new
  year, exact sums, average rounded down, bucketing, empty, success rate,
  inexact sums refused, only the signed-in seller's id and OMR passed,
  range validation). The queries were run on the local database (no orders
  there, so only the SQL was checked, not sums with data). Not yet checked on screen.

## Decisions and rules (the developer set these; do not change without asking)

Design:
- **Light theme everywhere.** Use Figma "(Light)" frames. If a frame exists
  only in dark, ask (the seller landing was converted to light).
- **Desktop must match Figma exactly.** Measure the rendered page against the
  Figma numbers (headless Chrome script) and compare screenshots before
  calling it done. Check phone width (390 px) too.
- **Palette, buyer side** (landing, buyer login/sign-up, buyer dashboard):
  blue from `refs/new ref blue.jpg`: periwinkle `#577FBA` (`#6C89BD` edge),
  blue `#4A88C1`, azure `#519ED2`, sky `#63B6E2`, light sky `#84C9E8`, glass
  edge `#D2E6E7`. Tokens `--color-sky-*`, `--color-glass-edge`.
- **Palette, seller side**: orange `#FF8A3D`, `#FF5A1F`, burnt orange
  `#C2410C`, blue `#2B7BD8` (Figma "06 · Seller Centre"; the older blue
  "Seller – Dashboard (Light)" frame is outdated).
- **Never add a colour** (no cyan, no peach/orange on the buyer side) or a
  saturation boost without asking. No grain texture.
- **No duplicate calls to action**: the hero has "Find a part" / "Start
  selling now", so the nav does not.
- Fonts: Geist (landing, auth), Albert Sans (buyer and seller centres).

Security (STRICT, 12 Nov 2026):
- **Maximum security in every aspect; real money flows through Muhrak.**
  Every feature must pass the checklist in `CLAUDE.md` ("Security
  standard") before it is called done, abuse cases tested, remaining risks
  reported. No financial risk or data loss for buyers, sellers or the
  platform.

Accounts:
- **Buyer and seller are fully isolated. Strict rule.** Separate sessions,
  separate logins, no effect on each other. Details in `CLAUDE.md`
  (Security rules).

Product and code: see `CLAUDE.md` (two standalone apps, modules, money, security,
one seller type, AI through the worker, etc.).

## Environment

- Windows, no Docker, no `gh`. Native PostgreSQL 17 on localhost:5432.
  (No Docker setup in the repo any more.)
- No Redis (removed 14 Nov 2026). Never commit `.env`. To print emails
  locally instead of sending them, start the API with `RESEND_API_KEY=`
  empty (the local `.env` has a real key).
- Run locally: `pnpm dev` in `apps/api` (API + background workers) and
  `pnpm dev` in `apps/web`.
- GitHub: `github.com/Muhrak/muhrak` (remote `https://Muhrak@github.com/Muhrak/muhrak.git`).
  Commits must use the Muhrak account email, or Vercel (Hobby plan) blocks
  the build.

## Staging

Details in `docs/DEPLOY.md`.
- Web: https://muhrak.vercel.app (Vercel; production branch must be `develop`).
- API: https://muhrak-production.up.railway.app (`/health/ready`).
- Railway project `charismatic-inspiration`: services `muhrak` (API),
  `worker`, `Postgres`, all EU West. Each service picks its app with the
  `RAILPACK_START_CMD` variable (the `railway.json` config-file path never
  applied). The API start command runs migrations first.
- Every push to `develop` redeploys. The Railway CLI on the dev machine is
  linked (`railway logs`, `railway variables`).

## Open items

Security hardening (12 Nov 2026), done and tested (see docs/DEPLOY.md):
- Rate limits on every auth endpoint and a site-wide per-IP ceiling
  (in-memory since 14 Nov; was Redis). Failed logins: 5 per email+IP per 15 min, 20 per
  email per hour. Reset emails: 5 per address per hour.
- No user enumeration by timing (login dummy hash; forgot-password answers
  before working).
- Refresh token in an httpOnly, Secure, SameSite=Strict cookie per side via
  the web app's same-origin `/api` proxy; access token in memory; nothing
  secret in localStorage. CSRF origin check on login/sign-up/refresh/logout.
- Web security headers + CSP; SRI; ESLint bans `dangerouslySetInnerHTML`
  and eval; auth forms are `method="post"` (a password can never land in a
  URL, even if scripts fail). API: 100 kb body limit, clean 413/400.
- Staging API: `TRUST_PROXY_HOPS=2` (measured: Railway replaces any
  client-sent X-Forwarded-For, so direct calls cannot fake their IP).

Still open (security):
- (Fixed 1 Dec: `API_PROXY_SECRET` set on Railway and Vercel production,
  both redeployed; checked with a failed staging login that the API now
  logs the visitor's own IP, so per-IP limits are per visitor again.
  Production on Day 18 needs its own, different value on both.)
- **Developer action:** enable backups on the Railway Postgres volume
  (dashboard, volume, Backups). Plan: also a nightly `pg_dump` job from the
  worker to private storage once the storage provider exists (Day 3).
- (Fixed 22 Nov: no more `'unsafe-inline'` for scripts; per-request nonce.
  See "Security fixes 8, 9, 10".)
- Access tokens stay valid up to 15 min after logout or password reset
  (stateless JWT). Consider a per-user token version check for money
  actions.
- (Fixed 14 Nov: sign-up no longer reveals existing emails; see "Email
  verification".)
- CAPTCHA (e.g. Cloudflare Turnstile) after repeated failures: needs a
  provider account; ask the developer.

Still open (Day 3 files):
- **Developer action:** on Vercel set `STORAGE_ORIGIN` (see DEPLOY.md);
  without it the CSP blocks uploads on the website.
- Replaced logos and documents stay in the bucket (the API has no
  delete permission, on purpose). Fine for now; a cleanup job can come later.
- Seller logos and documents are not re-encoded, so their metadata stays
  (they are private). Product photos ARE re-encoded (Day 5). Re-encode
  logos too before store pages become public.
- No virus scanning of uploads. Only PDF, JPG and PNG are accepted (checked
  by content), and files are served from the S3 domain, never ours.

Other:

- Stream Chat region: connecting and the first query each take ~1–3 s from
  here, mostly network distance to the Stream app's region. A region closer
  to the Gulf would need a new Stream app (new keys); decide before launch.

- Resend has no verified domain, so emails only reach the Resend account
  owner. Needs a domain (for example `muhrak.om`) before real users. With
  email verification this now BLOCKS every new sign-up on staging (the
  owner address is the admin's).
- Placeholder numbers to replace before launch: buyer "2,481+ verified"
  manufacturers, seller "12,940 members" and "185 requests".
- FAQ answers 2 to 5 on both landing pages were written by Claude; the
  developer should review them.
- Pages not built yet show "Coming soon" or plain text: Garage, Resources,
  About, Contact, Careers, legal pages, the theme toggle (dark not built).
- `refs/` (design references) is kept locally and not committed.

Still open (Day 4 admin):
- **Developer action (22 Nov):** move the admin console to its own host
  `https://muhrak-admin.vercel.app` and set up two-factor (steps in
  `docs/DEPLOY.md`, "Admin console"). Replaces the 14 Nov clean-up step.
- There is one admin level (no "super admin" or roles yet). Every admin can
  approve and reject. The Figma "Admin Users & Roles" page is for later.
- (Fixed 22 Nov: admin sessions 1 h idle / 8 h max, two-factor login,
  own host. See "Security fixes 8, 9, 10".)
- No admin page shows the audit log yet ("Activity Logs" is Coming soon);
  the rows are in the `audit_log` table.
- The workers now run inside the API and share its AWS key (one IAM user,
  PutObject + GetObject only). The plan for a separate read-only key for
  the worker no longer applies.

## Next up, see `docs/PLAN.md`

- **3 Dec: "Continue with Google" for buyers** (developer request; seller
  side has none, developer agreed: sellers use a work email). API
  `GET /v1/auth/google/start` and `/callback` (`modules/auth/google.service.ts`,
  `providers/google.ts`, plain fetch, no new package): OpenID Connect code
  flow with PKCE, `state` and `nonce` in a 10-minute HMAC-signed httpOnly
  SameSite=Lax cookie; Google must say the email is verified; ID token
  claims checked (issuer, audience, expiry, nonce). New buyer: created
  verified, with a password nobody knows ("Forgot password" sets one).
  Existing buyer: Google linked (`users.google_sub`, unique, migration
  0030). Existing UNVERIFIED buyer: linked, verified, old password replaced
  and sessions ended (blocks pre-registration takeover). Seller email:
  refused "wrong side"; admin email, suspended account, another Google
  account already linked, tampered/expired state, replayed token: refused.
  The callback sets the buyer refresh cookie and sends the browser to
  `/buyer/login?google=done&next=...`, which picks the session up like any
  login. The placeholder Google button is gone from the seller login and
  sign-up. 19 new tests (API 665). Checked locally: redirect to Google
  with the right scopes/PKCE, every error message, the session pickup
  (landed on `next` signed in), seller pages without the button.
  **Developer:** replace the client secret (it was pasted in chat), put the
  new one in `apps/api/.env` and on Railway; add the staging and production
  redirect URIs (docs/DEPLOY.md).

- **2 Dec: Cancelled is red; Garage card mark; phone menu fix** (developer
  requests). Cancelled (requests, orders, "Cancelled by buyer", admin
  orders) now shows in red; everything else keeps its colour. The status
  mark on a Garage card (My posts) is now a frosted white glass ring holding
  the tinted mark (`StatusIcon glass`), with a soft shadow, so it sits on
  any photo. **Fix:** the landing menu on phones (hamburger on `/`, `/sell`,
  Sellers pages, product pages, Garage) was drawn inside the header's
  stacking layer (`relative z-20`), so content further down, such as a
  product photo, could cover it and block the links. The open menu is now
  rendered at the end of `<body>` (React portal). Checked at 390 px on a
  product page, a seller page, `/sell` and `/garage`: nothing covers the
  menu. The Seller Centre drawer was checked on the product pages too
  (already on top).

- **2 Dec: status icons instead of labels, Buyer Centre first** (developer
  request). New `components/ui/status-icon.tsx`: in lists a round 30 px mark
  with one icon per status; the words show at once on hover, or when the row
  has keyboard focus, and are read out by screen readers (`role="img"` +
  `aria-label`). On a detail page (`withLabel`) the Badge keeps the words
  next to the same icon, so the buyer learns each icon. One colour meaning
  everywhere: **green** = your turn / done (Quoted, To pay, Delivered ·
  confirm, Completed, Valid, Accepted, Garage Open), **blue** = with the
  seller (Waiting, Waiting for the seller, Confirmed, Paid, Packed, On its
  way), **red** = refused (Declined, Refused at delivery, Removed by Muhrak),
  **grey** = closed (Cancelled, Expired, Refunded, Replaced, Withdrawn,
  Garage Closed). Icons: requests Hourglass / ReceiptText / CircleX / Ban /
  TimerOff; orders Hourglass, ThumbsUp, Wallet, BadgeCheck, Package, Truck,
  PackageCheck, CheckCheck, PackageX, Ban, RotateCcw; quotations FileCheck,
  Handshake, RefreshCw, TimerOff, Undo2; Garage Radio, CircleCheck, TimerOff,
  ShieldX. Used on the buyer dashboard, Inquiries & RFQs, Orders, the
  quotation card, Messenger cards and Garage "My posts". Checked on a test
  database with every status at 1440x900 and on a phone.
- **2 Dec: the same status icons on the seller side and in the admin
  console** (developer request). Seller and admin `StatusChip` now take an
  `icon`: icon + words by default (detail pages), `compact` = the icon alone
  (lists). Seller: dashboard, RFQ Inbox (New request Inbox, Replied Reply,
  Declined, Cancelled by buyer, Expired), Orders (green when it is the
  seller's move: New · to confirm, to pack, to ship, to deliver; blue while
  with the buyer), quotations, Messenger cards (the unsent card: Draft
  PencilLine), Products (Live Eye, Low stock TriangleAlert, Out of stock
  PackageX, Draft PencilLine, Archived Archive), Verification (Required
  FileUp, Uploaded FileCheck, In review Hourglass, Approved CircleCheck,
  Rejected CircleX, Verified BadgeCheck, Changes needed FileWarning, Not
  submitted CircleDashed, country MapPin). Admin: Sellers, Users (Active
  UserCheck, Email not verified MailWarning, Suspended UserX; role Buyer
  ShoppingCart / Seller Store), Orders (the order icons; "Problem reported"
  CircleAlert next to the number), Garage, Muhrak AI (On Power / Off
  PowerOff), Maintenance (Always on ShieldCheck). Admin order and Garage
  colours now follow the same meaning (blue in progress, green done, red
  refused, grey closed); orange stays for what needs the admin. Checked on
  a test database (seller and a test admin with a test two-factor key).

- **2 Dec: Settings moved to the account menu** (developer request, both
  sides). The buyer sidebar no longer lists Settings; the profile card's menu
  (name, email, Settings, message notifications, Log out) opens
  `/{side}/settings`. New seller route `/seller/settings` (the same page:
  name, password, sign out everywhere; profile text per side). The admin menu
  has no Settings (no such page).

- **2 Dec: fix: a click on a Muhrak AI result "went back to the search"**
  (developer report, some machines only). Cause: every modal `<dialog>` closed
  on any click whose target was the dialog element. That also fires when a
  press starts INSIDE the card and the release ends outside (selecting text in
  a field, a small drag), on the dialog's scrollbar, and for a quick second
  click, so the quote form closed itself and the results showed again.
  Reproduced locally (press in the form, release outside: dialog closed).
  New `components/ui/use-backdrop-close.ts`: closes only when the press AND
  the release are both outside the card's box, never in the first 300 ms.
  Used by every such dialog: buyer quote request, Muhrak AI photo viewer and
  Edit details, seller Send quotation, seller confirm dialog. (Admin dialogs
  already closed on a press that starts on the backdrop.) Checked in the dev
  and production builds: single click, double click, drag-out keep the dialog
  open; a real backdrop click still closes it.
- **2 Dec: all status badges strictly the same size** (developer rule):
  `Badge` "sm" is exactly 150 x 22 px, centred; 150 px fits the longest
  status label measured in the browser ("Waiting for the seller", 148 px);
  longer text is cut with "…". The maintenance "Back by" sentence uses "md".
  Products table status column widened to 150 px (the badge overlapped the
  row menu).

- **2 Dec: Seller Centre fits the screen** (developer request, same rules as
  the buyer side). Measured every seller page at 1536x720, 1440x900 and
  1366x650: Dashboard, Products, Verification, Payouts and the tool screens
  already fit. **Add / Edit product** (468-851 px too tall) is now laid out
  like a tool screen on wide screens: title bar with Cancel / Save / Publish
  and the status line fixed, two columns below (AI fill, photos and basics |
  description and "Details buyers search by") that scroll on their own when
  needed; fits at all three sizes. **Company Profile**: tighter spacing,
  fits at 1536x720 and 1440x900 (55 px over at 1366x650).

- **2 Dec: buyer Settings fits the screen** (developer report: it scrolled
  inside the sheet). Title on the page (like Products) instead of its own
  card, tighter gaps and card padding: no scrolling at 1536x720 (the
  developer's 125% zoom), 1440x900 and 1366x650.

- **2 Dec: tool screens are one surface** (developer request). Messenger,
  Orders, Inquiries & RFQs, RFQ Inbox and Confirm order: on desktop the
  `WorkspacePanel` fills the page sheet edge to edge (cancels the page
  padding; the sheet gives the rounded corners and shadow), so there is no
  grey page around a second white card. Phones keep the card on the grey page.

- **2 Dec: Buyer and Seller Centres follow the admin UI rules** (developer
  request: one design across the platform).
  - Every status pill is the shared `Badge`: requests, orders and quotations
    (`RfqChip`: new = green, waiting = grey, replied/quoted = the side's
    colour via the new `accent` tone, closed = `muted`), seller statuses
    (`StatusChip`: products, verification), Garage post status.
  - No "Seller account" chip on Company Profile (the sidebar says it);
    `AccountBadge` removed.
  - Same layered frame: the page is a raised sheet over the dark sidebar
    frame, scrolling inside it (thin scrollbar); the frame is exactly the
    window's height (`lg:flex-none`, fixed in the admin shell too: long
    pages made the whole window scroll). Workspace heights (Messages, RFQ
    inbox) adjusted for the 12 px sheet margin.
  - Cards lifted with one shared `shadow-raised` utility (globals.css),
    used by the admin console too.
  - Muhrak AI identity everywhere: the seller's "Fill in from a photo" and
    the buyer dashboard card use the Muhrak mark and the Manrope "Muhrak AI"
    wordmark (no stock sparkle icon or "AI" gradient pill); while reading,
    the mark turns and the text shimmers, as on the Muhrak AI page.

- **2 Dec: admin console UI pass** (developer request).
  - **Shared `Badge`** (`components/ui/badge.tsx`): one status pill for the
    platform (success / warning / danger / info / neutral; soft tinted pill,
    hairline edge, top highlight, dot with a halo or an icon). Every admin
    status uses it (`StatusChip` now renders it), plus the "Problem" flag on
    orders. The buyer/seller `RfqChip` can move to it next.
  - **No "Admin" chip** on page titles (the sidebar says Admin Console):
    shared `AdminPageHeader` on Sellers, Orders, Users, Garage, Maintenance.
  - **Layered frame:** the page is a raised sheet over the dark sidebar
    frame (rounded 30 px, soft shadow, light rim); panels and KPI cards are
    lifted a little (`raised` in `admin/sellers/parts.tsx`).
  - **Account card** = the Buyer/Seller Centres' `AccountMenu` (menu with
    name, email, Log out; no chat sound switch for admins).
  - **Muhrak AI page** in the Muhrak AI look: logo, divider and "Muhrak AI"
    in sky blue (Manrope), the AI font and blue glow, the Muhrak mark turning
    while AI runs, blue spend bar and "Switch AI on".
  - **"We'll be right back"** redesigned (`features/maintenance/screen.tsx`):
    white page, logo, pulsing "Upgrading Muhrak", large heading, the
    message, a "Back by … Gulf time" badge, the side's glow (buyer blues,
    seller oranges); the admin preview is a miniature of it.

- **2 Dec: Day 17 security pass (Checkpoint 3).**
  - **Fixed:**
    - Ended sessions stop at once: new `users.sessions_valid_after`
      (migration `0029`); every "end all sessions" (sign out everywhere,
      password change/reset, admin sign-out, suspension, a reused (stolen)
      refresh token, admin email/2FA changes) sets it, and every request
      refuses access tokens issued before it (`auth/session-state.ts`,
      checked in `requireAuth` with the suspension). Before: up to 15 min.
    - A suspended seller's quotation can no longer be ordered (409).
    - Suspension blocks the person in chat at once (Stream deactivate via a
      queued `chat-user-access` job; reinstating reactivates).
    - Double click on "Confirm order": a repeat that arrives after its twin
      accepted the quotation now gets the same order back instead of a 409.
    - Stream's built-in chat types (messaging, livestream, team, …) are
      locked at chat setup: no permissions, no uploads (only Muhrak's `rfq`
      type works). Applied to the dev Stream app; staging on next start.
    - PDFs (seller documents) download instead of opening inline.
    - Logs redact passwords, tokens, cookies and 2FA codes one level deep too.
    - `shadcn` moved to devDependencies: web `pnpm audit --prod` clean
      (API was already clean).
  - **Checked:** route inventory (every route: auth + role, Zod params /
    body / query, a rate limit). Attack e2e on a separate test database:
    106/109 pass, the 3 misses were the test hitting the login IP limit
    and a loop one short of the quotation limit (limits shown working in the
    server log). Covered: CSRF origin, wrong side, forged / alg-none /
    role-edited tokens, same answer for unknown email and wrong password,
    refresh single use + theft detection + logout, sign out everywhere,
    10 wrong-side/role routes, IDOR on requests, quotations, PDFs,
    products, uploads, AI searches and orders (incl. the address), tampered
    total/seller/status on an order, bad prices/shipping/quantities,
    control characters, replays and parallel double submits (order,
    quotation, request: one each), 5 parallel orders on one quotation (one
    wins), confirm+decline race (one wins, one event), double receipt,
    state machine refusals, webhook without signature, suspension
    everywhere, malformed JSON, 413, page size / cursor tampering, no stack
    traces or SQL in errors, security headers, CORS, rate limits on uploads,
    orders, AI, chat photos and login. API tests 646.
  - **Still open (not code, or later):**
    - Database backups on Railway (dashboard) and a restore test (Day 18).
    - S3 lifecycle rule to delete unfinished uploads (`pending/`) after a day.
    - Rate-limit counters are in memory: fine for one API copy; move to a
      shared store before running several copies.
    - Access tokens carry whole seconds: a token issued in the same second
      as "end all sessions" still passes (a 1-second window).
    - Admin reads of personal data (user, order address) are not audited;
      admin actions are.
    - Password hashing uses Node's default scrypt cost; JWT_SECRET also
      protects email codes and admin 2FA keys (separate secrets later).

- **2 Dec: Day 15 finished: admin Garage and the Muhrak AI switch.**
  - **Admin "Garage"** (`/admin/garage`, sidebar): every buyer post (views
    On the board / Removed / All, search by GP number or part name,
    cursor pages, new index `garage_posts_created_idx`); post page with
    every photo, details, the buyer (name, email, link to Users) and
    **Remove post** (open posts only): reason (10-500 chars, the buyer sees
    it) + the admin's password. One transaction: status `removed` (with
    `removed_reason`, `removed_by`; check constraint), audit row
    `garage.post_removed`, email to the buyer (new template
    `garage-removed`). The post leaves the board and its page at once;
    sellers can no longer reply or send a drafted reply. Never deleted.
  - **Admin "Muhrak AI"** (`/admin/ai`, replaces "Coming soon"): the switch
    (new table `ai_settings`, one row, starts ON), with password and reason,
    audited (`ai.switched_on/off`), history of changes; this month's spend
    against the cap (bar), photos read in 24 h and this month, per-user
    limit, model and tier. AI runs only when the server setting
    (AI_ENABLED + key) AND the switch are on; off is immediate (new requests
    get the manual form; queued photos are not sent). The "Coming soon"
    admin route is gone (nothing left in it).
  - Migration `0028` (additive). API tests 641 pass (new: remove with
    wrong password / twice / unknown, search, removed post off the board,
    switch audit, switch off stops queued jobs). Local e2e 48/48 on a
    separate test database (admin two-factor login, buyer/seller refused,
    remove + email + audit, drafted reply refused, AI switch off/on in the
    console, phone 390 px); test database dropped, no dev data touched.

- **2 Dec: Garage reply is the seller's own first message** (developer
  request: the card appeared as if the buyer had sent it). "I have this
  part" now makes the request as the seller's DRAFT: Messages shows the
  post's card ("Draft") and a prefilled, editable message with "Send
  reply". Until it is sent the buyer cannot see the request (404, not in
  lists or counts), no chat is opened, nobody is emailed and no quotation
  can be sent (409). Sending (`POST /v1/seller/rfqs/:id/garage-intro`,
  1-1000 chars, plain text, 20 an hour) stores the message once (repeat or
  double click = same answer, one email), emails the buyer and opens the
  chat in one transaction; the chat job posts the card and then the
  message, both FROM THE SELLER. Refused if the buyer closed the post
  meanwhile. Seller inbox shows "Not sent yet" + "Write your reply".
  Migration `0027` (2 columns; earlier Garage replies marked as sent). Tests:
  rfq + quotation + chat service tests (629 pass); local e2e 46/46 on a
  separate test database (API abuse cases, quote and order after sending,
  browser: draft → send → seller chat → buyer sees it from the seller,
  phone 390 px); test data, test database and Stream test chats removed.

- **1 Dec: seller landing nav shows only real pages** (developer request).
  The Figma placeholders Solutions, Resources, Pricing and Muhrak AI
  (section anchors or plain text) are gone from the seller nav and the
  phone menu; only Garage stays (`SELLER_NAV_LINKS`).
- **1 Dec: no made-up figures on the landings** (developer request). Buyer
  strip: "2,481+ verified" → SELLERS "Verified by Muhrak" (admin approves
  every seller), "Under 2 hours" → PAYMENT "Cash on delivery"; buyer AI
  card "38.500 OMR / 5 sellers" → "Quotes from sellers · Side by side ·
  Price and delivery for each". Seller strip: "12,940 members" → PAYMENT
  "Cash on delivery"; seller AI card "185 requests" → "Quote requests ·
  Sent to you · For the parts you stock". Put real counts back only once
  real data supports them.
- **1 Dec: seller nav How to sell · Pricing · Garage** (developer request).
  New public pages `/how-to-sell` (the seller flow in 7 steps: account →
  verification → products → quote requests and Garage → quotation → confirm
  a cash order → deliver and get paid; time limits read from the shared
  schemas: `RFQ_EXPIRY_DAYS`, `ORDER_LIMITS`) and `/pricing` (free: no
  sign-up, listing or order fee; buyers pay the seller in cash; the terms'
  "we will tell you before a fee applies"). Both in the seller footer too
  (`components/landing/seller-info-pages.tsx`).
- **1 Dec: Apple sign-in button removed** (developer request). Buyer and
  seller login and sign-up show one full-width "Continue with Google"
  button (`SocialButtons`); Google sign-in itself is not built yet, so it
  still answers "coming soon".
- **1 Dec: one detail layout for products and Garage posts** (developer
  request, reference `refs/muhrak ai/product detail page .jpeg`, only the
  parts Muhrak needs). Shared `features/storefront/detail.tsx`: large photo
  on a light stage (product shots blend their white into it), round photo
  switches and arrows; on the right a big name, the key line (price, or
  "2 pieces · Muscat" for a post), ONE dark action with an arrow ("Request
  quote" / "I have this part" / owner "Close post"), the description, and
  quiet label/value lists ("Part details", "Delivery"); product page adds
  "Sold by" and "More from <seller>" (4 more of their products, existing
  card). Checked at 1440 and 390 px with staging products (read only) and a
  sample post shown only in the test browser.
- **1 Dec: Garage split per side** (developer request). Buyer Garage
  `/garage` + `/garage/[id]` (buyer nav, post a part, My posts, Close post;
  others see "Have this part? Reply from the seller Garage"). Seller Garage
  `/sell/garage` + `/sell/garage/[id]` (seller nav and footer, canvas page,
  open posts only, "I have this part"; no posting). Seller nav, seller
  footer, How to sell and the seller inbox's "Garage post GP-…" link go to
  the seller pages; a seller sent to log in from the Garage comes back only
  to `/sell/garage…`, a buyer only to `/garage…` (`afterLoginPath`). Same
  API as before (public posts, buyer and seller endpoints unchanged).

- **30 Nov: Garage, seller side** (developer request). On a post at
  `/garage/[id]`, "Have this part?" → **I have this part** (seller session
  only; a seller not signed in goes to the seller login and comes back).
  It makes a normal quote request between that buyer and seller, for the
  post instead of a product (`rfqs.product_id` now optional, new
  `rfqs.garage_post_id`, exactly one is set), with the post's details and
  photos, and opens **seller Messages** with the request card ("Garage
  reply · RQ-…") in the chat; then the usual quotation → cash on delivery
  order. The buyer gets an email ("<company> has the part you posted",
  new template `garage-reply`) with a link to the chat. API:
  `POST /v1/seller/rfqs/garage/:postId/reply`. Rules: verified sellers
  only; open post of a buyer who is not suspended; one reply per seller and
  post (again = the same request); at most 10 sellers per post (counted
  under a per-post lock); details from the post on the server; 20 replies
  an hour, 60 a day per seller; Garage replies do not count toward the
  buyer's own open-request cap. Seller landing nav has "Garage". Request
  pages, inbox, dashboards and chat cards handle a request without a
  product ("You replied to Garage post GP-…", the buyer's photo).
  Migration `0026` (additive: column, unique index, check). 7 + 2 tests;
  local e2e 37/37 (abuse cases, reply → quote → order, browser flow).

- **30 Nov: Garage, buyer side** (developer request; seller side next).
  Public page `/garage` (buyer nav "Garage" link and footer): open posts,
  newest first, "Show more" pages; signed-in buyers also get "My posts"
  (every status, "n of 5 open"). `/garage/new` (buyers only; others go to
  the buyer login and come back): 1-4 photos + part, part number, fits,
  quantity, condition (new or used / new only / used is fine), needed by,
  delivery city and country, details. `/garage/[id]`: photos, details,
  "Posted by <first name>"; the owner sees the status and "Close post"
  (asks to confirm). API: module `garage` (own tables), public
  `GET /v1/garage`, `GET /v1/garage/:id` (open posts only, suspended
  buyers left out, 30 s cache), buyer `GET/POST /v1/buyer/garage`,
  `GET /v1/buyer/garage/:id`, `POST /v1/buyer/garage/:id/close`. Rules:
  first name and city only; phone numbers, emails and links refused in
  the text (API and form); photos are the buyer's own cleaned
  `part_photo` uploads, attached in the post's transaction (all or
  nothing, never reused; new `attachUploadsInTx` in the upload module),
  shown through 15-minute links; post key = no double post; max 5 open
  posts per buyer (re-checked under a per-buyer lock); open 14 days, then
  expired (counted on read); posting limited to 10 an hour, 20 a day;
  transitions in `GARAGE_TRANSITIONS`. Migration `0025` (garage_posts,
  garage_post_photos, two enums, indexes; additive). 41 service tests;
  local e2e 50/50 (abuse cases, UI flow, phone width). Local note: the
  bucket CORS allows `localhost:3000` only, so browser upload tests run
  against the dev site.

- **30 Nov: landing bottom card points to the other side** (developer
  request). Buyer landing: "Are you a seller? Sell your parts on Muhrak"
  → `/sell`, in the seller orange aurora. Seller landing: "Looking for a
  part? Buy on Muhrak" → `/`, in the buyer blue glow. `Cta` has a `glow`
  prop ("soft" | "aurora"); the section keeps its own page background.

- **30 Nov: Garage added to the plan** (developer request; MVP item 14,
  new "Day 16 (added 30 Nov): Garage" in PLAN.md). A buyer who cannot
  find a part posts it (photos + details); sellers browse posts and
  approach, then the usual chat, quote and order. **Not started: wait for
  the developer's go and full details**; open questions are listed in the
  plan. Correction (30 Nov): Garage is its own public page `/garage`
  (buyer nav link; seller nav too), not in either dashboard; a seller's
  "I have this part" opens seller Messages with the request card in the
  chat. (The footer "Garage" link removed on Day 16 can come back with it.)

- **30 Nov: Day 16 legal and finish.** New public pages `/terms`,
  `/privacy`, `/cancellation-policy` (cash on delivery steps, cancelling,
  refused deliveries, problems, returns), `/contact`; shared layout
  `components/legal/legal-page.tsx`. Text is Muhrak's own **draft**
  (developer decision): Oman law, PDPL (Royal Decree 6/2022), operator
  "Muhrak" (not registered yet); **needs a lawyer's check**, and the
  operator name/CR number once registered. Support email comes from
  `NEXT_PUBLIC_SUPPORT_EMAIL` (web env; empty = pages point to Report a
  problem) - **set it before launch** (needs the domain mailbox). 404
  (`app/not-found.tsx`), error (`app/error.tsx`) and `global-error.tsx`
  pages. Footer: every link is real (Garage, About us, Careers removed;
  "Refund policy" is now "Cancellation policy"; FAQs go to the side's
  landing). Sign-up forms say "By signing up you agree to the Terms and
  Privacy policy"; Confirm order links the cancellation policy. Phone check
  (390 px) of 38 public, buyer and seller screens: all fit, no page errors.
- **29 Nov: admin "Orders"** (`/admin/orders`, developer request; Day
  15): KPIs (total, in progress, need attention, completed with value),
  views (all, needs attention = open problem reports, waiting for seller,
  in progress, completed, cancelled), search by order number (OR-1001 or
  1001) or buyer / seller name, cursor pages, sidebar badge with the open
  problem count. Detail: both sides (links to Users, emails, phone),
  delivery address, amounts, the problem report, the full history (every
  status change and note) and the actions that fit the status now:
  **resolve a problem** (complete / cancel / close and carry on; a
  delivered order carrying on completes by itself again after 3 days),
  **cancel** (running orders; a delivered one only through its open
  problem; never a paid online order), **internal notes** (admins only).
  Resolve and cancel need a note both sides read + the admin's password,
  run in one locked transaction with the history event, audit row and the
  emails to both sides (new kinds `admin_cancelled`, `resolved`); an admin
  cancel withdraws the quotation. Buyer and seller order pages show
  "Muhrak cancelled this order" and Muhrak's decision on a problem.
  Transitions `adminCancel` / `adminComplete` in ORDER_TRANSITIONS.
  Migration `0024` (orders.problem_resolved_*, cancelled_by may be admin,
  order_events.internal, two indexes; additive). 16 service tests; local
  e2e 29/29.
- **29 Nov: admin "Users"** (`/admin/users`, developer request; part of
  Day 15): every buyer and seller account; search by name or email,
  filter by role and status (active, email not verified, suspended), cursor
  pages; detail page with account facts (joined, email verified, last
  sign-in, devices signed in, seller company and verification), activity
  (quote requests, orders, orders still running) and the admin history.
  Actions: **suspend** and **reinstate** (reason 10-500 plain characters +
  the admin's password again; one transaction with the audit row and the
  user's email), **sign out of all devices**, **send password reset link**
  (the normal reset email; refused while suspended). Suspended accounts:
  refresh tokens revoked, every request with an older access token refused
  at once (`requireAuth` checks `isUserSuspended`, 30 s cache cleared on
  suspend), login answers 403 `account_suspended` only after the right
  password, a suspended seller is hidden from the directory, store page,
  product results, quote requests and quotations. Running orders are not
  changed (the dialog warns the admin). Admins are never listed or
  changed. Migration `0023` (users.suspended_at/reason/by + two indexes,
  additive). 14 + 2 service tests; local e2e 38/38.
- **29 Nov: buyer Settings page** (`/buyer/settings`, developer request):
  change name; email shown read-only (changing it needs its own
  verification, not built); change password (current one required, 5 wrong
  tries then locked, all other sessions signed out, this device gets a new
  session under the refresh lock, "password changed" email with a reset
  link); sign out of all devices. API: `PATCH /v1/auth/account/profile`,
  `POST /v1/auth/account/password`, `POST /v1/auth/account/sign-out-everywhere`
  (buyer and seller tokens only, side must match, our origins only, rate
  limited). 14 service tests; local e2e 32/32. The seller side can reuse
  `features/account/settings-page.tsx` (`side="seller"`) when wanted.
- **29 Nov (developer decision): no commission on orders for now** (may
  be added later). Cash orders record fee 0 (`createOrder`); the seller's
  order screen shows no commission line. Online orders (phase 2) keep
  `PLATFORM_FEE_BP`. Day 15 is now admin only (orders, problem reports,
  suspend user, AI switch).
- **28 Nov (developer decision): launch with cash on delivery**, online
  payment becomes phase 2 (after launch, or earlier if the gateway is
  approved). Launch moved to Sun 6 Dec. New days in PLAN.md: Day 13 (29
  Nov) cash on delivery orders, Day 14 fulfilment, Day 15 commission and
  admin, Day 16 legal and finish, Days 17-20 security, production, real
  run, launch. The Day 12 payment code stays, switched off.
- Developer decisions needed for Day 13-15 (PLAN.md decisions 6, 8, 9,
  10): cancellation policy, commission during the test, auto-complete
  days, seller confirms each cash order.

- Day 12 API is done (22 Nov, a day late). Next: the web pages for it
  (buyer Confirm order from a quotation, the fake test-checkout page,
  "checking payment", buyer and seller order lists), then Day 13: the
  real gateway (needs the developer's choice and sandbox keys).
- Staging: migration `0019` (orders, payments, ledger, append-only
  triggers) runs on the next deploy. New optional variables:
  `PLATFORM_FEE_BP` (default 500), `PAYMENT_PROVIDER` (default `none`, so
  staging cannot take payments until set). Do NOT set `fake` on the live
  site; on staging only with `ALLOW_FAKE_PAYMENTS=true` and a
  `FAKE_PAYMENT_SECRET`.
- Developer to confirm the Day 12 defaults: fee 5% of the items subtotal
  from the seller's share, 24 h to pay, address per order.
- Developer to confirm: the Muhrak contact lines on the PDF
  (`MUHRAK_CONTACT` in `quotation.pdf.ts`, from the reference), and the
  Day 11 defaults listed in the Day 11 section.
- Before launch: a PAID Gemini key (`GEMINI_TIER=paid`); set the AI
  variables on Railway.
- Without the key, Day 11 (Send quote; the `quote` transition already
  exists in `RFQ_TRANSITIONS`) needs no outside service. Day 10 (Stream
  Chat) needs a Stream account.
- Local note: a `pnpm dev` left running since 14 Nov (port 4000) shares the
  local job queue and uses the real Resend key; stop it before local tests
  so it does not take test emails.

**Developer actions, payment (start now):** choose and apply to a payment
gateway (merchant approval can take 1-2 weeks), and ask the gateway and a
lawyer whether Muhrak may hold buyers' money until delivery. See
"Decisions needed" in `docs/PLAN.md`.

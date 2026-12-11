# Manufacturer migration from the old muhrak.com

Moving the manufacturers (brands) and their products from the old
muhrak.com site into Muhrak as admin-managed manufacturers. How managed
manufacturers work in the app (data model, API, admin console, buyer side)
is in `PROGRESS.md`, under "Admin-managed manufacturers and the muhrak.com
import (11 Dec 2026)".

Only brand and product data comes over. No customer, order or personal
data is imported.

## Status (11 Dec 2026)

| Step | State |
|---|---|
| Admin console: Manufacturers section and Import page | Done (commits 9a44768, 843e3b0) |
| Batch 01 (10 brands, 178 products) built and tested locally | Done |
| Batch 01 on staging | Imported, then removed at the developer's request; to be run again |
| Missing data filled from the web (rounds 0 to 6) | Done |
| One merged file of all manufacturers | Done: `Muhrak root/manufacturers-enriched.csv` |
| Build the remaining batches from the merged file | Next |
| Import the batches on staging and check them | After that |

## Files (outside the repo)

All in `C:\Users\misfa\Codes\Muhrak root\`:

- `manufacturers-enriched.csv`: **the result.** One row per old
  manufacturer (630), with what the import should do with it and the best
  data found. Read the columns below.
- `import-batches\manufacturers-current.csv`: what the old site had, before
  enrichment.
- `import-batches\batch-01\`: the first batch (`manifest.json` + images),
  built by `import-batches\build_batch.py`.
- `import-batches\enrichment\`: one CSV per round (`round-00-batch01.csv`,
  `round-01.csv` to `round-06.csv`) and the scripts that made them:
  - `read_sites.py` reads each maker's own website (home page plus its
    contact and about pages) and collects phone numbers and address lines.
  - `curate_roundNN.py` holds the reviewed result for each manufacturer of
    that round.
  - `merge_enriched.py` merges everything into `manufacturers-enriched.csv`.
    To run it again:
    `python -I merge_enriched.py "<Muhrak root>\import-batches" "<Muhrak root>\manufacturers-enriched.csv"`.
- `import-batches\staging-orphan-files-batch-01.txt`: 610 image files left
  in the staging bucket after batch 01 was removed. The app's AWS key cannot
  delete files, so someone with bucket rights has to remove them.

## `manufacturers-enriched.csv` columns

| Column | Meaning |
|---|---|
| `legacy_id` | Brand id on the old site. The import key is `muhrak.com:brand:<id>`. |
| `company_name`, `products` | Name and number of products on the old site |
| `import_action` | `import`; `skip: duplicate of <id>`; `skip: not a manufacturer`; `skip: no products`; `check: ...` |
| `website` | Best website found. Empty if the old one was only a directory or shop listing. |
| `phone`, `phone_source` | Head-office phone and where it came from: `own site`, `official page` or `2 sources` |
| `country`, `city` | ISO country code and city |
| `note` | Why a field is empty, or what was changed |
| `enrichment_round` | Which round filled the row (0 = batch-01 pilot) |
| `website_on_old_site`, `phone_on_old_site`, `status_on_old_site`, `logo_file`, `logo_found`, `about` | Kept from the old site |

An empty cell means nothing reliable was found. The buyer side shows it as
"Not available".

## Results

630 manufacturers on the old site:

| `import_action` | Count |
|---|---|
| import | 585 |
| check (possible duplicate) | 1 |
| skip: duplicate | 5 |
| skip: not a manufacturer | 2 |
| skip: no products | 37 |

The 586 manufacturers to import (585 plus the one to check) have 13,967
products on the old site.

| Field | Found | Share |
|---|---|---|
| Website | 497 | 85% |
| Country | 476 | 81% |
| Phone | 288 | 49% |
| City | 201 | 34% |

Phone coverage is lower because many small Korean makers list no phone on
their site, or have no working website at all.

### Duplicates and exclusions

- Same company listed twice. Import the kept id only; the duplicate's data
  has already filled gaps in the kept row.

  | Duplicate | Kept |
  |---|---|
  | 168 LI MING | 32 Liming |
  | 435 GENIUS TOOLS | 147 |
  | 489 EHWA DIAMOND | 58 |
  | 493 AUSTEM | 74 |
  | 490 UNICO GLOBAL | 82 |

- Not manufacturers: 160 made-in-china.com and 165 alibaba.com
  (marketplaces).
- To check before import: 6 DOOSAN may be the same as 405 DOOSAN. Compare
  their products, then import them as one manufacturer or two.

## Rules used to fill missing data

1. A phone is used only if it comes from the maker's own website, an
   official page of the maker, or two independent listings that agree.
   A phone from one listing is not used; the `note` says so.
2. Use the head office. Regional or branch pages (a US, India or Korea
   office of a foreign maker) are not used for the head office phone.
3. Phones are written in international format (`+82 31 ...`). Fax numbers,
   registration numbers and placeholders such as 02-123-4567 are dropped.
4. A city is used only when a source shows it.
5. The country comes from the address, the phone's country code, the
   maker's own domain (`.co.kr`, `.co.jp`, `.de`) or a Korean directory
   listing.
6. Directory or shop pages are not the maker's website: komachine,
   faparts, ec21, made-in-china, Mouser, naver, issuu and dealer pages.
   They were removed from `website`.
7. Ambiguous brand names were taken in the heavy-equipment sense, and the
   `note` says so. For example, VOLVO is taken as Volvo Construction
   Equipment and HITACHI as Hitachi Construction Machinery.

## Next steps

1. Re-run batch 01 on staging and check it in the admin console and on the
   buyer side. The admin address `muhrak-admin.vercel.app` must be added
   back in Vercel first (Settings → Domains).
2. Decide the batch size. The import rate limit is 2,000 requests per
   15 minutes:
   - With that limit: about 28 small batches.
   - With a higher limit for the admin import: about 10 bigger batches.
3. Optional: one more search in Korean for the makers still without a
   phone. Expected gain is about 10 to 15%.
4. Build the batches from `manufacturers-enriched.csv` with
   `build_batch.py`. Only rows marked `import` (and the checked DOOSAN)
   are built. Then import them one at a time and check each.
5. Remove the 610 orphan files of batch 01 from the staging bucket.

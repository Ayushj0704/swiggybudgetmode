# Budget Mode - student prototype

<p>
  <img src="assets/brand/swiggy-logo.webp" alt="Swiggy" width="210" />
</p>

**One line:** Tell us your budget. We show the meals whose **final payable** fits - after items, delivery fee, platform fee, GST and the best valid coupon.

A mobile-first student concept prototype for **Swiggy Food for Thought 2.0**. It demonstrates one complete simulated journey:

**Budget picker → Craving search + chips + diet → Results → Cart and bill → “Order placed (simulated)”**

> **Demo uses sample data.** This is an independent student concept, not affiliated with or endorsed by Swiggy. All restaurants, menus, prices and coupons in the default app are sample data. There are no real orders, payments, accounts or backend in the submitted sample path. An optional localhost sidecar in `mcp-bridge/` can test real Swiggy MCP data when you explicitly opt in; it never places an order or takes payment.

<p align="center">
  <img src="docs/screenshots/budget.png" width="24%" alt="Budget screen" />
  <img src="docs/screenshots/craving.png" width="24%" alt="Craving search screen" />
  <img src="docs/screenshots/results.png" width="24%" alt="Meal results screen" />
  <img src="docs/screenshots/bill.png" width="24%" alt="Receipt-style bill screen" />
</p>

## Highlights

- **Final-payable-first ranking.** Every meal is sorted by how close its full bill is to the budget - not by item price alone.
- **Search that composes.** Free-text search works alongside craving chips and the veg / non-veg filter. Sample mode searches the full local dataset.
- **Clear money language.** Cards say “₹9 left in your ₹200 budget” or “Exactly at your budget”. “₹1 left” means the final payable is ₹1 below the cap - it is not a discount.
- **Receipt-style bill.** Item total, delivery fee, platform fee, GST, best valid coupon, final total and budget headroom are shown line by line.
- **Honest modes.** Sample mode is default. Live Swiggy MCP is opt-in, local-only, capped, consent-gated and never exposes order or payment tools.
- **Deployable static app.** Local app needs no build step. Vercel uses a tiny copy script to publish only `dist/`; Netlify and GitHub Pages configs are included.
- **Evidence, labelled.** The 65-response concept-test CSV is **synthetic**, not real field evidence. The two hostel-student interviews are separate qualitative inputs.
- **Tested logic.** 47 automated tests: 13 sample-mode/UI-independent tests plus 34 bridge/server/OAuth/live-helper tests.

## Screenshots

| Search with suggestions | No-match state | Simulated done |
|---|---|---|
| <img src="docs/screenshots/search.png" width="230" alt="Search suggestions" /> | <img src="docs/screenshots/empty.png" width="230" alt="No results state" /> | <img src="docs/screenshots/done.png" width="230" alt="Simulated confirmation" /> |

More screenshots are in [`docs/screenshots/`](docs/screenshots/). The food photos are local sample photography with credits in [`assets/food/CREDITS.md`](assets/food/CREDITS.md); they do not represent the invented restaurants.

## Quick start

### Option A - open `index.html` directly

Double-click `index.html` in a modern browser. No install or build step.

Some browsers block reading local JSON from `file://`. For that path, `mcpAdapter.js` includes an offline mirror of `data/restaurants.json` and uses it automatically.

### Option B - local server (recommended)

```powershell
python -m http.server 8000
# open http://localhost:8000
```

Any static server works, for example `npx serve .`. Serving over HTTP lets the adapter read `data/restaurants.json` directly.

### Option C - optional local live Swiggy MCP bridge (testing only)

```powershell
cd mcp-bridge
npm install --no-audit --no-fund
npm start
# open http://localhost:8787
```

The bridge is a separate localhost sidecar; it is not needed for the sample demo and must not be publicly deployed as-is. Full setup, environment variables, manual checkpoints, API routes, tool mapping, smoke test and live limits are in [`mcp-bridge/README.md`](mcp-bridge/README.md).

## Test

```powershell
# Sample-mode and search tests (no dependencies)
node --test tests/bill.test.js

# Bridge tests, then everything
cd mcp-bridge
npm test
npm run test:all
```

Requires Node 18+ (verified on Node v24.13.0). The sample app has **no npm dependencies**. Current result: **47 passed, 0 failed** (13 sample/search + 34 bridge/server/live-helper).

## What the app does

| Screen | What happens |
|---|---|
| **1. Budget** | Pick ₹150, ₹200 or enter a custom whole-rupee cap. |
| **2. Craving** | Search a dish, restaurant or craving; use suggestions; combine with category chips and Any / Veg / Non-veg. |
| **3. Meals** | Up to 3 valid meals, ranked closest to budget. Each card shows a local photo, offer ribbon, sample rating/time, items, final payable, “₹X left” pill, plain-language headroom line, bill mini-breakdown and an add-on only if it still fits. |
| **4. Bill** | Receipt-style lines: items, delivery fee, platform fee, GST, coupon, final total, budget headroom, budget meter and a simulated-order label. |
| **5. Done** | “Order placed (simulated)” receipt summary and Start over. No order, payment, account or backend. |

### Search behaviour

- **Sample mode:** searches restaurant names, areas/cuisines, dish names and dish categories across the full local dataset. Every whitespace token must match, so `paneer roll` works. A query combines with the selected category chip and diet filter.
- **Sample suggestions:** dish, restaurant and craving suggestions come only from the sample dataset and are clearly not live Swiggy autocomplete.
- **Live mode:** the app sends `query` to `/api/catalog?category=...&query=...`. The bridge forwards it to Swiggy MCP’s `search_restaurants` as a single query and caches it separately from category searches. Live suggestions are hidden; the capped catalog is still filtered client-side as a fallback.
- **Empty state:** a query with no match offers **Clear search** and does not suggest a misleading budget.

### Budget copy

| Situation | UI copy |
|---|---|
| Final is ₹191 against a ₹200 cap | “₹9 left” / “₹9 left in your ₹200 budget” |
| Final exactly equals the cap | “Exactly at budget” / “Exactly at your ₹191 budget” |
| Final below cap | “₹X left” / “₹X left in your ₹Y budget” |

“Left in your budget” is **headroom on the cap**, not a discount.

## Interface notes

The UI was refreshed toward a Swiggy-inspired pattern: white base, orange accent, charcoal text, dense information-first cards, food photos, offer ribbons, rating/time chips, a sticky “Show meals that fit” action, a receipt-style bill and subtle local CSS animation. The app header uses the Swiggy logo and icon from `assets/brand/` for prototype context, with an independence disclaimer in the footer. It does **not** copy Swiggy app screens, proprietary UI assets or trade dress.

- All motion is local CSS and respects `prefers-reduced-motion`.
- Fonts are system fonts; there are no external font or script dependencies.
- Images are local files in `assets/food/` and `assets/brand/`.
- Motion/component ideas were informed by ReactBits as a reference only; there is no React runtime.

## Evidence and research limits

### Synthetic concept-test dataset

File: [`data/survey-responses.synthetic.csv`](data/survey-responses.synthetic.csv) - **65 simulated rows**, every row marked `is_synthetic=TRUE`.

| Signal | Count | Share |
|---|---:|---:|
| Sometimes/definitely abandon after final bill | 45 / 65 | **69.2%** |
| Take 5+ minutes to decide | 35 / 65 | **53.8%** |
| Select reducing delivery charges | 39 / 65 | **60.0%** |
| Use coupons | 23 / 65 | 35.4% |
| Choose a cheaper restaurant | 29 / 65 | 44.6% |
| Budget Mode acceptance: Yes + Maybe | 51 / 65 | **78.5%** |

Acceptance split: Yes 17 (26.2%) · Maybe 34 (52.3%) · No 14 (21.5%).

**Important:** these are synthetic concept-test numbers, not real student responses. Use them only with the synthetic-data caveat. In particular, 35/65 is **53.8%**, not 60%; 39/65 is 60.0%.

### Two interviews

Two anonymised hostel-student interviews (hostel residents, CSE) are separate qualitative inputs, not part of the 65. One student checks the total only on the final payment screen; the other flagged late-night delivery to the hostel gate. Neither is representative.

### Evidence verdicts

- **Supported directionally:** price pain, delivery-charge sensitivity, acceptance interest.
- **Partial:** offers/minimum-order issues; coupon use is 23/65, not a majority.
- **Time supported, reason not established:** 35/65 take 5+ minutes.
- **Not tested by the survey:** hostel-gate/late-delivery - interviews only.

Full detail, arithmetic and the real field-study plan: [`docs/RESEARCH.md`](docs/RESEARCH.md).

## What is simulated

In the default app, everything is simulated and labelled:

- **All 6 restaurants and 30 menu items** are invented; names, prices, categories and diet labels are sample data.
- **All fees, GST rates, free-delivery minimums and 4 coupons** are sample data: `BUDGET50`, `STUDENT20`, `ROLLS30`, `CHAI15`.
- **Bills, matches, rankings and add-on suggestions** are calculated from that sample data.
- **Ratings and delivery times on cards** are illustrative sample values, not real Swiggy data.
- **The confirmation screen** says “Order placed (simulated)”. Nothing is sent anywhere; no payment is taken; no account is created.
- **No login, backend, database or analytics** is needed for sample mode. Refreshing resets the state.

`data/restaurants.json` has top-level `"simulated": true`. The header says **Demo uses sample data** on every screen and the footer repeats the boundary.

In the optional live bridge mode, the header switches to **Live Swiggy data · order placement simulated**. Restaurants, menus, live cart totals and applicable coupons come from Swiggy MCP. Order placement stays simulated: the bridge exposes no order/payment tool, and live quotes do mutate the test account’s Swiggy cart as described in [`mcp-bridge/README.md`](mcp-bridge/README.md).

## Deployment

**Short answer:** the static sample app can be deployed to Vercel, Netlify or GitHub Pages today. The live MCP mode should stay local for submission; a public live bridge would need a secure multi-user design first.

- `vercel.json` + `package.json` + `scripts/build-vercel.mjs` - forces Framework Preset Other and copies only the static app files into `dist/` for Vercel. The local app itself still needs no build step.
- `.vercelignore` - excludes `mcp-bridge/`, tests, docs, deck and `dist/` from the public sample deploy.
- `netlify.toml` - publish root, basic headers.
- `.nojekyll` - GitHub Pages.

If Vercel reports `No entrypoint found in /vercel/build/mcp-bridge`, confirm Root Directory is the repo root (not `mcp-bridge`), Framework Preset is **Other**, and redeploy the latest commit. See the troubleshooting section in [`DEPLOYMENT.md`](DEPLOYMENT.md).

Full steps, post-deploy checklist and the live-mode security boundary: [`DEPLOYMENT.md`](DEPLOYMENT.md).

## File structure

```text
.
├── index.html                     # 5 screens; loads mcpAdapter.js then app.js
├── style.css                      # Swiggy-inspired local UI, search, motion; no external assets
├── app.js                         # pure budgeting/search logic + browser UI
├── mcpAdapter.js                  # the only sample-data reader; search suggestions + live seam
├── assets/
│   ├── brand/                     # Swiggy logo/icon + source and trademark note
│   └── food/                      # local sample photos + CREDITS.md
├── data/
│   ├── restaurants.json           # sample dataset: 6 restaurants, 30 items, 4 coupons
│   └── survey-responses.synthetic.csv  # 65 synthetic concept-test rows (not field evidence)
├── assets/food/                   # local sample photos + CREDITS.md
├── tests/bill.test.js             # 13 sample/search tests using node:test
├── mcp-bridge/                    # optional localhost live-testing sidecar
│   ├── server.mjs                 # static app + same-origin /api/* + /auth/*; query-aware catalog
│   ├── budget-api.mjs             # catalog, address, guarded cart-quote flow
│   ├── mcp-client.mjs             # SDK Streamable HTTP session, tool allowlist, parser
│   ├── oauth.mjs                  # OAuth 2.1 + PKCE + dynamic client registration
│   ├── config.mjs                 # environment-driven bridge settings
│   ├── scripts/live-smoke.mjs     # read-only-by-default live smoke test
│   └── tests/                     # 34 mock-based bridge tests
├── docs/
│   ├── RESEARCH.md                # evidence, synthetic caveat, interview limits, field-study plan
│   ├── PRESENTATION-CONTENT.md    # 10-slide content + speaker notes + Q&A + org-limit checklist
│   ├── DEMO-SCRIPT.md             # timed demo, exact numbers, failure fallback
│   └── screenshots/               # UI screenshots used in README and deck
├── deck/
│   ├── slides.md                  # 10-slide deck text
│   ├── slides.html                # print-to-PDF source
│   └── slides.pdf                 # 10-slide, 16:9 PDF export (~1.6 MB)
├── scripts/build-vercel.mjs       # Vercel-only: copies 13 static files to dist/
├── package.json                   # root build script for Vercel; no dependencies
├── vercel.json / netlify.toml / .nojekyll / .vercelignore
├── DEPLOYMENT.md
└── README.md
```

## Dataset (`data/restaurants.json`)

- **6 restaurants**, each with **5 items** (30 items total), covering `rice`, `rolls`, `snacks`, `sweets`, `beverages`.
- Each restaurant has `delivery_fee`, `platform_fee`, `gst_percent`, `free_delivery_min` and per-item `price`, `diet` (`veg` / `non-veg`), `category`.
- **4 coupons**: `BUDGET50` (flat ₹50, min order ₹149, cap ₹50, all), `STUDENT20` (20%, min order ₹99, cap ₹40, all), `ROLLS30` (flat ₹30, min order ₹129, Roll Junction only), `CHAI15` (15%, min order ₹79, cap ₹20, Campus Chai Point only).

### Affordability check

**Definition:** any non-empty subset of one restaurant’s menu items, no repeated item; a single item counts. Individually, the cheapest meal is a single Cutting Chai from Campus Chai Point at ₹52 including fees; the cheapest with a coupon is Bun Maska + Filter Coffee at ₹107 with `CHAI15`.

| Measure (all 186 combinations) | Count | Share |
|---|---:|---:|
| Under ₹200 with fees, **before coupon** | 74 / 186 | **39.8%** |
| Under ₹200 after the best valid coupon | 106 / 186 | 57.0% |
| Under ₹150 after the best valid coupon | 68 / 186 | 36.6% |

If “combination” means only 1–2 item meals, shares are higher: 66.7% under ₹200 with fees only, 85.6% with the best coupon. The canonical figure here is the all-non-empty-subsets one.

## Core logic

### Bill formula

```text
final = item_total + delivery_fee + platform_fee + gst(item_total) - best_coupon_discount
```

- `gst(item_total) = round(item_total * gst_percent / 100)` (whole rupees).
- `delivery_fee = 0` when `item_total >= free_delivery_min`, else the restaurant’s delivery fee.
- Coupon valid when `item_total >= min_order` and `applies_to` is `"all"` or this restaurant.
  - flat: `min(value, max_discount, item_total)`
  - percent: `min(round(item_total * value / 100), max_discount, item_total)`
- The **best valid coupon** (largest discount) is applied automatically; coupons do not stack.
- These are prototype modelling rules, not claims about Swiggy’s real fees or tax rules.

### Meals, filters and ranking

- **Meals:** every non-empty subset of a restaurant’s items (31 per restaurant; 186 total).
- **Category filter:** meal contains at least one item in the chosen category. `Anything` skips this.
- **Diet filter:** `Any` skips; `Veg` requires every item veg; `Non-veg` requires at least one non-veg item (veg sides allowed).
- **Search:** every query token must match restaurant name/area/cuisine, dish name, or dish category label. Category chip and diet still apply.
- **Budget filter:** the final payable must be `<= budget`.
- **Rank:** closest to budget first, then highest item total, then largest discount, then ids. **Show up to 3 cards.**
- **No results:** `nearestWorkingBudget` is the cheapest final among meals matching the same search, craving and diet. The empty state says “Nothing fits ₹X…” and offers that budget. If nothing matches at any price, it says so and offers **Clear search** / **Change filters**.

### Add-on suggestion

A cheap add-on is suggested only when:

1. The meal’s item total is within ₹30 below the free-delivery minimum (`0 < free_delivery_min - item_total <= 30`).
2. The add-on is an unused item at the same restaurant; in `Veg` mode it must be veg.
3. Adding it reaches the free-delivery minimum.
4. Recomputing the new bill with the best valid coupon keeps `new final <= budget`.

Candidates are tried cheapest-first; at most one suggestion. Example: at Campus Chai Point, Filter Coffee (₹40) + Chocolate Brownie (₹99) is ₹10 short of free delivery; adding Cutting Chai (₹20) unlocks free delivery and brings the final from ₹149 to ₹123 at a ₹150 budget.

### Optional concept: Hostel Pool

Not built in this prototype. It remains an optional layer to try only after the core Budget Mode works - friends pool an order to split fees and reach the free-delivery minimum. Swiggy already has group ordering, so it is a fee-saving matching layer, not a new group-cart feature.

## `mcpAdapter.js` - the Swiggy MCP seam

`mcpAdapter.js` is the **only** file that reads restaurant/coupon data. Sample functions carry the comment `// Production: replace with the matching Swiggy MCP tool call`.

| Export | Today (simulated) | Production replacement |
|---|---|---|
| `searchRestaurants(filters)` | Local restaurants, optionally filtered by `category`, `diet`, `restaurantId`, `query`. | Confirmed Swiggy MCP restaurant discovery/search tool. |
| `getSearchSuggestions(query, limit)` | Sample-only dish/restaurant/craving suggestions. | Not used in live mode unless a real autocomplete capability is confirmed. |
| `getMenu(restaurantId)` | One restaurant with items, fees, GST and free-delivery minimum. | Confirmed menu/restaurant-details tool. |
| `applyCoupon(restaurantId, itemTotal, code?)` | Validates a code or picks the best valid coupon. | Confirmed offers/coupons tool; re-validate at bill time. |
| `getBill({ restaurantId, itemIds, items, couponCode })` | Computes item total, fees, GST, discount and final. | Confirmed priced-bill/quote tool, or compose from confirmed calls. |
| `getLiveCatalog`, `getLiveQuote`, `getLiveStatus`, … | Localhost bridge only, opt-in. | Bridge routes in `mcp-bridge/server.mjs`. |

Notes:

- Sample functions do not claim or call MCP tools. Live helpers call the localhost bridge’s same-origin `/api/*` routes only when served by `mcp-bridge/server.mjs` and opted in. On `file://` or plain static hosting, `getLiveStatus()` returns `null` and the UI is unchanged.
- The offline mirror inside `mcpAdapter.js` is only used when `fetch` is blocked. If you edit `data/restaurants.json`, update the mirror too, or serve over HTTP.
- **Safety seam:** `mcp-bridge/budget-api.mjs` normalizes live data and runs the guarded quote flow; `mcp-bridge/mcp-client.mjs` allowlists read/cart/coupon tools and blocks order/payment tools before any network call. Live totals come from `quote.pricing.toPay` and coupon fields returned by the bridge, never from sample bill math.

## Optional live MCP flow

1. Start the bridge and open `http://localhost:8787`; it starts in sample mode.
2. Connect Swiggy MCP in the live bar. Complete Swiggy OAuth on Swiggy’s page. Tokens stay in bridge memory only; restarting signs you out.
3. Choose a saved delivery address. Phone numbers are stripped.
4. Click **Use live data**, set budget, search/craving and diet, then **Show meals**. The UI fetches a capped live catalog and verifies candidates with real cart quotes (max 8 quote attempts, max 3 meals).
5. Approve replacing a non-empty cart. Live quotes write test items into your real Swiggy cart; nothing is written until you click **Replace cart and show live meals**. Only use a test account/cart you are willing to replace.
6. Review the live bill and simulated confirmation. No order/payment tool is exposed. Clear test items in Swiggy afterwards.
7. Without the browser: `cd mcp-bridge && npm run smoke` is read-only by default; a live quote requires `--quote restaurantId=itemId,itemId --confirm-replace-cart`.

## Known limitations

- **Research is early:** no real field survey has run. The 65-row CSV is synthetic; the two interviews are qualitative and small.
- **Sample data is static:** no live catalog, price changes, hours or expired coupons in sample mode. Ratings and delivery times are illustrative.
- **Live MCP is optional and capped:** at most 6 open restaurants per catalog request, 8 quote candidates and 3 shown meals; variant/out-of-stock/unknown-diet items are skipped; add-ons are sample-only; budgets above the ₹1,000 cart cap are rejected; every live quote writes test items to the real Swiggy cart. Access is subject to Swiggy allowlisting/staging.
- **Live search is not full Swiggy autocomplete:** suggestions are sample-only and hidden in live mode; live search depends on what `search_restaurants` returns.
- **Public live mode is not safe as-is:** tokens are memory-only, single-session; a hosted bridge needs encrypted storage, per-user isolation, OAuth callback allowlist, CSRF protection, rate limits and multi-user testing.
- **No backend or persistence in sample mode:** refresh resets the journey; no login, account, order history or payment.
- **GST simplification:** applied to item total only, rounded to the nearest rupee. Real fee/tax treatment may differ.
- **Meal definition:** all non-empty subsets; no portion/calorie/group-size limits, so some combinations are larger than one student might eat alone.
- **Some filter combinations are empty:** the sample has no non-veg snacks, sweets or beverages; these states are handled honestly.
- **Hostel-gate/late-delivery and Hostel Pool** are not built. The first is interview context; the second is an optional concept.
- **Accessibility:** semantic buttons, labels, `aria-expanded`, live regions, keyboard-friendly suggestions and focus outlines are included, but no formal audit has been done.

## Presentation and docs

- [`docs/PRESENTATION-CONTENT.md`](docs/PRESENTATION-CONTENT.md) - revised 10-slide content pack with speaker notes, Q&A, evidence limits, selection-strengthening points and an **assumed** organisation-limit checklist (verify the real rulebook).
- [`docs/RESEARCH.md`](docs/RESEARCH.md) - synthetic dataset, arithmetic, interview limits, real-study plan.
- [`docs/DEMO-SCRIPT.md`](docs/DEMO-SCRIPT.md) - 6–8 minute demo script, exact sample numbers and fallback.
- [`deck/slides.md`](deck/slides.md) / [`deck/slides.html`](deck/slides.html) / [`deck/slides.pdf`](deck/slides.pdf) - 10-slide deck, 16:9, ~1.6 MB PDF.
- [`DEPLOYMENT.md`](DEPLOYMENT.md) - static deployment steps and the live-mode boundary.

**Before submitting:** confirm your organisation’s actual slide limit, file-size cap, time limit, template, event name, team name and member details. This repo assumes 10 slides, 16:9, under 10 MB and 6–8 minutes, but those are assumptions, not verified rules.

## References and credits

- **Swiggy MCP / Builders Club documentation** - live-mode integration surface and cart limits.
- **`g3vind/swiggy-clone`** - GitHub UI/IA reference: <https://github.com/g3vind/swiggy-clone>
- **Dribbble food-ordering patterns** - visual inspiration only: <https://dribbble.com/tags/food-ordering>
- **ReactBits** - motion inspiration only; no React runtime: <https://reactbits.dev/>
- **Food images** - local sample photography; see [`assets/food/CREDITS.md`](assets/food/CREDITS.md).
- **Swiggy brand assets** - logo and icon for prototype context; see [`assets/brand/README.md`](assets/brand/README.md). Swiggy and the Swiggy logo are trademarks of their respective owner.
- **Synthetic survey** - [`data/survey-responses.synthetic.csv`](data/survey-responses.synthetic.csv); not field evidence.
- **Interviews** - two anonymised hostel-student conversations; separate qualitative inputs.

## Independence

Budget Mode is an independent student concept. It is not affiliated with, sponsored by or endorsed by Swiggy. The Swiggy name and logo are used only to identify the problem context and the optional MCP integration; no Swiggy app screens or trade dress are copied.

# Swiggy Budget Mode — student prototype

**One line:** Tell us your budget, get meals that fit it, final bill included.

A mobile-first prototype for **Swiggy Food for Thought 2.0** (submission due 22 Dec 2026). It demonstrates one complete simulated journey:

**Budget picker → Craving picker → Results → Cart and bill → "Order placed (simulated)"**

> **Demo uses sample data.** This is a student concept prototype, not affiliated with or endorsed by Swiggy. All restaurants, menus, prices and coupons in the default app are made-up sample data. There are no real orders, payments, accounts or backend in the submitted prototype. An optional sidecar in `mcp-bridge/` lets you test real Swiggy MCP data locally; it is off by default and never places an order or takes payment. See [Optional live Swiggy MCP bridge](#optional-live-swiggy-mcp-bridge-testing-only).

---

## How to run

### Option A — open `index.html` directly
Double-click `index.html` (or drag it into a modern browser). No install or build step is needed.

Some browsers block reading local JSON from `file://`. For that path, `mcpAdapter.js` carries an offline mirror of `data/restaurants.json` and uses it automatically, so the app still works when opened from disk.

### Option B — local server (recommended)
Serving the folder lets the adapter read `data/restaurants.json` with `fetch`:

```bash
python -m http.server 8000
# open http://localhost:8000
```

Any static server works (for example `npx serve .`).

### Interface notes

The 5 screens use a warm, mobile-first visual refresh with a compact step rail, budget-usage meters, receipt-style bills, loading skeletons and motion cues. Animations (screen/card stagger, chip pop, meter fill, total reveal, live-status pulse and confirmation confetti) are implemented locally in CSS and respect `prefers-reduced-motion`. [ReactBits](https://reactbits.dev) was used as an animation/component reference only; there is no React runtime, external asset or font dependency.

### Automated tests

```bash
node --test tests/bill.test.js
```

Requires Node 18+ (verified on Node v24.13.0). The default app and its 9 tests have **no npm dependencies** to install.

### Option C — optional live Swiggy MCP bridge (testing only)

```bash
cd mcp-bridge
npm install --no-audit --no-fund
npm start
# open http://localhost:8787
```

The bridge is a separate localhost sidecar; it is not needed for the submitted sample demo. Full setup, environment variables, manual checkpoints, API routes, tool mapping, smoke test and live limits are in [`mcp-bridge/README.md`](mcp-bridge/README.md).

Stepwise connection procedure and **manual checkpoints**:

1. **Start the bridge** with the commands above and open `http://localhost:8787`. It starts in sample mode (`Demo uses sample data`).
2. **Connect Swiggy MCP** in the live bar. **Manual checkpoint:** complete Swiggy's OAuth sign-in with your phone number and OTP on Swiggy's page. Tokens stay in bridge memory only. If production/localhost registration is not allowlisted for your access, use the staging base URL or redirect URI approved by Swiggy (`SWIGGY_MCP_BASE_URL`, `SWIGGY_REDIRECT_URI`).
3. **Choose a saved delivery address** in the address panel. **Manual checkpoint:** pick the address yourself (the API only exposes labels and address lines; phone numbers are stripped). Add an address in the Swiggy app first if the list is empty.
4. **Click Use live data**, set budget, craving and diet, then **Show meals**. The UI fetches a capped live catalog and verifies candidates with real Swiggy cart quotes (max 8 quote attempts, max 3 displayed meals). Only verified returned totals are shown.
5. **Approve replacing a non-empty cart.** **Manual checkpoint:** live quotes write test items into your real Swiggy cart. If the cart already has items, nothing is written until you click **Replace cart and show live meals**. Review the card and approve only with a test account/cart you are willing to replace. Change address, Start over, switch to sample data or reconnect resets this approval.
6. **Review the live bill and simulated confirmation.** No order or payment tool is exposed; **Order placed (simulated)** is the end. **Manual cleanup:** clear test items left in your Swiggy cart.
7. **Verify without the browser** (after sign-in and address selection): `cd mcp-bridge && npm run smoke`. It is read-only by default; testing a live quote requires `--quote restaurantId=itemId,itemId --confirm-replace-cart` because it writes the real cart.

Automated bridge checks (mock OAuth/MCP, no Swiggy account needed):

```bash
cd mcp-bridge
npm test           # 33 bridge/server/UI-helper tests
npm run test:all   # plus the 9 original sample-mode tests
```

---

## File structure

```text
.
├── index.html              # 5 screens, plain HTML, loads mcpAdapter.js then app.js
├── style.css               # warm mobile-first UI, local motion, no external assets or fonts
├── app.js                  # pure budgeting logic + browser UI (exports pure functions for tests)
├── mcpAdapter.js           # the only file that reads data; the MCP seam
├── data/
│   └── restaurants.json    # simulated dataset: 6 restaurants, 30 items, 4 coupons
├── tests/
│   └── bill.test.js        # 9 automated tests using node:test
├── mcp-bridge/             # optional localhost live-testing sidecar (not needed for sample demo)
│   ├── server.mjs          # static app + same-origin /api/* + /auth/* routes
│   ├── budget-api.mjs      # live catalog, address and guarded cart-quote flow
│   ├── mcp-client.mjs      # SDK Streamable HTTP session, tool allowlist, result parser
│   ├── oauth.mjs           # OAuth 2.1 + PKCE + dynamic client registration
│   ├── config.mjs          # environment-driven bridge settings
│   ├── scripts/live-smoke.mjs  # read-only-by-default live smoke test
│   └── tests/              # 33 mock-based bridge tests (oauth, api, server, smoke, live helpers)
├── deck/
│   ├── slides.md           # 5-slide business case text
│   └── slides.pdf          # exported 5-slide deck
└── README.md
```

---

## What is simulated

In the default app, everything is simulated, explicitly:

- **All six restaurants and all 30 menu items** are invented; names, prices, categories and veg/non-veg labels are sample data.
- **All fees, GST rates, free-delivery minimums and all four coupons** are sample data (including `BUDGET50`, `STUDENT20`, `ROLLS30`, `CHAI15`).
- **Bills, meal matches and add-on suggestions** are calculated from that sample data.
- **The confirmation screen** says "Order placed (simulated)". No order is sent anywhere; no payment is taken; no account is created or needed.
- **No login, backend, database or analytics.** Refreshing the page resets the state.

`data/restaurants.json` has top-level `"simulated": true`; the UI shows a small **"Demo uses sample data"** tag in the header on every screen and notes it in the footer and key screens.

In the optional live bridge mode, the header tag switches to **"Live Swiggy data · order placement simulated"**, and restaurants, menus, live cart totals and applicable coupons come from Swiggy MCP. Order placement is still simulated: the bridge exposes no order/payment tool, and live quotes do mutate the test account's Swiggy cart as described above.

---

## Dataset (`data/restaurants.json`)

- **6 restaurants**, each with **5 items** (30 items total), covering all five categories: `rice`, `rolls`, `snacks`, `sweets`, `beverages`.
- Each restaurant has `delivery_fee`, `platform_fee`, `gst_percent`, `free_delivery_min` and per-item `price`, `diet` (`veg` / `non-veg`), `category`.
- **4 coupons**: `code`, `type` (`flat` / `percent`), `value`, `min_order`, `max_discount`, `applies_to` (`all` or a restaurant id).
  - `BUDGET50` (flat Rs 50, min order Rs 149, cap Rs 50, all restaurants)
  - `STUDENT20` (20%, min order Rs 99, cap Rs 40, all restaurants)
  - `ROLLS30` (flat Rs 30, min order Rs 129, cap Rs 30, Roll Junction only)
  - `CHAI15` (15%, min order Rs 79, cap Rs 20, Campus Chai Point only)

### Affordability check (how the "roughly 40%" target is met)

**Definition used:** a combination is any non-empty subset of one restaurant's menu items, with no repeated item; a single item counts. Individually, the cheapest meal is a single Cutting Chai from Campus Chai Point at Rs 52 including fees; the cheapest meal with a coupon applied is Bun Maska + Filter Coffee (also Campus Chai Point) at Rs 107 with `CHAI15`.

| Measure (all 186 combinations) | Count | Share |
|---|---|---|
| Under Rs 200 with fees added, **before coupon** | 74 / 186 | **39.8%** |
| Under Rs 200 after automatically applying the best valid coupon | 106 / 186 | 57.0% |
| Under Rs 150 after the best valid coupon | 68 / 186 | 36.6% |

So roughly 40% of combinations are affordable at Rs 200 once fees are added; coupons can only improve that. Rs 150 and Rs 200 both return matches (the demo shows the top 3). For example, at Rs 200 the top three meals all land at Rs 195; at Rs 150 the top three land at Rs 149.

> If you prefer "combination" to mean only 1–2 item meals, the shares are higher (66.7% under Rs 200 with fees only, 85.6% with the best coupon). The canonical figure in this repo is the all-non-empty-subsets one above.

---

## Core logic

### Bill formula

```text
final = item_total + delivery_fee + platform_fee + gst(item_total) - best_coupon_discount
```

- `item_total` = sum of item prices in the meal.
- `gst(item_total)` = `round(item_total * gst_percent / 100)` (whole rupees).
- `delivery_fee` = **Rs 0** when `item_total >= free_delivery_min` (free delivery), otherwise the restaurant's `delivery_fee`.
- Coupon is valid when `item_total >= min_order` and `applies_to` is `"all"` or this restaurant's id.
  - flat: discount = `min(value, max_discount, item_total)`
  - percent: discount = `min(round(item_total * value / 100), max_discount, item_total)`
- The **best valid coupon** (largest discount) is applied automatically. Coupons do not stack.
- These are prototype modelling rules, not claims about Swiggy's real fees or tax rules.

### Meals, filters and ranking

- **Meals:** every non-empty subset of a restaurant's items (31 per restaurant; 186 total).
- **Category filter:** the meal must contain at least one item in the chosen category. `Anything` skips this.
- **Diet filter:** `Any` skips it; `Veg` requires every item to be veg; `Non-veg` requires at least one non-veg item (veg sides are allowed).
- **Show only meals where `final <= budget`.**
- **Rank:** closest to budget first (largest `final` not above budget), then highest value (largest `item_total` for the same final bill), then larger discount, then ids for a deterministic order. **Show up to 3 cards.**
- **No results:** `nearestWorkingBudget` is the cheapest `final` among meals matching the same craving and diet. The empty state says: **"Nothing fits Rs X. Try Rs Y."** with a button that reruns at Rs Y. If no meal matches the craving/diet at any price, the screen says so and asks the student to change filters (no misleading budget is suggested).

### Add-on suggestion

A cheap add-on is suggested for a displayed meal only when all of these hold:

1. The meal's item total is **within Rs 30 below** the restaurant's free-delivery minimum (`0 < free_delivery_min - item_total <= 30`).
2. The add-on is an unused item at the same restaurant; in `Veg` mode it must be veg.
3. Adding it reaches the free-delivery minimum.
4. Recomputing the new bill (with the best valid coupon for the new total) keeps **`new final <= budget`**.

Candidates are tried cheapest-first and at most one is suggested. Example: at Campus Chai Point, Filter Coffee (Rs 40) + Chocolate Brownie (Rs 99) is Rs 10 short of free delivery; adding Cutting Chai (Rs 20) unlocks free delivery and brings the final bill from Rs 149 to Rs 123 at a Rs 150 budget. The student can open the bill with or without the add-on.

### Optional add-on: Hostel Pool

Not built in this prototype. It is pitched in the deck as an optional layer to try **only after the core Budget Mode works** — friends pool an order to split fees and reach the free-delivery minimum. Swiggy already has group ordering, so it is positioned as a fee-saving matching layer, not a new group-cart feature.

---

## `mcpAdapter.js` — the Swiggy MCP seam

`mcpAdapter.js` is the **only** file that reads restaurant/coupon data. The default sample app calls its four core sample functions. Each carries the comment:

```js
// Production: replace with the matching Swiggy MCP tool call
```

| Export | What it does today (simulated) | Production replacement |
|---|---|---|
| `searchRestaurants(filters)` | Returns restaurants from the local dataset, optionally filtered by `category`, `diet` or `restaurantId`. | Wire to the confirmed Swiggy MCP capability for restaurant discovery/search. |
| `getMenu(restaurantId)` | Returns one restaurant with its items, fees, GST and free-delivery minimum. | Wire to the confirmed Swiggy MCP capability for menu/restaurant details. |
| `applyCoupon(restaurantId, itemTotal, code?)` | Validates a given code, or picks the best valid coupon for the order. Returns `{ valid, code, discount, reason }`. | Wire to the confirmed Swiggy MCP capability for offers/coupons; re-validate at bill time so expired or withdrawn coupons are rejected. |
| `getBill({ restaurantId, itemIds, items, couponCode })` | Computes item total, delivery fee, platform fee, GST, coupon discount and final total. Returns a full breakdown. | Wire to the confirmed Swiggy MCP capability for a priced bill/quote, or compose it from the confirmed menu and coupon calls. |

Notes:

- **The sample functions do not claim or call MCP tools.** Optional live testing is isolated behind separate `getLive*` / `logoutLive` helpers in `mcpAdapter.js`, which call the localhost bridge's same-origin `/api/*` routes only when the app is served by `mcp-bridge/server.mjs` and the user opts in. The confirmed tool names live only in the bridge. On `file://` or plain static HTTP hosting, `getLiveStatus()` returns `null` and the UI is unchanged.
- The adapter works in the browser (plain `<script>`) and in Node (`require`) with the same code.
- **Filename lookup for `file://`:** `mcpAdapter.js` embeds a mirror of `data/restaurants.json` used only when `fetch` is unavailable or blocked (for example, opening `index.html` from disk). If you edit `data/restaurants.json`, update that mirror too — or serve the folder over HTTP, where the JSON file is read directly.
- **Bridge safety seam:** `mcp-bridge/budget-api.mjs` normalizes live data and runs the guarded quote flow; `mcp-bridge/mcp-client.mjs` allowlists read/cart/coupon tools and blocks order/payment tools before any network call. Live UI totals come from `quote.pricing.toPay` and coupon fields returned by the bridge, never from sample bill math.

---

## Known limitations

- **Research is early and small:** only informal interviews with 2 students (hostel residents, CSE). No survey, no percentages and no representative sample; the deck says so.
- **All data is simulated in the default app:** no live Swiggy catalogue, prices, fees, coupons, delivery estimates or availability. Changing prices or expired coupons are not modelled in sample mode.
- **Live MCP is optional and capped:** the submitted prototype does not need or run the bridge. Live mode via `mcp-bridge/` is a localhost testing sidecar only, limited to 6 open restaurants per catalog request, at most 8 quote candidates and 3 shown meals; variant/out-of-stock/unknown-diet items are skipped, add-on suggestions are sample-only, budgets above the Rs 1,000 cart cap are rejected, and every live quote writes test items to the real Swiggy cart. It never places an order or takes payment. Access is subject to Swiggy allowlisting/staging.
- **No backend or persistence:** refreshing resets the journey; there is no login, account, order history or payment.
- **GST simplification:** GST is applied to the item total only and rounded to the nearest rupee; the brief's formula (`gst(item_total)`) is followed. Real-world fee/tax treatment may differ and is not asserted here.
- **Meal definition:** all non-empty subsets of a restaurant's menu are considered; there are no portion, calorie or group-size limits, so some combinations are larger than one student might eat alone.
- **Filter combinations can be empty:** the sample dataset has no non-veg snacks, sweets or beverages, so Veg/Non-veg filters are handled honestly with a "change filters" message rather than a misleading budget.
- **Ranking tie-breaks are our own:** closest to budget, then highest item total, then discount, then ids. "Highest value" is represented by item total.
- **No live delivery features:** delivery time, rider tracking, restaurant hours, ratings, late-night hostel-gate handoff (deliberately out of scope because it follows college rules) and promotions are not modelled.
- **Hostel Pool is not built:** it is an optional concept in the deck only.
- **Impact figures are illustrative:** no pilot has run yet; revenue, cost and benefit figures are ASSUMPTIONs listed below.
- **Accessibility:** semantic buttons, labels, `aria-pressed`, live regions and focus outlines are included, but no formal accessibility audit has been done.

---

## Assumptions (review list)

Items marked **ASSUMPTION** in the deck and docs (no others are claimed as facts):

1. **ASSUMPTION — impact example, Slide 4:** 1,000 extra orders × Rs 175 average order value × 20% commission rate = **Rs 35,000 extra revenue**. All three inputs are illustrative placeholders, and **20% is not an official Swiggy figure**.
2. **ASSUMPTION — pilot cost estimate, Slide 5:** about **Rs 1,00,000** for a one-campus pilot — **Rs 60,000** coupon/offer subsidy, **Rs 15,000** campus activation and **Rs 25,000** measurement incentives. This is not a Swiggy quote; re-quote before approval.
3. **Proposed benefit, not measured, Slide 3:** "fewer abandoned carts" for restaurants and "steadier order flow" for delivery partners are benefits to validate in the pilot, not measured results.

Research statements ("about Rs 150–200 per order", Student 1 and Student 2 findings) come only from the informal interviews with 2 students; no other respondents, sample sizes or percentages are invented.

---

## Tests — `tests/bill.test.js`

Run: `node --test tests/bill.test.js`. Plain Node test runner, no dependencies. 9 tests:

1. Bill total without a coupon (item total + delivery fee + platform fee + GST).
2. Bill total with a coupon (flat and percent), including free delivery changing the math.
3. Best valid coupon selected automatically.
4. Coupon below its `min_order` is rejected and not applied.
5. `max_discount` respected for percent coupons.
6. Meal exactly at budget is shown; the same meal at Rs 1 over budget is hidden.
7. Ranking: closest to budget first, then highest value; results capped at 3.
8. No-results case returns the nearest working budget and that budget actually works; no budget is returned when the filters match nothing at any price.
9. Add-on suggested only when the new final total stays within budget (and not when the gap is more than Rs 30).

Optional bridge tests: `cd mcp-bridge && npm test` (33 tests against mock OAuth/MCP objects and localhost HTTP). `npm run test:all` also runs the 9 sample tests above. `npm run smoke` tests a real running bridge; see [`mcp-bridge/README.md`](mcp-bridge/README.md).

---

## Deck

- Text: `deck/slides.md` — 5 slides, each with a headline, 3–5 short bullets and a one-line visual suggestion.
- PDF: `deck/slides.pdf` — exported 5-slide version.

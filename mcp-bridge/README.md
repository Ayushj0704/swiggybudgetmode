# Budget Mode - optional local Swiggy MCP bridge

This folder is an **optional testing sidecar**. The submitted prototype in the parent folder stays sample-only by default: open `index.html` or serve the root folder statically and nothing here runs or is needed.

When you serve the root app through this bridge (`http://localhost:8787`), the same UI gets a small **live bar** at the top. You can connect a Swiggy account, pick a saved delivery address and test **real Swiggy restaurants, menus, cart totals and coupons** against a capped candidate list. **Order placement stays simulated.** The bridge exposes no order or payment tool.

> Not affiliated with or endorsed by Swiggy. Swiggy MCP access is invite/allowlist-gated and governed by Swiggy's terms. Use a test account where possible.

---

## What the bridge does

```text
Browser (index.html + app.js + mcpAdapter.js)
        │  same-origin /api/*  (127.0.0.1 only; POST needs X-Budget-Mode: live)
        ▼
mcp-bridge/server.mjs  ──  OAuth 2.1 + PKCE + DCR, tokens in memory only
        │  Streamable HTTP (POST /food) using @modelcontextprotocol/sdk 1.32.3
        ▼
https://mcp.swiggy.com/food   (or a staging/override URL)
```

- **Server binding:** `127.0.0.1` only (default port `8787`).
- **Static app:** serves only `index.html`, `style.css`, `app.js`, `mcpAdapter.js`, `data/restaurants.json` and the allowlisted local images in `assets/brand/` and `assets/food/`; no directory listing, no `.env`, no tokens.
- **OAuth callback:** `http://localhost:8787/auth/callback` by default. Registration/client metadata and PKCE verifier/state stay in the bridge process; tokens are never stored in `localStorage`/cookies, written to disk or logged. Access tokens are refreshed in memory.
- **No order/payment tools:** only the allowlisted tools below are reachable. `place_food_order` (and any payment/order-like tool) is blocked before any network call.
- **Default-mode protection:** sample mode remains untouched on `file://`, plain static hosting, or the bridge when you have not clicked **Use live data**. While signed in but using sample data, the header tag still says **"Demo uses sample data"**.

### Allowlisted MCP tools

```text
get_addresses
search_restaurants
get_restaurant_menu
search_menu            (optional helper)
update_food_cart
get_food_cart
fetch_food_coupons
apply_food_coupon
```

Required set (connection fails clearly if missing): `get_addresses`, `search_restaurants`, `get_restaurant_menu`, `update_food_cart`, `get_food_cart`, `fetch_food_coupons`, `apply_food_coupon`.

Read-only startup check is `tools/list`; order placement, checkout and payment tools are never called. SDK requests follow the official OAuth 2.1 + PKCE metadata discovery flow (`/.well-known/oauth-authorization-server`), dynamic client registration (`/auth/register`), authorization (`/auth/authorize`) and token endpoint (`/auth/token`).

---

## Setup and start

Requires **Node.js 20+** (verified on Windows with Node v24.13.0, npm 11.6.2) and network access to Swiggy's MCP server.

```bash
cd mcp-bridge
npm install --no-audit --no-fund   # installs pinned @modelcontextprotocol/sdk 1.32.3
npm start
```

Open **http://localhost:8787**. The bridge prints the URL, MCP host and OAuth callback.

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `MCP_BRIDGE_PORT` | `8787` | Localhost port. The default redirect URI follows it. |
| `SWIGGY_MCP_BASE_URL` | `https://mcp.swiggy.com` | MCP/OAuth host. For staging use `https://mcp-staging.swiggy.com` if Swiggy gives you staging access. |
| `SWIGGY_MCP_PATH` | `/food` | Streamable HTTP server path. |
| `SWIGGY_REDIRECT_URI` | `http://localhost:<port>/auth/callback` | OAuth redirect URI. It must be accepted by your Swiggy OAuth client/registration. |
| `SWIGGY_SCOPE` | `mcp:tools` | OAuth scope. |
| `SWIGGY_CLIENT_NAME` | `Budget Mode local bridge` | Name sent during dynamic client registration. |
| `SWIGGY_ACCESS_TOKEN` / `SWIGGY_REFRESH_TOKEN` | empty | Optional pre-issued tokens for a controlled test. They stay in memory, are never logged by the bridge and never reach the browser. Prefer OAuth because tokens expire. |
| `MCP_CART_CAP` | `1000` | Builders Club live cart cap in rupees, enforced on the returned total. |
| `MCP_MAX_RESTAURANTS` | `6` | Maximum open restaurants returned per catalog request. |
| `MCP_MAX_MENU_PAGES` | `6` | Maximum page requests per restaurant menu. |
| `MCP_MAX_QUOTE_ITEMS` | `5` | Maximum allowed line items in a quote request (UI candidates use at most 3). |
| `MCP_MAX_COUPONS` | `12` | Maximum coupons applied while searching for the best live total. |
| `MCP_MENU_CONCURRENCY` | `3` | Parallel menu requests while building the catalog. |
| `MCP_CATALOG_TTL_MS` | `300000` | Catalog/restaurant cache lifetime per selected address/category/query. |
| `SWIGGY_HTTP_TIMEOUT_MS` / `SWIGGY_TOOL_TIMEOUT_MS` | `20000` / `25000` | Per-request timeouts. |

PowerShell staging example:

```powershell
$env:SWIGGY_MCP_BASE_URL = "https://mcp-staging.swiggy.com"
npm start
```

> **Production access caveat:** production MCP/OAuth may reject dynamically registered localhost clients unless your Swiggy access/application allowlists a redirect such as `/access` or `http://localhost:8787/auth/callback`. Staging access is invite-based. If metadata discovery, registration or authorize fails, confirm with Swiggy which host, redirect URI and client registration method your access supports before changing code.

---

## Manual checkpoints - what only you can do

The bridge and UI handle the coding, but the following steps need you in the browser (and, where noted, in the Swiggy app):

1. **Start and open the bridge.**
   Run `npm start` in `mcp-bridge/` and open **http://localhost:8787**. The page starts in normal sample mode (`Demo uses sample data`), with a live bar saying **"Optional live bridge · not connected"**.

2. **Sign in to Swiggy (phone + OTP).**
   Click **Connect Swiggy MCP**. The bridge opens Swiggy's OAuth page. **Manual checkpoint:** enter your phone number and OTP and approve access there. The browser returns to `http://localhost:8787/?auth=connected`. Tokens stay in bridge memory.
   - If sign-in fails, the bridge shows a readable error page. Restart or retry from the live bar.
   - If the page reports `authenticated` but MCP connection failed, use **Retry connection** or **Disconnect** and connect again.

3. **Choose a delivery address.**
   After sign-in the bridge opens the saved-address list (label + address line only; phone numbers are stripped). **Manual checkpoint:** click a serviceable saved address. You can change it later with **Change address**. You can also choose it by ID with the smoke script's `--address <id>`.
   - If no addresses exist, add one in the Swiggy app and reload the list.

4. **Enter live mode.**
   Click **Use live data**, choose a budget, craving and diet, then **Show meals**. The header tag changes to **"Live Swiggy data · order placement simulated"** and the bar says live MCP is active.

5. **Approve replacing a non-empty Swiggy cart.**
   Live prices are verified by writing test item combinations to your **real Swiggy cart**. The bridge first reads your current cart:
   - **Empty cart:** no replacement prompt; the first test quote fills it with test items.
   - **Non-empty cart:** the UI stops and shows how many items are there. **Manual checkpoint:** review it and click **Replace cart and show live meals** only if you agree that those items will be replaced. Nothing is written before you click.
   - After **Start over**, an address change, switching to sample data or reconnecting, the UI checks again and asks before replacing a non-empty cart. Within one live run after you approve, later candidate quotes for the same search replace only the test items the run itself just wrote.

6. **Review results and bill.**
   Up to 3 verified meals are shown, each with a real `to_pay` from a live Swiggy cart quote, labelled capped/non-exhaustive. **View live bill** shows the actual live item total, delivery charge, taxes & charges, optional packaging fee, coupon and final total. Totals are never computed from sample fees.

7. **Simulated confirmation and cleanup.**
   **Place order** leads to **"Order placed (simulated)"**. No order was placed and no payment was taken because no order/payment tool exists in the bridge. **Manual cleanup:** your Swiggy cart may still hold the last test combination; clear it in the Swiggy app if you do not want it. Use **Use sample data** or **Disconnect** in the live bar at any time.

---

## Smoke test from the terminal

With the bridge running and you already signed in and address-selected in the browser:

```bash
npm run smoke
```

By default this is **read-only**: status, saved addresses, current cart summary and one capped catalog fetch. It never calls the quote/update tools.

Optional explicit steps:

```bash
# Choose an address by ID (manual choice):
npm run smoke -- --address <saved-address-id>

# Verify one real cart quote. This WRITES the test combination to your real
# Swiggy cart (replacing what is there). Only run it if you approve that.
npm run smoke -- --quote <restaurantId>=<itemId>,<itemId> --confirm-replace-cart
```

Exit codes: `0` pass; `2` manual checkpoint needed (not signed in, no address, or missing `--confirm-replace-cart`); `1` smoke failure.

The script verifies `orderPlacement: "simulated"` and fails if the bridge reports any order/payment-like tool name. It never calls an order tool.

---

## HTTP API (same-origin only)

All routes are on `http://localhost:8787`. POST routes require `Content-Type: application/json`, `X-Budget-Mode: live`, and (when a browser sends `Origin`) a same-origin `Origin`. Requests with a non-localhost `Host` are rejected. No CORS headers are served. Logs include only route, status, code and timing - never tokens, OTPs, phone numbers or request bodies.

| Route | Purpose |
|---|---|
| `GET /auth/start` | Starts OAuth 2.1 + PKCE; redirects to Swiggy's authorize page. |
| `GET /auth/callback` | Handles the OAuth callback, stores tokens in memory, ensures the MCP session, resets per-account caches and redirects to `/?auth=connected`. On failure renders a readable HTML error page. |
| `GET /api/status` | `{ok, liveBridge, authenticated, connected?, authStartUrl, mcpHost, serverPath, cartCap, selectedAddressId, orderPlacement:"simulated", toolNames?, missingTools?, error?}`. |
| `GET /api/addresses` | Saved addresses with labels/address lines only; no phone numbers. |
| `POST /api/address/select` | Body `{addressId}`. Must be called explicitly; selecting an address resets caches and any cart-consent state in the browser. |
| `GET /api/catalog?category=all\|rice\|rolls\|snacks\|sweets\|beverages&query=<text>` | Capped, cached catalog of open restaurants and safe orderable items for the selected address. When `query` is present, the bridge sends it to `search_restaurants` as a single query and caches it separately from category searches. Includes `category`, `query`, `queriesUsed`, `warnings` and `omissions`. |
| `GET /api/cart` | Current live cart summary: `{itemCount, restaurantName, toPay, hasItems}`. |
| `POST /api/quote` | Body `{restaurantId, itemIds, confirmReplaceCart?}`. Runs the guarded quote flow; returns `{ok, quote}` or a structured error. |
| `POST /api/logout` | Clears the bridge's in-memory tokens, selected address, caches and MCP session. |

Error JSON shape:

```json
{ "ok": false, "error": { "code": "CART_REPLACEMENT_REQUIRED", "message": "...", "details": {} } }
```

Important codes: `AUTH_REQUIRED` (401), `ADDRESS_REQUIRED` (409), `CART_REPLACEMENT_REQUIRED` (409, with `details.currentCart`), `CART_CAP_EXCEEDED` (422, with `details.cartCap`/`toPay`), `ITEM_NOT_ORDERABLE` (422), `CART_MISMATCH` (502), `INVALID_CART_RESPONSE` (502), `MCP_TOOL_ERROR`, `MCP_CONNECTION_ERROR`, `RATE_LIMITED`, `LIVE_UNAVAILABLE`.

### Quote flow (how a bill is verified)

`POST /api/quote` (`BudgetApi.quote`) does the following for one candidate meal:

1. Validate `restaurantId` and `itemIds` (no duplicates, within `MCP_MAX_QUOTE_ITEMS`) against the normalized live menu. Variant-only (`hasVariants: true`), unavailable/out-of-stock, missing-price and unknown-diet items are never offered or quoted.
2. Call `get_food_cart`.
3. If the current live cart is non-empty and `confirmReplaceCart !== true`, stop with `CART_REPLACEMENT_REQUIRED` and the current cart summary. **No write is made.**
4. Write the test items with `update_food_cart`.
5. Read the resulting cart back with `get_food_cart`.
6. Fetch coupons with `fetch_food_coupons`; only `applicable: true` coupons are considered (Swiggy returns COD-only offers; `id` is the code).
7. Try applicable coupons via `apply_food_coupon`, accept only a matching `couponApplied` with a positive discount, keep the best final total, and reapply the best coupon if needed.
8. Finish with a final `get_food_cart`; that returned cart is the source of truth for every displayed money value (`pricing.itemTotal`, `deliveryCharge`, `taxesAndCharges`, optional `packagingFee`, `toPay`, `coupon`). Totals above `MCP_CART_CAP` are rejected with `CART_CAP_EXCEEDED`.

The browser calls this route for at most **8** ordered candidates per search and shows at most **3** meals that fit. If no quote fits, it reports the cheapest actually verified total above budget (when one exists); it never invents a cheaper price.

---

## Live mode limits (intentional)

- **Capped, not exhaustive:** catalog covers at most `MCP_MAX_RESTAURANTS` (default 6) open restaurants via a few category search queries, or one user query when `query` is supplied; each menu is normalized to safe, no-variant, in-stock, priced, known-diet items; candidates use at most 3 items per meal and at most 8 quote attempts. Large menus or restaurants requiring variants/add-ons are skipped. Searching real names uses conservative keyword buckets (`search_menu` is used as a helper when available). Free-text search from the UI is forwarded as-is to `search_restaurants`, so live search is limited by what that tool returns and is not a full Swiggy autocomplete.
- **Live cart side effects:** every quote attempt writes test items to the selected real Swiggy cart. Nothing is ordered or paid, but the cart is modified. The cart cap is Rs 1,000 for Swiggy Builders Club access; larger live budgets are rejected in the UI.
- **No live add-on suggestions:** the sample mode's free-delivery add-on feature is sample-only. Live mode suggests no add-ons.
- **No order placement:** there is no `place_food_order` or payment wiring; confirmation is a simulation. Real ordering is deliberately out of scope and would require a separate product/security review and explicit user approval.
- **Coupons:** only live `fetch_food_coupons` results returned as applicable are applied; if coupon lookup fails for a quote, the bill says coupons could not be checked for that quote.
- **Data shape drift:** schemas are normalized defensively. If Swiggy changes payload shapes, tools may fail with readable errors or safely skip items; adjust `normalizeMenu`, `normalizeAddress`, `extractCart` only after inspecting real payloads. Never invent menu IDs, prices, fees or coupons.
- **No persistence:** tokens/selected address/catalog cache live only in the bridge process memory. Restarting the bridge signs you out. Refreshing the browser resets the journey and cart-consent state.
- **Access:** production/localhost allowlisting and staging invitations are controlled by Swiggy, not this repo.

---

## Tests

```bash
cd mcp-bridge
npm test          # 34 mock-based tests: OAuth, API/domain, tool allowlist, server, smoke script, UI helpers
npm run test:all  # the above + the 13 sample-mode tests
```

All tests run against local mock OAuth/MCP objects and temporary localhost servers; no Swiggy account or network call to Swiggy is needed.

- `tests/oauth.test.mjs` - discovery, DCR, PKCE state, callback exchange, state reuse/expiry, refresh/rotation, denied callback, env tokens, missing tokens.
- `tests/api.test.mjs` - menu/address/cart normalization, catalog cache, quote consent/coupon/cap flow, parser behavior, tool allowlist.
- `tests/live-client.test.mjs` - capped live candidate builder, ordering, real-quote-only result ranking, no-match nearest verified total, consent propagation and partial failures.
- `tests/server.test.mjs` - static allowlist/security headers, Host/Origin/header checks, API and OAuth routes, error mapping, request size limits, smoke script read-only/consent behavior.

For the real end-to-end test, use the manual checklist above and `npm run smoke`.

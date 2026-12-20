#!/usr/bin/env node
/*
 * Safe live smoke test for the optional Budget Mode bridge.
 *
 * It talks only to the bridge's own HTTP API and never calls an order or
 * payment tool (none is exposed). By default it is read-only: status,
 * saved addresses, catalog and cart summary. A cart quote writes test items
 * into the real Swiggy cart, so it runs only when you pass both
 * `--quote restaurantId=itemId,itemId` and `--confirm-replace-cart`.
 *
 * Manual checkpoints exit with code 2 and explain what the user must do:
 *   - complete Swiggy OAuth in the browser (phone + OTP),
 *   - select a delivery address,
 *   - confirm replacing a non-empty cart before any quote.
 */
import path from "node:path";
import { pathToFileURL } from "node:url";

const MANUAL_EXIT = 2;

class ManualCheckpoint extends Error {}
class SmokeFailure extends Error {}

function parseArgs(argv) {
  const out = {
    url: process.env.BUDGET_BRIDGE_URL || "http://127.0.0.1:8787",
    address: null,
    category: "all",
    quote: null,
    confirmReplaceCart: false
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--url") out.url = argv[++i];
    else if (arg === "--address") out.address = argv[++i];
    else if (arg === "--category") out.category = argv[++i];
    else if (arg === "--quote") out.quote = argv[++i];
    else if (arg === "--confirm-replace-cart") out.confirmReplaceCart = true;
    else if (arg === "--help" || arg === "-h") out.help = true;
    else throw new SmokeFailure(`Unknown argument: ${arg}`);
  }
  if (!out.url) throw new SmokeFailure("--url needs a value.");
  out.url = out.url.replace(/\/+$/, "");
  if (!["all", "rice", "rolls", "snacks", "sweets", "beverages"].includes(out.category)) {
    throw new SmokeFailure("--category must be all, rice, rolls, snacks, sweets or beverages.");
  }
  if (out.quote) {
    const match = /^([^=]+)=([^,]+(?:,[^,]+)*)$/.exec(out.quote);
    if (!match) {
      throw new SmokeFailure("--quote must look like restaurantId=itemId,itemId");
    }
    out.quote = {
      restaurantId: match[1].trim(),
      itemIds: match[2].split(",").map((id) => id.trim()).filter(Boolean)
    };
    if (!out.quote.restaurantId || !out.quote.itemIds.length) {
      throw new SmokeFailure("--quote must include a restaurant ID and at least one item ID.");
    }
  }
  return out;
}

function helpText() {
  return [
    "Budget Mode live bridge smoke test",
    "",
    "Usage: npm run smoke -- [options]",
    "",
    "  --url <url>                 Bridge URL (default http://127.0.0.1:8787)",
    "  --address <id>              Select this saved address before catalog checks",
    "  --category <name>           all | rice | rolls | snacks | sweets | beverages (default all)",
    "  --quote <restaurant>=<ids>  Verify one real cart quote; WRITES to your Swiggy cart",
    "  --confirm-replace-cart      Required with --quote; confirms any cart replacement",
    "",
    "Without --quote this script is read-only. It never places an order or pays.",
    "Exit code 2 means a manual checkpoint is needed (OAuth, address, cart consent)."
  ].join("\n");
}

async function request(base, pathname, options = {}) {
  const headers = { Accept: "application/json" };
  let body;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    headers["X-Budget-Mode"] = "live";
    body = JSON.stringify(options.body);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 120000);
  let response;
  let text;
  try {
    response = await fetch(base + pathname, {
      method: options.method || "GET",
      headers,
      body,
      cache: "no-store",
      signal: controller.signal
    });
    text = await response.text();
  } catch (error) {
    if (error && error.name === "AbortError") {
      throw new SmokeFailure(`Bridge request timed out: ${pathname}`);
    }
    throw new SmokeFailure(
      `Could not reach the bridge at ${base}. Start it with "cd mcp-bridge && npm start".`
    );
  } finally {
    clearTimeout(timer);
  }
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new SmokeFailure(`Bridge returned non-JSON for ${pathname} (HTTP ${response.status}).`);
  }
  if (!response.ok || !data || data.ok === false) {
    const info = (data && data.error) || {};
    const code = info.code || "HTTP_" + response.status;
    if (code === "AUTH_REQUIRED") {
      throw new ManualCheckpoint(
        "Swiggy sign-in is required or expired. Open the bridge URL in a browser and click Connect Swiggy MCP (phone + OTP)."
      );
    }
    if (code === "ADDRESS_REQUIRED") {
      throw new ManualCheckpoint(
        "Choose a delivery address first in the browser's live bar, or pass --address <id>."
      );
    }
    if (code === "CART_REPLACEMENT_REQUIRED") {
      throw new ManualCheckpoint(
        "Your Swiggy cart has items. Review them in Swiggy and re-run with --confirm-replace-cart only if you agree to replace them."
      );
    }
    throw new SmokeFailure(`${pathname}: ${code} - ${info.message || "request failed"}`);
  }
  return data;
}

function assertNoOrderTools(status) {
  if (status.orderPlacement !== "simulated") {
    throw new SmokeFailure("Bridge status does not report orderPlacement = simulated.");
  }
  const tools = Array.isArray(status.toolNames) ? status.toolNames : [];
  const forbidden = tools.filter((name) => /order|payment|checkout/i.test(String(name)));
  if (forbidden.length) {
    throw new SmokeFailure(`Bridge exposed order/payment-like tools: ${forbidden.join(", ")}`);
  }
}

function summarizeCatalog(catalog) {
  const restaurants = Array.isArray(catalog.restaurants) ? catalog.restaurants : [];
  const counts = { restaurants: restaurants.length, menuItems: 0, categories: {} };
  for (const restaurant of restaurants) {
    const items = Array.isArray(restaurant.items) ? restaurant.items : [];
    counts.menuItems += items.length;
    for (const item of items) {
      counts.categories[item.category] = (counts.categories[item.category] || 0) + 1;
    }
  }
  return { counts, names: restaurants.slice(0, 5).map((r) => r.name) };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(helpText());
    return;
  }
  console.log(`Budget Mode live bridge smoke: ${args.url}`);

  let status = await request(args.url, "/api/status");
  if (!status.liveBridge) {
    throw new SmokeFailure("The URL answered, but it is not the Budget Mode live bridge.");
  }
  assertNoOrderTools(status);
  console.log(`  status: authenticated=${status.authenticated === true} connected=${status.connected !== false}`);
  console.log(`  MCP: ${status.mcpHost || "unknown"}${status.serverPath || ""} · orderPlacement=simulated`);
  console.log(`  cart cap: Rs ${status.cartCap || 1000}`);

  if (!status.authenticated) {
    throw new ManualCheckpoint(
      `Not connected to Swiggy. Open ${args.url} in a browser and click Connect Swiggy MCP, then complete phone + OTP on Swiggy's page.`
    );
  }
  if (status.connected === false) {
    throw new SmokeFailure(
      `Bridge is authenticated but the MCP session failed: ${status.error || "unknown connection error"}`
    );
  }

  if (args.address) {
    const selected = await request(args.url, "/api/address/select", {
      method: "POST",
      body: { addressId: args.address }
    });
    console.log(`  selected address: ${selected.selectedAddressId}`);
    status = await request(args.url, "/api/status");
  }

  const addressData = await request(args.url, "/api/addresses");
  console.log(`  saved addresses: ${Array.isArray(addressData.addresses) ? addressData.addresses.length : 0}`);
  if (status.selectedAddressId) {
    const chosen = (addressData.addresses || []).find((a) => a.id === status.selectedAddressId);
    console.log(`  selected address: ${chosen ? chosen.label + " - " + chosen.addressLine : status.selectedAddressId}`);
  } else {
    throw new ManualCheckpoint(
      "No delivery address is selected. In the browser live bar click Use live data and pick an address, or re-run with --address <id>."
    );
  }

  const cart = await request(args.url, "/api/cart");
  console.log(
    `  current live cart: ${cart.itemCount || 0} item(s)` +
      (cart.restaurantName ? ` from ${cart.restaurantName}` : "") +
      (typeof cart.toPay === "number" ? ` · Rs ${cart.toPay}` : "")
  );

  const catalog = await request(args.url, "/api/catalog?category=" + encodeURIComponent(args.category));
  const summary = summarizeCatalog(catalog);
  console.log(
    `  live catalog (${args.category}): ${summary.counts.restaurants} open restaurant(s), ${summary.counts.menuItems} safe orderable item(s), capped and non-exhaustive`
  );
  if (catalog.category) console.log(`    category returned: ${catalog.category}`);
  if (summary.names.length) console.log(`    sample restaurants: ${summary.names.join("; ")}`);
  if (summary.counts.restaurants === 0) {
    console.log("    note: no open restaurants came back for this address/category (not treated as an error).");
  }
  if (Array.isArray(catalog.warnings) && catalog.warnings.length) {
    console.log(`    warnings: ${catalog.warnings.length} (some data was skipped safely)`);
  }

  if (args.quote) {
    if (!args.confirmReplaceCart) {
      throw new ManualCheckpoint(
        "A quote writes test items into your real Swiggy cart. Re-run with --confirm-replace-cart to approve that."
      );
    }
    console.log(
      `  quoting restaurant ${args.quote.restaurantId} with items ${args.quote.itemIds.join(", ")} ` +
        "(replacing any current cart contents with this test combination)…"
    );
    const result = await request(args.url, "/api/quote", {
      method: "POST",
      body: {
        restaurantId: args.quote.restaurantId,
        itemIds: args.quote.itemIds,
        confirmReplaceCart: true
      }
    });
    const quote = result.quote || {};
    if (!quote.pricing || typeof quote.pricing.toPay !== "number" || !Number.isFinite(quote.pricing.toPay)) {
      throw new SmokeFailure("Quote response did not contain a numeric pricing.toPay.");
    }
    const cap = Number(status.cartCap) || 1000;
    if (quote.pricing.toPay > cap) {
      throw new SmokeFailure(`Quote total Rs ${quote.pricing.toPay} exceeds the cart cap Rs ${cap}.`);
    }
    console.log(`  live quote: ${quote.restaurant?.name || args.quote.restaurantId}`);
    for (const item of quote.items || []) console.log(`    - ${item.name} · Rs ${item.price}`);
    console.log(
      `    items Rs ${quote.pricing.itemTotal} + delivery Rs ${quote.pricing.deliveryCharge} + ` +
        `taxes & charges Rs ${quote.pricing.taxesAndCharges} → toPay Rs ${quote.pricing.toPay}`
    );
    console.log(
      `    coupon: ${quote.coupon ? quote.coupon.code + " (− Rs " + quote.coupon.discount + ")" : "none applicable"}`
    );
    console.log("    Your real Swiggy cart now holds this test combination. No order was placed.");
  }

  console.log("");
  console.log("PASS: live bridge smoke complete. No order or payment was placed.");
  if (!args.quote) {
    console.log("Read-only checks only; no cart items were written. Pass --quote ... --confirm-replace-cart to test a bill.");
  }
}

const invokedDirectly =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (invokedDirectly) {
  main().catch((error) => {
    if (error instanceof ManualCheckpoint) {
      console.error(`\nMANUAL CHECKPOINT: ${error.message}`);
      process.exitCode = MANUAL_EXIT;
    } else if (error instanceof SmokeFailure) {
      console.error(`\nSMOKE FAILED: ${error.message}`);
      process.exitCode = 1;
    } else {
      console.error("\nSMOKE FAILED:", error && error.message ? error.message : error);
      process.exitCode = 1;
    }
  });
}

export { parseArgs, summarizeCatalog };

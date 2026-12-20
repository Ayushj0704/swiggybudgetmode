import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { startServer } from "../server.mjs";
import { loadConfig } from "../config.mjs";
import { ApiError } from "../budget-api.mjs";
import { AuthError, OAuthError } from "../oauth.mjs";

const execFileAsync = promisify(execFile);
const SMOKE_SCRIPT = fileURLToPath(new URL("../scripts/live-smoke.mjs", import.meta.url));

function makeFakes() {
  const calls = [];
  const state = { error: null, authError: null };
  const oauth = {
    isAuthenticated: () => true,
    startAuth: async () => {
      calls.push("startAuth");
      return "https://auth.example.test/authorize?state=abc";
    },
    handleCallback: async (rawUrl) => {
      calls.push(["handleCallback", rawUrl]);
    },
    logoutLocal: () => calls.push("logoutLocal")
  };
  const mcp = {
    close: async () => calls.push("mcp.close")
  };
  const api = {
    resetSession: () => calls.push("api.resetSession"),
    async getStatus() {
      calls.push("getStatus");
      return {
        ok: true,
        liveBridge: true,
        authenticated: true,
        connected: true,
        cartCap: 1000,
        selectedAddressId: "addr-1",
        orderPlacement: "simulated",
        mcpHost: "mcp.example.test",
        serverPath: "/food",
        toolNames: ["get_addresses", "search_restaurants", "update_food_cart"]
      };
    },
    async getAddresses() {
      return {
        addresses: [
          { id: "addr-1", label: "Hostel", addressLine: "12 Road", isDefault: true },
          { id: "addr-2", label: "College", addressLine: "Block C" }
        ],
        selectedAddressId: "addr-1"
      };
    },
    async selectAddress(id) {
      calls.push(["selectAddress", id]);
      if (state.error) throw state.error;
      if (state.authError) throw state.authError;
      return { selectedAddressId: id, address: { id, label: "Hostel", addressLine: "12 Road" } };
    },
    async getCatalog({ category, query = "" }) {
      calls.push(["getCatalog", category, query]);
      if (state.error) throw state.error;
      return { ok: true, live: true, category, query, restaurants: [] };
    },
    async getCartSummary() {
      return { itemCount: 0, restaurantName: null, toPay: 0, hasItems: false };
    },
    async quote(body) {
      calls.push(["quote", body]);
      if (state.error) throw state.error;
      if (state.authError) throw state.authError;
      return {
        ok: true,
        live: true,
        verifiedAt: new Date(0).toISOString(),
        items: [
          { id: "i1", name: "Test Dish", price: 120, diet: "veg" },
          { id: "i2", name: "Test Side", price: 20, diet: "veg" }
        ],
        pricing: { itemTotal: 120, deliveryCharge: 10, taxesAndCharges: 6, toPay: 145 },
        coupon: null,
        couponDiscount: 0
      };
    },
    async logout() {
      calls.push("api.logout");
    }
  };
  return { api, oauth, mcp, calls, state };
}

async function withBridge(run) {
  const fakes = makeFakes();
  const baseConfig = loadConfig({
    MCP_BRIDGE_PORT: "0",
    SWIGGY_MCP_BASE_URL: "https://mcp.example.test",
    SWIGGY_MCP_PATH: "/food"
  });
  const bridge = await startServer({
    config: { ...baseConfig, port: 0 },
    oauth: fakes.oauth,
    mcp: fakes.mcp,
    api: fakes.api
  });
  try {
    await run({ bridge, base: `http://127.0.0.1:${bridge.port}`, fakes });
  } finally {
    await new Promise((resolve) => bridge.server.close(resolve));
  }
}

test("bridge serves the app and allowlisted static files with security headers", async () => {
  await withBridge(async ({ base }) => {
    const page = await fetch(base + "/");
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /text\/html/);
    assert.equal(page.headers.get("cache-control"), "no-store");
    assert.equal(page.headers.get("x-content-type-options"), "nosniff");
    assert.match(page.headers.get("content-security-policy"), /default-src 'self'/);
    const html = await page.text();
    assert.match(html, /id="live-bar"/);
    assert.match(html, /Demo uses sample data/);
    assert.match(html, /Connect Swiggy MCP/);

    for (const asset of [
      "/style.css",
      "/app.js",
      "/mcpAdapter.js",
      "/data/restaurants.json",
      "/assets/brand/swiggy-icon.png",
      "/assets/brand/swiggy-logo.webp",
      "/assets/food/rolls.jpg"
    ]) {
      const response = await fetch(base + asset);
      assert.equal(response.status, 200, asset);
      assert.equal(response.headers.get("cache-control"), "no-store");
    }
    for (const hidden of [
      "/README.md",
      "/tests/bill.test.js",
      "/mcp-bridge/server.mjs",
      "/package.json",
      "/assets/brand/README.md",
      "/assets/food/CREDITS.md"
    ]) {
      const response = await fetch(base + hidden);
      assert.equal(response.status, 404, hidden);
    }
  });
});

test("bridge rejects non-localhost Host headers and does not answer CORS preflight", async () => {
  await withBridge(async ({ bridge, base }) => {
    const status = await new Promise((resolve, reject) => {
      const req = http.request(
        { host: "127.0.0.1", port: bridge.port, path: "/api/status", method: "GET", headers: { Host: "evil.example" } },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        }
      );
      req.on("error", reject);
      req.end();
    });
    assert.equal(status, 403);

    const options = await fetch(base + "/api/status", {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "GET" }
    });
    assert.equal(options.status, 405);
    assert.equal(options.headers.get("access-control-allow-origin"), null);
  });
});

test("bridge exposes API routes and requires the local client header + same origin for POST", async () => {
  await withBridge(async ({ base, fakes }) => {
    const status = await fetch(base + "/api/status");
    assert.equal(status.status, 200);
    assert.equal((await status.json()).liveBridge, true);

    const addresses = await (await fetch(base + "/api/addresses")).json();
    assert.equal(addresses.ok, true);
    assert.equal(addresses.addresses[0].id, "addr-1");

    const quoted = await fetch(base + "/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId: "r1", itemIds: ["i1"] })
    });
    assert.equal(quoted.status, 403);
    assert.equal((await quoted.json()).error.code, "MISSING_CLIENT_HEADER");

    const badOrigin = await fetch(base + "/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Budget-Mode": "live", Origin: "https://evil.example" },
      body: JSON.stringify({ restaurantId: "r1", itemIds: ["i1"] })
    });
    assert.equal(badOrigin.status, 403);
    assert.equal((await badOrigin.json()).error.code, "BAD_ORIGIN");

    const good = await fetch(base + "/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Budget-Mode": "live", Origin: base },
      body: JSON.stringify({ restaurantId: "r1", itemIds: ["i1"], confirmReplaceCart: true })
    });
    assert.equal(good.status, 200);
    const goodBody = await good.json();
    assert.equal(goodBody.quote.pricing.toPay, 145);
    assert.equal(goodBody.quote.items.length, 2);
    const logged = fakes.calls.find((call) => Array.isArray(call) && call[0] === "quote");
    assert.deepEqual(logged[1], { restaurantId: "r1", itemIds: ["i1"], confirmReplaceCart: true });

    const selected = await fetch(base + "/api/address/select", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Budget-Mode": "live" },
      body: JSON.stringify({ addressId: "addr-1" })
    });
    assert.equal(selected.status, 200);
    assert.equal((await selected.json()).selectedAddressId, "addr-1");

    const catalog = await fetch(base + "/api/catalog?category=rice&query=paneer");
    const catalogJson = await catalog.json();
    assert.equal(catalogJson.category, "rice");
    assert.equal(catalogJson.query, "paneer");
    const cart = await (await fetch(base + "/api/cart")).json();
    assert.equal(cart.itemCount, 0);

    const loggedOut = await fetch(base + "/api/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Budget-Mode": "live" }
    });
    assert.equal(loggedOut.status, 200);
    assert.equal(fakes.calls.includes("api.logout"), true);
  });
});

test("bridge maps API/auth errors and rejects oversized or malformed bodies", async () => {
  await withBridge(async ({ base, fakes }) => {
    fakes.state.error = new ApiError("CART_CAP_EXCEEDED", "Too high", 422, { cartCap: 1000, toPay: 1200 });
    const capped = await fetch(base + "/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Budget-Mode": "live" },
      body: "{}"
    });
    assert.equal(capped.status, 422);
    const cappedBody = await capped.json();
    assert.equal(cappedBody.ok, false);
    assert.equal(cappedBody.error.code, "CART_CAP_EXCEEDED");
    assert.deepEqual(cappedBody.error.details, { cartCap: 1000, toPay: 1200 });

    fakes.state.error = null;
    fakes.state.authError = new AuthError("Connect again.");
    const auth = await fetch(base + "/api/address/select", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Budget-Mode": "live" },
      body: JSON.stringify({ addressId: "addr-1" })
    });
    assert.equal(auth.status, 401);
    assert.equal((await auth.json()).error.code, "AUTH_REQUIRED");

    fakes.state.authError = null;
    const badJson = await fetch(base + "/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Budget-Mode": "live" },
      body: "{not json"
    });
    assert.equal(badJson.status, 400);
    assert.equal((await badJson.json()).error.code, "INVALID_JSON");

    const large = await fetch(base + "/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Budget-Mode": "live" },
      body: JSON.stringify({ padding: "x".repeat(20_000) })
    });
    assert.equal(large.status, 413);
    assert.equal((await large.json()).error.code, "BODY_TOO_LARGE");
  });
});

test("bridge OAuth routes redirect on success, reset sessions and render readable errors", async () => {
  await withBridge(async ({ base, fakes }) => {
    const start = await fetch(base + "/auth/start", { redirect: "manual" });
    assert.equal(start.status, 302);
    assert.equal(start.headers.get("location"), "https://auth.example.test/authorize?state=abc");

    const callback = await fetch(base + "/auth/callback?code=ok&state=abc", { redirect: "manual" });
    assert.equal(callback.status, 302);
    assert.equal(callback.headers.get("location"), "/?auth=connected");
    assert.equal(fakes.calls.some((call) => Array.isArray(call) && call[0] === "handleCallback"), true);
    assert.equal(fakes.calls.includes("mcp.close"), true);
    assert.equal(fakes.calls.includes("api.resetSession"), true);

    fakes.oauth.handleCallback = async () => {
      throw new OAuthError("Code expired", { code: "TOKEN_EXCHANGE_FAILED", status: 400 });
    };
    const failed = await fetch(base + "/auth/callback?code=bad&state=abc");
    assert.equal(failed.status, 400);
    assert.match(failed.headers.get("content-type"), /text\/html/);
    assert.match(await failed.text(), /Swiggy sign-in did not finish/);
  });
});

test("live smoke script is read-only by default and requires explicit consent before a quote", async () => {
  await withBridge(async ({ base, fakes }) => {
    const readOnly = await execFileAsync(process.execPath, [SMOKE_SCRIPT, "--url", base], {
      encoding: "utf8"
    });
    assert.match(readOnly.stdout, /PASS: live bridge smoke complete/);
    assert.match(readOnly.stdout, /no cart items were written/i);
    assert.match(readOnly.stdout, /selected address: Hostel/);
    assert.equal(fakes.calls.some((call) => Array.isArray(call) && call[0] === "quote"), false);
    assert.equal(fakes.calls.some((call) => Array.isArray(call) && call[0] === "selectAddress"), false);

    await assert.rejects(
      () =>
        execFileAsync(
          process.execPath,
          [SMOKE_SCRIPT, "--url", base, "--quote", "r1=i1,i2"],
          { encoding: "utf8" }
        ),
      (error) =>
        error.code === 2 &&
        /MANUAL CHECKPOINT/.test(error.stderr) &&
        /--confirm-replace-cart/.test(error.stderr)
    );
    assert.equal(fakes.calls.some((call) => Array.isArray(call) && call[0] === "quote"), false);

    const quoted = await execFileAsync(
      process.execPath,
      [SMOKE_SCRIPT, "--url", base, "--quote", "r1=i1,i2", "--confirm-replace-cart"],
      { encoding: "utf8" }
    );
    assert.match(quoted.stdout, /toPay Rs 145/);
    assert.match(quoted.stdout, /No order or payment was placed/);
    assert.match(quoted.stdout, /Your real Swiggy cart now holds this test combination/);
    const quoteCalls = fakes.calls.filter((call) => Array.isArray(call) && call[0] === "quote");
    assert.equal(quoteCalls.length, 1);
    assert.deepEqual(quoteCalls[0][1], {
      restaurantId: "r1",
      itemIds: ["i1", "i2"],
      confirmReplaceCart: true
    });
  });
});

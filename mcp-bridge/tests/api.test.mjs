import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BudgetApi,
  ApiError,
  classifyItem,
  normalizeMenu,
  normalizeAddress,
  extractCart,
  roundRobinUnique
} from "../budget-api.mjs";
import { McpSession, McpToolError, parseToolResult } from "../mcp-client.mjs";

const CONFIG = {
  mcpUrl: "https://mcp.swiggy.com/food",
  serverPath: "/food",
  cartCap: 1000,
  catalogTtlMs: 60_000,
  maxCatalogRestaurants: 6,
  maxMenuPages: 4,
  maxQuoteItems: 5,
  maxCouponsPerQuote: 12,
  menuConcurrency: 3
};

const ITEM_LOOKUP = {
  "r1-1": { name: "Chicken Biryani", price: 189, category: "Recommended" },
  "r1-2": { name: "Veg Biryani", price: 149, category: "Recommended" },
  "r1-3": { name: "Gulab Jamun", price: 59, category: "Recommended" },
  "r1-4": { name: "Variant Biryani", price: 199, category: "Recommended" },
  "r1-5": { name: "Sweet Lassi", price: 49, category: "Beverages" },
  "r1-6": { name: "Mystery Item", price: 99, category: "Recommended" },
  "r1-7": { name: "Out of Stock Rice", price: 10, category: "Rice" },
  "r1-8": { name: "Paneer Pulao", price: 129, category: "Rice Specials" },
  "r2-1": { name: "Aloo Roll", price: 79, category: "Rolls" },
  "r2-2": { name: "Chicken Roll", price: 139, category: "Rolls" },
  "r2-3": { name: "Masala Chaas", price: 35, category: "Beverages" }
};

const MENUS = {
  "rest-1": {
    restaurant: { id: "rest-1", name: "Test Biryani House", areaName: "Campus Road", isOpen: true },
    categories: [
      {
        title: "Recommended",
        items: [
          { id: "r1-1", name: "Chicken Biryani", price: 189, isVeg: false, inStock: 1 },
          { id: "r1-2", name: "Veg Biryani", price: 149, isVeg: true, inStock: 1 },
          { id: "r1-3", name: "Gulab Jamun", price: 59, isVeg: true },
          { id: "r1-4", name: "Variant Biryani", price: 199, isVeg: true, hasVariants: true },
          { id: "r1-6", name: "Mystery Item", price: 99 },
          { id: "r1-7", name: "Out of Stock Rice", price: 10, isVeg: true, inStock: 0 }
        ]
      },
      {
        title: "Beverages",
        subcategories: [
          {
            title: "Drinks",
            items: [{ id: "r1-5", name: "Sweet Lassi", price: 49, isVeg: true }]
          }
        ]
      },
      {
        title: "Rice Specials",
        items: [{ id: "r1-8", name: "Paneer Pulao", price: 129, isVeg: true }]
      }
    ],
    totalCategories: 3,
    page: 1,
    pageSize: 8,
    hasMore: false
  },
  "rest-2": {
    restaurant: { id: "rest-2", name: "Roll Corner", areaName: "Hostel Gate", isOpen: true },
    categories: [
      {
        title: "Rolls",
        items: [
          { id: "r2-1", name: "Aloo Roll", price: 79, isVeg: true },
          { id: "r2-2", name: "Chicken Roll", price: 139, isVeg: false }
        ]
      },
      {
        title: "Beverages",
        items: [{ id: "r2-3", name: "Masala Chaas", price: 35, isVeg: true }]
      }
    ],
    hasMore: false
  }
};

function roundMoney(n) {
  return Math.round(n);
}

class MockOAuth {
  constructor() {
    this.authenticated = true;
    this.loggedOut = false;
  }
  isAuthenticated() {
    return this.authenticated && !this.loggedOut;
  }
  logoutLocal() {
    this.loggedOut = true;
  }
}

class MockMcp {
  constructor(options = {}) {
    this.calls = [];
    this.connected = false;
    this.cart = {
      items: [],
      coupon: null,
      discount: 0
    };
    this.coupons = options.coupons || ["C1", "C2", "C_ZERO", "NOT_APPLICABLE"];
    this.couponAmounts = options.couponAmounts || { C1: 35, C2: 20, C_ZERO: 0 };
    this.quoteCarts = options.quoteCarts || {};
    this.cartQueries = 0;
  }

  async ensureConnected() {
    this.connected = true;
  }
  status() {
    return { connected: true, toolNames: [], missingTools: [] };
  }
  async close() {
    this.connected = false;
  }

  _pricing() {
    const itemTotal = this.cart.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const delivery = itemTotal === 0 ? 0 : itemTotal >= 199 ? 0 : 25;
    const taxes = roundMoney(itemTotal * 0.05);
    const toPay = Math.max(0, itemTotal + delivery + taxes - this.cart.discount);
    return {
      item_total: itemTotal,
      delivery_charge: delivery,
      taxes_and_charges: taxes,
      to_pay: toPay
    };
  }

  _cartPayload() {
    return {
      data: {
        cart_id: "mock-cart-1",
        restaurant: { id: "rest-1", name: "Test Biryani House" },
        items: this.cart.items.map((item) => ({
          menu_item_id: item.menu_item_id,
          name: item.name,
          quantity: item.quantity,
          subtotal: item.price * item.quantity,
          total: item.price * item.quantity,
          final_price: item.price * item.quantity
        })),
        item_count: this.cart.items.reduce((sum, item) => sum + item.quantity, 0),
        pricing: this._pricing(),
        offers: {
          coupon_applied: this.cart.coupon,
          coupon_discount: this.cart.discount,
          free_delivery_applied: this.cart.items.length > 0 && this._pricing().delivery_charge === 0
        }
      },
      addressId: "addr-1"
    };
  }

  async callTool(name, args) {
    this.calls.push({ name, args: JSON.parse(JSON.stringify(args)) });
    if (name === "get_addresses") {
      return {
        addresses: [
          {
            id: "addr-1",
            addressLine: "12 Hostel Road",
            phoneNumber: "9999999999",
            addressCategory: "HOME",
            addressTag: "Hostel"
          },
          {
            id: "addr-2",
            addressLine: "42 College Street",
            phoneNumber: "8888888888",
            addressCategory: "OTHER"
          }
        ],
        pagination: { page: 1, pageSize: 10, total: 2, totalPages: 1, hasMore: false },
        resolution: { defaultAddressId: "addr-1", resolutionSource: "ranked_saved_address", needsUserClarification: true }
      };
    }
    if (name === "search_restaurants") {
      const byQuery = {
        biryani: [
          {
            id: "rest-1",
            name: "Test Biryani House",
            areaName: "Campus Road",
            availabilityStatus: "OPEN",
            avgRating: 4.2,
            distanceKm: 1.4,
            deliveryTimeMinutes: 28
          },
          {
            id: "rest-closed",
            name: "Sleeping Kitchen",
            availabilityStatus: "CLOSED"
          }
        ],
        rolls: [
          {
            id: "rest-2",
            name: "Roll Corner",
            areaName: "Hostel Gate",
            availabilityStatus: "OPEN"
          }
        ],
        rice: [
          {
            id: "rest-1",
            name: "Test Biryani House",
            availabilityStatus: "OPEN"
          }
        ]
      };
      return { restaurants: byQuery[args.query] || [], dishes: [] };
    }
    if (name === "get_restaurant_menu") {
      if (MENUS[args.restaurantId]) return MENUS[args.restaurantId];
      return {
        restaurant: { id: args.restaurantId, name: "Unknown Kitchen", isOpen: true },
        categories: [],
        hasMore: false
      };
    }
    if (name === "get_food_cart") {
      this.cartQueries += 1;
      if (this.quoteCarts[this.cartQueries]) {
        return this.quoteCarts[this.cartQueries];
      }
      return this._cartPayload();
    }
    if (name === "update_food_cart") {
      this.cart.items = args.cartItems.map((entry) => ({
        menu_item_id: entry.menu_item_id,
        name: ITEM_LOOKUP[entry.menu_item_id].name,
        price: ITEM_LOOKUP[entry.menu_item_id].price,
        quantity: entry.quantity
      }));
      this.cart.coupon = null;
      this.cart.discount = 0;
      return this._cartPayload();
    }
    if (name === "fetch_food_coupons") {
      return {
        coupon_sections: [
          {
            title: "Coupons",
            coupons: this.coupons.map((id) => ({ id, applicable: id !== "NOT_APPLICABLE", title: id }))
          }
        ],
        summary: { total_coupons: this.coupons.length, applicable_coupons: this.coupons.length - 1 }
      };
    }
    if (name === "apply_food_coupon") {
      const discount = this.couponAmounts[args.couponCode];
      if (discount === undefined) throw new Error("Unknown coupon in test");
      this.cart.coupon = args.couponCode;
      this.cart.discount = discount;
      return this._cartPayload();
    }
    throw new Error(`Unexpected mock tool call: ${name}`);
  }
}

function makeApi(mockOptions = {}) {
  const oauth = new MockOAuth();
  const mcp = new MockMcp(mockOptions);
  const api = new BudgetApi({ config: CONFIG, oauth, mcp });
  return { api, mcp, oauth };
}

test("classifyItem maps real menu names and categories to craving chips", () => {
  assert.equal(classifyItem("Recommended", "Chicken Biryani"), "rice");
  assert.equal(classifyItem("Rolls", "Aloo Roll"), "rolls");
  assert.equal(classifyItem("Recommended", "Masala Chai"), "beverages");
  assert.equal(classifyItem("Desserts", "Chocolate Brownie"), "sweets");
  assert.equal(classifyItem("Starters", "Paneer Tikka"), "snacks");
  assert.equal(classifyItem("Beverages", "Sweet Lassi"), "beverages");
  assert.equal(classifyItem("Recommended", "Mystery Special"), "other");
});

test("normalizeMenu handles nesting, skips unsafe items and keeps real IDs", () => {
  const payload = MENUS["rest-1"];
  const { restaurant, stats } = normalizeMenu(
    { id: "rest-1", name: "Fallback Name" },
    payload
  );
  assert.equal(restaurant.id, "rest-1");
  assert.equal(restaurant.name, "Test Biryani House");
  const ids = restaurant.items.map((item) => item.id);
  assert.deepEqual(ids.sort(), ["r1-1", "r1-2", "r1-3", "r1-5", "r1-8"].sort());
  assert.equal(ids.includes("r1-4"), false, "variant item must be skipped");
  assert.equal(ids.includes("r1-7"), false, "out-of-stock item must be skipped");
  assert.equal(ids.includes("r1-6"), false, "unknown diet must be skipped");
  assert.equal(stats.skippedVariants, 1);
  assert.equal(stats.skippedUnavailable, 1);
  assert.equal(stats.skippedUnknownDiet, 1);
  const lassi = restaurant.items.find((item) => item.id === "r1-5");
  assert.equal(lassi.category, "beverages");
  assert.equal(lassi.diet, "veg");
  const pulao = restaurant.items.find((item) => item.id === "r1-8");
  assert.equal(pulao.category, "rice");
});

test("normalizeMenu skips a restaurant that closed after search", () => {
  const { restaurant } = normalizeMenu(
    { id: "rest-x" },
    { restaurant: { id: "rest-x", isOpen: false }, categories: [] }
  );
  assert.equal(restaurant, null);
});

test("normalizeAddress exposes only the fields the UI needs", () => {
  const address = normalizeAddress(
    {
      id: "addr-1",
      addressLine: "12 Hostel Road",
      phoneNumber: "9999999999",
      addressCategory: "HOME",
      addressTag: "Hostel"
    },
    { defaultAddressId: "addr-1" }
  );
  assert.deepEqual(address, {
    id: "addr-1",
    label: "Hostel",
    addressLine: "12 Hostel Road",
    addressCategory: "HOME",
    isDefault: true
  });
  assert.equal(JSON.stringify(address).includes("9999999999"), false);
});

test("extractCart normalizes both get and apply response shapes", () => {
  const fromGet = extractCart({
    addressId: "addr-1",
    data: {
      cart_id: "cart-9",
      items: [{ menu_item_id: "r1-1", quantity: 1 }],
      item_count: 1,
      pricing: {
        item_total: 189,
        delivery_charge: 0,
        taxes_and_charges: 9,
        to_pay: 198
      },
      offers: { coupon_applied: "C1", coupon_discount: 20 }
    }
  });
  assert.equal(fromGet.cartId, "cart-9");
  assert.equal(fromGet.hasPricing, true);
  assert.equal(fromGet.pricing.itemTotal, 189);
  assert.equal(fromGet.pricing.toPay, 198);
  assert.equal(fromGet.couponApplied, "C1");
  assert.equal(fromGet.couponDiscount, 20);

  const fromApply = extractCart({
    statusCode: 0,
    data: {
      data: {
        cart_id: "cart-9",
        items: [],
        item_count: 0,
        pricing: { item_total: 0, delivery_charge: 0, taxes_and_charges: 0, to_pay: 0 },
        offers: { coupon_applied: null, coupon_discount: 0 }
      }
    }
  });
  assert.equal(fromApply.itemCount, 0);
  assert.equal(fromApply.couponApplied, null);
});

test("roundRobinUnique spreads a capped catalog across search queries", () => {
  const out = roundRobinUnique(
    [
      [{ id: "a" }, { id: "b" }],
      [{ id: "b" }, { id: "c" }],
      [{ id: "d" }]
    ],
    3
  );
  assert.deepEqual(out.map((item) => item.id), ["a", "b", "d"]);
});

test("addresses are loaded without phone numbers and must be selected explicitly", async () => {
  const { api, mcp } = makeApi();
  assert.equal((await api.getStatus()).connected, true);
  assert.equal((await api.getStatus()).orderPlacement, "simulated");
  await assert.rejects(() => api.getCatalog(), (error) => error.code === "ADDRESS_REQUIRED");

  const loaded = await api.getAddresses();
  assert.equal(loaded.addresses.length, 2);
  assert.equal(loaded.defaultAddressId, "addr-1");
  assert.equal(loaded.selectedAddressId, null);
  assert.equal(JSON.stringify(loaded).includes("9999999999"), false);
  assert.equal(JSON.stringify(loaded).includes("8888888888"), false);

  await assert.rejects(() => api.selectAddress("addr-unknown"), (error) => error.code === "UNKNOWN_ADDRESS");
  const selected = await api.selectAddress("addr-1");
  assert.equal(selected.selectedAddressId, "addr-1");
  const catalog = await api.getCatalog({ category: "rice" });
  assert.equal(catalog.restaurants.length, 1);
  assert.equal(catalog.restaurants[0].id, "rest-1");
  assert.equal(catalog.restaurants[0].items.some((item) => item.id === "r1-4"), false);
  const searchNames = mcp.calls.filter((call) => call.name === "search_restaurants").map((call) => call.args.query);
  assert.deepEqual(searchNames, ["biryani", "rice"]);
});

test("free-text query is forwarded once and cached separately from category searches", async () => {
  const { api, mcp } = makeApi();
  await api.getAddresses();
  await api.selectAddress("addr-1");

  const first = await api.getCatalog({ category: "all", query: "  biryani  " });
  assert.equal(first.cached, false);
  assert.equal(first.query, "biryani");
  assert.deepEqual(first.queriesUsed, ["biryani"]);
  assert.equal(first.restaurants.length, 1);
  assert.equal(first.restaurants[0].id, "rest-1");
  const searchNames = mcp.calls
    .filter((call) => call.name === "search_restaurants")
    .map((call) => call.args.query);
  assert.deepEqual(searchNames, ["biryani"]);

  const again = await api.getCatalog({ category: "all", query: "biryani" });
  assert.equal(again.cached, true);
  assert.equal(mcp.calls.filter((call) => call.name === "search_restaurants").length, 1);

  const rolls = await api.getCatalog({ category: "all", query: "rolls" });
  assert.equal(rolls.cached, false);
  assert.equal(rolls.restaurants[0].id, "rest-2");
});

test("catalog caches per category/address and returns no closed restaurants", async () => {
  const { api, mcp } = makeApi();
  await api.getAddresses();
  await api.selectAddress("addr-1");
  const first = await api.getCatalog({ category: "all" });
  assert.equal(first.cached, false);
  assert.ok(first.restaurants.every((restaurant) => restaurant.id !== "rest-closed"));
  const searchCount = mcp.calls.filter((call) => call.name === "search_restaurants").length;
  const second = await api.getCatalog({ category: "all" });
  assert.equal(second.cached, true);
  assert.equal(mcp.calls.filter((call) => call.name === "search_restaurants").length, searchCount);
  const rolls = await api.getCatalog({ category: "rolls" });
  assert.ok(rolls.restaurants.some((restaurant) => restaurant.id === "rest-2"));
  await assert.rejects(() => api.getCatalog({ category: "pizza" }), (error) => error.code === "INVALID_CATEGORY");
});

test("quote requires explicit consent before replacing a non-empty cart", async () => {
  const { api, mcp } = makeApi();
  await api.getAddresses();
  await api.selectAddress("addr-1");
  await api.getCatalog({ category: "rice" });
  mcp.cart.items = [{ menu_item_id: "old-1", name: "Existing item", price: 99, quantity: 1 }];

  await assert.rejects(
    () => api.quote({ restaurantId: "rest-1", itemIds: ["r1-1", "r1-5"] }),
    (error) =>
      error instanceof ApiError &&
      error.code === "CART_REPLACEMENT_REQUIRED" &&
      error.status === 409 &&
      error.details.currentCart.itemCount === 1
  );
  assert.equal(mcp.calls.some((call) => call.name === "update_food_cart"), false);
  assert.equal(mcp.calls.some((call) => call.name === "apply_food_coupon"), false);
  const summary = await api.getCartSummary();
  assert.equal(summary.itemCount, 1);
  assert.equal(summary.hasItems, true);

  const result = await api.quote({
    restaurantId: "rest-1",
    itemIds: ["r1-1", "r1-5"],
    confirmReplaceCart: true
  });
  assert.equal(result.pricing.itemTotal, 238);
  assert.equal(result.pricing.toPay, 215);
  assert.equal(result.coupon.code, "C1");
  assert.equal(result.coupon.discount, 35);
  assert.equal(result.note.includes("No order was placed"), true);
  const names = mcp.calls.map((call) => call.name);
  assert.equal(names.includes("place_food_order"), false);
  assert.equal(names.includes("confirm_order"), false);
  assert.equal(names.includes("get_payment_options"), false);
});

test("quote picks the best live coupon and leaves the cart on that coupon", async () => {
  const { api, mcp } = makeApi();
  await api.getAddresses();
  await api.selectAddress("addr-1");
  await api.getCatalog({ category: "rice" });

  const result = await api.quote({ restaurantId: "rest-1", itemIds: ["r1-1", "r1-5"] });
  assert.equal(result.pricing.itemTotal, 238);
  assert.equal(result.pricing.deliveryCharge, 0);
  assert.equal(result.pricing.taxesAndCharges, 12);
  assert.equal(result.pricing.toPay, 215);
  assert.deepEqual(result.coupon, { code: "C1", discount: 35 });
  assert.equal(result.freeDeliveryApplied, true);
  assert.equal(mcp.cart.coupon, "C1", "bad coupon attempts must not be left applied");
  assert.equal(mcp.cart.discount, 35);

  const applied = mcp.calls.filter((call) => call.name === "apply_food_coupon").map((call) => call.args.couponCode);
  assert.deepEqual(applied, ["C1", "C2", "C_ZERO", "C1"]);
  const couponsCall = mcp.calls.find((call) => call.name === "fetch_food_coupons");
  assert.equal(couponsCall.args.restaurantId, "rest-1");
  assert.equal(couponsCall.args.addressId, "addr-1");
});

test("quote rejects unknown, variant-only or duplicate items before writing a cart", async () => {
  const { api, mcp } = makeApi();
  await api.getAddresses();
  await api.selectAddress("addr-1");
  await api.getCatalog({ category: "rice" });

  await assert.rejects(
    () => api.quote({ restaurantId: "rest-1", itemIds: ["r1-4"] }),
    (error) => error.code === "ITEM_NOT_ORDERABLE"
  );
  await assert.rejects(
    () => api.quote({ restaurantId: "rest-1", itemIds: ["r1-1", "r1-1"] }),
    (error) => error.code === "DUPLICATE_ITEMS"
  );
  await assert.rejects(
    () => api.quote({ restaurantId: "rest-1", itemIds: ["nope"] }),
    (error) => error.code === "ITEM_NOT_ORDERABLE"
  );
  assert.equal(mcp.calls.some((call) => call.name === "update_food_cart"), false);
});

test("quote enforces the Swiggy Builders Club cart cap on the live final total", async () => {
  const { api, mcp } = makeApi({ coupons: [], couponAmounts: {} });
  await api.getAddresses();
  await api.selectAddress("addr-1");
  await api.getCatalog({ category: "rice" });
  // Rs 189 biryani + Rs 59 jamun: item total 248, delivery 0, tax 12, total 260.
  const result = await api.quote({ restaurantId: "rest-1", itemIds: ["r1-1", "r1-3"] });
  assert.equal(result.pricing.toPay, 260);
  assert.equal(result.coupon, null);
  assert.equal(mcp.cart.items.length, 2);
  // The default cap is Rs 1000; a lower injected config cap should block.
  const cappedMcp = new MockMcp({ coupons: [], couponAmounts: {} });
  const apiCapped = new BudgetApi({
    config: { ...CONFIG, cartCap: 200 },
    oauth: new MockOAuth(),
    mcp: cappedMcp
  });
  await apiCapped.getAddresses();
  await apiCapped.selectAddress("addr-1");
  await apiCapped.getCatalog({ category: "rice" });
  await assert.rejects(
    () => apiCapped.quote({ restaurantId: "rest-1", itemIds: ["r1-1", "r1-3"] }),
    (error) => error instanceof ApiError && error.code === "CART_CAP_EXCEEDED" && error.status === 422
  );
});

test("logout clears selection, cache and OAuth session", async () => {
  const { api, mcp, oauth } = makeApi();
  await api.getAddresses();
  await api.selectAddress("addr-1");
  await api.getCatalog({ category: "rice" });
  await api.logout();
  assert.equal(api.selectedAddressId, null);
  assert.equal(api.catalogCache.size, 0);
  assert.equal(oauth.isAuthenticated(), false);
  assert.equal(mcp.connected, false);
});

test("parseToolResult unwraps envelopes, reads text fallback and surfaces tool errors", () => {
  const fromStructured = parseToolResult(
    { structuredContent: { success: true, data: { addresses: [] } } },
    "get_addresses"
  );
  assert.deepEqual(fromStructured, { addresses: [] });

  const fromText = parseToolResult(
    { content: [{ type: "text", text: JSON.stringify({ success: true, data: { coupon_sections: [] } }) }] },
    "fetch_food_coupons"
  );
  assert.deepEqual(fromText, { coupon_sections: [] });

  assert.throws(
    () => parseToolResult({ isError: true, content: [{ type: "text", text: "Restaurant is closed" }] }, "search_restaurants"),
    (error) => error instanceof McpToolError && /Restaurant is closed/.test(error.message)
  );
  assert.throws(
    () => parseToolResult({ structuredContent: { success: false, error: { message: "Bad coupon" } } }, "apply_food_coupon"),
    (error) => error instanceof McpToolError && /Bad coupon/.test(error.message)
  );
});

test("McpSession blocks order and payment tools before any network call", async () => {
  const calls = [];
  const oauth = {
    isAuthenticated: () => true,
    async getAccessToken() {
      calls.push("token");
      return "token";
    }
  };
  const session = new McpSession(CONFIG, oauth);
  for (const blocked of ["place_food_order", "get_payment_options", "confirm_order", "check_payment_status"]) {
    await assert.rejects(
      () => session.callTool(blocked, {}),
      (error) => error instanceof McpToolError && error.code === "MCP_TOOL_NOT_ALLOWED"
    );
  }
  assert.deepEqual(calls, [], "blocked tools must not reach OAuth or the transport");
});

import { AuthError } from "./oauth.mjs";
import { McpToolError } from "./mcp-client.mjs";

export class ApiError extends Error {
  constructor(code, message, status = 400, details = null) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export const CATEGORIES = ["all", "rice", "rolls", "snacks", "sweets", "beverages"];

export const CATEGORY_QUERIES = {
  all: ["biryani", "rolls", "snacks", "sweets", "beverages"],
  rice: ["biryani", "rice"],
  rolls: ["rolls", "wrap"],
  snacks: ["snacks", "chaat", "sandwich"],
  sweets: ["sweets", "dessert", "cake"],
  beverages: ["beverages", "coffee", "tea"]
};

const CATEGORY_PATTERNS = [
  ["rolls", /\b(rolls?|wraps?|kathi|shawarma|burrito)\b/i],
  ["rice", /\b(rice|biryani|biriyani|pulao|pulav|risotto|khichdi|khichadi)\b/i],
  [
    "beverages",
    /\b(beverages?|drinks?|shakes?|milkshakes?|smoothies?|chai|tea|coffee|juice|lassi|chaas|buttermilk|soda|cola|cooler|mocktails?|soft drink|mineral water)\b/i
  ],
  [
    "sweets",
    /\b(sweets?|desserts?|mithai|gulab|jamun|rasmalai|rasgulla|halwa|brownies?|cakes?|pastry|ice cream|kulfi|laddu|ladoo|katli|barfi|payasam|kheer|cookies?|donuts?|doughnuts?)\b/i
  ],
  [
    "snacks",
    /\b(snacks?|chaat|samosa|vada|pav|poha|bhature|chole|sandwich|burger|pizza|momos?|fries|maggi|noodles|manchurian|pakora|bhaji|tikka|kebab|wings|nachos|garlic bread|pasta)\b/i
  ]
];

function categoryFromText(text) {
  if (!text) return null;
  for (const [category, pattern] of CATEGORY_PATTERNS) {
    if (pattern.test(text)) return category;
  }
  return null;
}

/** Best-effort mapping of a real menu item/category to Budget Mode's chips. */
export function classifyItem(rawCategory, itemName) {
  return categoryFromText(rawCategory) || categoryFromText(itemName) || "other";
}

function finiteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asBoolean(value) {
  if (value === true || value === 1) return true;
  if (value === false || value === 0) return false;
  return null;
}

/**
 * Normalize a Swiggy get_restaurant_menu result into the prototype shape.
 * Variant-required items are skipped because the cart payload for variants is
 * not safely documented in the public reference; IDs are never invented.
 */
export function normalizeMenu(restaurantSummary, menuPayload) {
  const summary = restaurantSummary || {};
  const payload = menuPayload || {};
  const info = payload.restaurant || {};
  const stats = {
    rawItems: 0,
    usableItems: 0,
    skippedVariants: 0,
    skippedUnavailable: 0,
    skippedUnknownDiet: 0,
    skippedWithoutPrice: 0
  };

  if (info.isOpen === false) {
    return { restaurant: null, stats };
  }

  const rawItems = [];
  function collect(categories) {
    if (!Array.isArray(categories)) return;
    for (const category of categories) {
      if (!category || typeof category !== "object") continue;
      if (Array.isArray(category.items)) {
        for (const item of category.items) rawItems.push({ item, categoryTitle: category.title || "" });
      }
      if (Array.isArray(category.subcategories)) collect(category.subcategories);
    }
  }
  collect(payload.categories);
  stats.rawItems = rawItems.length;

  const items = [];
  const seen = new Set();
  for (const { item, categoryTitle } of rawItems) {
    if (!item || typeof item !== "object") continue;
    const id = item.id !== undefined && item.id !== null ? String(item.id) : "";
    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!id || !name || seen.has(id)) continue;

    const inStock = item.inStock;
    if (inStock === 0 || inStock === false) {
      stats.skippedUnavailable += 1;
      continue;
    }
    if (item.hasVariants === true) {
      stats.skippedVariants += 1;
      continue;
    }
    const price = finiteNumber(item.price);
    if (price === null || price < 0) {
      stats.skippedWithoutPrice += 1;
      continue;
    }
    const veg = asBoolean(item.isVeg);
    if (veg === null) {
      stats.skippedUnknownDiet += 1;
      continue;
    }

    seen.add(id);
    items.push({
      id,
      name,
      price,
      diet: veg ? "veg" : "non-veg",
      category: classifyItem(categoryTitle, name),
      hasAddons: item.hasAddons === true
    });
  }
  stats.usableItems = items.length;

  const restaurant = {
    id: String(info.id || summary.id || ""),
    name: info.name || summary.name || "Swiggy restaurant",
    areaName: info.areaName || summary.areaName || "",
    city: info.city || summary.city || "",
    cuisines: Array.isArray(info.cuisines)
      ? info.cuisines
      : Array.isArray(summary.cuisines)
        ? summary.cuisines
        : [],
    avgRating: finiteNumber(info.avgRating) ?? finiteNumber(summary.avgRating),
    distanceKm: finiteNumber(summary.distanceKm) ?? finiteNumber(info.distanceKm),
    deliveryTimeMinutes:
      finiteNumber(info.deliveryTime) ?? finiteNumber(summary.deliveryTimeMinutes),
    isOpen: true,
    items
  };
  if (!restaurant.id) return { restaurant: null, stats };
  return { restaurant, stats };
}

function isCartLike(value) {
  return Boolean(
    value &&
      typeof value === "object" &&
      (value.pricing ||
        Array.isArray(value.items) ||
        typeof value.item_count === "number" ||
        typeof value.cart_id === "string")
  );
}

/** Extract the live cart and bill fields from get_food_cart/apply/coupon results. */
export function extractCart(payload) {
  const candidates = [
    payload && payload.data,
    payload && payload.data && payload.data.data,
    payload && payload.data && payload.data.cart,
    payload && payload.cart,
    payload
  ];
  const cart = candidates.find(isCartLike) || {};
  const pricingRaw = cart.pricing && typeof cart.pricing === "object" ? cart.pricing : {};
  const offers = cart.offers && typeof cart.offers === "object" ? cart.offers : {};
  const items = Array.isArray(cart.items) ? cart.items : [];
  const itemCount =
    finiteNumber(cart.item_count) ??
    items.reduce((sum, item) => sum + (finiteNumber(item && item.quantity) || 0), 0);

  const pricing = {
    itemTotal: finiteNumber(pricingRaw.item_total),
    deliveryCharge: finiteNumber(pricingRaw.delivery_charge),
    taxesAndCharges: finiteNumber(pricingRaw.taxes_and_charges),
    toPay: finiteNumber(pricingRaw.to_pay),
    packagingFee: finiteNumber(pricingRaw.packaging_fee)
  };
  if (pricing.packagingFee === null) delete pricing.packagingFee;

  const couponRaw = offers.coupon_applied;
  const couponApplied =
    typeof couponRaw === "string" && couponRaw.trim() ? couponRaw.trim() : null;
  const couponDiscount = Math.max(0, finiteNumber(offers.coupon_discount) || 0);
  const restaurant = cart.restaurant && typeof cart.restaurant === "object" ? cart.restaurant : null;

  return {
    cartId:
      typeof cart.cart_id === "string" && cart.cart_id
        ? cart.cart_id
        : typeof (payload && payload.data && payload.data.cart_id) === "string"
          ? payload.data.cart_id
          : null,
    items,
    itemCount,
    restaurantId: restaurant && restaurant.id ? String(restaurant.id) : null,
    restaurantName: restaurant && restaurant.name ? String(restaurant.name) : null,
    pricing,
    hasPricing: pricing.toPay !== null && pricing.itemTotal !== null,
    hasItems: items.length > 0 || itemCount > 0,
    couponApplied,
    couponDiscount,
    freeDeliveryApplied: offers.free_delivery_applied === true
  };
}

export function normalizeAddress(address, resolution) {
  const defaultId = resolution && resolution.defaultAddressId ? String(resolution.defaultAddressId) : null;
  const id = String(address.id);
  return {
    id,
    label: address.addressTag || address.addressCategory || "Saved address",
    addressLine: address.addressLine || "",
    addressCategory: address.addressCategory || "",
    isDefault: defaultId === id
  };
}

function flattenCoupons(payload) {
  const sections =
    payload && Array.isArray(payload.coupon_sections) ? payload.coupon_sections : [];
  const out = [];
  const seen = new Set();
  for (const section of sections) {
    const coupons = section && Array.isArray(section.coupons) ? section.coupons : [];
    for (const coupon of coupons) {
      if (!coupon || coupon.applicable !== true) continue;
      const code = coupon.id !== undefined && coupon.id !== null ? String(coupon.id).trim() : "";
      if (!code || seen.has(code)) continue;
      seen.add(code);
      out.push(code);
    }
  }
  return out;
}

export function roundRobinUnique(lists, limit) {
  const out = [];
  const seen = new Set();
  let index = 0;
  let added = true;
  while (out.length < limit && added) {
    added = false;
    for (const list of lists) {
      if (!Array.isArray(list) || index >= list.length) continue;
      const item = list[index];
      const key = item && item.id != null ? String(item.id) : null;
      if (key != null && !seen.has(key)) {
        seen.add(key);
        out.push(item);
        added = true;
        if (out.length >= limit) break;
      }
    }
    index += 1;
  }
  return out;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from(
    { length: Math.max(1, Math.min(limit, items.length)) },
    async () => {
      while (true) {
        const index = cursor;
        cursor += 1;
        if (index >= items.length) return;
        results[index] = await fn(items[index], index);
      }
    }
  );
  await Promise.all(workers);
  return results;
}

function publicError(error) {
  if (!error) return "Unknown error";
  return String(error.message || error).slice(0, 300);
}

/**
 * Budget Mode's live-MCP application layer. All restaurant, menu, coupon and
 * cart data arrives through the injected MCP session; nothing is invented.
 */
export class BudgetApi {
  constructor({ config, oauth, mcp }) {
    this.config = config;
    this.oauth = oauth;
    this.mcp = mcp;
    this.selectedAddressId = null;
    this.addresses = [];
    this.addressesFetchedAt = 0;
    this.catalogCache = new Map();
    this.restaurantIndex = new Map();
    this.cartLock = Promise.resolve();
  }

  resetSession() {
    this.selectedAddressId = null;
    this.addresses = [];
    this.addressesFetchedAt = 0;
    this.catalogCache.clear();
    this.restaurantIndex.clear();
  }

  async getStatus() {
    const status = {
      ok: true,
      liveBridge: true,
      authenticated: this.oauth.isAuthenticated(),
      authStartUrl: "/auth/start",
      mcpHost: new URL(this.config.mcpUrl).host,
      serverPath: this.config.serverPath,
      cartCap: this.config.cartCap,
      selectedAddressId: this.selectedAddressId,
      orderPlacement: "simulated"
    };
    if (!status.authenticated) return status;

    try {
      await this.mcp.ensureConnected();
      const mcpStatus = typeof this.mcp.status === "function" ? this.mcp.status() : {};
      return {
        ...status,
        authenticated: this.oauth.isAuthenticated(),
        connected: true,
        toolNames: Array.isArray(mcpStatus.toolNames) ? mcpStatus.toolNames : [],
        missingTools: Array.isArray(mcpStatus.missingTools) ? mcpStatus.missingTools : []
      };
    } catch (error) {
      return {
        ...status,
        authenticated: this.oauth.isAuthenticated(),
        connected: false,
        errorCode: error.code || "MCP_CONNECTION_ERROR",
        error: publicError(error)
      };
    }
  }

  _requireAddress() {
    if (!this.selectedAddressId) {
      throw new ApiError(
        "ADDRESS_REQUIRED",
        "Choose a Swiggy delivery address before using live mode.",
        409
      );
    }
    return this.selectedAddressId;
  }

  async _loadAddresses() {
    const payload = await this.mcp.callTool("get_addresses", {});
    const rawAddresses =
      payload && Array.isArray(payload.addresses) ? payload.addresses : [];
    const resolution = payload && payload.resolution ? payload.resolution : {};
    const addresses = [];
    for (const address of rawAddresses) {
      if (!address || address.id === undefined || address.id === null) continue;
      addresses.push(normalizeAddress(address, resolution));
    }
    this.addresses = addresses;
    this.addressesFetchedAt = Date.now();
    if (this.selectedAddressId && !addresses.some((a) => a.id === this.selectedAddressId)) {
      this.selectedAddressId = null;
    }
    return {
      addresses,
      selectedAddressId: this.selectedAddressId,
      defaultAddressId: resolution.defaultAddressId ? String(resolution.defaultAddressId) : null
    };
  }

  async getAddresses() {
    return this._loadAddresses();
  }

  async selectAddress(addressId) {
    const id = typeof addressId === "string" ? addressId.trim() : "";
    if (!id) throw new ApiError("INVALID_ADDRESS", "Choose a saved Swiggy address.", 400);
    let list = this.addresses;
    if (list.length === 0 || Date.now() - this.addressesFetchedAt > 2 * 60_000) {
      await this._loadAddresses();
      list = this.addresses;
    }
    const chosen = list.find((address) => address.id === id);
    if (!chosen) {
      throw new ApiError("UNKNOWN_ADDRESS", "That address is no longer in your saved Swiggy addresses.", 404);
    }
    this.selectedAddressId = id;
    return { selectedAddressId: id, address: chosen };
  }

  _restaurantSnippet(raw) {
    return {
      id: String(raw.id),
      name: raw.name || "Swiggy restaurant",
      areaName: raw.areaName || "",
      cuisines: Array.isArray(raw.cuisines) ? raw.cuisines : [],
      avgRating: finiteNumber(raw.avgRating),
      distanceKm: finiteNumber(raw.distanceKm),
      deliveryTimeMinutes: finiteNumber(raw.deliveryTimeMinutes)
    };
  }

  async _fetchMenu(restaurantSummary, addressId) {
    const categories = [];
    let info = { ...restaurantSummary };
    let page = 1;
    while (page <= this.config.maxMenuPages) {
      const payload = await this.mcp.callTool("get_restaurant_menu", {
        restaurantId: restaurantSummary.id,
        addressId,
        page,
        pageSize: 8
      });
      if (payload && payload.restaurant) {
        info = { ...info, ...payload.restaurant, id: payload.restaurant.id || restaurantSummary.id };
      }
      if (payload && Array.isArray(payload.categories)) {
        categories.push(...payload.categories);
      }
      if (!payload || payload.hasMore !== true) break;
      page += 1;
    }
    const { restaurant, stats } = normalizeMenu(info, {
      restaurant: info,
      categories
    });
    if (restaurant) {
      this.restaurantIndex.set(`${addressId}|${restaurant.id}`, {
        restaurant,
        stats,
        fetchedAt: Date.now()
      });
    }
    return restaurant ? { restaurant, stats } : null;
  }

  async getCatalog({ category = "all", query = "" } = {}) {
    const chosenCategory = String(category || "all");
    if (!CATEGORIES.includes(chosenCategory)) {
      throw new ApiError("INVALID_CATEGORY", "Unknown craving category.", 400);
    }
    const chosenQuery = String(query == null ? "" : query).replace(/\s+/g, " ").trim().slice(0, 80);
    const addressId = this._requireAddress();
    const cacheKey = `${addressId}|${chosenCategory}|${chosenQuery.toLowerCase()}`;
    const cached = this.catalogCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < this.config.catalogTtlMs) {
      return { ...cached.value, cached: true };
    }

    const queries = chosenQuery ? [chosenQuery] : CATEGORY_QUERIES[chosenCategory];
    const lists = [];
    const warnings = [];
    let lastSearchError = null;

    for (const query of queries) {
      try {
        const payload = await this.mcp.callTool("search_restaurants", {
          query,
          addressId
        });
        const restaurants = Array.isArray(payload && payload.restaurants)
          ? payload.restaurants
          : [];
        const open = [];
        for (const raw of restaurants) {
          if (!raw || raw.id === undefined || raw.id === null) continue;
          if (raw.availabilityStatus !== "OPEN") continue;
          const snippet = this._restaurantSnippet(raw);
          if (!open.some((r) => r.id === snippet.id)) open.push(snippet);
        }
        lists.push(open);
      } catch (error) {
        if (error instanceof AuthError) throw error;
        lastSearchError = error;
        warnings.push(`Search "${query}" was unavailable: ${publicError(error)}`);
      }
    }

    if (lists.length === 0 && lastSearchError) throw lastSearchError;

    const selected = roundRobinUnique(lists, this.config.maxCatalogRestaurants);
    const fetched = await mapLimit(
      selected,
      this.config.menuConcurrency,
      async (restaurant) => {
        try {
          const result = await this._fetchMenu(restaurant, addressId);
          if (!result || result.restaurant.items.length === 0) return null;
          if (
            chosenCategory !== "all" &&
            !result.restaurant.items.some((item) => item.category === chosenCategory)
          ) {
            return null;
          }
          return result.restaurant;
        } catch (error) {
          if (error instanceof AuthError) throw error;
          warnings.push(`Menu for a restaurant was unavailable: ${publicError(error)}`);
          return null;
        }
      }
    );

    const restaurants = fetched.filter(Boolean);
    const value = {
      ok: true,
      live: true,
      category: chosenCategory,
      query: chosenQuery,
      fetchedAt: new Date().toISOString(),
      queriesUsed: queries,
      restaurants,
      warnings,
      notice:
        "Live restaurants and menus come from Swiggy MCP. Craving tags are approximate; variant/add-on-required items are skipped in this first live pass."
    };
    this.catalogCache.set(cacheKey, { fetchedAt: Date.now(), value });
    return { ...value, cached: false };
  }

  async _getCart(addressId, restaurantName) {
    const args = { addressId };
    if (restaurantName) args.restaurantName = restaurantName;
    const payload = await this.mcp.callTool("get_food_cart", args);
    return extractCart(payload);
  }

  async getCartSummary() {
    const addressId = this._requireAddress();
    const cart = await this._getCart(addressId, null);
    return {
      itemCount: cart.itemCount,
      restaurantName: cart.restaurantName,
      toPay: cart.pricing.toPay,
      hasItems: cart.hasItems
    };
  }

  _requireMenuForQuote(restaurantId, addressId) {
    const entry = this.restaurantIndex.get(`${addressId}|${restaurantId}`);
    if (entry && entry.restaurant && entry.restaurant.items.length > 0) {
      return entry.restaurant;
    }
    return null;
  }

  _withCartLock(fn) {
    const run = this.cartLock.then(fn, fn);
    this.cartLock = run.catch(() => {});
    return run;
  }

  async quote(body) {
    const request = body && typeof body === "object" ? body : {};
    const addressId = this._requireAddress();
    const restaurantId =
      request.restaurantId !== undefined && request.restaurantId !== null
        ? String(request.restaurantId).trim()
        : "";
    if (!restaurantId) {
      throw new ApiError("INVALID_RESTAURANT", "Choose a restaurant first.", 400);
    }
    if (!Array.isArray(request.itemIds) || request.itemIds.length === 0) {
      throw new ApiError("INVALID_ITEMS", "A live quote needs at least one item.", 400);
    }
    const itemIds = request.itemIds.map((id) => String(id));
    if (itemIds.length > this.config.maxQuoteItems) {
      throw new ApiError(
        "TOO_MANY_ITEMS",
        `Live quotes support at most ${this.config.maxQuoteItems} items per meal.`,
        400
      );
    }
    if (new Set(itemIds).size !== itemIds.length) {
      throw new ApiError("DUPLICATE_ITEMS", "A meal cannot repeat the same item.", 400);
    }

    return this._withCartLock(() =>
      this._quote({
        addressId,
        restaurantId,
        itemIds,
        confirmReplaceCart: request.confirmReplaceCart === true
      })
    );
  }

  async _resolveQuoteMenu(restaurantId, addressId) {
    const cached = this._requireMenuForQuote(restaurantId, addressId);
    if (cached) return cached;
    const fetched = await this._fetchMenu({ id: restaurantId }, addressId);
    if (!fetched || fetched.restaurant.items.length === 0) {
      throw new ApiError(
        "RESTAURANT_UNAVAILABLE",
        "That restaurant is not available for an orderable live quote right now.",
        409
      );
    }
    return fetched.restaurant;
  }

  async _quote({ addressId, restaurantId, itemIds, confirmReplaceCart }) {
    const menu = await this._resolveQuoteMenu(restaurantId, addressId);
    const chosen = [];
    for (const id of itemIds) {
      const item = menu.items.find((candidate) => candidate.id === id);
      if (!item) {
        throw new ApiError(
          "ITEM_NOT_ORDERABLE",
          "One or more items are not currently orderable without variants or add-ons. Refresh live meals and try again.",
          409
        );
      }
      chosen.push(item);
    }

    const current = await this._getCart(addressId, menu.name);
    if (current.hasItems && !confirmReplaceCart) {
      throw new ApiError(
        "CART_REPLACEMENT_REQUIRED",
        `Live pricing writes test items to your Swiggy cart. Your cart currently has ${current.itemCount} item${
          current.itemCount === 1 ? "" : "s"
        }${current.restaurantName ? ` from ${current.restaurantName}` : ""}. Confirm to replace it; no order will be placed.`,
        409,
        {
          currentCart: {
            itemCount: current.itemCount,
            restaurantName: current.restaurantName,
            toPay: current.pricing.toPay
          }
        }
      );
    }

    await this.mcp.callTool("update_food_cart", {
      addressId,
      restaurantId: menu.id,
      restaurantName: menu.name,
      cartItems: chosen.map((item) => ({ menu_item_id: item.id, quantity: 1 }))
    });

    const baseCart = await this._getCart(addressId, menu.name);
    if (!baseCart.hasItems || !baseCart.hasPricing) {
      throw new ApiError(
        "INVALID_CART_RESPONSE",
        "Swiggy MCP did not return a usable cart after adding the test items.",
        502
      );
    }
    if (baseCart.items.length > 0) {
      const actualIds = baseCart.items
        .map((item) => {
          const raw = item && (item.menu_item_id ?? item.id);
          return raw === undefined || raw === null ? "" : String(raw);
        })
        .sort();
      const expectedIds = itemIds.slice().sort();
      if (actualIds.join("|") !== expectedIds.join("|")) {
        throw new ApiError(
          "CART_MISMATCH",
          "The Swiggy cart did not match the requested live test items. Refresh and try again.",
          502
        );
      }
    }

    let couponCandidates = [];
    let couponStatus = "checked";
    let couponsTruncated = false;
    let couponFailures = 0;
    try {
      const couponPayload = await this.mcp.callTool("fetch_food_coupons", {
        restaurantId: menu.id,
        addressId
      });
      couponCandidates = flattenCoupons(couponPayload);
      if (couponCandidates.length > this.config.maxCouponsPerQuote) {
        couponsTruncated = true;
        couponCandidates = couponCandidates.slice(0, this.config.maxCouponsPerQuote);
      }
    } catch (error) {
      if (error instanceof AuthError) throw error;
      couponStatus = "unavailable";
    }

    let best = null;
    let lastApplied = null;
    for (const code of couponCandidates) {
      try {
        const args = { couponCode: code, addressId };
        if (baseCart.cartId) args.cartId = baseCart.cartId;
        const appliedPayload = await this.mcp.callTool("apply_food_coupon", args);
        let cart = extractCart(appliedPayload);
        if (!cart.hasPricing) cart = await this._getCart(addressId, menu.name);
        const accepted =
          cart.hasPricing && cart.couponApplied === code && cart.couponDiscount > 0;
        if (accepted) {
          lastApplied = code;
          if (!best || cart.pricing.toPay < best.toPay) {
            best = {
              code,
              toPay: cart.pricing.toPay,
              discount: cart.couponDiscount
            };
          }
        } else {
          couponFailures += 1;
        }
      } catch (error) {
        if (error instanceof AuthError) throw error;
        couponFailures += 1;
      }
    }

    if (best && lastApplied !== best.code) {
      try {
        const args = { couponCode: best.code, addressId };
        if (baseCart.cartId) args.cartId = baseCart.cartId;
        await this.mcp.callTool("apply_food_coupon", args);
      } catch (error) {
        if (error instanceof AuthError) throw error;
        couponFailures += 1;
      }
    }

    const finalCart = await this._getCart(addressId, menu.name);
    if (!finalCart.hasPricing) {
      throw new ApiError(
        "INVALID_CART_RESPONSE",
        "Swiggy MCP did not return usable final pricing.",
        502
      );
    }
    if (finalCart.pricing.toPay > this.config.cartCap) {
      throw new ApiError(
        "CART_CAP_EXCEEDED",
        `Live total is Rs ${finalCart.pricing.toPay}, above the Rs ${this.config.cartCap} Swiggy Builders Club cart cap. Try a smaller meal or budget.`,
        422,
        { toPay: finalCart.pricing.toPay, cartCap: this.config.cartCap }
      );
    }

    const appliedCoupon =
      finalCart.couponApplied && finalCart.couponDiscount > 0
        ? { code: finalCart.couponApplied, discount: finalCart.couponDiscount }
        : null;

    return {
      ok: true,
      live: true,
      verifiedAt: new Date().toISOString(),
      restaurant: {
        id: menu.id,
        name: menu.name,
        areaName: menu.areaName,
        distanceKm: menu.distanceKm,
        avgRating: menu.avgRating
      },
      items: chosen.map((item) => ({
        id: item.id,
        name: item.name,
        price: item.price,
        diet: item.diet,
        category: item.category
      })),
      itemCount: chosen.length,
      pricing: finalCart.pricing,
      coupon: appliedCoupon,
      couponDiscount: appliedCoupon ? appliedCoupon.discount : 0,
      freeDeliveryApplied: finalCart.freeDeliveryApplied,
      couponCheck: {
        status: couponStatus,
        candidates: couponCandidates.length,
        truncated: couponsTruncated,
        failedApplications: couponFailures
      },
      note: "Live prices verified from a Swiggy cart through Swiggy MCP. No order was placed."
    };
  }

  async logout() {
    this.resetSession();
    this.oauth.logoutLocal();
    await this.mcp.close();
  }
}

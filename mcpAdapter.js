/*
 * mcpAdapter.js - the only file in this project that reads restaurant data.
 *
 * Today it reads the local simulated dataset (data/restaurants.json).
 * In production each of the four core exported functions is the seam where
 * the team wires the matching Swiggy MCP capability, once tool names and
 * schemas are confirmed from the Swiggy docs. Do not invent MCP tool names here.
 *
 * Optional live testing: when this folder is served through mcp-bridge/, the
 * getLive* helpers below call the localhost bridge (same-origin /api/*). The
 * bridge owns the real Swiggy MCP tools. Default sample mode never calls them.
 *
 * Works in the browser (plain <script>, no build step) and in Node (tests).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(true);
  } else {
    root.McpAdapter = factory(false);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (isNode) {
  "use strict";

  var DATA_URL = "data/restaurants.json";

  var CATEGORY_NAMES = {
    all: "Anything",
    rice: "Rice",
    rolls: "Rolls",
    snacks: "Snacks",
    sweets: "Sweets",
    beverages: "Beverages"
  };

  /*
   * Offline mirror of data/restaurants.json.
   * Browsers refuse to fetch local JSON when index.html is opened directly
   * from disk (file://). This mirror keeps the "open the file" path working.
   * If you edit the JSON dataset, update this mirror too (see README).
   */
  var FALLBACK_DATA = {
    "simulated": true,
    "currency": "INR",
    "notice": "All restaurants, menus, prices and coupons in this file are invented sample data for a student prototype. They are not real Swiggy listings or offers.",
    "restaurants": [
      {
        "id": "annas-tiffin-room",
        "name": "Anna's Tiffin Room",
        "categories": [
          "rice",
          "beverages"
        ],
        "delivery_fee": 25,
        "platform_fee": 6,
        "gst_percent": 5,
        "free_delivery_min": 149,
        "items": [
          {
            "id": "atr-01",
            "name": "Mini Curd Rice",
            "price": 89,
            "diet": "veg",
            "category": "rice"
          },
          {
            "id": "atr-02",
            "name": "Lemon Rice",
            "price": 99,
            "diet": "veg",
            "category": "rice"
          },
          {
            "id": "atr-03",
            "name": "Sambar Rice",
            "price": 119,
            "diet": "veg",
            "category": "rice"
          },
          {
            "id": "atr-04",
            "name": "Veg Pulao",
            "price": 129,
            "diet": "veg",
            "category": "rice"
          },
          {
            "id": "atr-05",
            "name": "Masala Buttermilk",
            "price": 29,
            "diet": "veg",
            "category": "beverages"
          }
        ]
      },
      {
        "id": "roll-junction",
        "name": "Roll Junction",
        "categories": [
          "rolls",
          "beverages"
        ],
        "delivery_fee": 29,
        "platform_fee": 7,
        "gst_percent": 5,
        "free_delivery_min": 199,
        "items": [
          {
            "id": "rj-01",
            "name": "Aloo Roll",
            "price": 79,
            "diet": "veg",
            "category": "rolls"
          },
          {
            "id": "rj-02",
            "name": "Egg Roll",
            "price": 99,
            "diet": "non-veg",
            "category": "rolls"
          },
          {
            "id": "rj-03",
            "name": "Paneer Roll",
            "price": 109,
            "diet": "veg",
            "category": "rolls"
          },
          {
            "id": "rj-04",
            "name": "Chicken Roll",
            "price": 139,
            "diet": "non-veg",
            "category": "rolls"
          },
          {
            "id": "rj-05",
            "name": "Masala Chaas",
            "price": 35,
            "diet": "veg",
            "category": "beverages"
          }
        ]
      },
      {
        "id": "evening-chaat-corner",
        "name": "Evening Chaat Corner",
        "categories": [
          "snacks",
          "beverages"
        ],
        "delivery_fee": 29,
        "platform_fee": 7,
        "gst_percent": 5,
        "free_delivery_min": 149,
        "items": [
          {
            "id": "ecc-01",
            "name": "Samosa (2 pcs)",
            "price": 49,
            "diet": "veg",
            "category": "snacks"
          },
          {
            "id": "ecc-02",
            "name": "Vada Pav",
            "price": 49,
            "diet": "veg",
            "category": "snacks"
          },
          {
            "id": "ecc-03",
            "name": "Poha",
            "price": 59,
            "diet": "veg",
            "category": "snacks"
          },
          {
            "id": "ecc-04",
            "name": "Chole Bhature",
            "price": 109,
            "diet": "veg",
            "category": "snacks"
          },
          {
            "id": "ecc-05",
            "name": "Masala Chai",
            "price": 20,
            "diet": "veg",
            "category": "beverages"
          }
        ]
      },
      {
        "id": "mithai-and-more",
        "name": "Mithai & More",
        "categories": [
          "sweets",
          "snacks"
        ],
        "delivery_fee": 25,
        "platform_fee": 6,
        "gst_percent": 5,
        "free_delivery_min": 199,
        "items": [
          {
            "id": "mm-01",
            "name": "Gulab Jamun (2 pcs)",
            "price": 59,
            "diet": "veg",
            "category": "sweets"
          },
          {
            "id": "mm-02",
            "name": "Namkeen Mix",
            "price": 49,
            "diet": "veg",
            "category": "snacks"
          },
          {
            "id": "mm-03",
            "name": "Rasmalai (2 pcs)",
            "price": 89,
            "diet": "veg",
            "category": "sweets"
          },
          {
            "id": "mm-04",
            "name": "Raj Kachori",
            "price": 99,
            "diet": "veg",
            "category": "snacks"
          },
          {
            "id": "mm-05",
            "name": "Kaju Katli (100 g)",
            "price": 119,
            "diet": "veg",
            "category": "sweets"
          }
        ]
      },
      {
        "id": "campus-chai-point",
        "name": "Campus Chai Point",
        "categories": [
          "beverages",
          "snacks",
          "sweets"
        ],
        "delivery_fee": 25,
        "platform_fee": 6,
        "gst_percent": 5,
        "free_delivery_min": 149,
        "items": [
          {
            "id": "ccp-01",
            "name": "Cutting Chai",
            "price": 20,
            "diet": "veg",
            "category": "beverages"
          },
          {
            "id": "ccp-02",
            "name": "Bun Maska",
            "price": 45,
            "diet": "veg",
            "category": "snacks"
          },
          {
            "id": "ccp-03",
            "name": "Filter Coffee",
            "price": 40,
            "diet": "veg",
            "category": "beverages"
          },
          {
            "id": "ccp-04",
            "name": "Veg Sandwich",
            "price": 89,
            "diet": "veg",
            "category": "snacks"
          },
          {
            "id": "ccp-05",
            "name": "Chocolate Brownie",
            "price": 99,
            "diet": "veg",
            "category": "sweets"
          }
        ]
      },
      {
        "id": "grill-and-rice-bowl",
        "name": "Grill & Rice Bowl",
        "categories": [
          "rice",
          "rolls"
        ],
        "delivery_fee": 35,
        "platform_fee": 8,
        "gst_percent": 5,
        "free_delivery_min": 249,
        "items": [
          {
            "id": "grb-01",
            "name": "Veg Fried Rice",
            "price": 109,
            "diet": "veg",
            "category": "rice"
          },
          {
            "id": "grb-02",
            "name": "Egg Fried Rice",
            "price": 119,
            "diet": "non-veg",
            "category": "rice"
          },
          {
            "id": "grb-03",
            "name": "Paneer Roll",
            "price": 119,
            "diet": "veg",
            "category": "rolls"
          },
          {
            "id": "grb-04",
            "name": "Chicken Rice Bowl",
            "price": 159,
            "diet": "non-veg",
            "category": "rice"
          },
          {
            "id": "grb-05",
            "name": "Chicken Roll",
            "price": 149,
            "diet": "non-veg",
            "category": "rolls"
          }
        ]
      }
    ],
    "coupons": [
      {
        "code": "BUDGET50",
        "type": "flat",
        "value": 50,
        "min_order": 149,
        "max_discount": 50,
        "applies_to": "all"
      },
      {
        "code": "STUDENT20",
        "type": "percent",
        "value": 20,
        "min_order": 99,
        "max_discount": 40,
        "applies_to": "all"
      },
      {
        "code": "ROLLS30",
        "type": "flat",
        "value": 30,
        "min_order": 129,
        "max_discount": 30,
        "applies_to": "roll-junction"
      },
      {
        "code": "CHAI15",
        "type": "percent",
        "value": 15,
        "min_order": 79,
        "max_discount": 20,
        "applies_to": "campus-chai-point"
      }
    ]
  };

  var dataPromise = null;

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function loadData() {
    if (dataPromise) return dataPromise;

    if (isNode) {
      var fs = require("fs");
      var path = require("path");
      var file = path.join(__dirname, "data", "restaurants.json");
      dataPromise = Promise.resolve(JSON.parse(fs.readFileSync(file, "utf8")));
      return dataPromise;
    }

    var canFetch =
      typeof fetch === "function" &&
      typeof location !== "undefined" &&
      /^https?:$/.test(location.protocol);

    if (canFetch) {
      dataPromise = fetch(DATA_URL, { cache: "no-store" })
        .then(function (response) {
          if (!response.ok) throw new Error("HTTP " + response.status);
          return response.json();
        })
        .catch(function () {
          return clone(FALLBACK_DATA);
        });
    } else {
      dataPromise = Promise.resolve(clone(FALLBACK_DATA));
    }
    return dataPromise;
  }

  function findRestaurant(data, restaurantId) {
    for (var i = 0; i < data.restaurants.length; i++) {
      if (data.restaurants[i].id === restaurantId) return data.restaurants[i];
    }
    return null;
  }

  function evaluateCoupon(coupon, restaurantId, itemTotal) {
    if (coupon.applies_to !== "all" && coupon.applies_to !== restaurantId) {
      return {
        valid: false,
        code: coupon.code,
        discount: 0,
        reason: "This coupon is not valid at this restaurant."
      };
    }
    if (itemTotal < coupon.min_order) {
      return {
        valid: false,
        code: coupon.code,
        discount: 0,
        reason:
          "Add Rs " + (coupon.min_order - itemTotal) + " more in items to use " +
          coupon.code + "."
      };
    }
    var rawRate =
      coupon.type === "flat"
        ? coupon.value
        : Math.round((itemTotal * coupon.value) / 100);
    var discount = Math.min(rawRate, coupon.max_discount, itemTotal);
    return {
      valid: true,
      code: coupon.code,
      discount: discount,
      type: coupon.type,
      value: coupon.value
    };
  }

  /**
   * Search restaurants in the simulated dataset.
   * Optional filters: { category, diet, restaurantId, query }. "all" or omitted = no filter.
   * Returns restaurant objects (with their items).
   */
  async function searchRestaurants(filters) {
    // Production: replace with the matching Swiggy MCP tool call
    var f = filters || {};
    var data = await loadData();
    var out = [];
    var query = String(f.query == null ? "" : f.query).toLowerCase().replace(/\s+/g, " ").trim();
    for (var i = 0; i < data.restaurants.length; i++) {
      var r = data.restaurants[i];
      if (f.restaurantId && r.id !== f.restaurantId) continue;
      if (query) {
        var hay = [r.name]
          .concat(Array.isArray(r.categories) ? r.categories.map(function (c) { return c + " " + (CATEGORY_NAMES[c] || ""); }) : [])
          .concat(r.items.map(function (it) { return it.name + " " + it.category + " " + (CATEGORY_NAMES[it.category] || ""); }))
          .join(" ")
          .toLowerCase();
        if (!query.split(" ").every(function (token) { return hay.indexOf(token) !== -1; })) continue;
      }
      if (
        f.category && f.category !== "all" &&
        !r.items.some(function (it) { return it.category === f.category; })
      ) continue;
      if (
        f.diet && f.diet !== "all" &&
        !r.items.some(function (it) { return it.diet === f.diet; })
      ) continue;
      out.push(clone(r));
    }
    return out;
  }

  /**
   * Lightweight search suggestions from the sample dataset.
   * Returns [{ type, label, value }] ordered by prefix match, then alphabetically.
   */
  async function getSearchSuggestions(query, limit) {
    var q = String(query == null ? "" : query).toLowerCase().replace(/\s+/g, " ").trim();
    if (!q) return [];
    var max = Number.isInteger(limit) && limit > 0 ? limit : 6;
    var data = await loadData();
    var seen = {};
    var out = [];

    function add(type, label) {
      var clean = String(label || "").trim();
      if (!clean) return;
      var key = type + "|" + clean.toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      out.push({ type: type, label: clean, value: clean });
    }

    for (var i = 0; i < data.restaurants.length; i++) {
      var r = data.restaurants[i];
      add("Restaurant", r.name);
      (r.categories || []).forEach(function (c) {
        add("Craving", CATEGORY_NAMES[c] || c);
      });
      r.items.forEach(function (it) {
        add("Dish", it.name);
        add("Craving", CATEGORY_NAMES[it.category] || it.category);
      });
    }

    var tokens = q.split(" ");
    var matches = out.filter(function (item) {
      var hay = (item.label + " " + item.type).toLowerCase();
      return tokens.every(function (token) { return hay.indexOf(token) !== -1; });
    });
    matches.sort(function (a, b) {
      var aLabel = a.label.toLowerCase();
      var bLabel = b.label.toLowerCase();
      var aPrefix = aLabel.indexOf(q) === 0 ? 0 : 1;
      var bPrefix = bLabel.indexOf(q) === 0 ? 0 : 1;
      return aPrefix - bPrefix || aLabel.localeCompare(bLabel) || a.type.localeCompare(b.type);
    });
    return matches.slice(0, max);
  }

  /**
   * Menu for one restaurant, including its fees and free-delivery minimum.
   * Returns the restaurant object or null when the id is unknown.
   */
  async function getMenu(restaurantId) {
    // Production: replace with the matching Swiggy MCP tool call
    var data = await loadData();
    var restaurant = findRestaurant(data, restaurantId);
    return restaurant ? clone(restaurant) : null;
  }

  /**
   * Apply a coupon to an item total.
   *   applyCoupon(restaurantId, itemTotal, code) -> validates that coupon.
   *   applyCoupon(restaurantId, itemTotal)       -> returns the best valid coupon.
   * Returns { valid, code, discount, reason? }. Never throws for an invalid code.
   */
  async function applyCoupon(restaurantId, itemTotal, code) {
    // Production: replace with the matching Swiggy MCP tool call
    var data = await loadData();
    var restaurant = findRestaurant(data, restaurantId);
    if (!restaurant) {
      return { valid: false, code: code || null, discount: 0, reason: "Unknown restaurant." };
    }
    if (typeof itemTotal !== "number" || !isFinite(itemTotal) || itemTotal < 0) {
      return { valid: false, code: code || null, discount: 0, reason: "Invalid item total." };
    }

    if (code) {
      var wanted = String(code).trim().toUpperCase();
      var found = null;
      for (var i = 0; i < data.coupons.length; i++) {
        if (String(data.coupons[i].code).toUpperCase() === wanted) {
          found = data.coupons[i];
          break;
        }
      }
      if (!found) {
        return { valid: false, code: String(code), discount: 0, reason: "Coupon code not found." };
      }
      return evaluateCoupon(found, restaurantId, itemTotal);
    }

    var best = { valid: false, code: null, discount: 0, reason: "No valid coupon for this order." };
    for (var j = 0; j < data.coupons.length; j++) {
      var coupon = data.coupons[j];
      if (coupon.applies_to !== "all" && coupon.applies_to !== restaurantId) continue;
      var result = evaluateCoupon(coupon, restaurantId, itemTotal);
      if (result.valid && result.discount > best.discount) {
        best = result;
      }
    }
    return best;
  }

  /**
   * Bill for a meal.
   * Input: { restaurantId, itemIds: [...] } or { restaurantId, items: [...] }
   *        plus optional couponCode (no coupon is applied when omitted).
   * Output: full breakdown ending in `final`.
   *
   * Rules:
   *   itemTotal    = sum of item prices
   *   gst          = round(itemTotal * gst_percent / 100)
   *   deliveryFee  = 0 when itemTotal >= free_delivery_min, else delivery_fee
   *   discount     = valid coupon discount (flat value or percent of itemTotal,
   *                  rounded to the rupee, capped by max_discount and itemTotal)
   *   final        = itemTotal + deliveryFee + platformFee + gst - discount
   */
  async function getBill(input) {
    // Production: replace with the matching Swiggy MCP tool call
    var options = input || {};
    var data = await loadData();
    var restaurant = findRestaurant(data, options.restaurantId);
    if (!restaurant) {
      throw new Error("getBill: unknown restaurant " + options.restaurantId);
    }

    var chosen = [];
    if (Array.isArray(options.itemIds)) {
      chosen = options.itemIds.map(function (id) {
        var match = restaurant.items.find(function (it) { return it.id === id; });
        if (!match) {
          throw new Error("getBill: unknown item " + id + " at " + restaurant.id);
        }
        return match;
      });
    } else if (Array.isArray(options.items)) {
      chosen = options.items;
    } else {
      throw new Error("getBill: pass itemIds or items");
    }
    if (chosen.length === 0) {
      throw new Error("getBill: a meal needs at least one item");
    }

    var itemTotal = chosen.reduce(function (sum, it) { return sum + it.price; }, 0);
    var gst = Math.round((itemTotal * restaurant.gst_percent) / 100);
    var deliveryFee =
      itemTotal >= restaurant.free_delivery_min ? 0 : restaurant.delivery_fee;
    var platformFee = restaurant.platform_fee;

    var couponResult = { valid: false, code: null, discount: 0, reason: null };
    if (options.couponCode) {
      couponResult = await applyCoupon(restaurant.id, itemTotal, options.couponCode);
    }
    var discount = couponResult.valid ? couponResult.discount : 0;
    var final = itemTotal + deliveryFee + platformFee + gst - discount;

    return {
      simulated: data.simulated === true,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      items: clone(chosen),
      itemTotal: itemTotal,
      deliveryFee: deliveryFee,
      platformFee: platformFee,
      gst: gst,
      gstPercent: restaurant.gst_percent,
      discount: discount,
      coupon: couponResult.valid
        ? { code: couponResult.code, discount: couponResult.discount }
        : null,
      couponRejectedReason:
        options.couponCode && !couponResult.valid ? couponResult.reason : null,
      final: final,
      freeDeliveryMinimum: restaurant.free_delivery_min,
      freeDeliveryApplied: deliveryFee === 0,
      amountToFreeDelivery: Math.max(0, restaurant.free_delivery_min - itemTotal)
    };
  }

  // -------------------------------------------------------------------------
  // Optional live bridge (same-origin /api/*). Off by default; only reachable
  // when the app folder is served by mcp-bridge/server.mjs. The bridge reads
  // Swiggy MCP data and never places an order; order placement stays simulated.
  // -------------------------------------------------------------------------

  function liveError(message, code, status, details) {
    var error = new Error(message);
    error.code = code || "LIVE_API_ERROR";
    error.status = status || 502;
    error.details = details || null;
    return error;
  }

  function liveAvailable() {
    return (
      !isNode &&
      typeof fetch === "function" &&
      typeof location !== "undefined" &&
      /^https?:$/.test(location.protocol)
    );
  }

  function liveFetch(path, options, timeoutMs) {
    if (!liveAvailable()) {
      return Promise.reject(
        liveError(
          "Live mode is only available when the app is served by the optional local bridge.",
          "LIVE_UNAVAILABLE",
          503
        )
      );
    }
    var opts = options || {};
    var headers = { Accept: "application/json" };
    if (typeof opts.body === "string") {
      headers["Content-Type"] = "application/json";
      headers["X-Budget-Mode"] = "live";
    }
    var hasAbort = typeof AbortController === "function";
    var controller = hasAbort ? new AbortController() : null;
    var timer = controller
      ? setTimeout(function () { controller.abort(); }, timeoutMs || 90000)
      : null;

    return fetch(path, {
      method: opts.method || "GET",
      body: opts.body,
      headers: headers,
      cache: "no-store",
      credentials: "same-origin",
      signal: controller ? controller.signal : undefined
    })
      .then(function (response) {
        return response.text().then(function (text) {
          var data = null;
          if (text) {
            try {
              data = JSON.parse(text);
            } catch (err) {
              data = null;
            }
          }
          if (!response.ok || !data || data.ok === false) {
            var info = (data && data.error) || {};
            throw liveError(
              info.message || "The local live bridge returned HTTP " + response.status + ".",
              info.code || "LIVE_API_ERROR",
              response.status,
              info.details || null
            );
          }
          return data;
        });
      })
      .catch(function (error) {
        if (error && error.code) throw error;
        if (error && error.name === "AbortError") {
          throw liveError(
            "The live bridge took too long to answer. Check the bridge terminal and try again.",
            "LIVE_TIMEOUT",
            504
          );
        }
        throw liveError(
          "Could not reach the local live bridge. Make sure mcp-bridge is running, then reload.",
          "LIVE_UNREACHABLE",
          503
        );
      })
      .then(
        function (value) {
          if (timer) clearTimeout(timer);
          return value;
        },
        function (error) {
          if (timer) clearTimeout(timer);
          throw error;
        }
      );
  }

  /** Detects the optional localhost bridge. Returns null on plain static hosting. */
  async function getLiveStatus() {
    if (!liveAvailable()) return null;
    try {
      var data = await liveFetch("/api/status", { method: "GET" }, 5000);
      return data && data.liveBridge ? data : null;
    } catch (err) {
      return null;
    }
  }

  async function getLiveAddresses() {
    return liveFetch("/api/addresses", { method: "GET" }, 30000);
  }

  async function selectLiveAddress(addressId) {
    return liveFetch(
      "/api/address/select",
      { method: "POST", body: JSON.stringify({ addressId: addressId }) },
      30000
    );
  }

  async function getLiveCatalog(params) {
    var p = params || {};
    var category = p.category || "all";
    var query = String(p.query == null ? "" : p.query).trim();
    var url = "/api/catalog?category=" + encodeURIComponent(category);
    if (query) url += "&query=" + encodeURIComponent(query);
    return liveFetch(url, { method: "GET" }, 90000);
  }

  async function getLiveCartSummary() {
    return liveFetch("/api/cart", { method: "GET" }, 30000);
  }

  async function getLiveQuote(input) {
    var q = input || {};
    var data = await liveFetch(
      "/api/quote",
      {
        method: "POST",
        body: JSON.stringify({
          restaurantId: q.restaurantId,
          itemIds: q.itemIds,
          confirmReplaceCart: q.confirmReplaceCart === true
        })
      },
      120000
    );
    return data.quote;
  }

  async function logoutLive() {
    return liveFetch("/api/logout", { method: "POST", body: "{}" }, 15000);
  }

  return {
    searchRestaurants: searchRestaurants,
    getSearchSuggestions: getSearchSuggestions,
    getMenu: getMenu,
    applyCoupon: applyCoupon,
    getBill: getBill,
    getLiveStatus: getLiveStatus,
    getLiveAddresses: getLiveAddresses,
    selectLiveAddress: selectLiveAddress,
    getLiveCatalog: getLiveCatalog,
    getLiveCartSummary: getLiveCartSummary,
    getLiveQuote: getLiveQuote,
    logoutLive: logoutLive
  };
});

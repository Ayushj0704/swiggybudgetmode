/*
 * app.js — Budget Mode prototype.
 *
 * Pure budgeting logic (findMeals, suggestAddOn, ...) is exported for tests.
 * The mobile-first UI is attached only when a DOM is present. All restaurant
 * data is read through mcpAdapter.js; this file never reads data directly.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./mcpAdapter.js"));
  } else {
    root.BudgetMode = factory(root.McpAdapter);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (adapter) {
  "use strict";

  var MAX_RESULTS = 3;
  var ADDON_WINDOW = 30;

  var CATEGORY_LABELS = {
    all: "Anything",
    rice: "Rice",
    rolls: "Rolls",
    snacks: "Snacks",
    sweets: "Sweets",
    beverages: "Beverages"
  };
  var DIET_LABELS = {
    all: "Any diet",
    veg: "Veg",
    "non-veg": "Non-veg"
  };

  // ---------------------------------------------------------------------------
  // Pure core logic
  // ---------------------------------------------------------------------------

  /** Every non-empty subset of a restaurant's items (one of each item, no repeats). */
  function mealSubsets(items) {
    var out = [];
    function walk(start, current) {
      if (current.length > 0) out.push(current.slice());
      for (var i = start; i < items.length; i++) {
        current.push(items[i]);
        walk(i + 1, current);
        current.pop();
      }
    }
    walk(0, []);
    return out;
  }

  /** Category = "meal has at least one item in this category". */
  function matchesCategory(items, category) {
    if (!category || category === "all") return true;
    return items.some(function (it) { return it.category === category; });
  }

  /**
   * Diet rules:
   *   veg      -> every item in the meal must be veg
   *   non-veg  -> at least one item must be non-veg (veg sides are allowed)
   *   all/any  -> no diet filter
   */
  function matchesDiet(items, diet) {
    if (!diet || diet === "all") return true;
    if (diet === "veg") {
      return items.every(function (it) { return it.diet === "veg"; });
    }
    if (diet === "non-veg") {
      return items.some(function (it) { return it.diet === "non-veg"; });
    }
    return false;
  }

  function matchesFilters(items, category, diet) {
    return matchesCategory(items, category) && matchesDiet(items, diet);
  }

  function normalizeQuery(value) {
    return String(value == null ? "" : value)
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function searchableText(value) {
    if (value == null) return "";
    if (Array.isArray(value)) return value.map(searchableText).join(" ");
    return String(value).toLowerCase();
  }

  /**
   * Free-text search across a meal: restaurant name, restaurant categories,
   * dish names and dish categories. Every whitespace-separated token must
   * match somewhere, so "paneer roll" works without requiring an exact phrase.
   */
  function matchesMealQuery(meal, query) {
    var q = normalizeQuery(query);
    if (!q) return true;
    if (!meal) return false;
    var restaurant = meal.restaurant || {};
    var parts = [
      restaurant.name,
      restaurant.areaName,
      restaurant.cuisines
    ];
    (Array.isArray(meal.items) ? meal.items : []).forEach(function (item) {
      parts.push(item && item.name);
      parts.push(item && item.category);
      parts.push(item && CATEGORY_LABELS[item.category]);
    });
    var haystack = searchableText(parts);
    return q.split(" ").every(function (token) {
      return haystack.indexOf(token) !== -1;
    });
  }

  /**
   * Ranking for meals that already fit the budget:
   *   1. closest to budget first  (largest final bill <= budget)
   *   2. highest value            (largest item total for the same final bill)
   *   3. larger discount, then restaurant id, then meal key (deterministic)
   */
  function compareMeals(a, b) {
    if (a.final !== b.final) return b.final - a.final;
    if (a.itemTotal !== b.itemTotal) return b.itemTotal - a.itemTotal;
    if (a.discount !== b.discount) return b.discount - a.discount;
    if (a.restaurant.id !== b.restaurant.id) {
      return a.restaurant.id < b.restaurant.id ? -1 : 1;
    }
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  }

  /** Build every meal for the chosen craving/diet, with its best valid coupon applied. */
  async function getAllMealOptions(options) {
    var o = options || {};
    var category = o.category || "all";
    var diet = o.diet || "all";
    var query = normalizeQuery(o.query);

    var restaurants = await adapter.searchRestaurants();
    var meals = [];

    for (var i = 0; i < restaurants.length; i++) {
      var menu = await adapter.getMenu(restaurants[i].id);
      if (!menu) continue;

      var combos = mealSubsets(menu.items);
      for (var j = 0; j < combos.length; j++) {
        var items = combos[j];
        if (!matchesFilters(items, category, diet)) continue;
        if (query && !matchesMealQuery({ restaurant: menu, items: items }, query)) continue;

        var itemIds = items.map(function (it) { return it.id; });
        var itemTotal = items.reduce(function (sum, it) { return sum + it.price; }, 0);

        // Apply the best valid coupon automatically.
        var best = await adapter.applyCoupon(menu.id, itemTotal);
        var code = best && best.valid ? best.code : null;
        var bill = await adapter.getBill({
          restaurantId: menu.id,
          itemIds: itemIds,
          couponCode: code
        });

        meals.push({
          key: menu.id + "|" + itemIds.join("+"),
          restaurant: menu,
          items: bill.items,
          itemIds: itemIds,
          itemTotal: bill.itemTotal,
          final: bill.final,
          discount: bill.discount,
          coupon: bill.coupon,
          bill: bill,
          value: bill.itemTotal
        });
      }
    }
    return meals;
  }

  /**
   * Meals that fit the budget, ranked, capped at `limit` (default 3).
   * When nothing fits, `nearestWorkingBudget` is the cheapest final bill
   * among meals that match the same craving/diet (null if none match at all).
   */
  async function findMeals(options) {
    var o = options || {};
    var budget = o.budget;
    if (typeof budget !== "number" || !isFinite(budget)) {
      throw new TypeError("findMeals: budget must be a finite number");
    }
    var limit = Number.isInteger(o.limit) && o.limit > 0 ? o.limit : MAX_RESULTS;

    var all = await getAllMealOptions({ category: o.category, diet: o.diet, query: o.query });
    var sorted = all.slice().sort(compareMeals);
    var fitting = sorted.filter(function (meal) { return meal.final <= budget; });
    var results = fitting.slice(0, limit);

    var nearestWorkingBudget = null;
    if (fitting.length === 0 && all.length > 0) {
      var minFinal = all.reduce(function (min, meal) {
        return Math.min(min, meal.final);
      }, Infinity);
      if (minFinal > budget) nearestWorkingBudget = minFinal;
    }

    return {
      budget: budget,
      category: o.category || "all",
      diet: o.diet || "all",
      query: normalizeQuery(o.query),
      results: results,
      totalFitting: fitting.length,
      totalConsidered: all.length,
      nearestWorkingBudget: nearestWorkingBudget
    };
  }

  /**
   * Suggest one cheap add-on when a meal is within ₹30 BELOW the
   * restaurant's free-delivery minimum. The candidate must:
   *   - not already be in the meal
   *   - bring the item total up to the free-delivery minimum
   *   - keep the new final bill <= budget (the only hard budget rule)
   * Candidates are tried cheapest-first; the first valid one is returned.
   * Returns { addOn, newItems, newBill, newFinal, ... } or null.
   */
  async function suggestAddOn(meal, options) {
    var o = options || {};
    var budget = o.budget;
    var diet = o.diet || "all";
    if (typeof budget !== "number" || !isFinite(budget)) return null;

    var restaurant = meal && meal.restaurant;
    if (!restaurant || !Array.isArray(restaurant.items)) return null;

    var gap = restaurant.free_delivery_min - meal.itemTotal;
    if (!(gap > 0 && gap <= ADDON_WINDOW)) return null;

    var used = {};
    meal.items.forEach(function (it) { used[it.id] = true; });

    var candidates = restaurant.items
      .filter(function (it) {
        if (used[it.id]) return false;
        if (diet === "veg" && it.diet !== "veg") return false;
        return true;
      })
      .sort(function (a, b) {
        return a.price - b.price || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      });

    for (var i = 0; i < candidates.length; i++) {
      var addOn = candidates[i];
      var newItems = meal.items.concat([addOn]);
      var newItemTotal = newItems.reduce(function (sum, it) { return sum + it.price; }, 0);
      if (newItemTotal < restaurant.free_delivery_min) continue;

      var newIds = newItems.map(function (it) { return it.id; });
      var best = await adapter.applyCoupon(restaurant.id, newItemTotal);
      var code = best && best.valid ? best.code : null;
      var newBill = await adapter.getBill({
        restaurantId: restaurant.id,
        itemIds: newIds,
        couponCode: code
      });

      if (newBill.final <= budget) {
        return {
          addOn: addOn,
          newItems: newBill.items,
          newBill: newBill,
          newFinal: newBill.final,
          newItemTotal: newBill.itemTotal,
          deliverySaved: meal.bill.deliveryFee - newBill.deliveryFee,
          finalChange: newBill.final - meal.final
        };
      }
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Optional live MCP helpers (opt-in only; the sample flow above is untouched)
  // ---------------------------------------------------------------------------

  var LIVE_MAX_ITEMS = 3;
  var LIVE_CANDIDATE_MARGIN = 80;
  var LIVE_POOL_SIZE = 12;
  var LIVE_TARGET_POOL = 8;
  var LIVE_MAX_QUOTE_ATTEMPTS = 8;

  /**
   * Turn real MCP restaurant menus into a bounded list of candidate meals.
   * Each candidate is only an ID list: every displayed total must later come
   * from a real Swiggy cart quote. This is deliberately capped and non-exhaustive.
   */
  function buildLiveCandidates(restaurants, options) {
    var o = options || {};
    var budget = Number(o.budget);
    if (!isFinite(budget)) return [];
    var category = o.category || "all";
    var diet = o.diet || "all";
    var query = normalizeQuery(o.query);
    var maxItems = o.maxItems > 0 ? Math.floor(o.maxItems) : LIVE_MAX_ITEMS;
    var poolSize = o.poolSize > 0 ? Math.floor(o.poolSize) : LIVE_POOL_SIZE;
    var targetPool = o.targetPool > 0 ? Math.floor(o.targetPool) : LIVE_TARGET_POOL;
    var margin = typeof o.margin === "number" && isFinite(o.margin) ? o.margin : LIVE_CANDIDATE_MARGIN;
    var maxTotal = budget + margin;
    var candidates = [];

    function byPrice(a, b) {
      return a.price - b.price || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    }

    (Array.isArray(restaurants) ? restaurants : []).forEach(function (restaurant) {
      if (!restaurant || !restaurant.id || !Array.isArray(restaurant.items)) return;
      var eligible = restaurant.items.filter(function (item) {
        return (
          item &&
          typeof item.id === "string" &&
          typeof item.name === "string" &&
          typeof item.price === "number" &&
          isFinite(item.price) &&
          item.price > 0 &&
          (item.diet === "veg" || item.diet === "non-veg") &&
          (diet !== "veg" || item.diet === "veg")
        );
      });
      if (diet === "non-veg" && !eligible.some(function (item) { return item.diet === "non-veg"; })) {
        return;
      }

      var pool;
      if (category !== "all") {
        var targets = eligible
          .filter(function (item) { return item.category === category; })
          .sort(byPrice)
          .slice(0, Math.min(targetPool, poolSize));
        if (targets.length === 0) return;
        var usedTarget = {};
        targets.forEach(function (item) { usedTarget[item.id] = true; });
        var sides = eligible
          .filter(function (item) { return !usedTarget[item.id]; })
          .sort(byPrice)
          .slice(0, Math.max(0, poolSize - targets.length));
        pool = targets.concat(sides);
      } else {
        pool = eligible.slice().sort(byPrice).slice(0, poolSize);
      }
      if (pool.length === 0) return;
      pool = pool.slice().sort(byPrice);

      var snippet = {
        id: String(restaurant.id),
        name: restaurant.name || "Swiggy restaurant",
        areaName: restaurant.areaName || "",
        avgRating: restaurant.avgRating,
        distanceKm: restaurant.distanceKm,
        deliveryTimeMinutes: restaurant.deliveryTimeMinutes
      };

      function walk(start, current, total) {
        for (var i = start; i < pool.length; i++) {
          var item = pool[i];
          var nextTotal = total + item.price;
          if (nextTotal > maxTotal) break;
          current.push(item);
          if (
            matchesFilters(current, category, diet) &&
            (!query || matchesMealQuery({ restaurant: snippet, items: current }, query))
          ) {
            var itemIds = current.map(function (it) { return it.id; });
            candidates.push({
              key: snippet.id + "|" + itemIds.join("+"),
              restaurant: snippet,
              items: current.slice(),
              itemIds: itemIds,
              itemTotal: Math.round(nextTotal * 100) / 100
            });
          }
          if (current.length < maxItems) walk(i + 1, current, nextTotal);
          current.pop();
        }
      }
      walk(0, [], 0);
    });
    return candidates;
  }

  /** Pre-quote order: item totals at/below budget first (highest first), then just above. */
  function orderLiveCandidates(candidates, budget) {
    return (Array.isArray(candidates) ? candidates : []).slice().sort(function (a, b) {
      var aOver = a.itemTotal > budget;
      var bOver = b.itemTotal > budget;
      if (aOver !== bOver) return aOver ? 1 : -1;
      if (aOver) return a.itemTotal - b.itemTotal || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
      return b.itemTotal - a.itemTotal || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
    });
  }

  function liveMealFromQuote(candidate, quote) {
    return {
      live: true,
      key: candidate.key,
      restaurant: candidate.restaurant,
      items: Array.isArray(quote.items) && quote.items.length ? quote.items : candidate.items,
      itemIds: candidate.itemIds.slice(),
      itemTotal: quote.pricing.itemTotal,
      final: quote.pricing.toPay,
      discount: quote.coupon ? quote.coupon.discount : 0,
      coupon: quote.coupon || null,
      quote: quote,
      value: quote.pricing.itemTotal
    };
  }

  /**
   * Ask the localhost bridge to verify a capped set of candidates with real
   * Swiggy cart quotes. Every returned meal carries a real `to_pay`; when none
   * fit, never invent a cheaper price. `nearestWorkingBudget` is the cheapest
   * total actually verified in this capped run (null when none was quoted).
   */
  async function findLiveMeals(options) {
    var o = options || {};
    var budget = o.budget;
    if (typeof budget !== "number" || !isFinite(budget)) {
      throw new TypeError("findLiveMeals: budget must be a finite number");
    }
    var liveAdapter = o.adapter || adapter;
    var category = o.category || "all";
    var diet = o.diet || "all";
    var query = normalizeQuery(o.query);
    var limit = Number.isInteger(o.limit) && o.limit > 0 ? o.limit : MAX_RESULTS;
    var maxCandidates =
      Number.isInteger(o.maxCandidates) && o.maxCandidates > 0
        ? o.maxCandidates
        : LIVE_MAX_QUOTE_ATTEMPTS;

    var catalog = await liveAdapter.getLiveCatalog({ category: category, query: query });
    var restaurants = catalog && Array.isArray(catalog.restaurants) ? catalog.restaurants : [];
    var candidates = buildLiveCandidates(restaurants, {
      budget: budget,
      category: category,
      diet: diet,
      query: query,
      margin: o.margin
    });
    var ordered = orderLiveCandidates(candidates, budget);
    var attempts = Math.min(ordered.length, maxCandidates);
    var quoted = [];
    var failures = 0;
    var lastError = null;
    var capExceeded = false;

    for (var i = 0; i < attempts; i++) {
      var candidate = ordered[i];
      try {
        var quote = await liveAdapter.getLiveQuote({
          restaurantId: candidate.restaurant.id,
          itemIds: candidate.itemIds,
          confirmReplaceCart: o.confirmReplaceCart === true
        });
        if (
          !quote ||
          !quote.pricing ||
          typeof quote.pricing.toPay !== "number" ||
          !isFinite(quote.pricing.toPay) ||
          typeof quote.pricing.itemTotal !== "number" ||
          !isFinite(quote.pricing.itemTotal)
        ) {
          throw new Error("The live quote did not include a usable total.");
        }
        quoted.push(liveMealFromQuote(candidate, quote));
      } catch (error) {
        var code = error && error.code;
        if (
          code === "CART_REPLACEMENT_REQUIRED" ||
          code === "AUTH_REQUIRED" ||
          code === "ADDRESS_REQUIRED" ||
          code === "LIVE_UNAVAILABLE"
        ) {
          throw error;
        }
        failures += 1;
        lastError = error;
        if (code === "CART_CAP_EXCEEDED") capExceeded = true;
      }
    }

    if (quoted.length === 0 && failures > 0 && lastError) throw lastError;

    var sorted = quoted.slice().sort(compareMeals);
    var fitting = sorted.filter(function (meal) { return meal.final <= budget; });
    var results = fitting.slice(0, limit);
    var nearestWorkingBudget = null;
    if (fitting.length === 0 && quoted.length > 0) {
      nearestWorkingBudget = quoted.reduce(function (min, meal) {
        return Math.min(min, meal.final);
      }, Infinity);
      if (!(nearestWorkingBudget > budget)) nearestWorkingBudget = null;
    }

    return {
      live: true,
      budget: budget,
      category: category,
      diet: diet,
      query: query,
      results: results,
      totalFitting: fitting.length,
      totalConsidered: candidates.length,
      quotedCount: quoted.length,
      quoteAttempts: attempts,
      quoteFailures: failures,
      capExceeded: capExceeded,
      catalogRestaurants: restaurants.length,
      catalogWarningCount: catalog && Array.isArray(catalog.warnings) ? catalog.warnings.length : 0,
      truncated: candidates.length > attempts,
      nearestWorkingBudget: nearestWorkingBudget,
      verifiedAt: new Date().toISOString(),
      note: "Live totals come from capped Swiggy MCP cart quotes. No order was placed."
    };
  }

  // ---------------------------------------------------------------------------
  // Browser UI
  // ---------------------------------------------------------------------------

  function esc(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatRs(amount) {
    var n = Math.round(Number(amount));
    return "₹" + n.toLocaleString("en-IN");
  }

  function budgetHeadroomText(final, budget) {
    var diff = Math.round(Number(budget) - Number(final));
    if (diff === 0) return "Exactly at your " + formatRs(budget) + " budget";
    if (diff > 0) return formatRs(diff) + " left in your " + formatRs(budget) + " budget";
    return formatRs(Math.abs(diff)) + " over your " + formatRs(budget) + " budget";
  }

  function budgetHeadroomShort(final, budget) {
    var diff = Math.round(Number(budget) - Number(final));
    if (diff === 0) return "Exactly at budget";
    if (diff > 0) return formatRs(diff) + " left";
    return formatRs(Math.abs(diff)) + " over";
  }

  function categoryLabel(category) {
    return CATEGORY_LABELS[category] || category;
  }

  function dietOptionLabel(diet) {
    return diet === "all" ? "Any" : DIET_LABELS[diet] || diet;
  }

  function mealHasNonVeg(items) {
    return items.some(function (it) { return it.diet === "non-veg"; });
  }

  function dietBadgeHTML(items) {
    var nonVeg = mealHasNonVeg(items);
    return (
      '<span class="diet-badge ' + (nonVeg ? "diet-nonveg" : "diet-veg") + '">' +
      (nonVeg ? "Includes non-veg" : "Veg") +
      "</span>"
    );
  }

  function restaurantAvatarHTML(name) {
    var initial = String(name || "?").trim().charAt(0).toUpperCase() || "?";
    return '<span class="restaurant-avatar" aria-hidden="true">' + esc(initial) + "</span>";
  }

  var RESTAURANT_IMAGES = {
    "annas-tiffin-room": "assets/food/thali.jpg",
    "roll-junction": "assets/food/rolls.jpg",
    "evening-chaat-corner": "assets/food/snacks.jpg",
    "mithai-and-more": "assets/food/sweets.jpg",
    "campus-chai-point": "assets/food/beverages.jpg",
    "grill-and-rice-bowl": "assets/food/biryani.jpg"
  };

  var CATEGORY_IMAGES = {
    rice: "assets/food/biryani.jpg",
    rolls: "assets/food/rolls.jpg",
    snacks: "assets/food/snacks.jpg",
    sweets: "assets/food/sweets.jpg",
    beverages: "assets/food/beverages.jpg",
    other: "assets/food/thali.jpg"
  };

  function seedNumber(value) {
    var text = String(value || "budget-mode");
    var n = 0;
    for (var i = 0; i < text.length; i++) n = (n * 31 + text.charCodeAt(i)) % 997;
    return n;
  }

  function restaurantImageSrc(meal) {
    var restaurant = (meal && meal.restaurant) || {};
    if (restaurant.id && RESTAURANT_IMAGES[restaurant.id]) return RESTAURANT_IMAGES[restaurant.id];
    var items = Array.isArray(meal && meal.items) ? meal.items : [];
    var first = items[0] || {};
    return CATEGORY_IMAGES[first.category] || CATEGORY_IMAGES.other;
  }

  function restaurantRating(restaurant) {
    if (restaurant && typeof restaurant.avgRating === "number" && isFinite(restaurant.avgRating)) {
      return restaurant.avgRating.toFixed(1);
    }
    return (4.1 + (seedNumber(restaurant && restaurant.id) % 5) / 10).toFixed(1);
  }

  function restaurantDeliveryTime(restaurant) {
    if (restaurant && typeof restaurant.deliveryTimeMinutes === "number" && isFinite(restaurant.deliveryTimeMinutes)) {
      return Math.round(restaurant.deliveryTimeMinutes) + " min";
    }
    return 22 + (seedNumber(restaurant && restaurant.id) % 10) + " min";
  }

  function restaurantArea(restaurant) {
    if (restaurant && restaurant.areaName) return restaurant.areaName;
    return "Campus Market";
  }

  function mealPhotoHTML(meal) {
    var restaurant = (meal && meal.restaurant) || {};
    var discount = meal && meal.coupon && typeof meal.coupon.discount === "number"
      ? meal.coupon.discount
      : Number(meal && meal.discount) || 0;
    var offer = discount > 0 ? formatRs(discount) + " OFF" : "Fits your budget";
    return (
      '<div class="meal-photo">' +
        '<img src="' + esc(restaurantImageSrc(meal)) + '" alt="' + esc(restaurant.name || "Sample meal") + ' — sample food photo" loading="lazy" decoding="async" />' +
        '<span class="offer-ribbon">' + esc(offer) + "</span>" +
        '<span class="meal-photo-meta">' +
          '<span class="rating-chip">★ ' + esc(restaurantRating(restaurant)) + "</span>" +
          '<span class="time-chip">' + esc(restaurantDeliveryTime(restaurant)) + "</span>" +
        "</span>" +
      "</div>"
    );
  }

  function itemDietMarkerHTML(item) {
    if (!item || (item.diet !== "veg" && item.diet !== "non-veg")) return "";
    var nonVeg = item.diet === "non-veg";
    return (
      '<span class="item-diet-marker ' + (nonVeg ? "is-nonveg" : "is-veg") +
      '" aria-hidden="true"><span></span></span>'
    );
  }

  function budgetMeterHTML(final, budget) {
    var finalValue = Number(final);
    var budgetValue = Number(budget);
    var pct = budgetValue > 0 && isFinite(finalValue)
      ? Math.round((finalValue / budgetValue) * 100)
      : 100;
    pct = Math.max(0, Math.min(100, pct));
    var bucket = Math.round(pct / 5) * 5;
    return (
      '<div class="budget-meter">' +
        '<span class="budget-meter-copy"><span>Budget used</span><span>' + pct + "%</span></span>" +
        '<span class="budget-meter-track"><span class="budget-meter-fill pct-' + bucket + '"></span></span>' +
      "</div>"
    );
  }

  function celebrationHTML() {
    var bits = "";
    for (var i = 0; i < 12; i++) bits += "<i></i>";
    return '<div class="confirm-burst" aria-hidden="true">' + bits + "</div>";
  }

  function loadingSkeletonHTML() {
    return (
      '<div class="loading-stack" aria-hidden="true">' +
        '<span class="skeleton-line skeleton-wide"></span>' +
        '<span class="skeleton-line skeleton-mid"></span>' +
        '<span class="skeleton-line skeleton-short"></span>' +
      "</div>"
    );
  }

  function init() {
    var state = {
      screen: "budget",
      budget: null,
      category: "all",
      diet: "all",
      query: "",
      querySuggestions: [],
      suggestionIndex: -1,
      results: null,
      cart: null,
      liveAvailable: false,
      liveStatus: null,
      live: false,
      liveAddresses: [],
      addressPanelOpen: false,
      liveCartConsent: false
    };

    var els = {
      screens: Array.prototype.slice.call(document.querySelectorAll(".screen")),
      stepItems: Array.prototype.slice.call(document.querySelectorAll(".stepper li")),
      budgetButtons: Array.prototype.slice.call(document.querySelectorAll("[data-budget]")),
      customForm: document.getElementById("custom-budget-form"),
      customInput: document.getElementById("custom-budget"),
      budgetError: document.getElementById("budget-error"),
      categoryButtons: Array.prototype.slice.call(document.querySelectorAll("[data-category]")),
      dietButtons: Array.prototype.slice.call(document.querySelectorAll("[data-diet]")),
      cravingBudgetPill: document.getElementById("craving-budget-pill"),
      cravingBudgetSummary: document.getElementById("craving-budget-summary"),
      cravingFilterSummary: document.getElementById("craving-filter-summary"),
      searchForm: document.getElementById("craving-search-form"),
      searchInput: document.getElementById("craving-search"),
      searchClear: document.getElementById("craving-search-clear"),
      searchSuggestions: document.getElementById("craving-suggestions"),
      searchHint: document.getElementById("craving-search-hint"),
      resultsContext: document.getElementById("results-context"),
      resultsTitle: document.getElementById("results-title"),
      resultsLede: document.getElementById("results-lede"),
      resultsContent: document.getElementById("results-content"),
      cartLede: document.getElementById("cart-lede"),
      cartContent: document.getElementById("cart-content"),
      confirmContent: document.getElementById("confirm-content"),
      showMealsBtn: document.getElementById("show-meals-btn"),
      placeOrderBtn: document.getElementById("place-order-btn"),
      startOverBtn: document.getElementById("start-over-btn"),
      demoTag: document.getElementById("demo-tag"),
      footerLead: document.getElementById("footer-lead"),
      footerDetail: document.getElementById("footer-detail"),
      liveBar: document.getElementById("live-bar"),
      liveStatusText: document.getElementById("live-status-text"),
      liveDetail: document.getElementById("live-detail"),
      liveConnectBtn: document.getElementById("live-connect-btn"),
      liveUseBtn: document.getElementById("live-use-btn"),
      liveChangeAddressBtn: document.getElementById("live-change-address-btn"),
      liveRetryBtn: document.getElementById("live-retry-btn"),
      liveSampleBtn: document.getElementById("live-sample-btn"),
      liveDisconnectBtn: document.getElementById("live-disconnect-btn"),
      liveAddressPanel: document.getElementById("live-address-panel"),
      liveAddressList: document.getElementById("live-address-list")
    };

    var STEP_INDEX = { budget: 0, craving: 1, results: 2, cart: 3, confirm: 4 };
    var SAMPLE_RESULTS_LEDE =
      "Final bill includes items, delivery fee, platform fee, GST and the best valid coupon. Closest to your budget comes first.";
    var SAMPLE_CART_LEDE = "Check the final total before placing a simulated order.";
    var LIVE_RESULTS_LEDE =
      "Live Swiggy restaurants and cart totals. Each price was verified by writing a test combination to your Swiggy cart; no order was placed. The capped check is not exhaustive.";
    var LIVE_CART_LEDE =
      "This total was verified from your live Swiggy cart. Placing the order here is still only a simulation.";
    var originalChrome = {
      title: document.title,
      tag: els.demoTag ? els.demoTag.textContent : "",
      footerLead: els.footerLead ? els.footerLead.textContent : "",
      footerDetail: els.footerDetail ? els.footerDetail.textContent : ""
    };

    function setScreen(name) {
      state.screen = name;
      var step = STEP_INDEX[name];
      els.screens.forEach(function (section) {
        section.hidden = section.id !== "screen-" + name;
      });
      els.stepItems.forEach(function (li, index) {
        li.classList.toggle("is-current", index === step);
        li.classList.toggle("is-done", index < step);
        if (index === step) li.setAttribute("aria-current", "step");
        else li.removeAttribute("aria-current");
      });
      if (typeof window !== "undefined" && window.scrollTo) window.scrollTo(0, 0);
    }

    function syncChoosers() {
      els.categoryButtons.forEach(function (btn) {
        var pressed = btn.dataset.category === state.category;
        btn.setAttribute("aria-pressed", pressed ? "true" : "false");
        btn.classList.toggle("is-selected", pressed);
      });
      els.dietButtons.forEach(function (btn) {
        var pressed = btn.dataset.diet === state.diet;
        btn.setAttribute("aria-pressed", pressed ? "true" : "false");
        btn.classList.toggle("is-selected", pressed);
      });
      els.cravingBudgetPill.textContent =
        state.budget == null ? "Budget not set" : "Budget: " + formatRs(state.budget);
      if (els.cravingBudgetSummary) {
        els.cravingBudgetSummary.textContent =
          state.budget == null ? "Budget not set" : "Cap " + formatRs(state.budget);
      }
      if (els.cravingFilterSummary) {
        var bits = [];
        if (state.query) bits.push("“" + state.query + "”");
        bits.push(categoryLabel(state.category));
        bits.push(dietOptionLabel(state.diet));
        els.cravingFilterSummary.textContent = bits.join(" · ");
      }
      syncSearchClear();
    }

    function syncSearchClear() {
      if (!els.searchClear || !els.searchInput) return;
      els.searchClear.hidden = els.searchInput.value.length === 0;
      if (els.searchSuggestions && els.searchInput.value.length === 0) {
        closeSuggestions();
      }
    }

    var searchTimer = null;

    function closeSuggestions() {
      if (!els.searchSuggestions) return;
      els.searchSuggestions.hidden = true;
      els.searchSuggestions.innerHTML = "";
      if (els.searchInput) els.searchInput.setAttribute("aria-expanded", "false");
      state.querySuggestions = [];
      state.suggestionIndex = -1;
    }

    function renderSuggestions(items) {
      if (!els.searchSuggestions) return;
      state.querySuggestions = Array.isArray(items) ? items : [];
      state.suggestionIndex = -1;
      if (state.querySuggestions.length === 0) {
        closeSuggestions();
        return;
      }
      els.searchSuggestions.innerHTML = state.querySuggestions.map(function (item, index) {
        return (
          '<button type="button" class="suggestion-item" role="option" data-suggestion="' +
            esc(item.value) + '" data-suggestion-index="' + index + '">' +
            '<span class="suggestion-type">' + esc(item.type) + "</span>" +
            '<span class="suggestion-label">' + esc(item.label) + "</span>" +
          "</button>"
        );
      }).join("");
      els.searchSuggestions.hidden = false;
      if (els.searchInput) els.searchInput.setAttribute("aria-expanded", "true");
    }

    async function refreshSuggestions() {
      if (!els.searchInput) return;
      var q = normalizeQuery(els.searchInput.value);
      state.query = els.searchInput.value.trim();
      syncChoosers();
      if (!q || state.live || typeof adapter.getSearchSuggestions !== "function") {
        closeSuggestions();
        return;
      }
      try {
        var items = await adapter.getSearchSuggestions(q, 6);
        if (normalizeQuery(els.searchInput.value) !== q) return;
        renderSuggestions(items);
      } catch (err) {
        closeSuggestions();
      }
    }

    function scheduleSuggestions() {
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        searchTimer = null;
        refreshSuggestions();
      }, 180);
    }

    function submitSearch() {
      if (searchTimer) {
        clearTimeout(searchTimer);
        searchTimer = null;
      }
      state.query = els.searchInput ? els.searchInput.value.trim() : "";
      closeSuggestions();
      syncChoosers();
      if (state.budget == null) {
        setScreen("budget");
        return;
      }
      runResults();
    }

    function clearSearch(options) {
      var opts = options || {};
      if (searchTimer) {
        clearTimeout(searchTimer);
        searchTimer = null;
      }
      if (els.searchInput) els.searchInput.value = "";
      state.query = "";
      closeSuggestions();
      syncChoosers();
      if (opts.run && state.budget != null) runResults();
      if (opts.focus && els.searchInput) els.searchInput.focus();
    }

    function applySuggestion(value) {
      if (!els.searchInput) return;
      els.searchInput.value = value;
      state.query = value;
      closeSuggestions();
      syncChoosers();
      if (state.budget != null) runResults();
      else setScreen("budget");
    }

    function moveSuggestion(delta) {
      if (!els.searchSuggestions || els.searchSuggestions.hidden || state.querySuggestions.length === 0) return;
      var count = state.querySuggestions.length;
      state.suggestionIndex = (state.suggestionIndex + delta + count) % count;
      var buttons = els.searchSuggestions.querySelectorAll(".suggestion-item");
      buttons.forEach(function (button, index) {
        button.classList.toggle("is-active", index === state.suggestionIndex);
      });
    }

    // ----- Optional live bridge UI -------------------------------------------

    function updateModeChrome() {
      if (!els.demoTag) return;
      document.body.classList.toggle("is-live-mode", state.live === true);
      var locName = document.getElementById("location-name");
      var locBadge = document.getElementById("location-badge");
      if (state.live) {
        els.demoTag.textContent = "Live Swiggy data · order placement simulated";
        els.demoTag.classList.add("is-live");
        if (locName) {
          var selected = (state.liveAddresses || []).filter(function (address) {
            return address.id === (state.liveStatus && state.liveStatus.selectedAddressId);
          })[0];
          locName.textContent = selected ? selected.label : "Saved address";
        }
        if (locBadge) locBadge.textContent = "Live";
        if (els.footerLead) els.footerLead.textContent = "Live Swiggy MCP demo · orders simulated.";
        if (els.footerDetail) {
          els.footerDetail.textContent =
            "Live restaurants, menus, cart totals and coupons come from Swiggy MCP through an optional localhost bridge. No real order is placed and no payment is taken. Not affiliated with or endorsed by Swiggy.";
        }
        document.title = "Budget Mode — live Swiggy MCP test";
      } else {
        els.demoTag.textContent = originalChrome.tag;
        els.demoTag.classList.remove("is-live");
        if (locName) locName.textContent = "Hostel Road";
        if (locBadge) locBadge.textContent = "Sample";
        if (els.footerLead) els.footerLead.textContent = originalChrome.footerLead;
        if (els.footerDetail) els.footerDetail.textContent = originalChrome.footerDetail;
        document.title = originalChrome.title;
      }
    }

    function renderLiveBar() {
      if (!els.liveBar) return;
      if (!state.liveAvailable || !state.liveStatus) {
        els.liveBar.hidden = true;
        return;
      }
      els.liveBar.hidden = false;
      els.liveBar.classList.toggle("is-live", state.live === true);

      var status = state.liveStatus;
      var authed = status.authenticated === true;
      var connected = authed && status.connected !== false;
      var cap = Number(status.cartCap) > 0 ? Number(status.cartCap) : 1000;
      var showConnect = false;
      var showUse = false;
      var showChangeAddress = false;
      var showRetry = false;
      var showSample = false;
      var showDisconnect = false;
      var statusText = "";
      var detail = "";

      if (!authed) {
        statusText = "Optional live bridge · not connected";
        detail =
          "Sample mode is still active. Connect a Swiggy account (phone + OTP in Swiggy's page) to test real restaurants and live cart totals. Requires mcp-bridge running.";
        if (status.error) detail = status.error + " Start sign-in again if retrying does not help.";
        showConnect = true;
      } else if (!connected) {
        statusText = "Optional live bridge · MCP connection problem";
        detail =
          (status.error || "Could not open the Swiggy MCP session.") +
          " Retry the connection, or Disconnect and connect again.";
        showRetry = true;
        showDisconnect = true;
      } else if (state.live) {
        var selected = state.liveAddresses.filter(function (address) {
          return address.id === status.selectedAddressId;
        })[0];
        var addressText = selected
          ? selected.label + (selected.addressLine ? " · " + selected.addressLine : "")
          : "saved delivery address selected";
        statusText = "Live Swiggy MCP active · order placement simulated";
        detail =
          "Address: " + addressText + ". Live quotes write test items to your Swiggy cart (Builders Club cap ₹" +
          cap + "). No order or payment is made.";
        showSample = true;
        showChangeAddress = true;
        showDisconnect = true;
      } else {
        statusText = "Live bridge ready · using sample data";
        detail =
          "Signed in to " + (status.mcpHost || "Swiggy MCP") +
          ". Choose Use live data to fetch real open restaurants and verify cart totals; sample mode stays active until then. Cart cap ₹" +
          cap + ".";
        showUse = true;
        showDisconnect = true;
      }

      els.liveStatusText.textContent = statusText;
      els.liveDetail.textContent = detail;
      els.liveConnectBtn.hidden = !showConnect;
      els.liveUseBtn.hidden = !showUse;
      els.liveChangeAddressBtn.hidden = !showChangeAddress;
      els.liveRetryBtn.hidden = !showRetry;
      els.liveSampleBtn.hidden = !showSample;
      els.liveDisconnectBtn.hidden = !showDisconnect;
      els.liveRetryBtn.disabled = false;
      els.liveDisconnectBtn.disabled = false;
      els.liveUseBtn.disabled = false;

      var showPanel = state.addressPanelOpen === true && authed && connected;
      els.liveAddressPanel.hidden = !showPanel;
    }

    async function refreshLiveStatus(options) {
      if (typeof adapter.getLiveStatus !== "function") return;
      var status = await adapter.getLiveStatus();
      if (!status) {
        var wasLive = state.live;
        state.liveAvailable = false;
        state.liveStatus = null;
        state.live = false;
        state.liveAddresses = [];
        state.addressPanelOpen = false;
        state.liveCartConsent = false;
        updateModeChrome();
        if (els.liveBar) els.liveBar.hidden = true;
        if (wasLive) resetApp();
        return;
      }
      state.liveAvailable = true;
      state.liveStatus = status;
      if (state.live && (!status.authenticated || status.connected === false)) {
        state.live = false;
        state.liveCartConsent = false;
        state.addressPanelOpen = false;
        updateModeChrome();
        resetApp();
        return;
      }
      renderLiveBar();
      if (options && options.openAddresses && status.authenticated && status.connected !== false) {
        openAddressPanel();
      }
    }

    function renderAddressList() {
      var addresses = state.liveAddresses;
      var status = state.liveStatus || {};
      if (!addresses.length) {
        els.liveAddressList.innerHTML =
          '<p class="live-address-empty">No saved Swiggy addresses were found. Add a serviceable address in the Swiggy app, then reload.</p>' +
          '<button type="button" class="live-inline-btn" data-live-refresh="1">Reload saved addresses</button>';
        return;
      }
      var html = '<div class="live-address-options">';
      addresses.forEach(function (address) {
        var selected = address.id === status.selectedAddressId;
        html +=
          '<button type="button" class="address-btn' + (selected ? " is-selected" : "") +
          '" data-live-address-id="' + esc(address.id) + '">' +
            '<span class="address-label">' + esc(address.label || "Saved address") +
              (address.isDefault || address.id === status.defaultAddressId
                ? ' <span class="tag">default</span>'
                : "") +
            "</span>" +
            '<span class="address-line">' + esc(address.addressLine || "") + "</span>" +
          "</button>";
      });
      html += "</div>";
      html += '<button type="button" class="live-inline-btn" data-live-refresh="1">Reload saved addresses</button>';
      els.liveAddressList.innerHTML = html;
    }

    function openAddressPanel() {
      if (!state.liveAvailable || !state.liveStatus) return;
      if (!state.liveStatus.authenticated || state.liveStatus.connected === false) {
        renderLiveBar();
        return;
      }
      state.addressPanelOpen = true;
      els.liveAddressList.innerHTML =
        '<p class="live-address-loading" role="status">Loading saved Swiggy addresses…</p>';
      renderLiveBar();
      adapter
        .getLiveAddresses()
        .then(function (data) {
          if (!state.liveAvailable) return;
          state.liveAddresses = data && Array.isArray(data.addresses) ? data.addresses : [];
          state.liveStatus = Object.assign({}, state.liveStatus, {
            selectedAddressId: data && data.selectedAddressId ? data.selectedAddressId : state.liveStatus.selectedAddressId,
            defaultAddressId: data && data.defaultAddressId ? data.defaultAddressId : null
          });
          renderLiveBar();
          renderAddressList();
        })
        .catch(function (error) {
          if (error && error.code === "AUTH_REQUIRED") {
            state.liveStatus = Object.assign({}, state.liveStatus, { authenticated: false, connected: false });
            state.addressPanelOpen = false;
            renderLiveBar();
            refreshLiveStatus();
            return;
          }
          els.liveAddressList.innerHTML =
            '<p class="live-address-error" role="alert">' +
              esc((error && error.message) || "Could not load saved addresses.") +
            "</p>" +
            '<button type="button" class="live-inline-btn" data-live-refresh="1">Reload saved addresses</button>';
        });
    }

    async function selectAddressFromPanel(addressId, button) {
      if (button) button.disabled = true;
      try {
        var data = await adapter.selectLiveAddress(addressId);
        state.liveStatus = Object.assign({}, state.liveStatus, {
          selectedAddressId: data.selectedAddressId || addressId
        });
        state.addressPanelOpen = false;
        state.live = true;
        state.liveCartConsent = false;
        updateModeChrome();
        resetApp();
        renderLiveBar();
      } catch (error) {
        if (error && error.code === "AUTH_REQUIRED") {
          state.liveStatus = Object.assign({}, state.liveStatus, { authenticated: false, connected: false });
          state.addressPanelOpen = false;
          updateModeChrome();
          renderLiveBar();
          await refreshLiveStatus();
          return;
        }
        renderAddressList();
        els.liveAddressList.insertAdjacentHTML(
          "afterbegin",
          '<p class="live-address-error" role="alert">' +
            esc((error && error.message) || "Could not select that address.") +
          "</p>"
        );
      }
    }

    async function disconnectLive() {
      els.liveDisconnectBtn.disabled = true;
      try {
        await adapter.logoutLive();
      } catch (error) {
        els.liveDisconnectBtn.disabled = false;
        els.liveDetail.textContent =
          "Could not disconnect: " + ((error && error.message) || "live bridge unreachable.");
        return;
      }
      state.live = false;
      state.liveStatus = state.liveStatus
        ? Object.assign({}, state.liveStatus, {
            authenticated: false,
            connected: false,
            selectedAddressId: null,
            error: null,
            errorCode: null
          })
        : null;
      state.liveAddresses = [];
      state.addressPanelOpen = false;
      state.liveCartConsent = false;
      updateModeChrome();
      resetApp();
      renderLiveBar();
      refreshLiveStatus();
    }

    function chooseBudget(amount) {
      state.budget = amount;
      state.results = null;
      syncChoosers();
      setScreen("craving");
    }

    els.budgetButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        chooseBudget(Number(btn.dataset.budget));
      });
    });

    els.customForm.addEventListener("submit", function (event) {
      event.preventDefault();
      var raw = els.customInput.value.trim();
      var amount = Number(raw);
      if (raw === "" || !isFinite(amount) || !Number.isInteger(amount) || amount < 1) {
        els.budgetError.textContent = "Enter a whole-rupee amount of ₹1 or more.";
        els.budgetError.hidden = false;
        els.customInput.focus();
        return;
      }
      if (state.live) {
        var liveCap = state.liveStatus && Number(state.liveStatus.cartCap) > 0
          ? Number(state.liveStatus.cartCap)
          : 1000;
        if (amount > liveCap) {
          els.budgetError.textContent =
            "Live quotes are capped at ₹" + liveCap +
            " by the Swiggy Builders Club cart limit. Use sample data for larger budgets.";
          els.budgetError.hidden = false;
          els.customInput.focus();
          return;
        }
      }
      els.budgetError.hidden = true;
      els.budgetError.textContent = "";
      chooseBudget(amount);
    });

    els.categoryButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.category = btn.dataset.category;
        syncChoosers();
      });
    });

    els.dietButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.diet = btn.dataset.diet;
        syncChoosers();
      });
    });

    if (els.searchForm) {
      els.searchForm.addEventListener("submit", function (event) {
        event.preventDefault();
        submitSearch();
      });
    }

    if (els.searchInput) {
      els.searchInput.addEventListener("input", function () {
        state.query = els.searchInput.value.trim();
        syncChoosers();
        scheduleSuggestions();
      });
      els.searchInput.addEventListener("focus", function () {
        if (els.searchInput.value.trim() && !state.live) refreshSuggestions();
      });
      els.searchInput.addEventListener("keydown", function (event) {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          moveSuggestion(1);
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          moveSuggestion(-1);
        } else if (event.key === "Escape") {
          closeSuggestions();
        } else if (event.key === "Enter" && state.suggestionIndex >= 0 && state.querySuggestions[state.suggestionIndex]) {
          event.preventDefault();
          applySuggestion(state.querySuggestions[state.suggestionIndex].value);
        }
      });
    }

    if (els.searchClear) {
      els.searchClear.addEventListener("click", function () {
        clearSearch({ run: true, focus: true });
      });
    }

    if (els.searchSuggestions) {
      els.searchSuggestions.addEventListener("click", function (event) {
        var button = event.target.closest("[data-suggestion]");
        if (!button) return;
        applySuggestion(button.dataset.suggestion);
      });
    }

    document.addEventListener("click", function (event) {
      if (!event.target.closest(".craving-search")) closeSuggestions();
    });

    if (els.liveConnectBtn) {
      els.liveConnectBtn.addEventListener("click", function () {
        window.location.href = "/auth/start";
      });
    }
    if (els.liveUseBtn) {
      els.liveUseBtn.addEventListener("click", function () {
        if (!state.liveStatus || !state.liveStatus.authenticated) {
          window.location.href = "/auth/start";
          return;
        }
        if (state.liveStatus.connected === false) {
          refreshLiveStatus();
          return;
        }
        openAddressPanel();
      });
    }
    if (els.liveChangeAddressBtn) {
      els.liveChangeAddressBtn.addEventListener("click", openAddressPanel);
    }
    if (els.liveRetryBtn) {
      els.liveRetryBtn.addEventListener("click", async function () {
        els.liveRetryBtn.disabled = true;
        await refreshLiveStatus();
        els.liveRetryBtn.disabled = false;
      });
    }
    if (els.liveSampleBtn) {
      els.liveSampleBtn.addEventListener("click", function () {
        state.live = false;
        state.addressPanelOpen = false;
        state.liveCartConsent = false;
        updateModeChrome();
        resetApp();
        renderLiveBar();
      });
    }
    if (els.liveDisconnectBtn) {
      els.liveDisconnectBtn.addEventListener("click", disconnectLive);
    }
    if (els.liveAddressList) {
      els.liveAddressList.addEventListener("click", function (event) {
        var refresh = event.target.closest("[data-live-refresh]");
        if (refresh) {
          openAddressPanel();
          return;
        }
        var addressBtn = event.target.closest("[data-live-address-id]");
        if (addressBtn) selectAddressFromPanel(addressBtn.dataset.liveAddressId, addressBtn);
      });
    }

    els.showMealsBtn.addEventListener("click", function () {
      submitSearch();
    });

    document.addEventListener("click", function (event) {
      var btn = event.target.closest("[data-go]");
      if (!btn) return;
      var target = btn.dataset.go;
      if (target === "budget") {
        setScreen("budget");
      } else if (target === "craving") {
        syncChoosers();
        setScreen("craving");
      } else if (target === "results" && state.results) {
        renderResults();
        setScreen("results");
      }
    });

    // ----- Results -----------------------------------------------------------

    function liveEmptyStateHTML(result) {
      var quoted = result.quotedCount || 0;
      var considered = result.totalConsidered || 0;
      var attempts = result.quoteAttempts || 0;
      var failures = result.quoteFailures || 0;
      var body;
      if (result.nearestWorkingBudget != null) {
        body =
          "<h3>No verified live meal fits " + formatRs(result.budget) + " yet.</h3>" +
          '<p class="muted">The cheapest total actually verified was ' +
            formatRs(result.nearestWorkingBudget) +
            ", which is above this budget. Try a higher budget or different filters.</p>";
      } else if (considered === 0) {
        body =
          "<h3>No live dishes matched " + (result.query ? "“" + esc(result.query) + "”" : "these filters") + ".</h3>" +
          '<p class="muted">Live menus returned no orderable, no-variant items for this search, craving and diet, or no open restaurants were found for this address.</p>';
      } else {
        body =
          "<h3>No verified live meal fits " + formatRs(result.budget) + ".</h3>" +
          '<p class="muted">No live cart quote in this capped check came in at or under budget.</p>';
      }
      return (
        '<div class="state-card empty-state live-empty" role="status">' +
          '<p class="eyebrow">Live MCP · no match</p>' +
          body +
          '<p class="results-detail"><strong>' + considered + "</strong> capped candidate meal(s) built from <strong>" +
            (result.catalogRestaurants || 0) + "</strong> live restaurant(s); <strong>" + attempts +
            "</strong> quote attempt(s), <strong>" + quoted + "</strong> verified.</p>" +
          (failures > 0
            ? '<p class="results-detail">' + failures + " live quote attempt(s) failed and were not treated as matches.</p>"
            : "") +
          (result.query
            ? '<div class="empty-actions"><button type="button" class="btn btn-secondary btn-small" data-action="clear-search">Clear search</button></div>'
            : "") +
          '<p class="fineprint">Live mode checks a capped candidate list and is not exhaustive. No order was placed.</p>' +
        "</div>"
      );
    }

    function emptyStateHTML(result) {
      if (result.live) return liveEmptyStateHTML(result);
      var queryCopy = result.query ? ' for “' + esc(result.query) + '”' : "";
      if (result.nearestWorkingBudget != null) {
        return (
          '<div class="state-card empty-state" role="status">' +
            '<p class="eyebrow">No match</p>' +
            "<h3>Nothing fits " + formatRs(result.budget) + queryCopy + ". Try " + formatRs(result.nearestWorkingBudget) + ".</h3>" +
            '<p class="muted">That is the cheapest final bill for this search, craving and diet in the sample data.</p>' +
            '<div class="empty-actions">' +
              '<button type="button" class="btn btn-primary" data-action="try-nearest" data-amount="' + result.nearestWorkingBudget + '">Try ' + formatRs(result.nearestWorkingBudget) + "</button>" +
              (result.query ? '<button type="button" class="btn btn-secondary" data-action="clear-search">Clear search</button>' : "") +
            "</div>" +
          "</div>"
        );
      }
      var heading;
      if (result.query) {
        heading =
          "No meals match “" + esc(result.query) + "”" +
          (result.category !== "all" ? " with " + esc(categoryLabel(result.category)) : "") +
          " and " + esc(DIET_LABELS[result.diet]) + ".";
      } else {
        heading = "Nothing fits " + formatRs(result.budget) + " with these filters.";
      }
      return (
        '<div class="state-card empty-state" role="status">' +
          '<p class="eyebrow">No match</p>' +
          "<h3>" + heading + "</h3>" +
          '<p class="muted">' +
            (result.query
              ? "Try a different dish, restaurant or craving — or clear the search."
              : "No sample meal matches this craving and diet at any price. Try a different craving or diet.") +
          "</p>" +
          '<div class="empty-actions">' +
            (result.query ? '<button type="button" class="btn btn-primary" data-action="clear-search">Clear search</button>' : "") +
            '<button type="button" class="btn btn-secondary" data-go="craving">Change filters</button>' +
          "</div>" +
        "</div>"
      );
    }

    function liveMealCardHTML(meal, index, budget) {
      var quote = meal.quote;
      var pricing = quote.pricing;
      var under = budget - meal.final;
      var meta = [];
      if (meal.restaurant.areaName) meta.push(esc(meal.restaurant.areaName));
      if (typeof meal.restaurant.distanceKm === "number" && isFinite(meal.restaurant.distanceKm)) {
        meta.push(meal.restaurant.distanceKm + " km");
      }
      meta.push(meal.items.length + (meal.items.length === 1 ? " item" : " items"));
      meta.push(meal.coupon ? "live coupon " + esc(meal.coupon.code) + " applied" : "no live coupon applied");
      var itemsHtml = meal.items.map(function (it) {
        return (
          '<li><span class="item-name">' + itemDietMarkerHTML(it) + esc(it.name) + "</span>" +
          '<span class="item-price">' + formatRs(it.price) + "</span></li>"
        );
      }).join("");
      var billMini =
        "Items " + formatRs(pricing.itemTotal) +
        " + delivery " + formatRs(pricing.deliveryCharge || 0) +
        " + taxes & charges " + formatRs(pricing.taxesAndCharges || 0) +
        (typeof pricing.packagingFee === "number" && isFinite(pricing.packagingFee)
          ? " + packaging " + formatRs(pricing.packagingFee)
          : "") +
        (meal.discount > 0 ? " − coupon " + formatRs(meal.discount) : "");

      return (
        '<article class="meal-card live-card spotlight-card">' +
          mealPhotoHTML(meal) +
          '<div class="meal-card-head">' +
            '<div class="restaurant-lockup">' +
              restaurantAvatarHTML(meal.restaurant.name) +
              "<div>" +
                '<p class="meal-rank"><span class="live-spark" aria-hidden="true"></span> Live option ' + (index + 1) + "</p>" +
                '<h3 class="restaurant-name">' + esc(meal.restaurant.name) + "</h3>" +
                '<p class="meal-meta">' + meta.join(" · ") + "</p>" +
              "</div>" +
            "</div>" +
            dietBadgeHTML(meal.items) +
          "</div>" +
          '<ul class="meal-items">' + itemsHtml + "</ul>" +
          '<div class="meal-total">' +
            "<div>" +
              '<span class="total-label">Verified live total</span>' +
              '<strong class="final-price">' + formatRs(meal.final) + "</strong>" +
            "</div>" +
            '<span class="under-pill">' + esc(budgetHeadroomShort(meal.final, budget)) + "</span>" +
          "</div>" +
          '<p class="headroom-note">' + esc(budgetHeadroomText(meal.final, budget)) + "</p>" +
          budgetMeterHTML(meal.final, budget) +
          '<p class="bill-mini">' + billMini + "</p>" +
          '<p class="live-card-note">Real Swiggy cart total via MCP. Order placement stays simulated.</p>' +
          '<div class="card-actions">' +
            '<button type="button" class="btn btn-primary btn-small" data-action="view-bill" data-meal-index="' + index + '">View live bill</button>' +
          "</div>" +
        "</article>"
      );
    }

    function mealCardHTML(meal, index, budget) {
      if (meal.live) return liveMealCardHTML(meal, index, budget);
      var bill = meal.bill;
      var under = budget - meal.final;
      var gap = meal.restaurant.free_delivery_min - meal.itemTotal;
      var suggestion = meal.addOnSuggestion || null;
      var itemsHtml = meal.items.map(function (it) {
        return (
          '<li><span class="item-name">' + itemDietMarkerHTML(it) + esc(it.name) + "</span>" +
          '<span class="item-price">' + formatRs(it.price) + "</span></li>"
        );
      }).join("");

      var addonHtml = "";
      if (suggestion) {
        var addOn = suggestion.addOn;
        addonHtml =
          '<div class="addon-note">' +
            "<p><strong>Within " + formatRs(gap) + " of free delivery.</strong> " +
            "Add " + esc(addOn.name) + " (" + formatRs(addOn.price) + "): final bill becomes " +
            formatRs(suggestion.newFinal) + ", still " +
            formatRs(budget - suggestion.newFinal) + " left in your " + formatRs(budget) + " budget.</p>" +
          "</div>";
      }

      return (
        '<article class="meal-card spotlight-card">' +
          mealPhotoHTML(meal) +
          '<div class="meal-card-head">' +
            '<div class="restaurant-lockup">' +
              restaurantAvatarHTML(meal.restaurant.name) +
              "<div>" +
                '<p class="meal-rank">Option ' + (index + 1) + "</p>" +
                '<h3 class="restaurant-name">' + esc(meal.restaurant.name) + "</h3>" +
                '<p class="meal-meta">' + meal.items.length + (meal.items.length === 1 ? " item" : " items") +
                  " · " + (meal.coupon ? "Coupon " + esc(meal.coupon.code) + " applied" : "No valid coupon") +
                "</p>" +
              "</div>" +
            "</div>" +
            dietBadgeHTML(meal.items) +
          "</div>" +
          '<ul class="meal-items">' + itemsHtml + "</ul>" +
          '<div class="meal-total">' +
            "<div>" +
              '<span class="total-label">Final bill</span>' +
              '<strong class="final-price">' + formatRs(meal.final) + "</strong>" +
            "</div>" +
            '<span class="under-pill">' + esc(budgetHeadroomShort(meal.final, budget)) + "</span>" +
          "</div>" +
          '<p class="headroom-note">' + esc(budgetHeadroomText(meal.final, budget)) + "</p>" +
          budgetMeterHTML(meal.final, budget) +
          '<p class="bill-mini">Items ' + formatRs(bill.itemTotal) +
            " + delivery " + formatRs(bill.deliveryFee) +
            " + platform " + formatRs(bill.platformFee) +
            " + GST " + formatRs(bill.gst) +
            " − coupon " + formatRs(bill.discount) +
          "</p>" +
          addonHtml +
          '<div class="card-actions">' +
            '<button type="button" class="btn btn-primary btn-small" data-action="view-bill" data-meal-index="' + index + '">View bill</button>' +
            (suggestion
              ? '<button type="button" class="btn btn-secondary btn-small" data-action="view-with-addon" data-meal-index="' + index + '">Add ' + esc(suggestion.addOn.name) + " · " + formatRs(suggestion.newFinal) + "</button>"
              : "") +
          "</div>" +
        "</article>"
      );
    }

    function renderResults() {
      var result = state.results;
      if (!result) return;

      els.resultsTitle.textContent = "Meals that fit " + formatRs(result.budget);
      els.resultsContext.textContent =
        formatRs(result.budget) +
        (result.query ? ' · “' + result.query + '”' : "") +
        " · " + categoryLabel(result.category) + " · " + DIET_LABELS[result.diet] +
        (result.live ? " · Live MCP" : "");
      if (els.resultsLede) {
        els.resultsLede.textContent = result.live ? LIVE_RESULTS_LEDE : SAMPLE_RESULTS_LEDE;
      }

      if (result.results.length === 0) {
        els.resultsContent.innerHTML = emptyStateHTML(result);
        return;
      }

      var html = '<div class="results-list">';
      result.results.forEach(function (meal, index) {
        html += mealCardHTML(meal, index, result.budget);
      });
      html += "</div>";
      if (result.live) {
        html +=
          '<p class="results-footnote">Showing ' + result.results.length + " of " + result.totalFitting +
          " verified meal(s) that fit, from " + result.quotedCount + " live Swiggy cart quote(s). " +
          result.totalConsidered + " capped candidate meal(s) considered; " + result.quoteAttempts +
          " quoted. This check is not exhaustive and no order was placed.</p>";
      } else {
        html +=
          '<p class="results-footnote">Showing ' + result.results.length + " of " +
          result.totalFitting + " matching meals, ranked by closest to budget, then highest value.</p>";
      }
      els.resultsContent.innerHTML = html;
    }

    async function runResults() {
      syncChoosers();
      setScreen("results");
      if (state.live) {
        await runLiveResults();
        return;
      }
      if (els.resultsLede) els.resultsLede.textContent = SAMPLE_RESULTS_LEDE;
      els.resultsContent.innerHTML =
        '<div class="state-card loading-card" role="status"><p class="state-title">Building meals that fit ' +
        formatRs(state.budget) + "…</p>" +
        '<p class="muted">Sample prices, fees, GST and coupons are being added up.</p>' +
        loadingSkeletonHTML() + "</div>";

      try {
        var found = await findMeals({
          budget: state.budget,
          category: state.category,
          diet: state.diet,
          query: state.query,
          limit: MAX_RESULTS
        });

        var withSuggestions = [];
        for (var i = 0; i < found.results.length; i++) {
          var meal = found.results[i];
          var suggestion = await suggestAddOn(meal, {
            budget: state.budget,
            diet: state.diet
          });
          withSuggestions.push(Object.assign({}, meal, { addOnSuggestion: suggestion }));
        }

        state.results = Object.assign({}, found, { results: withSuggestions });
        renderResults();
      } catch (err) {
        state.results = null;
        els.resultsContent.innerHTML =
          '<div class="state-card state-error" role="alert">' +
            "<h3>We could not load the sample menu.</h3>" +
            '<p class="muted">If you opened index.html directly, try reloading. If the problem continues, serve the folder with a local server (see README).</p>' +
          "</div>";
      }
    }

    // ----- Live results flow (opt-in) ----------------------------------------

    function renderLiveContext() {
      els.resultsTitle.textContent = "Meals that fit " + formatRs(state.budget);
      els.resultsContext.textContent =
        formatRs(state.budget) +
        (state.query ? ' · “' + state.query + '”' : "") +
        " · " + categoryLabel(state.category) + " · " + DIET_LABELS[state.diet] + " · Live MCP";
      if (els.resultsLede) els.resultsLede.textContent = LIVE_RESULTS_LEDE;
    }

    function renderLiveLoading(title, detail) {
      renderLiveContext();
      els.resultsContent.innerHTML =
        '<div class="state-card loading-card" role="status">' +
          '<p class="state-title">' + esc(title) + "</p>" +
          '<p class="muted">' + esc(detail) + "</p>" +
          loadingSkeletonHTML() +
        "</div>";
    }

    function renderLiveRunError(title, message, showReconnect) {
      renderLiveContext();
      els.resultsTitle.textContent = "Live meals unavailable";
      state.results = null;
      els.resultsContent.innerHTML =
        '<div class="state-card state-error" role="alert">' +
          '<p class="eyebrow">Live MCP</p>' +
          "<h3>" + esc(title) + "</h3>" +
          '<p class="muted">' + esc(message) + "</p>" +
          (showReconnect
            ? '<div class="empty-actions"><button type="button" class="btn btn-primary btn-small" data-action="live-reconnect">Reconnect Swiggy</button></div>'
            : "") +
          '<p class="fineprint">No order was placed. Sample mode is still available from the live bar.</p>' +
        "</div>";
    }

    function renderLiveCartConsent(summary) {
      renderLiveContext();
      els.resultsTitle.textContent = "Confirm before live quotes";
      if (els.resultsLede) {
        els.resultsLede.textContent =
          "Live quotes mutate your real Swiggy cart. Confirm before Budget Mode replaces its contents with test items.";
      }
      var count = summary && summary.itemCount ? summary.itemCount : 0;
      var restaurant = summary && summary.restaurantName ? " from " + esc(summary.restaurantName) : "";
      var total =
        summary && typeof summary.toPay === "number" && isFinite(summary.toPay)
          ? " Current live cart total: " + formatRs(summary.toPay) + "."
          : "";
      els.resultsContent.innerHTML =
        '<div class="state-card consent-card" role="alert">' +
          '<p class="eyebrow">Live MCP · cart replacement</p>' +
          "<h3>Live quotes replace what is in your Swiggy cart.</h3>" +
          '<p class="muted">Your Swiggy cart currently has ' + count + " item" + (count === 1 ? "" : "s") +
            restaurant + "." + total +
            " To verify each candidate total, Budget Mode writes test items to that real cart using Swiggy MCP. The previous cart contents are replaced.</p>" +
          '<p class="live-warning">Continue only with a test account or a cart you are happy to replace. No order is placed and no payment is taken. You can clear the test items in Swiggy afterwards.</p>' +
          '<div class="empty-actions consent-actions">' +
            '<button type="button" class="btn btn-primary btn-small" data-action="confirm-live-cart">Replace cart and show live meals</button>' +
            '<button type="button" class="btn btn-secondary btn-small" data-go="craving">Change filters first</button>' +
          "</div>" +
        "</div>";
    }

    function handleLiveRunError(error) {
      var message = (error && error.message) || "The live Swiggy MCP request failed.";
      if (error && error.code === "AUTH_REQUIRED") {
        state.live = false;
        state.liveAddresses = [];
        state.addressPanelOpen = false;
        state.liveCartConsent = false;
        updateModeChrome();
        renderLiveBar();
        refreshLiveStatus();
        renderLiveRunError(
          "Swiggy sign-in needed",
          "Reconnect from the live bar and choose your address again. Sample mode remains available. " + message,
          true
        );
        return;
      }
      var reconnect =
        error &&
        (error.code === "LIVE_UNREACHABLE" ||
          error.code === "LIVE_TIMEOUT" ||
          error.code === "MCP_CONNECTION_ERROR" ||
          error.code === "MCP_CONNECTION_ERROR");
      renderLiveRunError("Could not verify live meals", message, reconnect);
    }

    async function executeLiveSearch() {
      renderLiveLoading(
        "Pricing live meals through Swiggy MCP…",
        "Fetching open restaurants and menus, then verifying a capped set of candidates with real Swiggy cart quotes. This writes test items to your Swiggy cart and can take a little while."
      );
      try {
        var result = await findLiveMeals({
          budget: state.budget,
          category: state.category,
          diet: state.diet,
          query: state.query,
          limit: MAX_RESULTS,
          // runLiveResults already checked the current cart. An empty cart needs
          // no replacement consent; after the first test quote it contains our
          // own candidate items, so later candidates need not re-prompt.
          confirmReplaceCart: true
        });
        state.results = result;
        renderResults();
      } catch (error) {
        if (error && error.code === "CART_REPLACEMENT_REQUIRED") {
          state.liveCartConsent = false;
          var current =
            (error.details && error.details.currentCart) || {
              itemCount: 0,
              restaurantName: null,
              toPay: null
            };
          renderLiveCartConsent(current);
          return;
        }
        handleLiveRunError(error);
      }
    }

    async function runLiveResults() {
      var cap =
        state.liveStatus && Number(state.liveStatus.cartCap) > 0
          ? Number(state.liveStatus.cartCap)
          : 1000;
      if (state.budget > cap) {
        renderLiveRunError(
          "Budget above the live cart cap",
          "Swiggy Builders Club limits a live cart to ₹" + cap + ". Lower your budget, or switch to sample data for larger budgets.",
          false
        );
        return;
      }
      renderLiveLoading(
        "Checking your Swiggy cart before live quotes…",
        "Reading your current cart so we can warn you before replacing it. No order is placed."
      );
      try {
        var summary = await adapter.getLiveCartSummary();
        if (summary && (summary.hasItems || summary.itemCount > 0) && !state.liveCartConsent) {
          renderLiveCartConsent(summary);
          return;
        }
      } catch (error) {
        handleLiveRunError(error);
        return;
      }
      await executeLiveSearch();
    }

    els.resultsContent.addEventListener("click", function (event) {
      var btn = event.target.closest("button[data-action]");
      if (!btn) return;
      var action = btn.dataset.action;

      if (action === "confirm-live-cart") {
        state.liveCartConsent = true;
        runLiveResults();
        return;
      }
      if (action === "live-reconnect") {
        window.location.href = "/auth/start";
        return;
      }
      if (action === "clear-search") {
        clearSearch({ run: true, focus: false });
        return;
      }
      if (action === "try-nearest") {
        state.budget = Number(btn.dataset.amount);
        syncChoosers();
        runResults();
        return;
      }

      var index = Number(btn.dataset.mealIndex);
      var meal = state.results && state.results.results[index];
      if (!meal) return;

      if (action === "view-bill") {
        openCart(meal, null);
      } else if (action === "view-with-addon" && meal.addOnSuggestion) {
        openCart(meal, meal.addOnSuggestion);
      }
    });

    // ----- Cart and bill -----------------------------------------------------

    function openCart(meal, suggestion) {
      if (meal.live) {
        state.cart = {
          live: true,
          restaurant: meal.restaurant,
          items: meal.items,
          quote: meal.quote,
          addOnApplied: null,
          originalMeal: meal
        };
        renderCart();
        setScreen("cart");
        return;
      }
      if (suggestion) {
        state.cart = {
          restaurant: meal.restaurant,
          items: suggestion.newBill.items,
          bill: suggestion.newBill,
          addOnApplied: suggestion.addOn,
          originalMeal: meal
        };
      } else {
        state.cart = {
          restaurant: meal.restaurant,
          items: meal.items,
          bill: meal.bill,
          addOnApplied: null,
          originalMeal: meal
        };
      }
      renderCart();
      setScreen("cart");
    }

    function renderLiveCart(cart) {
      var quote = cart.quote;
      var pricing = quote.pricing;
      var final = Number(pricing.toPay);
      var budget = state.budget;
      var under = budget - final;
      var coupon = quote.coupon;
      if (els.cartLede) els.cartLede.textContent = LIVE_CART_LEDE;

      var itemsHtml = cart.items.map(function (it) {
        return (
          "<li>" +
            '<span class="item-name">' + itemDietMarkerHTML(it) + esc(it.name) + "</span>" +
            '<span class="item-price">' + formatRs(it.price) + "</span>" +
          "</li>"
        );
      }).join("");
      var verified = quote.verifiedAt ? new Date(quote.verifiedAt).toLocaleTimeString() : "just now";
      var couponUnavailable = quote.couponCheck && quote.couponCheck.status === "unavailable";

      els.cartContent.innerHTML =
        '<div class="bill-card live-bill-card receipt-card">' +
          '<div class="bill-card-head">' +
            '<div class="restaurant-lockup">' +
              restaurantAvatarHTML(cart.restaurant.name) +
              "<div>" +
                '<p class="eyebrow">Live Swiggy quote · MCP</p>' +
                "<h3>" + esc(cart.restaurant.name) + "</h3>" +
              "</div>" +
            "</div>" +
            dietBadgeHTML(cart.items) +
          "</div>" +
          '<ul class="meal-items cart-items">' + itemsHtml + "</ul>" +
          '<dl class="bill-lines">' +
            '<div class="bill-line"><dt>Item total</dt><dd>' + formatRs(pricing.itemTotal) + "</dd></div>" +
            '<div class="bill-line"><dt>Delivery charge' +
              (quote.freeDeliveryApplied ? ' <span class="tag tag-free">free delivery applied</span>' : "") +
              "</dt><dd>" + formatRs(pricing.deliveryCharge || 0) + "</dd></div>" +
            '<div class="bill-line"><dt>Taxes &amp; charges</dt><dd>' + formatRs(pricing.taxesAndCharges || 0) + "</dd></div>" +
            (typeof pricing.packagingFee === "number" && isFinite(pricing.packagingFee)
              ? '<div class="bill-line"><dt>Packaging fee</dt><dd>' + formatRs(pricing.packagingFee) + "</dd></div>"
              : "") +
            '<div class="bill-line discount-line"><dt>Coupon discount' +
              (coupon && coupon.discount > 0 ? ' <span class="tag">' + esc(coupon.code) + "</span>" : "") +
              "</dt><dd>" +
              (coupon && coupon.discount > 0 ? "− " + formatRs(coupon.discount) : formatRs(0)) +
            "</dd></div>" +
            '<div class="bill-line total-line"><dt>Final total</dt><dd>' + formatRs(final) + "</dd></div>" +
          "</dl>" +
          '<p class="budget-note">' + esc(budgetHeadroomText(final, budget)) + ".</p>" +
          budgetMeterHTML(final, budget) +
          (couponUnavailable
            ? '<p class="fineprint">Live coupons could not be checked for this quote, so the total is shown without a verified coupon.</p>'
            : "") +
          '<p class="fineprint">Live total from Swiggy MCP, verified at ' + esc(verified) +
            ". Order placement is simulated: no order has been placed and no payment will be taken.</p>" +
          '<p class="fineprint">Building this quote wrote the items above to your Swiggy cart, replacing its previous contents. Clear the cart in Swiggy if you do not want them.</p>' +
        "</div>";
    }

    function renderCart() {
      var cart = state.cart;
      if (!cart) return;
      if (cart.live) {
        renderLiveCart(cart);
        return;
      }
      if (els.cartLede) els.cartLede.textContent = SAMPLE_CART_LEDE;
      var bill = cart.bill;
      var budget = state.budget;
      var under = budget - bill.final;
      var addOnId = cart.addOnApplied ? cart.addOnApplied.id : null;

      var itemsHtml = cart.items.map(function (it) {
        var isAddOn = addOnId && it.id === addOnId;
        return (
          "<li>" +
            '<span class="item-name">' + itemDietMarkerHTML(it) + esc(it.name) +
              (isAddOn ? ' <span class="tag tag-addon">suggested add-on</span>' : "") +
            "</span>" +
            '<span class="item-price">' + formatRs(it.price) + "</span>" +
          "</li>"
        );
      }).join("");

      els.cartContent.innerHTML =
        '<div class="bill-card receipt-card">' +
          '<div class="bill-card-head">' +
            '<div class="restaurant-lockup">' +
              restaurantAvatarHTML(cart.restaurant.name) +
              "<div>" +
                '<p class="eyebrow">Simulated order</p>' +
                "<h3>" + esc(cart.restaurant.name) + "</h3>" +
              "</div>" +
            "</div>" +
            dietBadgeHTML(cart.items) +
          "</div>" +
          (cart.addOnApplied
            ? '<p class="addon-cart-note">Includes the suggested add-on <strong>' + esc(cart.addOnApplied.name) + "</strong> to unlock free delivery. The final total stays within your budget.</p>"
            : "") +
          '<ul class="meal-items cart-items">' + itemsHtml + "</ul>" +
          '<dl class="bill-lines">' +
            '<div class="bill-line"><dt>Item total</dt><dd>' + formatRs(bill.itemTotal) + "</dd></div>" +
            '<div class="bill-line"><dt>Delivery fee' +
              (bill.freeDeliveryApplied ? ' <span class="tag tag-free">free delivery applied</span>' : "") +
              "</dt><dd>" + formatRs(bill.deliveryFee) + "</dd></div>" +
            '<div class="bill-line"><dt>Platform fee</dt><dd>' + formatRs(bill.platformFee) + "</dd></div>" +
            '<div class="bill-line"><dt>GST (' + bill.gstPercent + "%)</dt><dd>" + formatRs(bill.gst) + "</dd></div>" +
            '<div class="bill-line discount-line"><dt>Coupon discount' +
              (bill.coupon ? ' <span class="tag">' + esc(bill.coupon.code) + "</span>" : "") +
              "</dt><dd>" + (bill.discount > 0 ? "− " + formatRs(bill.discount) : formatRs(0)) + "</dd></div>" +
            '<div class="bill-line total-line"><dt>Final total</dt><dd>' + formatRs(bill.final) + "</dd></div>" +
          "</dl>" +
          '<p class="budget-note">' + esc(budgetHeadroomText(bill.final, budget)) + ".</p>" +
          budgetMeterHTML(bill.final, budget) +
          (!bill.freeDeliveryApplied
            ? '<p class="fineprint">Delivery fee applies below ' + formatRs(bill.freeDeliveryMinimum) + " of items at this restaurant.</p>"
            : "") +
          '<p class="fineprint">Demo uses sample data. This bill is simulated; no payment will be taken.</p>' +
        "</div>";
    }

    els.placeOrderBtn.addEventListener("click", function () {
      if (!state.cart) return;
      renderConfirm();
      setScreen("confirm");
    });

    // ----- Confirm -----------------------------------------------------------

    function renderLiveConfirm(cart) {
      var quote = cart.quote;
      var pricing = quote.pricing;
      var final = Number(pricing.toPay);
      var budget = state.budget;
      var under = budget - final;
      var itemNames = cart.items.map(function (it) {
        return esc(it.name);
      }).join(", ");

      els.confirmContent.innerHTML =
        '<div class="confirm-card live-confirm-card receipt-card" role="status">' +
          celebrationHTML() +
          '<span class="simulated-stamp">Simulated</span>' +
          '<div class="confirm-mark" aria-hidden="true">✓</div>' +
          '<h2 id="confirm-title">Order placed (simulated)</h2>' +
          '<p class="lede">That is the end of the live-test journey. No real order was placed: this prototype never called Swiggy\'s order or payment tools, and no payment was taken.</p>' +
          '<dl class="bill-lines">' +
            '<div class="bill-line"><dt>Restaurant</dt><dd>' + esc(cart.restaurant.name) + "</dd></div>" +
            '<div class="bill-line"><dt>Items</dt><dd>' + itemNames + "</dd></div>" +
            '<div class="bill-line"><dt>Live total</dt><dd>' + formatRs(final) + "</dd></div>" +
            '<div class="bill-line"><dt>Budget</dt><dd>' + esc(budgetHeadroomText(final, budget)) + "</dd></div>" +
            (quote.coupon
              ? '<div class="bill-line"><dt>Live coupon</dt><dd>' + esc(quote.coupon.code) + " (− " + formatRs(quote.coupon.discount) + ")</dd></div>"
              : "") +
          "</dl>" +
          '<p class="fineprint">Your live Swiggy cart may still contain these test items; clear it in Swiggy if you do not want them. Live data via Swiggy MCP; order placement is simulated.</p>' +
        "</div>";
    }

    function renderConfirm() {
      var cart = state.cart;
      if (!cart) return;
      if (cart.live) {
        renderLiveConfirm(cart);
        return;
      }
      var bill = cart.bill;
      var budget = state.budget;
      var under = budget - bill.final;
      var itemNames = cart.items.map(function (it) {
        return esc(it.name);
      }).join(", ");

      els.confirmContent.innerHTML =
        '<div class="confirm-card receipt-card" role="status">' +
          celebrationHTML() +
          '<span class="simulated-stamp">Simulated</span>' +
          '<div class="confirm-mark" aria-hidden="true">✓</div>' +
          '<h2 id="confirm-title">Order placed (simulated)</h2>' +
          '<p class="lede">That is the end of the prototype journey. No real order was placed, no payment was taken and no account was created.</p>' +
          '<dl class="bill-lines">' +
            '<div class="bill-line"><dt>Restaurant</dt><dd>' + esc(cart.restaurant.name) + "</dd></div>" +
            '<div class="bill-line"><dt>Items</dt><dd>' + itemNames + "</dd></div>" +
            '<div class="bill-line"><dt>Final total</dt><dd>' + formatRs(bill.final) + "</dd></div>" +
            '<div class="bill-line"><dt>Budget</dt><dd>' + esc(budgetHeadroomText(bill.final, budget)) + "</dd></div>" +
            (bill.coupon
              ? '<div class="bill-line"><dt>Coupon</dt><dd>' + esc(bill.coupon.code) + " (− " + formatRs(bill.discount) + ")</dd></div>"
              : "") +
          "</dl>" +
          '<p class="fineprint">Demo uses sample data. Prices, fees and coupons are made up.</p>' +
        "</div>";
    }

    // ----- Start over --------------------------------------------------------

    function resetApp() {
      state.budget = null;
      state.category = "all";
      state.diet = "all";
      state.query = "";
      state.querySuggestions = [];
      state.suggestionIndex = -1;
      state.results = null;
      state.cart = null;
      state.liveCartConsent = false;
      state.addressPanelOpen = false;
      els.customInput.value = "";
      if (els.searchInput) els.searchInput.value = "";
      closeSuggestions();
      els.budgetError.hidden = true;
      els.budgetError.textContent = "";
      els.resultsContent.innerHTML = "";
      els.cartContent.innerHTML = "";
      els.confirmContent.innerHTML = "";
      if (els.liveAddressList) els.liveAddressList.innerHTML = "";
      syncChoosers();
      setScreen("budget");
      renderLiveBar();
    }

    els.startOverBtn.addEventListener("click", resetApp);

    // Initial paint
    syncChoosers();
    setScreen("budget");
    updateModeChrome();
    renderLiveBar();

    if (typeof adapter.getLiveStatus === "function") {
      var authJustConnected = false;
      try {
        var params = new URLSearchParams(window.location.search);
        if (params.has("auth") || params.has("auth_error")) {
          authJustConnected = params.get("auth") === "connected";
          window.history.replaceState(null, "", window.location.pathname + window.location.hash);
        }
      } catch (err) {
        authJustConnected = false;
      }
      refreshLiveStatus({ openAddresses: authJustConnected }).catch(function () {});
    }
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }

  return {
    mealSubsets: mealSubsets,
    matchesCategory: matchesCategory,
    matchesDiet: matchesDiet,
    matchesFilters: matchesFilters,
    normalizeQuery: normalizeQuery,
    matchesMealQuery: matchesMealQuery,
    compareMeals: compareMeals,
    getAllMealOptions: getAllMealOptions,
    findMeals: findMeals,
    suggestAddOn: suggestAddOn,
    buildLiveCandidates: buildLiveCandidates,
    orderLiveCandidates: orderLiveCandidates,
    findLiveMeals: findLiveMeals
  };
});

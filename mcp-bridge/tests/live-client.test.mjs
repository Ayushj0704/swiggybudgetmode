import { test } from "node:test";
import assert from "node:assert/strict";
import budget from "../../app.js";
import adapter from "../../mcpAdapter.js";

const RESTAURANTS = [
  {
    id: "r1",
    name: "Rice Place",
    areaName: "Campus",
    distanceKm: 1.2,
    items: [
      { id: "veg-rice", name: "Veg Biryani", price: 149, diet: "veg", category: "rice" },
      { id: "chicken-rice", name: "Chicken Biryani", price: 189, diet: "non-veg", category: "rice" },
      { id: "lassi", name: "Lassi", price: 49, diet: "veg", category: "beverages" },
      { id: "jamun", name: "Gulab Jamun", price: 59, diet: "veg", category: "sweets" },
      { id: "roll", name: "Aloo Roll", price: 79, diet: "veg", category: "rolls" }
    ]
  },
  {
    id: "r2",
    name: "Snack Stop",
    areaName: "Hostel Gate",
    items: [
      { id: "samosa", name: "Samosa", price: 49, diet: "veg", category: "snacks" },
      { id: "vada", name: "Vada Pav", price: 49, diet: "veg", category: "snacks" },
      { id: "chai", name: "Chai", price: 20, diet: "veg", category: "beverages" }
    ]
  }
];

function makeFakeLiveAdapter(catalog, quoteFn) {
  const calls = { catalog: [], quote: [] };
  return {
    calls,
    async getLiveCatalog(options) {
      calls.catalog.push(options);
      return { ok: true, live: true, restaurants: catalog.restaurants, warnings: [] };
    },
    async getLiveQuote(input) {
      calls.quote.push(input);
      return quoteFn(input);
    }
  };
}

function quoteFromCatalog(catalog, extra = {}) {
  return async function (input) {
    const restaurant = catalog.restaurants.find((r) => r.id === input.restaurantId);
    const items = input.itemIds.map((id) => restaurant.items.find((item) => item.id === id));
    const itemTotal = items.reduce((sum, item) => sum + item.price, 0);
    return {
      ok: true,
      live: true,
      verifiedAt: new Date(0).toISOString(),
      restaurant: { id: restaurant.id, name: restaurant.name },
      items,
      pricing: {
        itemTotal,
        deliveryCharge: 0,
        taxesAndCharges: Math.round(itemTotal * 0.05),
        toPay: itemTotal + Math.round(itemTotal * 0.05) + 10
      },
      coupon: null,
      couponDiscount: 0,
      ...extra
    };
  };
}

test("live candidates are bounded, stay above the candidate margin and obey craving + diet", () => {
  const candidates = budget.buildLiveCandidates(RESTAURANTS, {
    budget: 150,
    category: "rice",
    diet: "veg",
    margin: 80
  });
  assert.ok(candidates.length > 0);
  for (const candidate of candidates) {
    assert.ok(candidate.itemIds.length >= 1 && candidate.itemIds.length <= 3);
    assert.ok(candidate.items.every((item) => item.diet === "veg"));
    assert.ok(candidate.items.some((item) => item.category === "rice"));
    assert.ok(candidate.itemTotal <= 150 + 80);
    assert.equal(candidate.restaurant.id, "r1");
  }
  const ids = new Set(candidates.map((candidate) => candidate.itemIds.slice().sort().join("+")));
  assert.equal(ids.size, candidates.length, "candidate meals must be unique");
  assert.equal(candidates.some((candidate) => candidate.itemIds.includes("chicken-rice")), false);

  const nonVeg = budget.buildLiveCandidates(RESTAURANTS, {
    budget: 250,
    category: "all",
    diet: "non-veg",
    margin: 80
  });
  assert.ok(nonVeg.length > 0);
  assert.ok(nonVeg.every((candidate) => candidate.items.some((item) => item.diet === "non-veg")));
  assert.ok(nonVeg.some((candidate) => candidate.itemIds.includes("chicken-rice")));
});

test("live candidate ordering tries at/below-budget item totals first, highest first", () => {
  const ordered = budget.orderLiveCandidates(
    [
      { key: "over-2", itemTotal: 170 },
      { key: "under-1", itemTotal: 120 },
      { key: "over-1", itemTotal: 160 },
      { key: "under-2", itemTotal: 145 },
      { key: "under-3", itemTotal: 145 }
    ],
    150
  );
  assert.deepEqual(ordered.map((c) => c.key), ["under-2", "under-3", "under-1", "over-1", "over-2"]);
});

test("findLiveMeals only returns verified quotes within budget, ranked closest first, and caps attempts", async () => {
  const catalog = { restaurants: RESTAURANTS };
  const fake = makeFakeLiveAdapter(catalog, quoteFromCatalog(catalog));
  const result = await budget.findLiveMeals({
    budget: 200,
    category: "all",
    diet: "veg",
    limit: 3,
    maxCandidates: 6,
    confirmReplaceCart: true,
    adapter: fake
  });
  assert.equal(result.live, true);
  assert.ok(result.quoteAttempts <= 6);
  assert.equal(result.quoteAttempts, Math.min(6, result.totalConsidered));
  assert.equal(fake.calls.quote.length, result.quotedCount);
  assert.ok(fake.calls.quote.every((call) => call.confirmReplaceCart === true));
  assert.ok(result.results.length <= 3);
  assert.ok(result.results.length > 0);
  for (const meal of result.results) {
    assert.equal(meal.live, true);
    assert.equal(meal.final, meal.quote.pricing.toPay);
    assert.ok(meal.final <= 200);
    assert.ok(meal.items.every((item) => item.diet === "veg"));
  }
  for (let i = 1; i < result.results.length; i++) {
    assert.ok(result.results[i - 1].final >= result.results[i].final);
  }
  assert.equal(result.totalFitting >= result.results.length, true);
});

test("findLiveMeals reports the cheapest verified total when no capped candidate fits", async () => {
  const catalog = { restaurants: [RESTAURANTS[1]] };
  const fake = makeFakeLiveAdapter(catalog, quoteFromCatalog(catalog));
  const result = await budget.findLiveMeals({
    budget: 10,
    category: "all",
    diet: "veg",
    maxCandidates: 4,
    adapter: fake
  });
  assert.equal(result.results.length, 0);
  assert.equal(result.quoteAttempts, 4);
  assert.ok(result.quotedCount > 0);
  assert.ok(result.nearestWorkingBudget > 10);
  assert.equal(result.quotedCount, 4);
  assert.equal(result.note.includes("No order was placed"), true);
});

test("findLiveMeals propagates replacement consent and keeps partial quote failures out of results", async () => {
  const catalog = { restaurants: [RESTAURANTS[1]] };
  let call = 0;
  const fake = makeFakeLiveAdapter(catalog, async (input) => {
    call += 1;
    if (call === 1) {
      const error = new Error("Replace the cart first");
      error.code = "CART_REPLACEMENT_REQUIRED";
      throw error;
    }
    if (call === 2) {
      const error = new Error("Temporary tool failure");
      error.code = "MCP_TOOL_ERROR";
      throw error;
    }
    return quoteFromCatalog(catalog)(input);
  });
  await assert.rejects(
    () => budget.findLiveMeals({ budget: 120, category: "all", diet: "veg", adapter: fake }),
    (error) => error.code === "CART_REPLACEMENT_REQUIRED"
  );

  const partial = makeFakeLiveAdapter(catalog, async (input) => {
    if (input.itemIds.length === 1) {
      const error = new Error("One quote failed");
      error.code = "MCP_TOOL_ERROR";
      throw error;
    }
    return quoteFromCatalog(catalog)(input);
  });
  const result = await budget.findLiveMeals({
    budget: 150,
    category: "all",
    diet: "veg",
    maxCandidates: 5,
    adapter: partial
  });
  assert.ok(result.quoteFailures > 0);
  assert.ok(result.quotedCount > 0);
  assert.equal(result.quotedCount + result.quoteFailures, result.quoteAttempts);
  assert.ok(result.results.every((meal) => meal.quote && meal.final === meal.quote.pricing.toPay));
});

test("default Node adapter still exposes sample functions and no live bridge status", async () => {
  assert.equal(await adapter.getLiveStatus(), null);
  const bill = await adapter.getBill({ restaurantId: "evening-chaat-corner", itemIds: ["ecc-04", "ecc-05"] });
  assert.equal(bill.simulated, true);
  assert.equal(bill.final, 171);
  await assert.rejects(
    () => adapter.getLiveCatalog({ category: "all" }),
    (error) => error && error.code === "LIVE_UNAVAILABLE"
  );
});

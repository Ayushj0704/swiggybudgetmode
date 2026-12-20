"use strict";

/**
 * Task 3 automated tests — plain Node test runner, no dependencies.
 * Run with: node --test tests/bill.test.js
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");

const adapter = require("../mcpAdapter.js");
const budget = require("../app.js");

// ---------------------------------------------------------------------------
// Bill, fees and GST
// ---------------------------------------------------------------------------

test("bill total without a coupon adds delivery, platform fee and GST", async () => {
  // Evening Chaat Corner: Chole Bhature 109 + Masala Chai 20 = Rs 129 item total.
  // Rs 129 is below the Rs 149 free-delivery minimum, so delivery (Rs 29) applies.
  const bill = await adapter.getBill({
    restaurantId: "evening-chaat-corner",
    itemIds: ["ecc-04", "ecc-05"]
  });

  assert.equal(bill.simulated, true);
  assert.equal(bill.itemTotal, 129);
  assert.equal(bill.deliveryFee, 29);
  assert.equal(bill.platformFee, 7);
  assert.equal(bill.gst, 6); // round(129 * 5 / 100) = round(6.45) = 6
  assert.equal(bill.discount, 0);
  assert.equal(bill.coupon, null);
  assert.equal(bill.final, 171); // 129 + 29 + 7 + 6
  assert.equal(bill.freeDeliveryApplied, false);
});

test("bill total with a coupon subtracts the coupon discount", async () => {
  // Anna's Tiffin Room: Veg Pulao 129 + Masala Buttermilk 29 = Rs 158 item total.
  // Rs 158 >= Rs 149 free-delivery minimum, so delivery is free.
  const withoutCoupon = await adapter.getBill({
    restaurantId: "annas-tiffin-room",
    itemIds: ["atr-04", "atr-05"]
  });

  assert.equal(withoutCoupon.itemTotal, 158);
  assert.equal(withoutCoupon.deliveryFee, 0);
  assert.equal(withoutCoupon.platformFee, 6);
  assert.equal(withoutCoupon.gst, 8); // round(158 * 5 / 100) = round(7.9) = 8
  assert.equal(withoutCoupon.discount, 0);
  assert.equal(withoutCoupon.final, 172); // 158 + 0 + 6 + 8

  const withCoupon = await adapter.getBill({
    restaurantId: "annas-tiffin-room",
    itemIds: ["atr-04", "atr-05"],
    couponCode: "BUDGET50"
  });

  assert.equal(withCoupon.coupon.code, "BUDGET50");
  assert.equal(withCoupon.discount, 50);
  assert.equal(withCoupon.final, 122); // 158 + 0 + 6 + 8 - 50
  assert.equal(withCoupon.final, withoutCoupon.final - 50);

  // A percent coupon works too: 20% of 129 = 25.8 -> round to 26.
  const percentBill = await adapter.getBill({
    restaurantId: "evening-chaat-corner",
    itemIds: ["ecc-04", "ecc-05"],
    couponCode: "STUDENT20"
  });
  assert.equal(percentBill.discount, 26);
  assert.equal(percentBill.final, 145); // 171 - 26
});

test("the best valid coupon is selected automatically", async () => {
  // Rs 129 at Evening Chaat Corner: BUDGET50 is below min_order (149),
  // so STUDENT20 (20% -> 26) is the best valid coupon.
  const best = await adapter.applyCoupon("evening-chaat-corner", 129);
  assert.equal(best.valid, true);
  assert.equal(best.code, "STUDENT20");
  assert.equal(best.discount, 26);

  // At Rs 427 at Grill & Rice Bowl: BUDGET50 gives 50, STUDENT20 is capped at 40.
  const bestLarge = await adapter.applyCoupon("grill-and-rice-bowl", 427);
  assert.equal(bestLarge.code, "BUDGET50");
  assert.equal(bestLarge.discount, 50);
});

// ---------------------------------------------------------------------------
// Coupon rules
// ---------------------------------------------------------------------------

test("a coupon below its min_order is rejected and not applied", async () => {
  // BUDGET50 needs Rs 149 of items; Rs 129 is Rs 20 short.
  const rejected = await adapter.applyCoupon("evening-chaat-corner", 129, "BUDGET50");
  assert.equal(rejected.valid, false);
  assert.equal(rejected.discount, 0);
  assert.match(rejected.reason, /Add Rs 20 more/);

  const bill = await adapter.getBill({
    restaurantId: "evening-chaat-corner",
    itemIds: ["ecc-04", "ecc-05"],
    couponCode: "BUDGET50"
  });
  assert.equal(bill.discount, 0);
  assert.equal(bill.coupon, null);
  assert.equal(bill.final, 171);
  assert.match(bill.couponRejectedReason, /Add Rs 20 more/);

  // Auto-best below every coupon's min_order: Rs 98 at Chaat has no valid coupon.
  const noCoupon = await adapter.applyCoupon("evening-chaat-corner", 98);
  assert.equal(noCoupon.valid, false);
  assert.equal(noCoupon.discount, 0);
});

test("max_discount is respected for percent coupons", async () => {
  // STUDENT20 = 20% capped at Rs 40. 20% of 150 = 30 (under the cap).
  const underCap = await adapter.applyCoupon("roll-junction", 150, "STUDENT20");
  assert.equal(underCap.valid, true);
  assert.equal(underCap.discount, 30);

  // 20% of 427 would be 85.4 -> 85, but max_discount caps it at 40.
  const capped = await adapter.applyCoupon("grill-and-rice-bowl", 427, "STUDENT20");
  assert.equal(capped.valid, true);
  assert.equal(capped.discount, 40);
});

// ---------------------------------------------------------------------------
// Budget filtering and ranking
// ---------------------------------------------------------------------------

test("a meal exactly at the budget is shown; Rs 1 over is hidden", async () => {
  // Single Veg Pulao (atr-04) at Anna's Tiffin Room:
  // item 129 + delivery 25 + platform 6 + GST 6 - STUDENT20 coupon 26 = Rs 140.
  const atBudget = await budget.findMeals({
    budget: 140,
    category: "rice",
    diet: "veg",
    limit: 500
  });
  const exactMeal = atBudget.results.find((meal) => meal.key === "annas-tiffin-room|atr-04");
  assert.ok(exactMeal, "the Rs 140 meal should be shown at a Rs 140 budget");
  assert.equal(exactMeal.final, 140);
  assert.ok(atBudget.results.every((meal) => meal.final <= 140));

  // With one rupee less the same meal is now Rs 1 over budget and must be hidden.
  const oneRupeeShort = await budget.findMeals({
    budget: 139,
    category: "rice",
    diet: "veg",
    limit: 500
  });
  const hidden = oneRupeeShort.results.find((meal) => meal.key === "annas-tiffin-room|atr-04");
  assert.equal(hidden, undefined, "the Rs 140 meal must be hidden at a Rs 139 budget");
  assert.ok(oneRupeeShort.results.every((meal) => meal.final <= 139));
});

test("results are ranked closest to budget first, then highest value", async () => {
  const result = await budget.findMeals({ budget: 200 });
  assert.equal(result.results.length, 3, "results are capped at 3 meal cards");

  for (let i = 1; i < result.results.length; i++) {
    const previous = result.results[i - 1];
    const current = result.results[i];
    assert.ok(previous.final >= current.final, "closer to budget (higher final) comes first");
    if (previous.final === current.final) {
      assert.ok(previous.itemTotal >= current.itemTotal, "ties go to higher item value");
    }
  }
  assert.ok(result.results.every((meal) => meal.final <= 200));
});

test("no-results case returns the nearest working budget", async () => {
  // Rs 100 with rice + non-veg: nothing fits, because the cheapest matching meal is Rs 144.
  const low = await budget.findMeals({
    budget: 100,
    category: "rice",
    diet: "non-veg"
  });
  assert.equal(low.results.length, 0);
  assert.equal(low.nearestWorkingBudget, 144);
  assert.ok(low.nearestWorkingBudget > 100);

  // At the suggested budget a meal now appears, so the suggestion is a working budget.
  const working = await budget.findMeals({
    budget: low.nearestWorkingBudget,
    category: "rice",
    diet: "non-veg"
  });
  assert.ok(working.results.length >= 1);
  assert.ok(working.results.every((meal) => meal.final <= low.nearestWorkingBudget));

  // When the filters themselves match no meal at any price, there is no budget to suggest.
  const impossible = await budget.findMeals({
    budget: 200,
    category: "snacks",
    diet: "non-veg"
  });
  assert.equal(impossible.results.length, 0);
  assert.equal(impossible.nearestWorkingBudget, null);
});

// ---------------------------------------------------------------------------
// Craving search
// ---------------------------------------------------------------------------

test("search matches dish names, restaurant names and categories", async () => {
  const paneer = await budget.findMeals({ budget: 500, query: "paneer", limit: 500 });
  assert.ok(paneer.results.length > 0);
  assert.equal(paneer.query, "paneer");
  assert.ok(
    paneer.results.every((meal) =>
      meal.items.some((item) => item.name.toLowerCase().includes("paneer"))
    )
  );

  const anna = await budget.findMeals({ budget: 500, query: "  ANNA  ", limit: 500 });
  assert.ok(anna.results.length > 0);
  assert.equal(anna.query, "anna");
  assert.ok(
    anna.results.every((meal) => meal.restaurant.name.toLowerCase().includes("anna"))
  );

  const rolls = await budget.findMeals({ budget: 500, query: "ROLLS", limit: 500 });
  assert.ok(rolls.results.length > 0);
  assert.ok(
    rolls.results.every((meal) =>
      meal.items.some((item) => item.category === "rolls")
    )
  );
});

test("search combines with category and diet filters", async () => {
  const result = await budget.findMeals({
    budget: 500,
    category: "rolls",
    diet: "veg",
    query: "paneer",
    limit: 500
  });
  assert.ok(result.results.length > 0);
  assert.ok(
    result.results.every(
      (meal) =>
        meal.items.some((item) => item.name.toLowerCase().includes("paneer")) &&
        meal.items.every((item) => item.diet === "veg")
    )
  );
});

test("search with no match returns no results and no misleading budget", async () => {
  const result = await budget.findMeals({ budget: 500, query: "zzzz-not-a-dish" });
  assert.equal(result.results.length, 0);
  assert.equal(result.nearestWorkingBudget, null);
  assert.equal(result.query, "zzzz-not-a-dish");
});

test("search suggestions come from the sample dataset", async () => {
  const suggestions = await adapter.getSearchSuggestions("pan", 5);
  assert.ok(suggestions.length > 0);
  assert.ok(suggestions.some((item) => /paneer/i.test(item.label)));
  assert.ok(suggestions.every((item) => item.type && item.label && item.value));
});

// ---------------------------------------------------------------------------
// Add-on suggestion
// ---------------------------------------------------------------------------

test("add-on is suggested only when the new final total stays within budget", async () => {
  // Roll Junction: Aloo Roll 79 + Egg Roll 99 = Rs 178 item total.
  // Free-delivery minimum is Rs 199 (gap Rs 21, within Rs 30).
  // Bill: 178 + delivery 29 + platform 7 + GST 9 - BUDGET50 50 = Rs 173.
  // Adding Masala Chaas (rj-05, Rs 35): item total 213 -> free delivery, final Rs 181.
  const rolls = await budget.findMeals({
    budget: 181,
    category: "rolls",
    diet: "all",
    limit: 500
  });
  const meal = rolls.results.find((item) => item.key === "roll-junction|rj-01+rj-02");
  assert.ok(meal, "test meal should exist");
  assert.equal(meal.final, 173);

  // At the old bill as budget, the add-on pushes the total over -> no suggestion.
  assert.equal(await budget.suggestAddOn(meal, { budget: 173, diet: "all" }), null);

  // One rupee below the new total -> still no suggestion.
  assert.equal(await budget.suggestAddOn(meal, { budget: 180, diet: "all" }), null);

  // Exactly at the new total -> suggestion is valid and stays within budget.
  const fits = await budget.suggestAddOn(meal, { budget: 181, diet: "all" });
  assert.ok(fits, "add-on should be suggested when the new final total fits");
  assert.equal(fits.addOn.id, "rj-05");
  assert.equal(fits.addOn.name, "Masala Chaas");
  assert.equal(fits.newFinal, 181);
  assert.equal(fits.newBill.deliveryFee, 0, "the add-on unlocks free delivery");
  assert.ok(fits.newFinal <= 181);
  assert.ok(fits.newBill.final <= 181);

  // A meal that is more than Rs 30 below the free-delivery minimum gets no add-on nudge.
  const singleRoll = await budget.findMeals({
    budget: 500,
    category: "rolls",
    diet: "all",
    limit: 500
  });
  const alooRoll = singleRoll.results.find((item) => item.key === "roll-junction|rj-01");
  assert.ok(alooRoll, "single Aloo Roll meal should exist");
  assert.equal(
    await budget.suggestAddOn(alooRoll, { budget: 500, diet: "all" }),
    null
  );
});

# Swiggy Budget Mode — 5-slide business case

**Competition:** Swiggy Food for Thought 2.0 — "What should Swiggy build next for India's college students?"
**Prototype:** working simulated web app (`index.html`)
**Evidence base:** informal interviews with 2 students (hostel residents, CSE) — early validation only, no survey.
**Simulated data:** all restaurants, menus, prices and coupons in the prototype are made-up sample data.

---

## Slide 1 — Campus insight

**Headline:** Budget-conscious students struggle to tell what a meal will really cost.

- **Method:** informal interviews with 2 students (hostel residents, CSE) — early validation only, not a survey; the sample is small, so no percentages are claimed.
- Typical spend is **about Rs 150–200 per order**, and it varies with each student's spending power.
- **Student 1:** finding the lowest-priced food takes time; deciding where to order is often slow; coupons and ratings help them choose; GST and extra charges make online food feel more expensive.
- **Student 2:** wants to know which app is cheaper; offers are often unavailable; it is hard to reach the minimum for free delivery (example given: Rs 150).
- **Problem:** a student on a tight budget cannot quickly tell which meal actually fits after items, fees, GST and usable coupons.

**Visual:** Two quote cards ("Student 1", "Student 2") over a Rs 150–200 spend band, with the problem statement as a single line.

---

## Slide 2 — Proposed solution

**Headline:** Budget Mode: tell us your budget, get meals that fit it — final bill included.

- The student sets a budget, craving and diet; we show up to 3 meals whose **final bill** (items + delivery fee + platform fee + GST − best valid coupon) fits, ranked closest to budget first.
- It auto-applies the **best valid coupon**, and suggests one cheap add-on only if it unlocks free delivery **and** the final total stays within budget.
- **Optional after the core works — Hostel Pool:** friends pool an order to split fees and reach the free-delivery minimum; a fee-saving matching layer, since Swiggy already has group ordering.
- **Difference from existing features:** Swiggy already has group ordering, a Rs 99 Store and the Toing budget app; Budget Mode's difference is a **final-bill budget filter across restaurants**.
- **Why Swiggy should build it:** it turns a stated budget into a filled order at up to the student's ceiling; the pilot judges it on incremental orders against a control, not on discounts for orders that would have happened anyway.

**Visual:** A small comparison table — Group ordering, Rs 99 Store, Toing vs Budget Mode — rows: what the student chooses, what the bill shows, main job.

---

## Slide 3 — User journey

**Headline:** Five screens take a student from "I have Rs 200" to a final bill they can trust.

- **1. Budget picker:** Rs 150, Rs 200 or a custom cap.
- **2. Craving picker:** category chips (rice, rolls, snacks, sweets, beverages) and a veg / non-veg toggle.
- **3. Results:** up to 3 meal cards with items, restaurant, **final price** and rupees under budget; an add-on nudge when it fits; "Nothing fits Rs X. Try Rs Y" with the nearest working budget.
- **4. Cart and bill → 5. Confirm:** item total, delivery fee, platform fee, GST, coupon discount and final total → "Order placed (simulated)". No login, payment, backend or real order; all data is sample data.
- **Benefits to validate:** restaurants see fewer abandoned carts; delivery partners get steadier order flow.

**Visual:** A five-screen screenshot strip from the simulated prototype (captioned "Demo uses sample data"), with two callout labels: fewer abandoned carts for restaurants, steadier order flow for delivery partners.

---

## Slide 4 — Business impact

**Headline:** More orders, more frequent months and repeat use — three revenue levers for Swiggy.

- **Orders:** convert budget-constrained students who stall before ordering into orders whose final bill fits their stated ceiling.
- **Frequency:** closest-to-budget ranking spends up to the ceiling rather than shrinking the basket, so a student who finds a fitting meal can order more often per month.
- **Retention:** a predictable, all-in final bill builds a habit; the pilot tracks repeat rate after 4 weeks.
- **Formula:** extra revenue = extra orders × average order value × commission rate.
- **Illustrative example — ASSUMPTION:** 1,000 extra orders × Rs 175 average order value × 20% commission rate = **Rs 35,000 extra revenue**. The 20% commission rate is not an official Swiggy figure; all three inputs are placeholders for the pilot.

**Visual:** A formula banner over a worked-example box stamped "ASSUMPTION", with a small sensitivity bar chart (also labelled ASSUMPTION).

---

## Slide 5 — Execution plan

**Headline:** A one-campus pilot can test the core loop before any wider build.

- **Pilot:** one campus, verified students, opt-in Budget Mode; run it long enough to read repeat rate after 4 weeks and compare against a control group; add Hostel Pool only after the core works.
- **Cost estimate — ASSUMPTION:** about **Rs 1,00,000** for the pilot — coupon/offer subsidy Rs 60,000, campus activation Rs 15,000, measurement incentives Rs 25,000. This is not a Swiggy quote; re-quote before approval.
- **Dependencies:** MCP access for restaurant and menu data, live restaurant prices and live coupon data, wired through the `mcpAdapter.js` seam (tool names to be confirmed from Swiggy docs).
- **Risks:** restaurant price changes, expired or withdrawn coupons, and discount cannibalisation of full-price orders; mitigate with validation at bill time, only already-available coupons, and a control group.
- **Success metrics:** share of sessions ending in an order; orders per student per month; share of orders at or under the chosen budget; repeat rate after 4 weeks.

**Visual:** A simple pilot timeline (build → one-campus run → 4-week repeat readout) next to a four-cell metric scorecard.

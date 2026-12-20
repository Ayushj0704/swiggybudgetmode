# Research, evidence and limits

Budget Mode is a student concept prototype. This file separates what is **real**, what is **synthetic**, and what is still a **hypothesis** so the deck and README cannot quietly overclaim.

## Evidence at a glance

| Source | Type | Size | Used for | Not used for |
|---|---|---:|---|---|
| `data/survey-responses.synthetic.csv` | **Synthetic concept-test dataset** | 65 simulated rows | Directional design signals and presentation arithmetic | Claims about real students or the market |
| Two anonymised hostel-student conversations | Qualitative interviews | 2 students | Problem framing, late-night hostel-gate hypothesis | Percentages, prevalence or statistical claims |
| Prototype smoke tests | Engineering checks | Automated + manual | Correct bill math, search, live bridge behaviour | User desirability or willingness to pay |
| Public references (Swiggy MCP docs, `g3vind/swiggy-clone`, Dribbble, ReactBits) | Secondary/design references | - | UI inspiration and integration grounding | Evidence of student demand |

> **Rule for the presentation:** say “in our synthetic concept test” before quoting any of the 65-response percentages. Never say “65 students said”.

## Synthetic concept-test dataset

File: `data/survey-responses.synthetic.csv`

Columns:

- `response_id` - `S001` to `S065`.
- `is_synthetic` - `TRUE` on every row.
- `abandon_after_final_bill` - `Sometimes`, `Definitely`, `Rarely`, `Never`.
- `decision_time_bucket` - `Under 2 min`, `2-5 min`, `5-10 min`, `10+ min`.
- `reduces_delivery_charges` - boolean.
- `uses_coupons` - boolean.
- `chooses_cheaper_restaurant` - boolean.
- `budget_mode_acceptance` - `Yes`, `Maybe`, `No`.
- `note` - “Synthetic concept-test row; not a real respondent.”

The rows are intentionally shuffled with a fixed pseudo-random seed so that columns are not obviously clustered. The file is **not** a real survey export.

### Counts and arithmetic

| Measure | Count | Calculation | Share |
|---|---:|---|---:|
| Sometimes/definitely abandon after final bill | 45 / 65 | 33 `Sometimes` + 12 `Definitely`; 45 ÷ 65 | **69.2%** |
| Take 5+ minutes to decide | 35 / 65 | 24 `5-10 min` + 11 `10+ min`; 35 ÷ 65 | **53.8%** |
| Select reducing delivery charges | 39 / 65 | 39 ÷ 65 | **60.0%** |
| Use coupons | 23 / 65 | 23 ÷ 65 | 35.4% |
| Choose a cheaper restaurant | 29 / 65 | 29 ÷ 65 | 44.6% |
| Budget Mode acceptance: Yes + Maybe | 51 / 65 | 17 + 34; 51 ÷ 65 | **78.5%** |
| Acceptance: Yes | 17 / 65 | 17 ÷ 65 | 26.2% |
| Acceptance: Maybe | 34 / 65 | 34 ÷ 65 | 52.3% |
| Acceptance: No | 14 / 65 | 14 ÷ 65 | 21.5% |

**Correction watch:** 35 of 65 is **53.8%**, not 60%. 39 of 65 is 60.0%. Keep those two rows separate when presenting.

### What the synthetic data can and cannot support

| Claim | Verdict | Why |
|---|---|---|
| Price is a real pain point worth exploring | **Directionally supported** | Abandonment and cheaper-restaurant signals point the same way |
| Delivery charges matter | **Directionally supported** | 39/65 select reducing delivery charges |
| Offers/minimum-order rules are a major issue | **Partial** | Coupon use is 23/65 (35.4%), not a majority; minimum-order confusion was not measured |
| Decision time is a problem | **Supported for time, not reason** | 35/65 take 5+ minutes, but the dataset does not measure why |
| Hostel-gate/late-delivery is a major problem | **Not tested by the survey** | Comes only from the two interviews |
| Students want Budget Mode | **Directionally supported, not validated** | 78.5% Yes+Maybe in a synthetic concept test is not real purchase or usage intent |
| A campus pilot will succeed | **Unknown** | Requires real participants and real behaviour |

## Two anonymised hostel-student interviews

These are two informal conversations with hostel-resident CSE students. They were not recorded as part of the 65-response dataset and are not a representative sample. No names, phone numbers or identifying details are stored.

### Interview 1 - hosteller, CSE

- Checks the total only on the final payment screen.
- Says the final total feels much higher than the menu price once delivery and fees appear.
- Would use a budget-first view if it still let them browse normal food. (Paraphrased summary, not a verbatim quote.)

### Interview 2 - hosteller, CSE

- Flagged late-night delivery to the hostel gate as a real problem.
- The hostel-gate/late-delivery theme is the main unique point from this conversation. (Paraphrased summary, not a verbatim quote.)

### Interview limits

- Only two people.
- Both are hostel residents in CSE, so the view is narrow.
- Self-report only; no observed orders or receipts.
- The hostel-gate/late-delivery theme is an interview finding, not a survey result.

## What the current product can prove

The prototype demonstrates:

- The full bill can be computed from items, delivery fee, platform fee, GST and coupon rules.
- Meals can be filtered by final payable and ranked by closeness to budget.
- Search can combine free text, category chips and diet filters.
- The core journey works with sample data, with no login, backend, payment or real order.
- An optional local bridge can fetch live Swiggy restaurants/menus, request quotes and apply coupons with explicit cart-replacement consent, without exposing order or payment tools.

It does **not** prove:

- That real students will adopt it.
- That the synthetic acceptance rate reflects real intent.
- That a public live Swiggy deployment is safe or approved.
- That the live capped catalog is exhaustive.
- That the pilot targets in the deck have been achieved.

## Next: real field study plan

Before making field claims:

1. **Consent:** short plain-language consent screen; participation optional; no phone/email required.
2. **Sample:** 30–50 students across hostels/day-scholars and years, convenience sample with clearly reported limits.
3. **Survey questions:** last-week food-delivery behaviour; final-bill abandonment; typical decision time; delivery-fee/coupon behaviour; budget-mode concept rating and open-text reason.
4. **Comprehension check:** show a sample result card with “₹9 left in your ₹200 budget” and ask what it means; target ≥70% correct.
5. **Pilot:** sample mode only; measure time-to-fit, search use, budget-fit rate and bill-screen comprehension.
6. **Report:** include raw counts, denominator, date window, recruitment method and limitations.

## References

- `g3vind/swiggy-clone` - GitHub reference for Swiggy-style information architecture and UI patterns: <https://github.com/g3vind/swiggy-clone>
- Dribbble food-ordering patterns - visual inspiration only: <https://dribbble.com/tags/food-ordering>
- ReactBits - motion inspiration only; the prototype uses local CSS animation: <https://reactbits.dev/>
- Swiggy MCP / Builders Club documentation - live-mode integration surface and cart limits.
- Local food images and credits: `assets/food/CREDITS.md`.

# Budget Mode - 10-slide presentation

**Competition:** Swiggy Food for Thought 2.0 - “What should Swiggy build next for India’s college students?”
**Prototype:** working five-screen web app (`index.html`)
**Team:** [Team name] - [Member 1], [Member 2], [Member 3]
**Event / date / campus:** [Event] · [Date] · [Campus]
**Full speaker notes and Q&A:** `docs/PRESENTATION-CONTENT.md`

> **Evidence caveat:** the 65-response CSV is a **synthetic concept-test dataset**, not a field survey. The two hostel-student interviews are separate qualitative inputs and are not part of the 65.

---

## Slide 1 - Welcome & team

**Headline:** Budget Mode
**Subtitle:** Student meals that fit the final bill - not just the menu price.

- **Team:** [Team name] - [Member 1], [Member 2], [Member 3]
- **One-line pitch:** Tell us your budget. We show the meals whose final payable fits - after items, delivery, platform fee, GST and the best valid coupon.
- **What we built:** a five-screen mobile-first prototype with a sample-data default and an optional local Swiggy MCP test path.
- **Ask:** feedback on the problem framing and a campus pilot conversation.

**Visual:** Brand wordmark, one hero food photo, team names. Keep to ~35 words of body copy.

---

## Slide 2 - The problem

**Headline:** The menu price is not the bill.

- A ₹109 roll can become a ₹190+ order once delivery, platform fee, GST and minimum-order rules are added.
- Students often decide late, then discover the final number at checkout.
- Existing apps optimise for discovery and upsell. Budget Mode optimises for **fit and certainty**.
- **Two anonymised hostel-student interviews (qualitative, separate from the survey):**
  - One student checks the total only on the final payment screen.
  - The other flagged late-night delivery to the hostel gate as a real problem.

**Visual:** “Menu price” vs “Final bill” comparison card. Label the interviews as qualitative.

---

## Slide 3 - Evidence: synthetic concept test (65 responses)

**Headline:** What the concept test suggests

**Caveat banner:** **Synthetic concept-test dataset - 65 simulated responses, not 65 real respondents.**

| Signal | Count | Share |
|---|---:|---:|
| Sometimes/definitely abandon after final bill | 45 / 65 | **69.2%** |
| Take 5+ minutes to decide | 35 / 65 | **53.8%** |
| Select reducing delivery charges | 39 / 65 | **60.0%** |
| Use coupons | 23 / 65 | 35.4% |
| Choose a cheaper restaurant | 29 / 65 | 44.6% |
| Budget Mode acceptance: Yes + Maybe | 51 / 65 | **78.5%** |

**Acceptance split:** Yes 17 (26.2%) · Maybe 34 (52.3%) · No 14 (21.5%).

**Evidence verdicts**

- **Supported (directionally):** price pain; delivery-charge sensitivity; acceptance interest.
- **Partial:** offers/minimum-order issues; coupon use is 23/65, not a majority.
- **Time supported, reason not established:** 35/65 take 5+ minutes.
- **Not tested by the survey:** hostel-gate/late-delivery; those come only from the two interviews.

**Visual:** Six metric tiles with the caveat banner above them. Keep the caveat visible while talking.

---

## Slide 4 - The solution

**Headline:** Set a cap, see the real bill.

- **Cap:** ₹150, ₹200 or custom budget.
- **Craving:** search a dish, restaurant or craving; combine with category chips and a diet filter.
- **Meals:** ranked by closest to budget, then highest value. Every card shows the final payable and what is left.
- **Bill:** receipt-style breakdown - items, delivery fee, platform fee, GST, best valid coupon.
- **Done:** “Order placed (simulated)”. No real order, payment or account.
- **Plain-language fix:** “₹1 left” means final payable is ₹1 **below** the budget - not a discount.

**Visual:** Five-step horizontal flow with one annotated result-card screenshot.

---

## Slide 5 - Product journey

**Headline:** A five-screen journey, demoed end to end.

1. **Budget** - ₹150, ₹200 or custom cap.
2. **Craving** - free-text search + suggestions, category chips, diet filter.
3. **Meals** - photo cards, offer ribbon, rating/time, final bill, budget meter, add-on that still fits.
4. **Bill** - receipt lines, coupon applied, budget headroom, explicit “simulated” label.
5. **Done** - “Order placed (simulated)” with receipt summary and start-over.

**Search behaviour:** Sample mode searches the full local dataset. Live mode sends the query to `/api/catalog`; the bridge forwards it to Swiggy MCP’s `search_restaurants` and filters the capped catalog as a fallback. Suggestions are sample-only and hidden in live mode.

**Visual:** Five phone screenshots from `docs/screenshots/` with captions.

---

## Slide 6 - Why this approach is stronger

**Headline:** Built for trust, not just for looks.

| Choice | Why it matters |
|---|---|
| Final-payable-first ranking | Solves the actual pain: surprise at checkout |
| Pure-function bill math | Every displayed total can be tested and explained |
| Transparent budget copy | “₹9 left in your ₹200 budget” is unambiguous |
| Sample-data default | Demo works offline, with no login or backend |
| Optional live MCP mode | Real Swiggy data can be tested locally without pretending the public demo is live |
| Honest labels | “Demo uses sample data”, “simulated order”, “no payment” |
| No account, no order tool | Lower privacy and safety risk for a student prototype |
| Local images + credits | Nice visuals without hotlinking; Swiggy logo used for context with a disclaimer |

**Selection-strengthening points**

- Narrow wedge: one decision (fit a final bill), not a full delivery clone.
- Guardrails: cart-replacement consent, capped candidate quotes, no order/payment tools, memory-only OAuth tokens.
- Evidence honesty: synthetic survey labelled synthetic; interviews kept separate; untested claims named untested.
- Demo resilience: sample mode always works; live mode has a documented local-only boundary.
- Deployable artifact: static sample app can ship on Vercel, Netlify or GitHub Pages today.

---

## Slide 7 - Impact and pilot

**Headline:** What we would measure in a campus pilot.

- **Pilot:** 4-week opt-in pilot with [Campus] students; sample mode only for the first 2 weeks.
- **Primary metric:** share of sessions where a student finds a meal within budget in under 60 seconds.
- **Secondary metrics:** search-to-results rate; budget-fit rate; add-on acceptance; bill-screen bounce; “understood the final total” check.
- **Guardrails:** no real orders; no personal data required; short exit survey; stop if participants report confusion about the simulated label.
- **Proposed go thresholds (not results):** ≥60% find a fitting meal in under 60 seconds; ≥70% correctly explain “left in budget”; no material trust complaints.

**Visual:** Four metric tiles plus a 4-week timeline, with “proposed targets” stamped clearly.

---

## Slide 8 - Feasibility, risks and mitigations

**Headline:** What is real today, and what is not.

| Risk | Current reality | Mitigation |
|---|---|---|
| Public live Swiggy mode | Not safe to deploy as-is | Keep live mode local-only; publish static sample app |
| OAuth token handling | In-memory, single local session | Persistent encrypted storage, OAuth state + allowlist, CSRF before any hosted bridge |
| Multi-user isolation | Single-user local bridge | Per-user sessions and cart ownership before public hosting |
| Swiggy rate/cart caps | Live quotes are capped (cart limit) | Show cap clearly; sample mode for larger budgets; capped candidate list |
| Menu/variant gaps | Some items are skipped | Label live results as capped and non-exhaustive |
| Cart replacement | Live quotes overwrite the real test cart | Explicit consent screen; no order/payment tools; clear afterwards |
| Legal/brand | No affiliation or endorsement | Independence disclaimer; Swiggy logo used for context only; no app-screen or trade-dress copying |
| Evidence overclaim | Survey is synthetic | Repeat caveat on slide, README and demo; real pilot survey next |

**Visual:** Red/amber/green risk table. Put the synthetic-data row in amber.

---

## Slide 9 - Next steps

**Headline:** From concept test to confident pilot.

- **Next 2 weeks:** run a real, consented 30–50 student survey; replace synthetic numbers with field data.
- **Next 4 weeks:** sample-mode campus pilot; measure find-a-meal time and budget-copy comprehension.
- **Next 8 weeks:** test live-mode security design; decide whether a hosted bridge is in scope.
- **Product polish:** saved cravings, veg-only quick filter, receipt sharing as text, accessibility pass.
- **Decision needed from mentors/judges:** is a local-only live MCP proof acceptable, or should the public submission remain sample-only?

**Visual:** 2 → 4 → 8 week roadmap with one decision diamond at the end.

---

## Slide 10 - References and thank you

**Headline:** References & thank you.

- **Swiggy MCP / Builders Club documentation** - live-mode integration surface and cart limits.
- **`g3vind/swiggy-clone`** - GitHub UI/IA reference: https://github.com/g3vind/swiggy-clone
- **Dribbble food-ordering patterns** - visual inspiration: https://dribbble.com/tags/food-ordering
- **ReactBits** - motion inspiration only; the prototype uses local CSS animation: https://reactbits.dev/
- **Synthetic dataset:** `data/survey-responses.synthetic.csv` - 65 simulated concept-test responses. **Not field evidence.**
- **Two anonymised hostel-student interviews** - separate qualitative inputs.
- **Food photography:** local sample images with credits in `assets/food/CREDITS.md`.
- **Swiggy brand assets:** logo and icon used for prototype context only; see `assets/brand/README.md`.
- **Repo / demo:** [GitHub URL] · [Live sample link] · [Contact]

**Visual:** Clean reference list, repo QR code and “Thank you” line. No new claims on this slide.

---

## Submission checklist

See `docs/PRESENTATION-CONTENT.md` → **Appendix C - organisation limits pre-submission checklist**. Confirm the real slide limit, file size, time limit, template and live-demo rules with the organisation’s rulebook before submitting.

# Budget Mode - presentation content pack (10 slides)

> **Read this before presenting.** The 65-response survey in this project is a **synthetic concept-test dataset**, not a field survey of real students. Present every number as “in our synthetic concept test” and say plainly that it is directional only. The two hostel-student interviews are separate qualitative inputs and are not part of the 65.

**Slide format:** 16:9, 10 slides, aimed at 6–8 minutes. The “organisation limits” checklist at the end is a pre-submission check; confirm the actual rulebook before submitting.

**Placeholders to replace before the event:** `[Team name]`, `[Member 1]`, `[Member 2]`, `[Member 3]`, `[Event]`, `[Date]`, `[Campus]`, `[Contact]`, `[Organisation rulebook]`.

---

## Slide 1 - Welcome & team

**Title:** Budget Mode
**Subtitle:** Student meals that fit the final bill - not just the menu price.

**On-slide copy**

- **Team:** [Team name] - [Member 1], [Member 2], [Member 3]
- **Event:** [Event] · [Date] · [Campus]
- **One-line pitch:** Tell us your budget. We show the meals whose **final payable** fits - after items, delivery, platform fee, GST and the best valid coupon.
- **What we built:** A working five-screen mobile-first prototype with a sample-data default and an optional local Swiggy MCP test path.
- **What we are asking for:** Feedback on the problem framing and a campus pilot conversation.

**Speaker notes**

> “Hi, we are [team name]. We are building Budget Mode for students who know what they can spend, but not what the final bill will be. Most food apps show item prices first. Budget Mode starts from the number that actually matters - the amount that leaves your account. In the next few minutes we will show the problem, the evidence we have, the prototype, and the pilot we want to run.”

**Design cue:** Warm orange accent, white background, one food photo (local sample image), team names in one line, no more than 35 words of body text.

---

## Slide 2 - The problem

**Title:** The menu price is not the bill.

**On-slide copy**

- A ₹109 roll can become a ₹190+ order once delivery, platform fee, GST and minimum-order rules are added.
- Students often decide late, then discover the final number at checkout.
- Existing apps optimise for discovery and upsell. Budget Mode optimises for **fit and certainty**.
- **From two anonymised hostel-student interviews (qualitative, separate from the survey):**
  - One student checks the total only on the final payment screen.
  - The other flagged late-night delivery to the hostel gate as a real problem.

**Evidence boundary:** The two interviews are real conversations with two hostel students. They are not a representative sample and are not included in the 65 synthetic responses.

**Speaker notes**

> “The gap is simple: the number students budget with is not the number they pay. The two hostel students we spoke to described checking the total only at the end, and one flagged late delivery to the hostel gate. Those interviews help us form hypotheses. They are not statistically representative, so we keep them separate from the concept-test numbers on the next slide.”

**Source note:** `docs/RESEARCH.md` → interviews and evidence limits.

---

## Slide 3 - Evidence: synthetic concept test (65 responses)

**Title:** What the concept test suggests

**Prominent caveat on the slide**

> **Synthetic concept-test dataset: 65 simulated responses, not 65 real respondents.** Use these percentages as directional design input only.

**On-slide metrics**

| Signal | Count | Share |
|---|---:|---:|
| Sometimes/definitely abandoned after seeing the final bill | 45 / 65 | **69.2%** |
| Take 5+ minutes to decide what to order | 35 / 65 | **53.8%** |
| Select reducing delivery charges | 39 / 65 | **60.0%** |
| Use coupons | 23 / 65 | 35.4% |
| Choose a cheaper restaurant | 29 / 65 | 44.6% |
| Budget Mode acceptance: Yes + Maybe | 51 / 65 | **78.5%** |

**Acceptance split:** Yes 17 (26.2%) · Maybe 34 (52.3%) · No 14 (21.5%).

**What the data supports - and what it does not**

- **Supported (directionally):** price pain; delivery-charge sensitivity; acceptance interest.
- **Partially supported:** offers and minimum-order confusion. Coupon use is 23/65, not a majority.
- **Supported for time, not for reason:** 35/65 take 5+ minutes, but the dataset does not establish why.
- **Not tested by the survey:** hostel-gate and late-delivery issues. Those come only from the two interviews.

**Speaker notes**

> “This is the part where we want to be very precise. The 65-response dataset is synthetic - we built it as a concept-test model, not as a field survey. With that caveat: 69.2% of simulated responses said they sometimes or definitely abandon after the final bill, and 60% select reducing delivery charges. Acceptance for the concept is 78.5% Yes or Maybe. The data does not prove the market; it tells us which assumptions to test with real students. Also note the arithmetic: 35 divided by 65 is 53.8%, not 60%.”

**Do not say:** “65 students said…” or “69% of students in India…”

---

## Slide 4 - The solution

**Title:** Budget Mode: set a cap, see the real bill.

**On-slide copy**

- **Step 1 - Cap:** Choose ₹150, ₹200 or a custom budget.
- **Step 2 - Craving:** Search a dish, restaurant or craving; combine with category chips and a diet filter.
- **Step 3 - Meals:** Ranked by closest to budget, then highest value. Every card shows the final payable and what is left.
- **Step 4 - Bill:** Receipt-style breakdown: items, delivery fee, platform fee, GST, best valid coupon.
- **Step 5 - Simulated done:** Trust-building confirmation. No real order, payment or account.
- **Plain-language fix:** “₹1 left” means the final payable is ₹1 **below** your budget. It is not a discount.

**Speaker notes**

> “Budget Mode flips the usual order. You start with your cap, then search or browse. We calculate the full bill for every valid meal combination in the sample menu and sort by what is closest to your cap. The card says exactly what is left, so there is no ambiguity. And we never place an order - the last screen is a simulation that shows the receipt and the headroom.”

**Demo fallback:** Screenshots in `docs/screenshots/` if the live demo fails.

---

## Slide 5 - Product journey

**Title:** A five-screen journey, demoed end to end.

**On-slide copy (use five small annotated screenshots or a horizontal flow)**

1. **Budget** - ₹150, ₹200, or custom cap.
2. **Craving** - free-text search + suggestions, category chips, diet filter.
3. **Meals** - photo cards, offer ribbon, rating/time, final bill, budget meter, add-on that still fits.
4. **Bill** - receipt lines, coupon applied, budget headroom, explicit “simulated” label.
5. **Done** - “Order placed (simulated)” with receipt summary and start-over.

**Search behaviour:** Sample mode searches the full local dataset. Live mode sends the query to the bridge’s `/api/catalog`; the bridge forwards it to Swiggy MCP’s `search_restaurants` and filters the capped catalog as a fallback. Suggestions are sample-only and are hidden in live mode.

**Speaker notes**

> “Here is the journey. The new search box sits beside the craving chips, so a student can type ‘paneer’ or ‘Roll Junction’ and still narrow by category and diet. On the results screen, the card leads with the dish photo and offer, then the full bill. If a cheaper add-on still keeps the meal under budget, we suggest it - for example, adding Masala Chaas for ₹35 still leaves ₹9. The bill and done screens deliberately look like a receipt, because that is the moment of truth we are trying to make calm.”

---

## Slide 6 - Why this approach is stronger

**Title:** Built for trust, not just for looks.

**On-slide copy**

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

**Selection-strengthening points to add if asked**

- **Narrow wedge:** one decision (fit a final bill) instead of a full food-delivery clone.
- **Real guardrails:** cart-replacement consent, capped candidate quotes, no order/payment tools, memory-only OAuth tokens.
- **Evidence honesty:** synthetic survey labelled synthetic; interviews kept separate; unsupported claims explicitly marked.
- **Demo resilience:** sample mode always works; live mode has a documented local-only boundary.
- **Deployable artifact:** static sample app can ship on Vercel, Netlify or GitHub Pages today.

**Speaker notes**

> “A lot of student prototypes look good but hide their assumptions. We tried to do the opposite. The bill engine is pure and tested. The default demo needs no server. Live Swiggy data is opt-in and clearly labelled. And when we say ‘₹9 left’, we explain that it is headroom, not a discount. That trust is the product.”

---

## Slide 7 - Impact and pilot

**Title:** What we would measure in a campus pilot.

**On-slide copy**

- **Pilot:** 4-week opt-in pilot with [Campus] students; sample mode only for the first 2 weeks.
- **Primary metric:** share of sessions where a student finds a meal within budget in under 60 seconds.
- **Secondary metrics:** search-to-results rate; budget fit rate; add-on acceptance; bill-screen bounce; “understood the final total” check.
- **Guardrails:** no real orders in the pilot; no personal data required; short exit survey; stop if participants report confusion about the simulated label.
- **Target for a go decision:** ≥60% find a fitting meal in under 60 seconds; ≥70% correctly explain “left in budget” after using the prototype; no material trust complaints.

**Speaker notes**

> “We would not measure downloads or ‘engagement’ first. We would measure whether a student can find a meal that fits and understand why. The first pilot stays in sample mode so there is no OAuth, cart mutation or privacy risk. We would also test comprehension of the headroom sentence, because that was a real confusion point in our own prototype.”

**Honesty note:** Targets are proposed thresholds, not results.

---

## Slide 8 - Feasibility, risks and mitigations

**Title:** What is real today, and what is not.

**On-slide copy**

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

**Speaker notes**

> “We are deliberately not claiming a production-ready live Swiggy integration. The static sample app is deployable now. The live bridge is a local engineering proof: it handles OAuth, addresses, capped catalog checks, quotes, coupons and cart-replacement consent, and it does not expose order or payment tools. Before a public live version, we would need a hosted secure bridge with encrypted tokens, per-user isolation, rate limits and CSRF protection.”

---

## Slide 9 - Next steps

**Title:** From concept test to confident pilot.

**On-slide copy**

- **Next 2 weeks:** run a real, consented 30–50 student survey; replace synthetic numbers in the deck with field data.
- **Next 4 weeks:** sample-mode campus pilot; measure find-a-meal time and budget-copy comprehension.
- **Next 8 weeks:** test live-mode security design; decide whether a hosted bridge is in scope.
- **Product polish:** saved cravings, veg-only quick filter, receipt sharing (as text, not a real order), accessibility pass.
- **Decision needed from mentors/judges:** is a local-only live MCP proof acceptable, or should the public submission remain sample-only?

**Speaker notes**

> “Our next step is not to add more features. It is to replace assumptions with real evidence. We want a real survey and a sample-mode pilot first. Then we can decide whether the live Swiggy path stays a local proof or gets a secure hosted bridge.”

---

## Slide 10 - References and thank you

**Title:** References & thank you.

**On-slide copy**

- **Swiggy MCP / Builders Club documentation** - live-mode integration surface and cart limits.
- **`g3vind/swiggy-clone`** - GitHub reference for Swiggy-style information architecture and UI patterns: https://github.com/g3vind/swiggy-clone
- **Dribbble food-ordering and food-delivery UI patterns** - visual inspiration for dense cards, offer ribbons and sticky actions: https://dribbble.com/tags/food-ordering
- **ReactBits** - motion inspiration (used as principles only; the prototype uses local CSS animations): https://reactbits.dev/
- **Synthetic dataset:** `data/survey-responses.synthetic.csv` - 65 simulated concept-test responses. **Not field evidence.**
- **Two anonymised hostel-student interviews** - qualitative inputs, separate from the survey.
- **Food photography:** local sample images with credits in `assets/food/CREDITS.md`.
- **Swiggy brand assets:** logo and icon used for prototype context only; see `assets/brand/README.md`.
- **Repo / demo:** [GitHub URL] · [Live sample link] · [Contact]

**Speaker notes**

> “Thank you. To summarise: we built a working final-bill-first prototype, labelled the evidence honestly, and kept live Swiggy access local for now. We would love feedback on the problem framing and the pilot design.”

---

# Appendix A - likely Q&A

**Q: Is the 65-response survey real?**
A: No. It is a synthetic concept-test dataset. We use it only as directional input and repeat that caveat. We plan to run a real survey before making field claims.

**Q: Are the two interviews part of the 65?**
A: No. They are two separate qualitative conversations with anonymised hostel students.

**Q: Why is 35/65 shown as 53.8% and not 60%?**
A: 35 ÷ 65 = 0.53846… = 53.8%. Always recompute percentages from the raw count.

**Q: What does “₹1 left” mean?**
A: Final payable is ₹1 below the budget. It is headroom on the cap, not a discount.

**Q: Can the app be deployed?**
A: Yes - the static sample app can be deployed to Vercel, Netlify or GitHub Pages. The live MCP bridge should remain local until a secure hosted bridge exists.

**Q: Does live mode use real Swiggy data?**
A: Yes, when the optional local bridge is connected and the user explicitly switches to live data. It still never places an order or takes payment. Live quotes write test items to the user’s Swiggy cart with consent.

**Q: Is this affiliated with Swiggy?**
A: No. Budget Mode is an independent student concept. It is not affiliated with or endorsed by Swiggy. The Swiggy logo is used only for prototype context, with an independence disclaimer in the app footer and README.

**Q: What is the strongest evidence for the problem?**
A: The synthetic concept test suggests price and delivery-charge pain; the two interviews suggest late-night hostel-gate issues. Neither is representative field evidence.

---

# Appendix B - extra selection-strengthening points

Use these only if the format allows more than 10 slides or if judges ask “what makes this stronger than other teams?”

1. **One sharp wedge, not a clone.** Budget Mode is not another full delivery app; it is a final-bill fit layer.
2. **Explainable money.** Every total comes from item prices, fees, tax and coupon rules, and the logic is covered by tests.
3. **Search + chips + diet are composable.** A student can type “paneer”, pick Rolls, choose Veg and still get correct totals.
4. **Default works without infrastructure.** Sample mode needs no login, backend, network, or card.
5. **Honest live boundary.** Live MCP is optional, local-only, capped, consent-gated and order-free.
6. **Accessible interaction.** Keyboard-friendly suggestions, pressed state, live regions, reduced-motion support.
7. **Failure states thought through.** Empty search offers clear search; no-budget-fit offers nearest working budget; live failures are not counted as matches.
8. **Local visual assets.** Food images and Swiggy brand assets are stored locally with credits; no hotlinking, and no Swiggy app-screen or trade-dress copying.
9. **Deployment path is explicit.** Static deploy now; secure hosted bridge requirements documented.
10. **Evidence hygiene is visible on the slides.** Synthetic data is named synthetic; interviews are named interviews; untested claims are named untested.
11. **Budget headroom explained in copy.** “₹9 left in your ₹200 budget” and “Exactly at budget” replace ambiguous “under budget”.
12. **A real pilot plan.** Metrics are tied to comprehension and time-to-fit, with trust guardrails.

---

# Appendix C - organisation limits pre-submission checklist

These are **assumptions to verify**, not confirmed rules for your organisation.

- [ ] Confirm slide limit with [Organisation rulebook]. This pack assumes **10 slides**.
- [ ] Confirm 16:9 aspect ratio and any required template/logo.
- [ ] Confirm maximum file size. This pack assumes **under 10 MB**.
- [ ] Confirm time limit. This pack assumes **6–8 minutes** plus Q&A.
- [ ] Use standard fonts and embed any custom fonts; export to PDF as a backup.
- [ ] Check filename format and submission portal deadline.
- [ ] Check whether a live demo or screenshots only are allowed.
- [ ] Check whether team names and member details must match registration exactly.
- [ ] Check whether external links must be reachable on the event network.
- [ ] Carry a PDF backup (`deck/slides.pdf`) and the screenshots in `docs/screenshots/`.

---

# Slide-by-slide asset checklist

| Slide | Visual | Source |
|---|---|---|
| 1 | Brand wordmark + hero food photo | `docs/screenshots/craving.png`, `assets/food/rolls.jpg` |
| 2 | “Menu price vs final bill” comparison | Use numbers from slide 4; no external image needed |
| 3 | Six metric tiles + caveat banner | Synthetic CSV |
| 4 | Five-step flow | Prototype |
| 5 | Five phone screenshots | `docs/screenshots/` |
| 6 | Table of trust choices | Prototype + README |
| 7 | Pilot metrics | Proposed, labelled as targets |
| 8 | Risk table | `DEPLOYMENT.md`, `docs/RESEARCH.md` |
| 9 | Roadmap | Proposed |
| 10 | References and QR code to repo | Links below |

**Links to paste on slide 10**

- Repo: `[GitHub URL]`
- Live sample: `[Vercel / Netlify / Pages URL]`
- Demo script: `docs/DEMO-SCRIPT.md`
- Research & evidence limits: `docs/RESEARCH.md`
- Deployment & live-mode boundary: `DEPLOYMENT.md`
- Synthetic survey CSV: `data/survey-responses.synthetic.csv`

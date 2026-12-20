# Demo script

Two paths: a **safe sample-mode demo** (recommended for judging) and an **optional local live-MCP demo** (engineering proof only). Never claim the live bridge is publicly deployed.

## Before you present

1. Serve the static app locally:

   ```powershell
   python -m http.server 8000
   ```

   Open `http://localhost:8000/`. Do not open `index.html` directly from disk if you want fetch-based sample data to load reliably in every browser.

2. Check the browser zoom is 100% and the window is around phone width (or use responsive mode at 390 × 844).
3. Keep the `docs/screenshots/` folder open as a fallback in case the laptop/browser misbehaves.
4. Confirm the header says **Demo uses sample data**.
5. Do **not** run the live bridge during the main pitch unless a judge explicitly asks to see it.

## 6–8 minute talk track with a 90-second live demo

### 0:00–0:40 — Welcome and framing

“We are [team name]. We built Budget Mode for students who know their cap but not their final bill. The menu price is not the bill — delivery, platform fee, GST and coupons change the number. We start from the final payable.”

### 0:40–1:40 — Evidence, with the caveat first

“Our 65-response dataset is **synthetic** — a concept test, not a real field survey. With that caveat, 69.2% of simulated responses said they sometimes or definitely abandon after the final bill, and 60% select reducing delivery charges. Acceptance was 78.5% Yes or Maybe. We also spoke to two hostel students separately; they are qualitative and not part of the 65. The data is directional; our next step is a real survey.”

### 1:40–2:20 — What we built

“Five screens: budget, craving, meals, bill, simulated done. Search plus craving chips plus diet filter. Every meal card shows the final payable and exactly what is left. No login, no payment, no real order.”

### 2:20–3:30 — Live sample demo

Do these clicks in order:

1. **Budget screen** — click **₹200**.
   - Say: “We start with a cap, not a menu.”
2. **Craving screen** — type `paneer` in the search box.
   - Pause for suggestions: “Search is sample-only here; suggestions come from our local dataset.”
   - Press **Enter** or click **Show meals that fit**.
3. **Meals screen** — point at the first card.
   - Say: “The card leads with the photo, offer, rating and delivery time. More importantly, this is the final bill: ₹191. The pill says ₹9 left, and the line below says ‘₹9 left in your ₹200 budget’ — headroom, not a discount.”
   - Scroll to the second card: “If a cheaper add-on still fits, we suggest it. Adding Masala Chaas for ₹35 gives ₹191, still ₹9 left.”
   - Optional: click **Change budget** → **₹191** → show **Exactly at your ₹191 budget**. Then go back to ₹200 if time allows.
4. **Bill screen** — click **View bill**.
   - Point at the receipt lines: items, delivery fee, platform fee, GST, coupon, final total, budget note.
   - Say: “The bill is the moment of truth, so we make it look like a receipt and label it simulated.”
5. **Confirm screen** — click **Place order (simulated)**.
   - Say: “That is the end. No real order, no payment, no account, no backend needed for the sample path.”
6. Click **Start over** to reset for questions.

### 3:30–4:30 — Why it is stronger

- Final-payable-first ranking, not item-price ranking.
- Transparent, tested bill math.
- Search + chips + diet are composable.
- Sample mode is default and deployable as a static site.
- Live MCP is optional, local-only, consent-gated, capped and order-free.
- Synthetic evidence and interviews are labelled honestly.

### 4:30–5:30 — Pilot and deployment boundary

“The static sample app can be deployed to Vercel, Netlify or GitHub Pages today. The live Swiggy path stays local for now. Public live mode needs a secure hosted bridge with encrypted token storage, multi-user isolation, OAuth callback allowlisting, CSRF protection and rate limits. Before that, we want a real survey and a sample-mode campus pilot.”

### 5:30–6:30 — Close

“We would love feedback on two things: is final-bill fit the right wedge, and what should the pilot measure? Thank you.”

## Optional: local live-MCP demo (only if asked)

Read `mcp-bridge/README.md` first. High-level flow:

1. In a second terminal:

   ```powershell
   cd mcp-bridge
   npm install
   npm start
   ```

   Use the documented local environment variables and Swiggy MCP OAuth setup. Tokens are memory-only; restarting the bridge signs you out.

2. In the app, use the **live bar** to connect and complete OAuth.
3. Select a saved delivery address.
4. Click **Use live data**.
5. Enter a search or craving; live mode sends the query through `/api/catalog?category=...&query=...`.
6. If the real Swiggy cart already has items, read the **cart replacement consent** card aloud and only continue with a test account/cart you are willing to overwrite.
7. Show a live quote and the **simulated** order confirmation.

**Never:**

- enter someone else’s Swiggy account,
- claim a real order was placed,
- claim the live catalog is exhaustive,
- expose the bridge to the public internet,
- ask for a password in the app (OAuth is handled by the bridge).

If OAuth fails, don’t debug live. Switch back to sample mode and use the screenshots.

## Reset between runs

- Click **Start over** on the Done screen, or reload the page.
- If live mode was active, switch back to sample data before handing the laptop to a judge.

## Exact sample numbers to quote

- First “paneer” meal at ₹200: Roll Junction — Aloo Roll ₹79 + Paneer Roll ₹109 + Masala Chaas ₹35.
- Item total ₹223; delivery ₹0 (free-delivery rule); platform ₹7; GST ₹11; coupon BUDGET50 −₹50; **final ₹191**.
- **₹9 left in your ₹200 budget**.
- Add-on note: adding Masala Chaas to the two-roll option gives final ₹191, still ₹9 left.
- At budget ₹191 the same meal shows **Exactly at your ₹191 budget**.

## Demo failure fallback

If the app or server fails:

- Open `docs/screenshots/` and walk through the five screens there.
- Use `deck/slides.pdf` as the visual backup.
- Keep the evidence caveat on slide 3 visible while talking.

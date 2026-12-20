# Deployment

## Short answer

**Yes - the sample app can be deployed.** It is a static site: HTML, CSS, vanilla JS, JSON and local images. Local preview has no build step. Vercel runs a small copy script to publish only `dist/`; Netlify and GitHub Pages can serve the repo root directly.

**No - the live Swiggy MCP mode is not ready for public deployment.** The bridge is a localhost-only engineering proof. It keeps OAuth tokens in memory, uses a single local session and deliberately mutates the user’s real Swiggy test cart to verify quotes. Do not expose it to the public internet as-is. Keep live mode local for the submission and show the sample app publicly.

## What can be deployed where

| Target | Sample mode | Live MCP mode |
|---|---|---|
| Vercel | Yes - static deploy from repo root, publishes `dist/` | No - do not deploy `mcp-bridge` publicly |
| Netlify | Yes - static deploy from repo root | No |
| GitHub Pages | Yes - static branch / Actions deploy | No |
| Local `python -m http.server` | Yes | Yes, with the separate local bridge |

## Files that make the deploy work

- `vercel.json` - sets Framework Preset to Other, copies the static app to `dist/`, enables clean URLs, security headers and asset caching.
- `package.json` + `scripts/build-vercel.mjs` - Vercel-only build step that copies the 13 static app files to `dist/`. The local app still needs no build step.
- `.vercelignore` - excludes `mcp-bridge/`, tests, docs, deck, `dist` and Markdown from the public deploy.
- `netlify.toml` - publish root, basic headers.
- `.nojekyll` - tells GitHub Pages not to run Jekyll.
- `data/restaurants.json` - sample dataset.
- `assets/food/` - local sample photos and credits.
- `assets/brand/` - local Swiggy logo/icon and source note.
- `mcpAdapter.js`, `app.js`, `style.css`, `index.html` - the static app.

The live-only files under `mcp-bridge/` are intentionally excluded from the public deploy. Vercel builds `dist/` from an explicit allowlist, so the public deployment cannot include the bridge or its `package.json`.

## Option 1 - Vercel (recommended)

### Dashboard

1. Push this repo to GitHub (`https://github.com/Ayushj0704/swiggybudgetmode.git`).
2. In Vercel: **Add New → Project → Import Git Repository**.
3. Check these settings before deploying:
   - **Root Directory:** repo root `/` (blank in the dashboard, not `mcp-bridge`).
   - **Framework Preset:** **Other**.
   - **Build Command:** leave blank so `vercel.json` can set `node scripts/build-vercel.mjs`.
   - **Output Directory:** leave blank so `vercel.json` can set `dist`.
4. Deploy.
5. Open the URL and check:
   - header shows the Swiggy logo, Budget Mode and **Demo uses sample data**;
   - budget → craving → search `paneer` → meals → bill → simulated done works;
   - no console errors;
   - logo and images load from `/assets/brand/...` and `/assets/food/...`.

### CLI (optional)

```powershell
npx vercel
```

Use the repo root. The repo's `vercel.json` supplies the Vercel-only build command and `dist` output. For production:

```powershell
npx vercel --prod
```

### Fixing `No entrypoint found in /vercel/build/mcp-bridge`

That error means Vercel is treating the optional local bridge as a service instead of deploying the static app. The repo now sets `"framework": null` in `vercel.json`, which forces Framework Preset **Other**, and builds only `dist/` through `scripts/build-vercel.mjs`.

If a project still fails, open **Vercel → Project → Settings → Build and Deployment** and check:

1. **Root Directory** is the repository root, not `mcp-bridge`.
2. **Framework Preset** is **Other**.
3. **Build Command** and **Output Directory** overrides are empty, or exactly `node scripts/build-vercel.mjs` and `dist`.
4. Save, then redeploy the latest commit without build cache.

The bridge is never part of the Vercel deployment. Only `dist/` is published: `index.html`, `style.css`, `app.js`, `mcpAdapter.js`, `data/restaurants.json`, the two Swiggy brand assets and the six food photos.

## Option 2 - Netlify

1. **Add new site → Import an existing project**.
2. Pick the repo.
3. Build command: empty. Publish directory: `.`.
4. Deploy.
5. Add the deployed URL as a redirect/rewrite? No rewrite is needed for this single-page hash-free flow; the app stays on `index.html`.

CLI:

```powershell
npx netlify deploy --prod --dir .
```

## Option 3 - GitHub Pages

The simplest path is to publish the repository root from the `main` branch.

1. GitHub repo → **Settings → Pages**.
2. Source: **Deploy from a branch**.
3. Branch: `main`, folder: `/ (root)`.
4. Save.
5. The site will be at `https://Ayushj0704.github.io/swiggybudgetmode/`.

Notes:

- `.nojekyll` is included so files starting with `_` are not ignored.
- All asset paths are relative (`assets/food/...`, `assets/brand/...`, `data/restaurants.json`), so a project subpath works.
- If you prefer Actions, deploy the same root as a static artifact. Do not include `mcp-bridge/` in the Pages artifact.

## Post-deploy checklist

- [ ] Header badge reads **Demo uses sample data**.
- [ ] Footer still says no real orders, payments, accounts or backend.
- [ ] `₹150` and `₹200` paths work.
- [ ] Search `paneer` returns meals and the search clear button works.
- [ ] Search `zzzz` shows the no-match state and **Clear search** recovers.
- [ ] Result pill says “₹9 left” and the line says “₹9 left in your ₹200 budget”.
- [ ] At budget ₹191 the pill says “Exactly at budget”.
- [ ] Bill screen shows receipt lines and budget note.
- [ ] Done screen says **Order placed (simulated)**.
- [ ] 320px viewport has no horizontal scroll.
- [ ] Food images and Swiggy logo load from the deployed origin (no hotlinks).
- [ ] Footer independence disclaimer is visible.
- [ ] No `.env`, token or bridge files are publicly reachable.
- [ ] `https://<deploy>/mcp-bridge/.env` and similar paths are 404.

## Why live MCP is local-only

Current bridge design:

- OAuth tokens are held in memory for one local session.
- The local server has no multi-user isolation.
- The OAuth callback is set up for localhost.
- Live quotes write test items to the connected user’s real Swiggy cart and need explicit cart-replacement consent.
- The bridge is deliberately hard-capped and never exposes order or payment tools.

Making it publicly hostable would require, at minimum:

1. A secure server-side token store with encryption at rest and key rotation.
2. Per-user sessions and strict isolation of carts, addresses and cached catalogs.
3. OAuth state validation, PKCE, redirect-URI allowlist and CSRF protection.
4. Rate limiting, request size limits, audit logging and abuse controls.
5. A privacy notice and data-retention/deletion policy.
6. A terms/partnership check with Swiggy before exposing a live integration to the public.
7. A clear kill switch and incident response plan.

Until those exist, deploying the bridge would put user accounts and carts at risk. The submission’s public link should be the sample app only.

## Environment and secrets

- Never commit `.env` or tokens. Root `.gitignore` covers `.env`, `.env.*`, `*.pem`, `*.key`, logs and `node_modules`.
- `mcp-bridge/.gitignore` covers bridge-local secrets and dependencies.
- If a secret is ever committed, rotate it immediately; deleting the commit is not enough.

## Optional: local live mode while presenting

See `mcp-bridge/README.md` and `docs/DEMO-SCRIPT.md`. In short:

```powershell
cd mcp-bridge
npm install
npm start
```

Then open the app on `http://localhost:8000` (or the local bridge’s documented origin) and use the live bar. Restarting the bridge signs the user out because tokens are memory-only.

## Rollback

Static deploy rollback is a redeploy of the previous commit. If a presentation-day deploy is broken, run the app locally with `python -m http.server 8000` and use `docs/screenshots/` as the fallback.

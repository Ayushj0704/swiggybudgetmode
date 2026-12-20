// Vercel-only build step: copy only the static sample app into dist/.
// The local app still needs no build step. This keeps mcp-bridge/, docs, deck
// and tests out of the public deployment and gives Vercel an explicit output
// directory instead of letting Services auto-detect mcp-bridge/package.json.
import { copyFile, mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "dist");

const FILES = [
  "index.html",
  "style.css",
  "app.js",
  "mcpAdapter.js",
  "data/restaurants.json",
  "assets/brand/swiggy-icon.png",
  "assets/brand/swiggy-logo.webp",
  "assets/food/beverages.jpg",
  "assets/food/biryani.jpg",
  "assets/food/rolls.jpg",
  "assets/food/snacks.jpg",
  "assets/food/sweets.jpg",
  "assets/food/thali.jpg"
];

await rm(OUT, { recursive: true, force: true });

for (const relative of FILES) {
  const source = path.join(ROOT, relative);
  const destination = path.join(OUT, relative);
  await mkdir(path.dirname(destination), { recursive: true });
  await copyFile(source, destination);
  const info = await stat(destination);
  console.log(`dist/${relative.replaceAll("\\", "/")} (${info.size} bytes)`);
}

console.log(`Vercel static build ready: ${FILES.length} files in dist/`);

import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const PROJECT_ROOT = path.resolve(HERE, "..");
export const BRIDGE_ROOT = HERE;

function numberFromEnv(value, fallback) {
  if (value == null || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Bridge configuration. Everything is overridable with environment variables
 * so the same code can target Swiggy production, staging, or a local mock.
 */
export function loadConfig(env = process.env) {
  const port = numberFromEnv(env.MCP_BRIDGE_PORT, 8787);
  const baseUrl = String(env.SWIGGY_MCP_BASE_URL || "https://mcp.swiggy.com").replace(/\/+$/, "");
  const serverPath = String(env.SWIGGY_MCP_PATH || "/food");
  const mcpUrl = new URL(serverPath, baseUrl + "/").toString();
  const redirectUri =
    env.SWIGGY_REDIRECT_URI || `http://localhost:${port}/auth/callback`;

  return {
    port,
    host: "127.0.0.1",
    baseUrl,
    serverPath,
    mcpUrl,
    redirectUri,
    scope: env.SWIGGY_SCOPE || "mcp:tools",
    clientName: env.SWIGGY_CLIENT_NAME || "Budget Mode local bridge",
    accessToken: env.SWIGGY_ACCESS_TOKEN || "",
    refreshToken: env.SWIGGY_REFRESH_TOKEN || "",
    requestTimeoutMs: numberFromEnv(env.SWIGGY_HTTP_TIMEOUT_MS, 20_000),
    toolTimeoutMs: numberFromEnv(env.SWIGGY_TOOL_TIMEOUT_MS, 25_000),
    catalogTtlMs: numberFromEnv(env.MCP_CATALOG_TTL_MS, 5 * 60_000),
    maxCatalogRestaurants: numberFromEnv(env.MCP_MAX_RESTAURANTS, 6),
    maxMenuPages: numberFromEnv(env.MCP_MAX_MENU_PAGES, 6),
    maxQuoteItems: numberFromEnv(env.MCP_MAX_QUOTE_ITEMS, 5),
    maxCouponsPerQuote: numberFromEnv(env.MCP_MAX_COUPONS, 12),
    menuConcurrency: numberFromEnv(env.MCP_MENU_CONCURRENCY, 3),
    cartCap: numberFromEnv(env.MCP_CART_CAP, 1000),
  };
}

export function publicConfig(config) {
  return {
    mcpHost: new URL(config.mcpUrl).host,
    serverPath: config.serverPath,
    redirectUri: config.redirectUri,
    cartCap: config.cartCap,
  };
}

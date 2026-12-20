import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadConfig, PROJECT_ROOT, publicConfig } from "./config.mjs";
import { OAuthError, AuthError, OAuthManager } from "./oauth.mjs";
import { McpSession, McpToolError } from "./mcp-client.mjs";
import { ApiError, BudgetApi } from "./budget-api.mjs";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp"
};

const STATIC_FILES = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/style.css", "style.css"],
  ["/app.js", "app.js"],
  ["/mcpAdapter.js", "mcpAdapter.js"],
  ["/data/restaurants.json", path.join("data", "restaurants.json")],
  ["/assets/brand/swiggy-icon.png", path.join("assets", "brand", "swiggy-icon.png")],
  ["/assets/brand/swiggy-logo.webp", path.join("assets", "brand", "swiggy-logo.webp")],
  ["/assets/food/beverages.jpg", path.join("assets", "food", "beverages.jpg")],
  ["/assets/food/biryani.jpg", path.join("assets", "food", "biryani.jpg")],
  ["/assets/food/rolls.jpg", path.join("assets", "food", "rolls.jpg")],
  ["/assets/food/snacks.jpg", path.join("assets", "food", "snacks.jpg")],
  ["/assets/food/sweets.jpg", path.join("assets", "food", "sweets.jpg")],
  ["/assets/food/thali.jpg", path.join("assets", "food", "thali.jpg")]
]);

const BASE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Cache-Control": "no-store"
};

const APP_CSP =
  "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    ...BASE_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function sendHtml(res, status, html, csp = APP_CSP) {
  res.writeHead(status, {
    ...BASE_HEADERS,
    "Content-Type": "text/html; charset=utf-8",
    "Content-Length": Buffer.byteLength(html),
    "Content-Security-Policy": csp
  });
  res.end(html);
}

function sendText(res, status, message) {
  res.writeHead(status, {
    ...BASE_HEADERS,
    "Content-Type": "text/plain; charset=utf-8"
  });
  res.end(message);
}

function errorPageHtml(title, message) {
  return (
    "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
    "<title>" +
    escapeHtml(title) +
    "</title><link rel=\"stylesheet\" href=\"/style.css\"></head><body>" +
    "<main class=\"plain-message\"><h1>" +
    escapeHtml(title) +
    "</h1><p>" +
    escapeHtml(message) +
    "</p><p><a href=\"/\">Return to Budget Mode</a></p></main></body></html>"
  );
}

async function readJsonBody(req, maxBytes = 16_384) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      throw new ApiError("BODY_TOO_LARGE", "Request body is too large.", 413);
    }
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("not an object");
    }
    return parsed;
  } catch {
    throw new ApiError("INVALID_JSON", "Request body must be a JSON object.", 400);
  }
}

function requestHostAllowed(req) {
  const host = String(req.headers.host || "").toLowerCase();
  if (!host) return false;
  if (host.startsWith("localhost:") || host === "localhost") return true;
  if (host.startsWith("127.0.0.1:") || host === "127.0.0.1") return true;
  if (host.startsWith("[::1]")) return true;
  return false;
}

function originAllowed(req, port) {
  const origin = req.headers.origin;
  if (!origin) return true; // Same-origin fetches and local CLI clients.
  const allowed = new Set([
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
    `http://[::1]:${port}`
  ]);
  return allowed.has(String(origin));
}

function errorResponse(error) {
  if (error instanceof ApiError) {
    return {
      status: error.status,
      body: { ok: false, error: { code: error.code, message: error.message, details: error.details || undefined } }
    };
  }
  if (error instanceof AuthError) {
    return {
      status: 401,
      body: { ok: false, error: { code: error.code || "AUTH_REQUIRED", message: error.message } }
    };
  }
  if (error instanceof OAuthError) {
    return {
      status: error.status || 502,
      body: { ok: false, error: { code: error.code || "OAUTH_ERROR", message: error.message } }
    };
  }
  if (error instanceof McpToolError) {
    return {
      status: error.status || 502,
      body: { ok: false, error: { code: error.code || "MCP_TOOL_ERROR", message: error.message } }
    };
  }
  return {
    status: 500,
    body: {
      ok: false,
      error: { code: "INTERNAL_ERROR", message: "The local bridge hit an unexpected error. Check the bridge terminal." }
    }
  };
}

/**
 * Start the localhost bridge. Dependencies are injectable so tests can run a
 * real HTTP server against mock OAuth/MCP objects.
 */
export async function startServer(overrides = {}) {
  const config = overrides.config || loadConfig();
  const oauth = overrides.oauth || new OAuthManager(config);
  const mcp = overrides.mcp || new McpSession(config, oauth);
  const api = overrides.api || new BudgetApi({ config, oauth, mcp });

  const server = http.createServer(async (req, res) => {
    const started = Date.now();
    let logCode = "";
    const rawUrl = req.url || "/";
    let url;
    try {
      url = new URL(rawUrl, "http://localhost");
    } catch {
      sendJson(res, 400, { ok: false, error: { code: "BAD_URL", message: "Invalid URL." } });
      return;
    }
    const pathname = url.pathname;

    const finish = (status, code) => {
      logCode = code || logCode;
      if (!pathname.startsWith("/api/") && !pathname.startsWith("/auth/")) {
        // Keep the terminal quiet for ordinary static asset requests.
        return;
      }
      console.log(
        `[bridge] ${req.method} ${pathname} -> ${status}${logCode ? ` (${logCode})` : ""} ${Date.now() - started}ms`
      );
    };

    // Wrap res.end/writeHead indirectly by tracking the status after handling.
    res.on("finish", () => {
      finish(res.statusCode, logCode);
    });

    if (!requestHostAllowed(req)) {
      logCode = "HOST_NOT_ALLOWED";
      sendText(res, 403, "This bridge only accepts localhost requests.");
      return;
    }

    try {
      const port = server.address() && typeof server.address() === "object" ? server.address().port : config.port;

      if (req.method === "OPTIONS") {
        sendText(res, 405, "Method not allowed.");
        return;
      }

      // ----- OAuth ----------------------------------------------------------
      if (req.method === "GET" && pathname === "/auth/start") {
        try {
          const target = await oauth.startAuth();
          res.writeHead(302, { Location: target, ...BASE_HEADERS });
          res.end();
        } catch (error) {
          const mapped = errorResponse(error);
          logCode = mapped.body.error.code;
          sendHtml(
            res,
            mapped.status,
            errorPageHtml("Could not start Swiggy sign-in", mapped.body.error.message)
          );
        }
        return;
      }

      if (req.method === "GET" && pathname === "/auth/callback") {
        try {
          await oauth.handleCallback(rawUrl);
          if (typeof mcp.close === "function") await mcp.close();
          if (typeof api.resetSession === "function") api.resetSession();
          res.writeHead(302, { Location: "/?auth=connected", ...BASE_HEADERS });
          res.end();
        } catch (error) {
          const mapped = errorResponse(error);
          logCode = mapped.body.error.code;
          sendHtml(
            res,
            mapped.status,
            errorPageHtml("Swiggy sign-in did not finish", mapped.body.error.message)
          );
        }
        return;
      }

      if (req.method === "POST" && pathname === "/api/logout") {
        if (!originAllowed(req, port)) {
          sendJson(res, 403, { ok: false, error: { code: "BAD_ORIGIN", message: "Origin not allowed." } });
          return;
        }
        if (req.headers["x-budget-mode"] !== "live") {
          sendJson(res, 403, { ok: false, error: { code: "MISSING_CLIENT_HEADER", message: "Missing local client header." } });
          return;
        }
        if (typeof api.logout === "function") {
          await api.logout();
        } else {
          oauth.logoutLocal();
          if (typeof mcp.close === "function") await mcp.close();
          if (typeof api.resetSession === "function") api.resetSession();
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      // ----- API ------------------------------------------------------------
      if (pathname === "/api/status" && req.method === "GET") {
        sendJson(res, 200, await api.getStatus());
        return;
      }
      if (pathname === "/api/addresses" && req.method === "GET") {
        sendJson(res, 200, { ok: true, ...(await api.getAddresses()) });
        return;
      }
      if (pathname === "/api/address/select" && req.method === "POST") {
        if (!originAllowed(req, port)) {
          sendJson(res, 403, { ok: false, error: { code: "BAD_ORIGIN", message: "Origin not allowed." } });
          return;
        }
        if (req.headers["x-budget-mode"] !== "live") {
          sendJson(res, 403, { ok: false, error: { code: "MISSING_CLIENT_HEADER", message: "Missing local client header." } });
          return;
        }
        const body = await readJsonBody(req);
        sendJson(res, 200, { ok: true, ...(await api.selectAddress(body.addressId)) });
        return;
      }
      if (pathname === "/api/catalog" && req.method === "GET") {
        const category = url.searchParams.get("category") || "all";
        const query = url.searchParams.get("query") || "";
        sendJson(res, 200, await api.getCatalog({ category, query }));
        return;
      }
      if (pathname === "/api/cart" && req.method === "GET") {
        sendJson(res, 200, { ok: true, ...(await api.getCartSummary()) });
        return;
      }
      if (pathname === "/api/quote" && req.method === "POST") {
        if (!originAllowed(req, port)) {
          sendJson(res, 403, { ok: false, error: { code: "BAD_ORIGIN", message: "Origin not allowed." } });
          return;
        }
        if (req.headers["x-budget-mode"] !== "live") {
          sendJson(res, 403, { ok: false, error: { code: "MISSING_CLIENT_HEADER", message: "Missing local client header." } });
          return;
        }
        const body = await readJsonBody(req);
        const quote = await api.quote(body);
        sendJson(res, 200, { ok: true, quote });
        return;
      }

      if (pathname.startsWith("/api/")) {
        sendJson(res, 404, { ok: false, error: { code: "NOT_FOUND", message: "API route not found." } });
        return;
      }
      if (pathname.startsWith("/auth/")) {
        sendHtml(res, 404, errorPageHtml("Not found", "That sign-in route does not exist."));
        return;
      }

      // ----- Static app -----------------------------------------------------
      if (req.method !== "GET" && req.method !== "HEAD") {
        sendText(res, 405, "Method not allowed.");
        return;
      }
      if (pathname === "/favicon.ico") {
        res.writeHead(204, BASE_HEADERS);
        res.end();
        return;
      }
      const relative = STATIC_FILES.get(pathname);
      if (!relative) {
        sendText(res, 404, "Not found.");
        return;
      }
      const filePath = path.join(PROJECT_ROOT, relative);
      let file;
      try {
        file = await fs.readFile(filePath);
      } catch {
        sendText(res, 404, "Not found.");
        return;
      }
      const headers = {
        ...BASE_HEADERS,
        "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream",
        "Content-Length": file.length
      };
      if (path.extname(filePath) === ".html") headers["Content-Security-Policy"] = APP_CSP;
      res.writeHead(200, headers);
      if (req.method === "HEAD") res.end();
      else res.end(file);
    } catch (error) {
      const mapped = errorResponse(error);
      logCode = mapped.body.error.code;
      if (res.headersSent) {
        res.end();
      } else {
        sendJson(res, mapped.status, mapped.body);
      }
      if (mapped.status >= 500) {
        const name = error && error.name ? error.name : "Error";
        const message = error && error.message ? String(error.message).slice(0, 400) : "Unknown";
        console.error(`[bridge] ${name}: ${message}`);
      }
    }
  });

  await new Promise((resolve, reject) => {
    const onError = (error) => reject(error);
    server.once("error", onError);
    server.listen(config.port, config.host, () => {
      server.off("error", onError);
      resolve();
    });
  });

  const address = server.address();
  const port = address && typeof address === "object" ? address.port : config.port;
  return {
    server,
    port,
    url: `http://localhost:${port}`,
    config,
    oauth,
    mcp,
    api
  };
}

async function main() {
  const bridge = await startServer();
  console.log("Budget Mode local MCP bridge");
  console.log(`Open:          ${bridge.url}`);
  console.log(`Swiggy MCP:    ${bridge.config.mcpUrl}`);
  console.log(`OAuth callback:${" "}${bridge.config.redirectUri}`);
  console.log("Mode:          live catalog + live cart quotes; order placement remains simulated.");
  console.log(`Access token:  ${bridge.config.accessToken ? "provided by environment" : "connect in the browser"}`);

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    try {
      if (typeof bridge.mcp.close === "function") await bridge.mcp.close();
    } catch {
      // Ignore shutdown cleanup errors.
    }
    bridge.server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error) => {
    console.error("[bridge] Failed to start:", error && error.message ? error.message : error);
    process.exit(1);
  });
}

export { publicConfig };

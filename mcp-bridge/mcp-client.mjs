import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { AuthError } from "./oauth.mjs";

export class McpToolError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = "McpToolError";
    this.code = options.code || "MCP_TOOL_ERROR";
    this.status = options.status || 502;
    this.tool = options.tool;
  }
}

/**
 * Only these tools can ever be called through the bridge. In particular there
 * is no place_food_order, payment, or order-confirmation tool in this set.
 */
export const ALLOWED_TOOLS = new Set([
  "get_addresses",
  "search_restaurants",
  "get_restaurant_menu",
  "search_menu",
  "update_food_cart",
  "get_food_cart",
  "fetch_food_coupons",
  "apply_food_coupon"
]);

export const REQUIRED_TOOLS = [
  "get_addresses",
  "search_restaurants",
  "get_restaurant_menu",
  "update_food_cart",
  "get_food_cart",
  "fetch_food_coupons",
  "apply_food_coupon"
];

const MAX_RETRY_BUDGET_MS = 30_000;

function extractText(result) {
  if (!result || !Array.isArray(result.content)) return "";
  const block = result.content.find((item) => item && item.type === "text");
  return block && typeof block.text === "string" ? block.text : "";
}

function errorFromPayload(payload) {
  if (payload && payload.success === false) {
    if (payload.error && typeof payload.error.message === "string") return payload.error.message;
    return "The Swiggy tool reported an error.";
  }
  return null;
}

/**
 * Turn an MCP tool result into its data payload. Swiggy returns structured
 * content, with a JSON envelope in text content as a fallback.
 */
export function parseToolResult(result, toolName) {
  const fallbackText = extractText(result);

  if (result && result.isError) {
    const message = (fallbackText || extractText(result)).slice(0, 500) || `${toolName} failed.`;
    throw new McpToolError(message, { code: "MCP_TOOL_ERROR", status: 502, tool: toolName });
  }

  let payload = result && result.structuredContent;
  if (!payload || typeof payload !== "object" || Object.keys(payload).length === 0) {
    if (fallbackText) {
      try {
        payload = JSON.parse(fallbackText);
      } catch {
        payload = { text: fallbackText };
      }
    } else {
      payload = {};
    }
  }

  const payloadError = errorFromPayload(payload);
  if (payloadError) {
    throw new McpToolError(payloadError, { code: "MCP_TOOL_ERROR", status: 502, tool: toolName });
  }

  if (payload && payload.success === true && Object.prototype.hasOwnProperty.call(payload, "data")) {
    return payload.data;
  }
  return payload;
}

function retryAfterMs(value) {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  return null;
}

function isAuthFailure(error, httpStatus) {
  if (httpStatus === 401) return true;
  if (error && error.code === -32001 && !/time\s*out|timeout/i.test(String(error.message || ""))) {
    return true;
  }
  return false;
}

function isRateLimit(error, httpStatus, meta) {
  return httpStatus === 429 || Boolean(meta && meta.retryAfter);
}

function isTransientFailure(error, httpStatus) {
  if (httpStatus >= 500 && httpStatus < 600) return true;
  if (error && error.code === -32603) return true;
  // Network failures arrive with no HTTP status. Do not treat tool-level
  // failures or local validation errors as transient.
  if (httpStatus == null && !(error instanceof McpToolError) && error && !error.code) {
    return true;
  }
  return false;
}

/**
 * Thin wrapper around the official MCP SDK Streamable HTTP transport.
 * It reconnects with a fresh transport when the bearer token changes.
 */
export class McpSession {
  constructor(config, oauth, options = {}) {
    this.config = config;
    this.oauth = oauth;
    this.fetch = options.fetch || globalThis.fetch;
    this.sleep = options.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = options.now || (() => Date.now());
    this.client = null;
    this.transport = null;
    this.toolNames = [];
    this.connecting = null;
    this.lastHttp = null;
  }

  async ensureConnected() {
    if (this.client) return;
    if (this.connecting) return this.connecting;
    this.connecting = this._connectWithRetry()
      .catch((error) => {
        this._dropConnection();
        throw error;
      })
      .finally(() => {
        this.connecting = null;
      });
    return this.connecting;
  }

  async _connectWithRetry() {
    const started = this.now();
    let authRetried = false;
    let attempt = 0;

    while (true) {
      try {
        await this._connectFresh();
        return;
      } catch (error) {
        if (error instanceof AuthError) throw error;
        const meta = this.lastHttp;
        const status = meta && meta.status;

        if (isAuthFailure(error, status) && !authRetried) {
          authRetried = true;
          await this.oauth.handleUnauthorized();
          this._dropConnection();
          continue;
        }

        if (isRateLimit(error, status, meta) && attempt < 2) {
          const wait = Math.min(
            meta && meta.retryAfterMs != null ? meta.retryAfterMs : 1000,
            MAX_RETRY_BUDGET_MS - (this.now() - started)
          );
          if (wait >= 0) {
            attempt += 1;
            await this.sleep(Math.max(0, wait));
            continue;
          }
        }

        if (isTransientFailure(error, status) && attempt < 2 && this.now() - started < MAX_RETRY_BUDGET_MS) {
          attempt += 1;
          await this.sleep(300 * 2 ** (attempt - 1));
          continue;
        }
        throw this._wrapTransportError(error, "Could not connect to Swiggy MCP.");
      }
    }
  }

  async _connectFresh() {
    const token = await this.oauth.getAccessToken();
    const meta = { status: null, retryAfterMs: null };
    const transport = new StreamableHTTPClientTransport(new URL(this.config.mcpUrl), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
      fetch: async (input, init) => {
        const response = await this.fetch(input, init);
        meta.status = response.status;
        meta.retryAfterMs = retryAfterMs(response.headers.get("retry-after"));
        return response;
      }
    });
    const client = new Client({ name: "budget-mode-local-bridge", version: "1.0.0" });
    this.lastHttp = meta;
    try {
      await client.connect(transport);
      const listed = await client.listTools();
      const tools = Array.isArray(listed && listed.tools) ? listed.tools : [];
      const names = tools.map((tool) => tool.name);
      const missing = REQUIRED_TOOLS.filter((name) => !names.includes(name));
      if (missing.length > 0) {
        throw new McpToolError(
          `The Swiggy MCP session is missing required tools: ${missing.join(", ")}. Check your access and try again.`,
          { code: "MCP_TOOLS_MISSING", status: 502 }
        );
      }
      this.client = client;
      this.transport = transport;
      this.toolNames = names;
    } catch (error) {
      try {
        await transport.close();
      } catch {
        // Ignore cleanup failures.
      }
      throw error;
    }
  }

  _dropConnection() {
    const transport = this.transport;
    this.client = null;
    this.transport = null;
    this.toolNames = [];
    if (transport) {
      try {
        Promise.resolve(transport.close()).catch(() => {});
      } catch {
        // Ignore cleanup failures.
      }
    }
  }

  _wrapTransportError(error, prefix) {
    if (error instanceof McpToolError || error instanceof AuthError) return error;
    const message = error && error.message ? String(error.message).slice(0, 400) : "Unknown error";
    return new McpToolError(`${prefix} ${message}`, { code: "MCP_CONNECTION_ERROR", status: 502 });
  }

  async callTool(name, args = {}) {
    if (!ALLOWED_TOOLS.has(name)) {
      throw new McpToolError(`Tool "${name}" is not allowed by this bridge.`, {
        code: "MCP_TOOL_NOT_ALLOWED",
        status: 403,
        tool: name
      });
    }
    await this.ensureConnected();
    return this._callWithRetry(name, args);
  }

  async _callWithRetry(name, args) {
    const started = this.now();
    let authRetried = false;
    let attempt = 0;

    while (true) {
      try {
        this.lastHttp = null;
        const result = await this.client.callTool(
          { name, arguments: args },
          undefined,
          { timeout: this.config.toolTimeoutMs }
        );
        return parseToolResult(result, name);
      } catch (error) {
        if (error instanceof McpToolError) throw error;
        const meta = this.lastHttp;
        const status = meta && meta.status;

        if (isAuthFailure(error, status) && !authRetried) {
          authRetried = true;
          await this.oauth.handleUnauthorized();
          this._dropConnection();
          await this.ensureConnected();
          continue;
        }

        if (isRateLimit(error, status, meta) && attempt < 2) {
          const wait = Math.min(
            meta && meta.retryAfterMs != null ? meta.retryAfterMs : 1000,
            MAX_RETRY_BUDGET_MS - (this.now() - started)
          );
          if (wait >= 0) {
            attempt += 1;
            await this.sleep(Math.max(0, wait));
            continue;
          }
        }

        if (isTransientFailure(error, status) && attempt < 2 && this.now() - started < MAX_RETRY_BUDGET_MS) {
          attempt += 1;
          await this.sleep(300 * 2 ** (attempt - 1));
          continue;
        }

        if (isAuthFailure(error, status)) {
          this._dropConnection();
          throw new AuthError("Your Swiggy session was rejected. Connect again.");
        }
        throw this._wrapToolError(error, name);
      }
    }
  }

  _wrapToolError(error, toolName) {
    const message = error && error.message ? String(error.message).slice(0, 400) : "Unknown error";
    return new McpToolError(`Swiggy tool "${toolName}" failed: ${message}`, {
      code: "MCP_TOOL_ERROR",
      status: 502,
      tool: toolName
    });
  }

  async close() {
    this._dropConnection();
  }

  status() {
    const missing = REQUIRED_TOOLS.filter((name) => !this.toolNames.includes(name));
    return {
      connected: Boolean(this.client),
      toolNames: this.toolNames.slice(),
      missingTools: missing
    };
  }
}

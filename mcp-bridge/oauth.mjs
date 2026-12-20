import crypto from "node:crypto";

export class AuthError extends Error {
  constructor(message = "Connect your Swiggy account to continue.", code = "AUTH_REQUIRED") {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.status = 401;
  }
}

export class OAuthError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = "OAuthError";
    this.code = options.code || "OAUTH_ERROR";
    this.status = options.status || 502;
    this.details = options.details;
  }
}

export function createPkce() {
  const verifier = crypto.randomBytes(48).toString("base64url");
  const challenge = crypto
    .createHash("sha256")
    .update(verifier)
    .digest("base64url");
  return { verifier, challenge };
}

function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString("base64url");
}

function jwtExpiryMs(token) {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

async function readResponseJson(response) {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

/**
 * OAuth 2.1 + PKCE with Dynamic Client Registration against Swiggy's hosted
 * authorization server. Tokens live in this process only and are never logged.
 */
export class OAuthManager {
  constructor(config, options = {}) {
    this.config = config;
    this.fetch = options.fetch || globalThis.fetch;
    this.now = options.now || (() => Date.now());
    this.baseUrl = String(options.baseUrl || config.baseUrl).replace(/\/+$/, "");
    this.redirectUri = config.redirectUri;
    this.scope = config.scope;
    this.clientName = config.clientName;
    this.timeoutMs = config.requestTimeoutMs;

    this.clientId = "";
    this.clientSecret = "";
    this.pending = new Map();
    this.metadata = null;
    this.refreshPromise = null;
    this.tokens = {
      accessToken: "",
      refreshToken: "",
      expiresAt: null
    };

    if (config.accessToken) {
      this.setTokens({
        access_token: config.accessToken,
        refresh_token: config.refreshToken || "",
        expires_in: undefined
      });
    }
  }

  isAuthenticated() {
    return Boolean(this.tokens.accessToken);
  }

  status() {
    return {
      authenticated: this.isAuthenticated(),
      expiresAt: this.tokens.expiresAt,
      hasRefreshToken: Boolean(this.tokens.refreshToken),
      clientRegistered: Boolean(this.clientId)
    };
  }

  setTokens(body) {
    const accessToken = body && typeof body.access_token === "string" ? body.access_token : "";
    if (!accessToken) throw new OAuthError("Token response did not include an access token.");
    const refreshToken =
      typeof body.refresh_token === "string" && body.refresh_token
        ? body.refresh_token
        : this.tokens.refreshToken;
    const expiresIn = Number(body.expires_in);
    const expiresAt = Number.isFinite(expiresIn) && expiresIn > 0
      ? this.now() + expiresIn * 1000
      : jwtExpiryMs(accessToken);
    this.tokens = { accessToken, refreshToken, expiresAt };
  }

  async _fetchJson(url, init = {}, timeoutMs = this.timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await this.fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async discover() {
    if (this.metadata) return this.metadata;
    const defaults = {
      authorizationEndpoint: `${this.baseUrl}/auth/authorize`,
      tokenEndpoint: `${this.baseUrl}/auth/token`,
      registrationEndpoint: `${this.baseUrl}/auth/register`
    };
    try {
      const response = await this._fetchJson(
        `${this.baseUrl}/.well-known/oauth-authorization-server`,
        { headers: { Accept: "application/json" } }
      );
      if (response.ok) {
        const body = await readResponseJson(response);
        this.metadata = {
          authorizationEndpoint: body.authorization_endpoint || defaults.authorizationEndpoint,
          tokenEndpoint: body.token_endpoint || defaults.tokenEndpoint,
          registrationEndpoint: body.registration_endpoint || defaults.registrationEndpoint
        };
        return this.metadata;
      }
    } catch {
      // Fall through to the documented Swiggy paths.
    }
    this.metadata = defaults;
    return this.metadata;
  }

  async ensureClientId() {
    if (this.clientId) return this.clientId;
    const metadata = await discoverFor(this);
    const body = {
      client_name: this.clientName,
      redirect_uris: [this.redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: this.scope
    };
    let response;
    try {
      response = await this._fetchJson(metadata.registrationEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body)
      });
    } catch (err) {
      throw new OAuthError(`Could not reach Swiggy's client registration endpoint: ${err.message}`);
    }
    const data = await readResponseJson(response);
    if (!response.ok || !data.client_id) {
      const reason = data.error_description || data.error || `HTTP ${response.status}`;
      throw new OAuthError(`Dynamic client registration failed: ${reason}`, {
        code: "CLIENT_REGISTRATION_FAILED",
        status: 502
      });
    }
    this.clientId = String(data.client_id);
    this.clientSecret = typeof data.client_secret === "string" ? data.client_secret : "";
    return this.clientId;
  }

  async startAuth() {
    const clientId = await this.ensureClientId();
    const metadata = await discoverFor(this);
    const { verifier, challenge } = createPkce();
    const state = randomToken();
    this.pending.set(state, {
      verifier,
      createdAt: this.now(),
      redirectUri: this.redirectUri
    });
    // Keep the pending map bounded if a browser tab is abandoned repeatedly.
    if (this.pending.size > 20) {
      const oldest = this.pending.keys().next().value;
      this.pending.delete(oldest);
    }

    const authorizeUrl = new URL(metadata.authorizationEndpoint);
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("client_id", clientId);
    authorizeUrl.searchParams.set("redirect_uri", this.redirectUri);
    authorizeUrl.searchParams.set("code_challenge", challenge);
    authorizeUrl.searchParams.set("code_challenge_method", "S256");
    authorizeUrl.searchParams.set("state", state);
    authorizeUrl.searchParams.set("scope", this.scope);
    return authorizeUrl.toString();
  }

  async handleCallback(callbackUrl) {
    const url = callbackUrl instanceof URL ? callbackUrl : new URL(callbackUrl, "http://localhost");
    const error = url.searchParams.get("error");
    if (error) {
      const description = url.searchParams.get("error_description") || error;
      throw new OAuthError(`Swiggy sign-in failed: ${description}`, {
        code: "OAUTH_DENIED",
        status: 400
      });
    }
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    if (!code || !state) {
      throw new OAuthError("Sign-in callback is missing the authorization code or state.", {
        code: "INVALID_CALLBACK",
        status: 400
      });
    }
    const pending = this.pending.get(state);
    this.pending.delete(state);
    if (!pending) {
      throw new OAuthError("Sign-in state is invalid or has already been used. Start sign-in again.", {
        code: "INVALID_STATE",
        status: 400
      });
    }
    if (this.now() - pending.createdAt > 10 * 60_000) {
      throw new OAuthError("Sign-in took too long. Start sign-in again.", {
        code: "STATE_EXPIRED",
        status: 400
      });
    }
    await this.ensureClientId();
    const payload = {
      grant_type: "authorization_code",
      code,
      code_verifier: pending.verifier,
      redirect_uri: pending.redirectUri,
      client_id: this.clientId
    };
    if (this.clientSecret) payload.client_secret = this.clientSecret;
    await this._tokenRequest(payload);
    this.pending.clear();
  }

  async _tokenRequest(payload) {
    const metadata = await discoverFor(this);
    let response;
    try {
      response = await this._fetchJson(metadata.tokenEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload)
      });
    } catch (err) {
      throw new OAuthError(`Could not reach Swiggy's token endpoint: ${err.message}`, {
        code: "TOKEN_ENDPOINT_UNREACHABLE",
        status: 502
      });
    }
    const data = await readResponseJson(response);
    if (!response.ok) {
      const reason = data.error_description || data.error || `HTTP ${response.status}`;
      throw new OAuthError(`Could not finish Swiggy sign-in: ${reason}`, {
        code: "TOKEN_EXCHANGE_FAILED",
        status: response.status === 400 ? 400 : 502
      });
    }
    this.setTokens(data);
  }

  async refresh() {
    if (this.refreshPromise) return this.refreshPromise;
    if (!this.tokens.refreshToken) {
      throw new AuthError("Your Swiggy session has expired. Connect again.");
    }
    const refreshToken = this.tokens.refreshToken;
    this.refreshPromise = (async () => {
      await this.ensureClientId();
      const payload = {
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: this.clientId
      };
      if (this.clientSecret) payload.client_secret = this.clientSecret;
      try {
        await this._tokenRequest(payload);
      } catch (err) {
        this.tokens = { accessToken: "", refreshToken: "", expiresAt: null };
        throw new AuthError("Your Swiggy session could not be refreshed. Connect again.");
      }
    })();
    try {
      await this.refreshPromise;
    } finally {
      this.refreshPromise = null;
    }
  }

  async getAccessToken() {
    if (!this.tokens.accessToken) throw new AuthError();
    if (this.tokens.expiresAt && this.tokens.expiresAt - this.now() <= 60_000) {
      if (this.tokens.refreshToken) {
        await this.refresh();
      } else {
        this.tokens = { accessToken: "", refreshToken: "", expiresAt: null };
        throw new AuthError("Your Swiggy session has expired. Connect again.");
      }
    }
    return this.tokens.accessToken;
  }

  async handleUnauthorized() {
    if (!this.tokens.refreshToken) {
      this.tokens = { accessToken: "", refreshToken: "", expiresAt: null };
      throw new AuthError("Your Swiggy session was rejected. Connect again.");
    }
    await this.refresh();
  }

  logoutLocal() {
    this.tokens = { accessToken: "", refreshToken: "", expiresAt: null };
    this.pending.clear();
  }
}

async function discoverFor(manager) {
  return manager.discover();
}

import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import { OAuthManager, OAuthError, AuthError } from "../oauth.mjs";

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function startMockOAuth() {
  const calls = [];
  const state = {
    tokenRequests: [],
    registerRequests: [],
    issue: { count: 0 },
    failRefresh: false
  };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/.well-known/oauth-authorization-server") {
      const base = `http://127.0.0.1:${server.address().port}`;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          authorization_endpoint: `${base}/auth/authorize`,
          token_endpoint: `${base}/auth/token`,
          registration_endpoint: `${base}/auth/register`
        })
      );
      return;
    }
    if (url.pathname === "/auth/register" && req.method === "POST") {
      const body = JSON.parse(await readBody(req));
      state.registerRequests.push(body);
      res.writeHead(201, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ client_id: "test-client-123", client_name: body.client_name }));
      return;
    }
    if (url.pathname === "/auth/token" && req.method === "POST") {
      const body = JSON.parse(await readBody(req));
      state.tokenRequests.push(body);
      calls.push(`token:${body.grant_type}`);
      if (body.grant_type === "authorization_code") {
        if (body.code !== "auth-code-ok" || body.client_id !== "test-client-123") {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "invalid_grant", error_description: "bad code" }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            access_token: "access-1",
            refresh_token: "refresh-1",
            token_type: "Bearer",
            expires_in: 432000
          })
        );
        return;
      }
      if (body.grant_type === "refresh_token") {
        state.issue.count += 1;
        if (state.failRefresh || body.refresh_token !== "refresh-1") {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "invalid_grant", error_description: "refresh expired" }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            access_token: `access-refreshed-${state.issue.count}`,
            refresh_token: "refresh-1",
            token_type: "Bearer",
            expires_in: 432000
          })
        );
        return;
      }
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "unsupported_grant_type" }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  return {
    baseUrl,
    calls,
    state,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

function configFor(baseUrl) {
  return {
    baseUrl,
    redirectUri: "http://localhost:8787/auth/callback",
    scope: "mcp:tools",
    clientName: "Budget Mode test bridge",
    requestTimeoutMs: 5000,
    accessToken: "",
    refreshToken: ""
  };
}

test("OAuth startAuth uses discovery, dynamic registration and PKCE", async () => {
  const mock = await startMockOAuth();
  try {
    const oauth = new OAuthManager(configFor(mock.baseUrl));
    const authorizeUrl = new URL(await oauth.startAuth());
    assert.equal(authorizeUrl.origin + authorizeUrl.pathname, `${mock.baseUrl}/auth/authorize`);
    assert.equal(authorizeUrl.searchParams.get("response_type"), "code");
    assert.equal(authorizeUrl.searchParams.get("client_id"), "test-client-123");
    assert.equal(authorizeUrl.searchParams.get("redirect_uri"), "http://localhost:8787/auth/callback");
    assert.equal(authorizeUrl.searchParams.get("code_challenge_method"), "S256");
    assert.equal(authorizeUrl.searchParams.get("scope"), "mcp:tools");
    assert.ok(authorizeUrl.searchParams.get("state").length >= 20);
    assert.ok(authorizeUrl.searchParams.get("code_challenge").length >= 40);

    const registration = mock.state.registerRequests[0];
    assert.deepEqual(registration.redirect_uris, ["http://localhost:8787/auth/callback"]);
    assert.deepEqual(registration.grant_types, ["authorization_code", "refresh_token"]);
    assert.equal(registration.token_endpoint_auth_method, "none");
    assert.equal(oauth.isAuthenticated(), false);
  } finally {
    await mock.close();
  }
});

test("OAuth callback exchanges the code with the PKCE verifier and stores tokens", async () => {
  const mock = await startMockOAuth();
  try {
    const oauth = new OAuthManager(configFor(mock.baseUrl));
    const authorizeUrl = new URL(await oauth.startAuth());
    const expectedChallenge = authorizeUrl.searchParams.get("code_challenge");
    const state = authorizeUrl.searchParams.get("state");

    await oauth.handleCallback(`/auth/callback?code=auth-code-ok&state=${encodeURIComponent(state)}`);
    assert.equal(oauth.isAuthenticated(), true);
    assert.equal((await oauth.getAccessToken()), "access-1");
    const request = mock.state.tokenRequests[0];
    assert.equal(request.grant_type, "authorization_code");
    assert.equal(request.client_id, "test-client-123");
    assert.equal(request.redirect_uri, "http://localhost:8787/auth/callback");
    assert.ok(request.code_verifier);
    const derived = crypto
      .createHash("sha256")
      .update(request.code_verifier)
      .digest("base64url");
    assert.equal(derived, expectedChallenge);
    assert.equal(request.code, "auth-code-ok");
  } finally {
    await mock.close();
  }
});

test("OAuth callback rejects missing, reused or expired state before exchanging a code", async () => {
  const mock = await startMockOAuth();
  try {
    const oauth = new OAuthManager(configFor(mock.baseUrl));
    await assert.rejects(
      () => oauth.handleCallback("/auth/callback?code=auth-code-ok&state=unknown"),
      (error) => error instanceof OAuthError && error.code === "INVALID_STATE"
    );
    assert.equal(mock.state.tokenRequests.length, 0);

    const authorizeUrl = new URL(await oauth.startAuth());
    const state = authorizeUrl.searchParams.get("state");
    const callback = `/auth/callback?code=auth-code-ok&state=${encodeURIComponent(state)}`;
    await oauth.handleCallback(callback);
    await assert.rejects(
      () => oauth.handleCallback(callback),
      (error) => error instanceof OAuthError && error.code === "INVALID_STATE"
    );
    assert.equal(mock.state.tokenRequests.length, 1);
  } finally {
    await mock.close();
  }
});

test("OAuth refreshes near expiry and rotates tokens; failed refresh requires re-auth", async () => {
  const mock = await startMockOAuth();
  try {
    let clock = 1_000_000;
    const oauth = new OAuthManager(configFor(mock.baseUrl), { now: () => clock });
    const authorizeUrl = new URL(await oauth.startAuth());
    await oauth.handleCallback(
      `/auth/callback?code=auth-code-ok&state=${encodeURIComponent(authorizeUrl.searchParams.get("state"))}`
    );
    assert.equal(await oauth.getAccessToken(), "access-1");
    clock += 431_950_000; // 50 seconds before the 5-day expiry.
    assert.equal(await oauth.getAccessToken(), "access-refreshed-1");
    const refreshCall = mock.state.tokenRequests[1];
    assert.equal(refreshCall.grant_type, "refresh_token");
    assert.equal(refreshCall.refresh_token, "refresh-1");
    assert.equal(oauth.isAuthenticated(), true);

    await oauth.handleUnauthorized();
    assert.equal(await oauth.getAccessToken(), "access-refreshed-2");
    mock.state.failRefresh = true;
    await assert.rejects(
      () => oauth.handleUnauthorized(),
      (error) => error instanceof AuthError
    );
    assert.equal(oauth.isAuthenticated(), false);
  } finally {
    await mock.close();
  }
});

test("OAuth denied callback surfaces a readable error and no token is stored", async () => {
  const mock = await startMockOAuth();
  try {
    const oauth = new OAuthManager(configFor(mock.baseUrl));
    await assert.rejects(
      () => oauth.handleCallback("/auth/callback?error=access_denied&error_description=Not%20allowed"),
      (error) =>
        error instanceof OAuthError &&
        error.code === "OAUTH_DENIED" &&
        /Not allowed/.test(error.message)
    );
    assert.equal(oauth.isAuthenticated(), false);
    assert.equal(mock.state.tokenRequests.length, 0);
  } finally {
    await mock.close();
  }
});

test("environment tokens work without OAuth and missing tokens raise AuthError", async () => {
  const config = configFor("http://127.0.0.1:9");
  config.accessToken = "env-token";
  const oauth = new OAuthManager(config);
  assert.equal(oauth.isAuthenticated(), true);
  assert.equal(await oauth.getAccessToken(), "env-token");

  const empty = new OAuthManager({ ...config, accessToken: "" });
  await assert.rejects(() => empty.getAccessToken(), (error) => error instanceof AuthError);
});

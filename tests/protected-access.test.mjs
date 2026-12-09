import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  ACCESS_COOKIE_NAME,
  createSessionCookieValue,
  verifySessionCookie,
  verifyWordPressAccessToken
} from "../lib/protected-access.ts";

const secret = "local-test-secret-do-not-use-in-production";
const keyId = "test-key";
const issuer = "https://pellinidigital.it";
const toolId = "viral-reel-analyzer";
const productId = 149;

function configure() {
  process.env.PELLINIDIGITAL_TOOL_ACCESS_SECRET = secret;
  process.env.PELLINIDIGITAL_TOOL_ACCESS_KEY_ID = keyId;
  process.env.PELLINIDIGITAL_TOKEN_ISSUER = issuer;
  process.env.PELLINIDIGITAL_TOOL_ID = toolId;
}

function token(payload, header = { typ: "JWT", alg: "HS256", kid: keyId }) {
  const base = [header, payload].map((part) => Buffer.from(JSON.stringify(part)).toString("base64url")).join(".");
  return `${base}.${createHmac("sha256", secret).update(base).digest("base64url")}`;
}

function claims(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  return { iss: issuer, aud: toolId, tool_id: toolId, sub: "wp_user_pseudonymous", edd_product_id: productId, iat: now, exp: now + 90, jti: "test-jti", ...overrides };
}

// WordPress simulato: ticket monouso, grant revocabile, outage controllabile.
function mockWordPress() {
  const state = { used: new Set(), grants: new Map(), down: false };
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    if (state.down) return new Response("{}", { status: 503 });
    if (body.action === "redeem") {
      if (state.used.has(body.token)) return new Response("{}", { status: 403 });
      state.used.add(body.token);
      const grant = String(state.grants.size).padStart(64, "a");
      state.grants.set(grant, true);
      return Response.json({ grant });
    }
    if (body.action === "check") return state.grants.get(body.grant) ? Response.json({ valid: true }) : new Response("{}", { status: 403 });
    return new Response("{}", { status: 400 });
  };
  state.restore = () => { globalThis.fetch = original; };
  return state;
}

test("cookie name and EDD product binding", async () => {
  configure();
  assert.equal(ACCESS_COOKIE_NAME, "pd_reel_tool_session");
  assert.equal((await verifyWordPressAccessToken(token(claims()))).ok, true);
  assert.equal((await verifyWordPressAccessToken(token(claims({ edd_product_id: productId + 1 })))).ok, false);
  assert.equal((await verifyWordPressAccessToken(token(claims({ tool_id: "other-tool", aud: "other-tool" })))).ok, false);
  assert.equal((await verifyWordPressAccessToken(token(claims({ exp: Math.floor(Date.now() / 1000) - 5 })))).ok, false);
});

test("fails closed without complete configuration", async () => {
  configure();
  delete process.env.PELLINIDIGITAL_TOOL_ACCESS_SECRET;
  assert.equal((await verifyWordPressAccessToken(token(claims()))).ok, false);
  configure();
});

test("session carries a server-side grant, rejects tampering and cannot be replayed", async () => {
  configure();
  const wp = mockWordPress();
  try {
    const raw = token(claims());
    const verified = await verifyWordPressAccessToken(raw);
    assert.equal(verified.ok, true);
    if (!verified.ok) return;
    const session = await createSessionCookieValue(verified.value, raw);
    assert.equal(session.state, "ok");
    assert.equal((await verifySessionCookie(session.value)).ok, true);
    assert.equal((await verifySessionCookie(session.value + "tamper")).ok, false);
    assert.equal((await createSessionCookieValue(verified.value, raw)).state, "denied");
  } finally { wp.restore(); }
});

test("a revoked grant (refund) closes the session on the next request", async () => {
  configure();
  const wp = mockWordPress();
  try {
    const raw = token(claims());
    const verified = await verifyWordPressAccessToken(raw);
    if (!verified.ok) return assert.fail("token should verify");
    const session = await createSessionCookieValue(verified.value, raw);
    assert.equal((await verifySessionCookie(session.value)).ok, true);
    wp.grants.clear();
    const after = await verifySessionCookie(session.value);
    assert.equal(after.ok, false);
    assert.equal(after.reason, "grant_revoked");
  } finally { wp.restore(); }
});

test("commerce outage fails closed and is distinguishable from a denial", async () => {
  configure();
  const wp = mockWordPress();
  try {
    const raw = token(claims());
    const verified = await verifyWordPressAccessToken(raw);
    if (!verified.ok) return assert.fail("token should verify");
    const session = await createSessionCookieValue(verified.value, raw);
    wp.down = true;
    const during = await verifySessionCookie(session.value);
    assert.equal(during.ok, false);
    assert.equal(during.reason, "grant_unavailable");
    const second = token(claims({ jti: "other" }));
    const v2 = await verifyWordPressAccessToken(second);
    if (v2.ok) assert.equal((await createSessionCookieValue(v2.value, second)).state, "unavailable");
  } finally { wp.restore(); }
});

test("legacy stateless cookies without a grant are rejected", async () => {
  configure();
  const now = Math.floor(Date.now() / 1000);
  const result = await verifySessionCookie(token({ sub: "x", tool_id: toolId, iat: now, exp: now + 3600 }));
  assert.equal(result.ok, false);
  assert.equal(result.reason, "legacy_session");
});

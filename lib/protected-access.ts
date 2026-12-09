export const ACCESS_COOKIE_NAME = "pd_reel_tool_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 6;

const EXPECTED_PRODUCT_ID = 149;
const CLOCK_SKEW_SECONDS = 60;
const MAX_TOKEN_AGE_SECONDS = 10 * 60;

type JwtHeader = {
  alg?: unknown;
  kid?: unknown;
  typ?: unknown;
};

type TokenPayload = {
  iss?: unknown;
  aud?: unknown;
  tool_id?: unknown;
  sub?: unknown;
  edd_product_id?: unknown;
  iat?: unknown;
  exp?: unknown;
  jti?: unknown;
};

type SessionPayload = {
  grant?: unknown;
  sub?: unknown;
  tool_id?: unknown;
  iat?: unknown;
  exp?: unknown;
};

export type VerifiedAccessToken = {
  sub: string;
  toolId: string;
  issuedAt: number;
  expiresAt: number;
};

export type AccessCheck =
  | { ok: true; value: VerifiedAccessToken }
  | { ok: false; reason: string };

function getRequiredEnv(name: string) {
  const value = process.env[name];

  return typeof value === "string" && value.trim().length > 0 ? value.trim() : "";
}

function getAccessConfig() {
  const secret = getRequiredEnv("PELLINIDIGITAL_TOOL_ACCESS_SECRET");
  const keyId = getRequiredEnv("PELLINIDIGITAL_TOOL_ACCESS_KEY_ID");
  const issuer = getRequiredEnv("PELLINIDIGITAL_TOKEN_ISSUER");
  const toolId = getRequiredEnv("PELLINIDIGITAL_TOOL_ID");

  if (!secret || !keyId || !issuer || !toolId) {
    return null;
  }

  return { secret, keyId, issuer, toolId };
}

function base64urlEncode(bytes: Uint8Array) {
  let binary = "";

  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/u, "");
}

function base64urlEncodeText(value: string) {
  return base64urlEncode(new TextEncoder().encode(value));
}

function base64urlDecode(value: string) {
  if (!/^[A-Za-z0-9_-]+$/u.test(value)) {
    return null;
  }

  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");

  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);

    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }

    return bytes;
  } catch {
    return null;
  }
}

function decodeJsonPart<T>(value: string) {
  const bytes = base64urlDecode(value);

  if (!bytes) {
    return null;
  }

  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function signInput(signingInput: string, secret: string) {
  const key = await importHmacKey(secret);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(signingInput));

  return new Uint8Array(signature);
}

async function verifySignature(signingInput: string, signature: Uint8Array, secret: string) {
  const key = await importHmacKey(secret);

  return crypto.subtle.verify("HMAC", key, signature, new TextEncoder().encode(signingInput));
}

function readJwtParts(token: string) {
  const parts = token.split(".");

  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    return null;
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = decodeJsonPart<JwtHeader>(encodedHeader);
  const signature = base64urlDecode(encodedSignature);

  if (!header || !signature) {
    return null;
  }

  return {
    encodedHeader,
    encodedPayload,
    encodedSignature,
    header,
    signature,
    signingInput: `${encodedHeader}.${encodedPayload}`
  };
}

function isValidTimestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isPlausibleIssuedAt(iat: number, now: number) {
  return iat <= now + CLOCK_SKEW_SECONDS && iat >= now - MAX_TOKEN_AGE_SECONDS;
}

function validateHeader(header: JwtHeader, expectedKeyId: string) {
  return header.alg === "HS256" && header.kid === expectedKeyId;
}

export async function verifyWordPressAccessToken(token: string): Promise<AccessCheck> {
  const config = getAccessConfig();

  if (!config) {
    return { ok: false, reason: "missing_env" };
  }

  const parts = readJwtParts(token);

  if (!parts || !validateHeader(parts.header, config.keyId)) {
    return { ok: false, reason: "invalid_header" };
  }

  const validSignature = await verifySignature(parts.signingInput, parts.signature, config.secret);

  if (!validSignature) {
    return { ok: false, reason: "invalid_signature" };
  }

  const payload = decodeJsonPart<TokenPayload>(parts.encodedPayload);

  if (!payload) {
    return { ok: false, reason: "invalid_payload" };
  }

  const now = Math.floor(Date.now() / 1000);

  if (
    payload.iss !== config.issuer ||
    payload.aud !== config.toolId ||
    payload.tool_id !== config.toolId ||
    payload.edd_product_id !== EXPECTED_PRODUCT_ID ||
    typeof payload.sub !== "string" ||
    payload.sub.length === 0 ||
    !isValidTimestamp(payload.iat) ||
    !isValidTimestamp(payload.exp)
  ) {
    return { ok: false, reason: "invalid_claims" };
  }

  if (payload.exp <= now || !isPlausibleIssuedAt(payload.iat, now) || payload.exp <= payload.iat) {
    return { ok: false, reason: "expired_or_implausible" };
  }

  return {
    ok: true,
    value: {
      sub: payload.sub,
      toolId: config.toolId,
      issuedAt: payload.iat,
      expiresAt: payload.exp
    }
  };
}

const commerceGrantPattern = /^[a-f0-9]{64}$/;

function commerceOrigin() {
  const origin = new URL(process.env.PELLINIDIGITAL_COMMERCE_ORIGIN || "https://www.pellinidigital.it");
  const localHttp = origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname);
  return (origin.protocol !== "https:" && !localHttp) || origin.username || origin.password ? null : origin;
}

export function commerceEntryUrl() {
  const toolId = getAccessConfig()?.toolId;
  if (!toolId || !/^[a-z0-9_-]{1,64}$/.test(toolId)) return null;
  try {
    const origin = commerceOrigin();
    return origin ? new URL(`/tool-access/${toolId}/`, origin) : null;
  } catch {
    return null;
  }
}

export function toolAccessUnavailable() {
  return Response.json({ error: "Verifica dell’acquisto temporaneamente indisponibile. Riprova tra poco." }, {
    status: 503,
    headers: { "Retry-After": "15", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }
  });
}

async function requestCommerceGrant(payload: Record<string, string | number>) {
  try {
    const origin = commerceOrigin();
    if (!origin) return { state: "unavailable" } as const;
    const endpoint = new URL("/wp-json/pellinidigital/v1/tool-grant", origin);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(3000)
    });
    if (response.status === 403) return { state: "denied" } as const;
    if (!response.ok) return { state: "unavailable" } as const;
    return { state: "ok", data: await response.json() as { grant?: unknown; valid?: unknown } } as const;
  } catch {
    return { state: "unavailable" } as const;
  }
}

export async function createSessionCookieValue(access: VerifiedAccessToken, token: string) {
  const config = getAccessConfig();

  if (!config || access.toolId !== config.toolId) {
    return { state: "denied" } as const;
  }

  const exchange = await requestCommerceGrant({ action: "redeem", token, expiresAt: access.expiresAt, tool: access.toolId });
  if (exchange.state !== "ok") return exchange;
  const grant = exchange.data?.grant;
  if (typeof grant !== "string" || !commerceGrantPattern.test(grant)) {
    return { state: "unavailable" } as const;
  }

  const now = Math.floor(Date.now() / 1000);
  const header = {
    typ: "JWT",
    alg: "HS256",
    kid: config.keyId
  };
  const payload = {
    grant,
    sub: access.sub,
    tool_id: config.toolId,
    iat: now,
    exp: now + SESSION_TTL_SECONDS
  };

  const encodedHeader = base64urlEncodeText(JSON.stringify(header));
  const encodedPayload = base64urlEncodeText(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = await signInput(signingInput, config.secret);

  return { state: "ok", value: `${signingInput}.${base64urlEncode(signature)}` } as const;
}

export async function verifySessionCookie(cookieValue: string): Promise<AccessCheck> {
  const config = getAccessConfig();

  if (!config) {
    return { ok: false, reason: "missing_env" };
  }

  const parts = readJwtParts(cookieValue);

  if (!parts || !validateHeader(parts.header, config.keyId)) {
    return { ok: false, reason: "invalid_header" };
  }

  const validSignature = await verifySignature(parts.signingInput, parts.signature, config.secret);

  if (!validSignature) {
    return { ok: false, reason: "invalid_signature" };
  }

  const payload = decodeJsonPart<SessionPayload>(parts.encodedPayload);
  const now = Math.floor(Date.now() / 1000);

  if (
    !payload ||
    payload.tool_id !== config.toolId ||
    typeof payload.sub !== "string" ||
    payload.sub.length === 0 ||
    !isValidTimestamp(payload.iat) ||
    !isValidTimestamp(payload.exp)
  ) {
    return { ok: false, reason: "invalid_claims" };
  }

  if (payload.exp <= now || payload.iat > now + CLOCK_SKEW_SECONDS || payload.exp <= payload.iat) {
    return { ok: false, reason: "expired_or_implausible" };
  }

  // Legacy cookies may initiate a fresh WordPress handoff, never a tool session.
  if (payload.grant === undefined) {
    return { ok: false, reason: "legacy_session" };
  }
  if (typeof payload.grant !== "string" || !commerceGrantPattern.test(payload.grant)) {
    return { ok: false, reason: "invalid_claims" };
  }

  const currentGrant = await requestCommerceGrant({ action: "check", grant: payload.grant, tool: config.toolId });
  if (currentGrant.state === "unavailable" || (currentGrant.state === "ok" && currentGrant.data?.valid !== true)) {
    return { ok: false, reason: "grant_unavailable" };
  }
  if (currentGrant.state === "denied") {
    return { ok: false, reason: "grant_revoked" };
  }

  return {
    ok: true,
    value: {
      sub: payload.sub,
      toolId: config.toolId,
      issuedAt: payload.iat,
      expiresAt: payload.exp
    }
  };
}

// ---- Kit AI ibrido: sessione e budget (lato server) ----

export type AllowanceResult =
  | { state: "ok" }
  | { state: "limited"; retryAfter: number }
  | { state: "denied" }
  | { state: "unavailable" };

async function grantFromCookie(cookieValue: string) {
  const config = getAccessConfig();
  if (!config) return { state: "unavailable" } as const;

  const parts = readJwtParts(cookieValue);
  if (!parts || !validateHeader(parts.header, config.keyId)) return { state: "denied" } as const;
  if (!(await verifySignature(parts.signingInput, parts.signature, config.secret))) return { state: "denied" } as const;

  const payload = decodeJsonPart<SessionPayload>(parts.encodedPayload);
  const now = Math.floor(Date.now() / 1000);
  if (!payload || payload.tool_id !== config.toolId || typeof payload.exp !== "number" || payload.exp <= now) return { state: "denied" } as const;
  if (typeof payload.grant !== "string" || !commerceGrantPattern.test(payload.grant)) return { state: "denied" } as const;
  return { state: "ok", grant: payload.grant, toolId: config.toolId } as const;
}

async function requestWordPressGrant(payload: Record<string, string | number | boolean>) {
  try {
    const origin = commerceOrigin();
    if (!origin) return { state: "unavailable" } as const;
    const response = await fetch(new URL("/wp-json/pellinidigital/v1/tool-grant", origin), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(3000)
    });
    if (response.status === 403) return { state: "denied" } as const;
    if (response.status === 429) {
      const body = (await response.json().catch(() => ({}))) as { reason?: unknown };
      const reason = typeof body.reason === "string" && /^[a-z_]{1,32}$/u.test(body.reason) ? body.reason : "limited";
      const retryAfter = Number(response.headers.get("retry-after"));
      return { state: "rejected", reason, retryAfter: Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(Math.floor(retryAfter), 3600) : 60 } as const;
    }
    if (!response.ok) return { state: "unavailable" } as const;
    return { state: "ok" } as const;
  } catch {
    return { state: "unavailable" } as const;
  }
}

/** Limite persistente per cliente, tenuto da WordPress (nessun servizio a pagamento). Fail-closed. */
export async function consumeAllowance(cookieValue: string, bucket: string, limit: number, windowSeconds: number): Promise<AllowanceResult> {
  const session = await grantFromCookie(cookieValue);
  if (session.state !== "ok") return session;
  const result = await requestWordPressGrant({ action: "limit", grant: session.grant, tool: session.toolId, bucket, limit, windowSeconds });
  if (result.state === "ok") return { state: "ok" };
  if (result.state === "rejected") return { state: "limited", retryAfter: result.retryAfter };
  return result;
}

async function wordPressJson(payload: Record<string, string | number | boolean>) {
  try {
    const origin = commerceOrigin();
    if (!origin) return null;
    const response = await fetch(new URL("/wp-json/pellinidigital/v1/tool-grant", origin), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(3000)
    });
    return response.ok ? ((await response.json()) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Saldo crediti del cliente e costo di una generazione (tenuti da WordPress). null = non disponibile. */
export async function aiWalletForCookie(cookieValue: string, kind: string) {
  const session = await grantFromCookie(cookieValue);
  if (session.state !== "ok") return null;
  const data = await wordPressJson({ action: "ai_wallet", grant: session.grant, tool: session.toolId, kind });
  if (!data || !Number.isInteger(data.balance) || !Number.isInteger(data.cost)) return null;
  return { balance: Number(data.balance), cost: Number(data.cost), buyUrl: typeof data.buyUrl === "string" ? data.buyUrl : "" };
}

/**
 * Budget AI e crediti, tenuti da WordPress. Ogni generazione ha un identificativo (rid) che rende idempotenti prenotazione e consuntivo:
 * un nuovo tentativo non addebita due volte. Fail-closed: se WordPress non risponde la chiamata a pagamento non parte (il motore locale resta disponibile).
 */
export async function aiBudgetForCookie(cookieValue: string, kind: string) {
  const session = await grantFromCookie(cookieValue);
  if (session.state !== "ok") return session;
  const base = { grant: session.grant, tool: session.toolId };
  const rid = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  return {
    state: "ok",
    budget: {
      async reserve(estMicro: number) {
        const r = await requestWordPressGrant({ action: "ai_reserve", ...base, kind, rid, estMicro });
        if (r.state === "ok") return { ok: true } as const;
        return { ok: false, reason: r.state === "rejected" ? r.reason : r.state === "denied" ? "denied" : "wordpress_unavailable" } as const;
      },
      async settle(actualMicro: number, outcome: "ai" | "fallback_charged" | "failed") {
        // Il consuntivo si riprova una volta: WordPress lo tratta in modo idempotente e, in ogni caso, riconcilia le prenotazioni rimaste aperte.
        const payload = { action: "ai_settle", ...base, rid, actualMicro, outcome } as const;
        const first = await requestWordPressGrant(payload);
        if (first.state === "unavailable") await requestWordPressGrant(payload);
      }
    }
  } as const;
}

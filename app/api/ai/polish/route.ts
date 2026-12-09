import { NextResponse } from "next/server";
import { ACCESS_COOKIE_NAME, aiBudgetForCookie, aiWalletForCookie, consumeAllowance } from "@/lib/protected-access";
import { loadAiConfig } from "@/lib/ai/config";
import { createOpenAiProvider } from "@/lib/ai/providers";
import { parsePolishBody, POLISH_LIMITS, runPolish } from "@/lib/ai/polish";
import { AI_SPEC } from "@/lib/ai/spec";

export const runtime = "nodejs";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };

const cookieOf = (request: Request) => request.headers.get("cookie")?.split(/;\s*/u).find((part) => part.startsWith(`${ACCESS_COOKIE_NAME}=`))?.slice(ACCESS_COOKIE_NAME.length + 1) ?? "";

export async function GET(request: Request) {
  // Dice se la rielaborazione AI e attiva e quanti crediti ha il cliente. L'accesso e verificato dal middleware.
  const config = loadAiConfig();
  if (!config.enabled) return NextResponse.json({ enabled: false, credits: null }, { headers: NO_STORE });
  const credits = await aiWalletForCookie(cookieOf(request), AI_SPEC.kind);
  return NextResponse.json({ enabled: true, credits }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const config = loadAiConfig();
  if (!config.enabled) return NextResponse.json({ source: "local", reason: "ai_disabled" }, { headers: NO_STORE });

  const cookie = cookieOf(request);
  const allowance = await consumeAllowance(cookie, "ai", 4, 60);
  if (allowance.state === "limited") return NextResponse.json({ error: "Troppe richieste. Riprova tra poco." }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(allowance.retryAfter) } });
  if (allowance.state === "denied") return NextResponse.json({ error: "Accesso non valido." }, { status: 401, headers: NO_STORE });
  if (allowance.state === "unavailable") return NextResponse.json({ error: "Servizio temporaneamente non disponibile." }, { status: 503, headers: { ...NO_STORE, "Retry-After": "15" } });

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > POLISH_LIMITS.maxBodyBytes) return NextResponse.json({ error: "Richiesta troppo grande." }, { status: 413, headers: NO_STORE });
  const raw = await request.text();
  if (raw.length > POLISH_LIMITS.maxBodyBytes) return NextResponse.json({ error: "Richiesta troppo grande." }, { status: 413, headers: NO_STORE });

  let body = null;
  try {
    body = parsePolishBody(JSON.parse(raw), AI_SPEC);
  } catch {
    body = null;
  }
  if (!body) return NextResponse.json({ error: "Dati non validi." }, { status: 400, headers: NO_STORE });

  const session = await aiBudgetForCookie(cookie, AI_SPEC.kind);
  const provider = config.apiKey ? createOpenAiProvider(config.apiKey) : null;
  const result = await runPolish({ spec: AI_SPEC, body, config, provider, budget: session.state === "ok" ? session.budget : null });

  return NextResponse.json({ source: result.source, reason: result.reason, fields: result.source === "ai" ? result.result : undefined }, { headers: NO_STORE });
}

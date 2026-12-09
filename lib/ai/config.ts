import type { AiConfig } from "./types.ts";

type Env = Record<string, string | undefined>;

function intIn(value: string | undefined, fallback: number, min: number, max: number) {
  const n = Number(value);
  return Number.isFinite(n) && Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function strictInt(value: string | undefined, min: number, max: number): number | null {
  if (typeof value !== "string" || !/^\d{1,12}$/u.test(value.trim())) return null;
  const n = Number(value.trim());
  return n >= min && n <= max ? n : null;
}

/**
 * Configurazione AI. Spenta per impostazione predefinita: serve PD_AI_ENABLED=true.
 * Modello e prezzi NON hanno valori predefiniti: vanno copiati dal listino ufficiale OpenAI (dashboard del proprio account)
 * e, se mancano o sono invalidi, l'AI resta spenta (fail-closed) invece di stimare costi con numeri inventati.
 * I prezzi sono in micro-euro (1 EUR = 1.000.000) per milione di token: se il listino e in dollari, inserire il valore convertito con un margine prudenziale.
 */
export function loadAiConfig(env: Env = process.env): AiConfig {
  const problems: string[] = [];
  const model = (env.PD_AI_MODEL || "").trim();
  if (!/^[A-Za-z0-9._:-]{2,64}$/u.test(model)) problems.push("PD_AI_MODEL mancante o non valido");
  const priceIn = strictInt(env.PD_AI_PRICE_IN_MICRO_PER_MTOK, 1, 100_000_000);
  const priceOut = strictInt(env.PD_AI_PRICE_OUT_MICRO_PER_MTOK, 1, 400_000_000);
  if (priceIn === null) problems.push("PD_AI_PRICE_IN_MICRO_PER_MTOK mancante o non valido");
  if (priceOut === null) problems.push("PD_AI_PRICE_OUT_MICRO_PER_MTOK mancante o non valido");
  const effort = (env.PD_AI_REASONING_EFFORT || "").trim().toLowerCase();
  if (effort && !["minimal", "low", "medium", "high"].includes(effort)) problems.push("PD_AI_REASONING_EFFORT non valido");
  const apiKey = (env.OPENAI_API_KEY || "").trim();
  if (!apiKey) problems.push("OPENAI_API_KEY mancante");
  return {
    enabled: env.PD_AI_ENABLED === "true" && problems.length === 0,
    configProblems: problems,
    model,
    reasoningEffort: effort,
    apiKey,
    priceInMicroPerMTok: priceIn ?? 1,
    priceOutMicroPerMTok: priceOut ?? 1,
    maxOutputTokens: intIn(env.PD_AI_MAX_OUTPUT_TOKENS, 3000, 300, 8000),
    timeoutMs: intIn(env.PD_AI_TIMEOUT_MS, 30_000, 5_000, 55_000)
  };
}

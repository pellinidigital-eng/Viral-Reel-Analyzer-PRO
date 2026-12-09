import type { AiConfig } from "./types.ts";

type Env = Record<string, string | undefined>;

function intIn(value: string | undefined, fallback: number, min: number, max: number) {
  const n = Number(value);
  return Number.isFinite(n) && Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

/**
 * Configurazione AI. Spenta per impostazione predefinita: serve PD_AI_ENABLED=true.
 * I prezzi sono in micro-euro (1 EUR = 1.000.000) per milione di token e sono configurabili:
 * i valori predefiniti sono prudenziali (il listino in dollari e trattato come euro).
 */
export function loadAiConfig(env: Env = process.env): AiConfig {
  return {
    enabled: env.PD_AI_ENABLED === "true",
    model: (env.PD_AI_MODEL || "gpt-5-mini").trim(),
    apiKey: (env.OPENAI_API_KEY || "").trim(),
    priceInMicroPerMTok: intIn(env.PD_AI_PRICE_IN_MICRO_PER_MTOK, 250_000, 1, 100_000_000),
    priceOutMicroPerMTok: intIn(env.PD_AI_PRICE_OUT_MICRO_PER_MTOK, 2_000_000, 1, 400_000_000),
    maxOutputTokens: intIn(env.PD_AI_MAX_OUTPUT_TOKENS, 3000, 300, 8000),
    timeoutMs: intIn(env.PD_AI_TIMEOUT_MS, 30_000, 5_000, 55_000)
  };
}

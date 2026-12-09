import { costMicro, estimateMaxCostMicro } from "./cost.ts";
import type { AiConfig, AiProvider, Budget, HybridResult } from "./types.ts";

/** Errore HTTP del provider prima di qualsiasi elaborazione: non genera costo. */
const isUnbilledError = (error: unknown) => error instanceof Error && /^openai_http_(4\d\d)$/u.test(error.message) && error.message !== "openai_http_408" && error.message !== "openai_http_429" ? true : false;

export type HybridOptions<T> = {
  config: AiConfig;
  provider: AiProvider | null;
  budget: Budget | null;
  local: T;
  system: string;
  user: string;
  /** Valida e normalizza la risposta grezza del modello; null se la forma non e valida. */
  parse: (raw: unknown) => T | null;
  /** Controlli di qualita sul candidato; elenco vuoto = ok. */
  check: (candidate: T, local: T) => string[];
  /** Combina motore locale e candidato AI (campo per campo, con ripiego locale). */
  merge: (local: T, candidate: T) => T;
  extract: (text: string) => unknown;
};

function fallback<T>(local: T, reason: string, extra: Partial<HybridResult<T>> = {}): HybridResult<T> {
  return { source: "local-fallback", result: local, reason, costMicro: 0, ...extra };
}

/**
 * Il motore locale costruisce la strategia (`local`); il modello la rielabora.
 * Qualsiasi errore, limite o controllo fallito restituisce il risultato locale con etichetta esplicita.
 */
export async function runHybrid<T>(o: HybridOptions<T>): Promise<HybridResult<T>> {
  if (!o.config.enabled) return { source: "local", result: o.local, reason: "ai_disabled", costMicro: 0 };
  if (!o.provider || !o.budget) return fallback(o.local, "provider_unavailable");

  const estMicro = estimateMaxCostMicro(o.system + o.user, o.config);
  if (estMicro > 500_000) return fallback(o.local, "input_too_large");

  const reserved = await o.budget.reserve(estMicro);
  if (!reserved.ok) return fallback(o.local, reserved.reason);

  let text: string;
  let usage;
  try {
    const timeout = AbortSignal.timeout(o.config.timeoutMs);
    const out = await o.provider.complete({ system: o.system, user: o.user, maxOutputTokens: o.config.maxOutputTokens, model: o.config.model, reasoningEffort: o.config.reasoningEffort || undefined }, timeout);
    text = out.text;
    usage = out.usage;
  } catch (error) {
    // Rifiuto immediato del provider: nessun costo. Timeout, rete o errore 5xx: il costo e incerto, si tiene la stima (prudenza) ma i crediti tornano al cliente.
    if (isUnbilledError(error)) await o.budget.settle(0, "failed").catch(() => undefined);
    else await o.budget.settle(estMicro, "fallback_charged").catch(() => undefined);
    return fallback(o.local, "provider_error");
  }

  const actual = Math.min(costMicro(usage, o.config), estMicro * 4);
  const meta = { costMicro: actual, usage, model: o.config.model };

  const candidate = o.parse(o.extract(text));
  if (!candidate) {
    await o.budget.settle(actual, "fallback_charged").catch(() => undefined);
    return fallback(o.local, "invalid_output", meta);
  }
  const problems = o.check(candidate, o.local);
  if (problems.length > 0) {
    await o.budget.settle(actual, "fallback_charged").catch(() => undefined);
    return fallback(o.local, "quality_check_failed", { ...meta, problems });
  }
  await o.budget.settle(actual, "ai").catch(() => undefined);
  return { source: "ai", result: o.merge(o.local, candidate), ...meta };
}

import type { AiConfig, AiUsage } from "./types.ts";

/** Stima prudenziale per l'italiano: 1 token ogni ~3 caratteri. */
export function estimateTokens(text: string) {
  return Math.ceil(text.length / 3);
}

export function costMicro(usage: AiUsage, config: Pick<AiConfig, "priceInMicroPerMTok" | "priceOutMicroPerMTok">) {
  return Math.ceil((usage.inputTokens * config.priceInMicroPerMTok + usage.outputTokens * config.priceOutMicroPerMTok) / 1_000_000);
}

/** Stima massima prima della chiamata: input stimato + tutto il tetto di output. Minimo 1 (richiesto da WordPress). */
export function estimateMaxCostMicro(prompt: string, config: AiConfig) {
  return Math.max(1, costMicro({ inputTokens: estimateTokens(prompt), outputTokens: config.maxOutputTokens }, config));
}

/** Costo medio stimato (uso tipico: output pari a ~60% del tetto). Serve solo ai documenti di stima. */
export function typicalCostMicro(inputTokens: number, outputTokens: number, config: AiConfig) {
  return costMicro({ inputTokens, outputTokens }, config);
}

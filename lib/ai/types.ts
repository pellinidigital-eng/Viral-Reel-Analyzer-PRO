// Kit AI ibrido PelliniDigital: tipi condivisi. Nessuna dipendenza esterna.
export type AiSource = "ai" | "local-fallback" | "local";

export type AiUsage = { inputTokens: number; outputTokens: number };

export type AiRequest = { system: string; user: string; maxOutputTokens: number; model: string; reasoningEffort?: string };

export type AiProvider = {
  name: string;
  complete(request: AiRequest, signal?: AbortSignal): Promise<{ text: string; usage: AiUsage }>;
};

export type AiConfig = {
  enabled: boolean;
  /** Motivi per cui la configurazione e incompleta (elenco vuoto = completa). Con motivi presenti l'AI resta spenta. */
  configProblems: string[];
  model: string;
  /** Vuoto = non inviato. Valori ammessi: minimal, low, medium, high. */
  reasoningEffort: string;
  apiKey: string;
  priceInMicroPerMTok: number;
  priceOutMicroPerMTok: number;
  maxOutputTokens: number;
  timeoutMs: number;
};

export type BudgetReserve = { ok: true } | { ok: false; reason: string };

/**
 * Esito di una generazione, per il consuntivo:
 * - ai: risultato AI consegnato (i crediti restano consumati);
 * - fallback_charged: la chiamata e stata fatta (costo reale) ma il cliente riceve il risultato locale: crediti restituiti;
 * - failed: nessun costo (errore prima dell'elaborazione): crediti e budget restituiti.
 */
export type SettleOutcome = "ai" | "fallback_charged" | "failed";

export type Budget = {
  reserve(estMicro: number): Promise<BudgetReserve>;
  settle(actualMicro: number, outcome: SettleOutcome): Promise<void>;
};

export type HybridResult<T> = {
  source: AiSource;
  result: T;
  reason?: string;
  problems?: string[];
  costMicro: number;
  usage?: AiUsage;
  model?: string;
};

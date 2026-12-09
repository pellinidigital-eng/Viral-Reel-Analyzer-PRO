// Kit AI ibrido PelliniDigital: tipi condivisi. Nessuna dipendenza esterna.
export type AiSource = "ai" | "local-fallback" | "local";

export type AiUsage = { inputTokens: number; outputTokens: number };

export type AiRequest = { system: string; user: string; maxOutputTokens: number; model: string };

export type AiProvider = {
  name: string;
  complete(request: AiRequest, signal?: AbortSignal): Promise<{ text: string; usage: AiUsage }>;
};

export type AiConfig = {
  enabled: boolean;
  model: string;
  apiKey: string;
  priceInMicroPerMTok: number;
  priceOutMicroPerMTok: number;
  maxOutputTokens: number;
  timeoutMs: number;
};

export type BudgetReserve = { ok: true } | { ok: false; reason: string };

export type Budget = {
  reserve(estMicro: number): Promise<BudgetReserve>;
  settle(estMicro: number, actualMicro: number, ok: boolean): Promise<void>;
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

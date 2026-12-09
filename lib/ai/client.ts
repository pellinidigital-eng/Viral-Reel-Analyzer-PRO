// Lato browser: invia al server solo i testi da rielaborare e riceve i testi riscritti.
import { applyFields, collectFields } from "./fields.ts";

export type PolishOutcome<T> =
  | { source: "ai"; result: T }
  | { source: "local" | "local-fallback"; reason: string };

export async function fetchAiAvailable(endpoint: string): Promise<boolean> {
  try {
    const response = await fetch(endpoint, { cache: "no-store" });
    if (!response.ok) return false;
    const data = (await response.json()) as { enabled?: unknown };
    return data.enabled === true;
  } catch {
    return false;
  }
}

export async function polishWithAi<T>(endpoint: string, brief: Record<string, string>, source: T, selectors: string[], maxFields: number): Promise<PolishOutcome<T>> {
  const fields = collectFields(source, selectors, maxFields);
  try {
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brief, fields }) });
    const data = response.ok ? ((await response.json()) as { source?: string; reason?: string; fields?: Record<string, string> }) : null;
    if (data?.source === "ai" && data.fields) return { source: "ai", result: applyFields(source, data.fields) };
    return { source: data?.source === "local" ? "local" : "local-fallback", reason: data?.reason ?? (response.status === 429 ? "rate_limited" : "unavailable") };
  } catch {
    return { source: "local-fallback", reason: "unavailable" };
  }
}

export function aiReasonMessage(reason: string) {
  switch (reason) {
    case "user_daily_calls":
    case "user_daily_budget":
      return "Hai raggiunto il limite giornaliero di rielaborazioni con AI. Il risultato mostrato è quello del motore locale.";
    case "site_monthly_budget":
      return "Le rielaborazioni con AI sono temporaneamente esaurite. Il risultato mostrato è quello del motore locale.";
    case "quality_check_failed":
    case "invalid_output":
      return "La rielaborazione AI non ha superato i controlli di qualità. Il risultato mostrato è quello del motore locale.";
    case "rate_limited":
      return "Troppe richieste ravvicinate. Riprova tra poco: il risultato mostrato è quello del motore locale.";
    default:
      return "La rielaborazione AI non è disponibile in questo momento. Il risultato mostrato è quello del motore locale.";
  }
}

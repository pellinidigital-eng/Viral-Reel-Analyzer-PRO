// Lato browser: invia al server solo i testi da rielaborare e riceve i testi riscritti.
import { applyFields, collectFields } from "./fields.ts";

export type PolishOutcome<T> =
  | { source: "ai"; result: T }
  | { source: "local" | "local-fallback"; reason: string };

export type AiCredits = { balance: number; cost: number; buyUrl: string };
export type AiStatus = { enabled: boolean; credits: AiCredits | null };

export async function fetchAiStatus(endpoint: string): Promise<AiStatus> {
  try {
    const response = await fetch(endpoint, { cache: "no-store" });
    if (!response.ok) return { enabled: false, credits: null };
    const data = (await response.json()) as { enabled?: unknown; credits?: { balance?: unknown; cost?: unknown; buyUrl?: unknown } | null };
    const c = data.credits;
    const credits = c && Number.isInteger(c.balance) && Number.isInteger(c.cost) ? { balance: Number(c.balance), cost: Number(c.cost), buyUrl: typeof c.buyUrl === "string" ? c.buyUrl : "" } : null;
    return { enabled: data.enabled === true, credits };
  } catch {
    return { enabled: false, credits: null };
  }
}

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
    case "user_daily_failures":
      return "Oggi alcune rielaborazioni non sono andate a buon fine e il limite giornaliero è stato raggiunto. Il risultato mostrato è quello del motore locale: riprova domani. I tuoi crediti non sono stati consumati.";
    case "no_credits":
      return "Hai esaurito i crediti per le rielaborazioni con AI. Il risultato mostrato è quello del motore locale, che resta sempre disponibile e gratuito.";
    case "site_monthly_budget":
      return "Le rielaborazioni con AI sono temporaneamente esaurite. Il risultato mostrato è quello del motore locale.";
    case "quality_check_failed":
    case "invalid_output":
      return "La rielaborazione AI non ha superato i controlli di qualità. Il risultato mostrato è quello del motore locale.";
    case "in_progress":
      return "Una rielaborazione è già in corso. Attendi qualche istante e riprova: il risultato mostrato è quello del motore locale.";
    case "rate_limited":
      return "Troppe richieste ravvicinate. Riprova tra poco: il risultato mostrato è quello del motore locale.";
    default:
      return "La rielaborazione AI non è disponibile in questo momento. Il risultato mostrato è quello del motore locale.";
  }
}

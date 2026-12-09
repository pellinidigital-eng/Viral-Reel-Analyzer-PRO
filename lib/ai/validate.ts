// Validatori comuni: l'output del modello e un dato non fidato.

export function extractJson(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/iu, "").replace(/\s*```$/u, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function str(v: unknown, min: number, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/gu, " ").trim();
  return t.length >= min && t.length <= max ? t : null;
}

export function strList(v: unknown, count: number, min: number, max: number): string[] | null {
  if (!Array.isArray(v) || v.length !== count) return null;
  const out: string[] = [];
  for (const item of v) {
    const s = str(item, min, max);
    if (s === null) return null;
    out.push(s);
  }
  return out;
}

// Affermazioni che il prodotto non puo sostenere: risultati garantiti, statistiche, prove sociali inventate.
const BANNED: [RegExp, string][] = [
  [/garantit|assicurat[oi]\s+(?:al|il)\s+\d|risultati?\s+sicur/iu, "promessa di risultato garantito"],
  [/\d+\s?%|\bper\s?cento\b/iu, "percentuale"],
  [/\b(?:migliaia|centinaia|milioni)\s+di\b/iu, "numero generico di clienti"],
  [/clienti\s+soddisfatt|recensioni\s+(?:a\s+)?5\s+stelle|testimonianz[ae]\s+(?:di|dei|dai)/iu, "prova sociale inventata"],
  [/\bnumero\s*(?:1|uno)\b|\bil\s+migliore\s+d[ei]l\s+mondo\b|\bleader\s+di\s+mercato\b/iu, "superlativo non dimostrabile"],
  [/\bcome\s+(?:ia|intelligenza artificiale|modello)\b|\bas an ai\b|\bcertamente!|\becco\s+(?:a\s+te|il|la|i|le)\b/iu, "frase da assistente"],
  [/\bguadagna\s+\d|\b\d+\s?(?:€|euro)\s+(?:al|in)\s+(?:giorno|mese|settimana)/iu, "promessa di guadagno"]
];

const EN_WORDS = /\b(?:the|and|with|your|you|for|that|this|from|are|our)\b/giu;

/** Numeri che l'AI puo usare solo se compaiono gia nel brief o nel risultato locale. */
function numbersIn(text: string) {
  return new Set(text.match(/\d+(?:[.,]\d+)?/gu) ?? []);
}

export type CheckContext = {
  /** Testo di brief e risultato locale: i numeri sono ammessi solo se qui presenti. */
  allowedSource: string;
  /** Nome dell'offerta/prodotto: non deve ripetersi in modo meccanico. */
  offer?: string;
  /** Massimo di ripetizioni del nome dell'offerta in tutto l'output. */
  maxOfferMentions?: number;
};

export function checkTexts(texts: string[], ctx: CheckContext): string[] {
  const problems: string[] = [];
  const all = texts.join("\n");
  for (const [pattern, label] of BANNED) if (pattern.test(all)) problems.push(label);

  const allowed = numbersIn(ctx.allowedSource);
  for (const n of numbersIn(all)) if (!allowed.has(n)) problems.push(`numero non presente nel brief: ${n}`);

  const enHits = all.match(EN_WORDS)?.length ?? 0;
  if (enHits > 6) problems.push("testo in inglese");

  if (/\{[a-z_]+\}|\[\s*(?:nome|prodotto|offerta)\s*\]|undefined|null\b/iu.test(all)) problems.push("segnaposto non risolto");
  if (/(?:^|\s)(\S{4,})\s+\1(?=\s|[.,;!?]|$)/iu.test(all)) problems.push("parola ripetuta di seguito");

  if (ctx.offer && ctx.offer.length >= 6) {
    const escaped = ctx.offer.toLowerCase().replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    const mentions = all.toLowerCase().match(new RegExp(escaped, "gu"))?.length ?? 0;
    if (mentions > (ctx.maxOfferMentions ?? 6)) problems.push("nome dell'offerta ripetuto troppe volte");
  }

  const seen = new Set<string>();
  for (const t of texts) {
    const key = t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 48);
    if (key.length >= 24 && seen.has(key)) {
      problems.push("aperture duplicate");
      break;
    }
    seen.add(key);
  }
  return [...new Set(problems)];
}

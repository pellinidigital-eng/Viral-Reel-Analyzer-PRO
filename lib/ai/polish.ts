import { runHybrid } from "./orchestrator.ts";
import { checkTexts, extractJson, isObj } from "./validate.ts";
import type { AiConfig, AiProvider, Budget, HybridResult } from "./types.ts";

export type PolishSpec = {
  tool: "ads" | "ugc" | "viral" | "calendar";
  /** Tipo di generazione per il portafoglio crediti di WordPress (costo configurato lato WordPress). */
  kind: "ads_polish" | "ugc_polish" | "viral_polish" | "calendar_polish";
  /** Ruolo e regole specifiche dello strumento (prompt di sistema, in italiano). */
  system: string;
  /** Etichette dei campi del brief accettati (chiave -> descrizione per il modello). */
  brief: Record<string, string>;
  /** Chiave del brief che contiene il nome dell'offerta/prodotto (per il controllo ripetizioni). */
  offerKey: string;
  /** Descrizione del ruolo di un campo, per percorso senza indici numerici ("videoHooks.problem"). */
  hints: Record<string, string>;
  /** Lunghezza massima consentita per chiave del brief (predefinita 320 caratteri). */
  briefMax?: Record<string, number>;
  maxFields: number;
  maxOutputTokens: number;
};

export const POLISH_LIMITS = { maxBodyBytes: 24 * 1024, maxFieldChars: 1200, maxBriefChars: 320, maxTotalChars: 16_000 };

export type PolishBody = { brief: Record<string, string>; fields: Record<string, string> };

const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/gu, " ").trim() : "");

export function parsePolishBody(raw: unknown, spec: PolishSpec): PolishBody | null {
  if (!isObj(raw) || !isObj(raw.brief) || !isObj(raw.fields)) return null;
  const brief: Record<string, string> = {};
  for (const key of Object.keys(spec.brief)) {
    const v = clean(raw.brief[key]);
    if (v.length > (spec.briefMax?.[key] ?? POLISH_LIMITS.maxBriefChars)) return null;
    if (v) brief[key] = v;
  }
  if (!brief[spec.offerKey]) return null;
  const fields: Record<string, string> = {};
  let total = 0;
  for (const [path, value] of Object.entries(raw.fields)) {
    if (!/^[A-Za-z0-9_.]{1,80}$/u.test(path) || typeof value !== "string") return null;
    const text = value.replace(/[ \t]+/gu, " ").trim();
    if (text.length < 2 || text.length > POLISH_LIMITS.maxFieldChars) return null;
    total += text.length;
    fields[path] = text;
  }
  const count = Object.keys(fields).length;
  if (count < 1 || count > spec.maxFields || total > POLISH_LIMITS.maxTotalChars) return null;
  return { brief, fields };
}

const hintFor = (path: string, spec: PolishSpec) => spec.hints[path.replace(/\.\d+/gu, "")] ?? "";

export function buildPolishPrompt(spec: PolishSpec, body: PolishBody) {
  const brief = Object.entries(spec.brief).filter(([k]) => body.brief[k]).map(([k, label]) => `${label}: ${body.brief[k]}`).join("\n");
  const list = Object.entries(body.fields).map(([path, text]) => {
    const hint = hintFor(path, spec);
    return `- ${path}${hint ? ` (${hint})` : ""}: ${JSON.stringify(text)}`;
  }).join("\n");
  return `BRIEF\n${brief}\n\nTESTI DA RISCRIVERE (percorso: testo attuale)\n${list}\n\nRispondi solo con JSON: {"fields":{"<percorso>":"<testo riscritto>", ...}} con ESATTAMENTE gli stessi percorsi.`;
}

export const COMMON_RULES = `Regole comuni:
- Scrivi in italiano naturale, specifico per questa attivita, mai in tono da modulo o da elenco.
- Usa solo fatti presenti nel brief e nei testi attuali. Non inventare caratteristiche, prezzi, numeri, percentuali, testimonianze, recensioni, premi o risultati garantiti.
- Non incollare i campi del brief come frasi: riformulali. Il nome dell'offerta compare poche volte e mai in ogni testo.
- Ogni testo ha un'apertura diversa dagli altri e inviti all'azione non ripetitivi.
- Mantieni la funzione di ogni campo (gancio, titolo, passaggio di script, invito all'azione) e una lunghezza simile all'originale.
- Se un testo attuale e gia buono, puoi lasciarlo quasi invariato.`;

export function makePolishParse(fields: Record<string, string>) {
  return (raw: unknown): Record<string, string> | null => {
    if (!isObj(raw) || !isObj(raw.fields)) return null;
    const out: Record<string, string> = {};
    let present = 0;
    for (const [path, original] of Object.entries(fields)) {
      const v = (raw.fields as Record<string, unknown>)[path];
      if (typeof v !== "string") {
        out[path] = original;
        continue;
      }
      const text = v.replace(/[ \t]+/gu, " ").trim();
      const min = Math.max(2, Math.floor(original.length * 0.35));
      const max = Math.min(POLISH_LIMITS.maxFieldChars, Math.max(140, Math.ceil(original.length * 2.8)));
      if (text.length < min || text.length > max) return null;
      out[path] = text;
      present += 1;
    }
    return present >= Math.ceil(Object.keys(fields).length * 0.9) ? out : null;
  };
}

export function makePolishCheck(body: PolishBody, spec: PolishSpec) {
  return (candidate: Record<string, string>, local: Record<string, string>) => {
    const texts = Object.values(candidate);
    const problems = checkTexts(texts, {
      allowedSource: `${Object.values(body.brief).join(" ")} ${Object.values(local).join(" ")}`,
      offer: body.brief[spec.offerKey],
      maxOfferMentions: Math.max(4, Math.ceil(texts.length / 5))
    });
    const unchanged = Object.keys(local).filter((k) => candidate[k] === local[k]).length;
    if (unchanged > Object.keys(local).length * 0.6) problems.push("testi quasi invariati");
    return problems;
  };
}

export async function runPolish(input: { spec: PolishSpec; body: PolishBody; config: AiConfig; provider: AiProvider | null; budget: Budget | null }): Promise<HybridResult<Record<string, string>>> {
  const { spec, body } = input;
  const config = { ...input.config, maxOutputTokens: Math.min(input.config.maxOutputTokens, spec.maxOutputTokens) };
  return runHybrid<Record<string, string>>({
    config,
    provider: input.provider,
    budget: input.budget,
    local: body.fields,
    system: `${spec.system}\n\n${COMMON_RULES}`,
    user: buildPolishPrompt(spec, body),
    extract: extractJson,
    parse: makePolishParse(body.fields),
    check: makePolishCheck(body, spec),
    merge: (_local, candidate) => candidate
  });
}

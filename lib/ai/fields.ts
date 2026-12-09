// Campi di testo di un risultato locale, indirizzati per percorso ("primaryTexts.0", "scripts15.1.steps.2").
// Il modello riscrive solo il testo: la struttura resta quella del motore locale.

type Json = unknown;

function walk(value: Json, parts: string[], prefix: string[], out: Record<string, string>) {
  if (parts.length === 0) {
    if (typeof value === "string" && value.trim().length > 0) out[prefix.join(".")] = value;
    return;
  }
  const [head, ...rest] = parts;
  const isArray = head.endsWith("[]");
  const key = isArray ? head.slice(0, -2) : head;
  const next = key === "" ? value : value !== null && typeof value === "object" ? (value as Record<string, Json>)[key] : undefined;
  const base = key === "" ? prefix : [...prefix, key];
  if (isArray) {
    if (!Array.isArray(next)) return;
    next.forEach((item, index) => walk(item, rest, [...base, String(index)], out));
  } else {
    walk(next, rest, base, out);
  }
}

/** Selettori: "headlines[]", "videoHooks.problem[]", "scripts15[].steps[]", "readyCampaign.finalCta". */
export function collectFields(source: Json, selectors: string[], maxFields = 60): Record<string, string> {
  const out: Record<string, string> = {};
  for (const selector of selectors) walk(source, selector.split("."), [], out);
  const entries = Object.entries(out).slice(0, maxFields);
  return Object.fromEntries(entries);
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Applica i testi ai soli percorsi gia esistenti e di tipo stringa; ritorna una copia. */
export function applyFields<T>(source: T, fields: Record<string, string>): T {
  const copy = clone(source) as unknown;
  for (const [path, text] of Object.entries(fields)) {
    const parts = path.split(".");
    let cursor: unknown = copy;
    for (let i = 0; i < parts.length - 1; i += 1) {
      cursor = cursor !== null && typeof cursor === "object" ? (cursor as Record<string, unknown>)[parts[i]] : undefined;
    }
    const last = parts[parts.length - 1];
    if (cursor !== null && typeof cursor === "object" && typeof (cursor as Record<string, unknown>)[last] === "string") {
      (cursor as Record<string, unknown>)[last] = text;
    }
  }
  return copy as T;
}

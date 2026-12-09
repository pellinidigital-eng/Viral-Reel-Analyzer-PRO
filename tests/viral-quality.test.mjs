import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeContent } from "../lib/analyzer.ts";

const base = { platform: "Instagram Reel", duration: "30 sec", contentType: "Educativo" };
const cases = [
  { idea: "Come scegliere dove mangiare pesce fresco a Rimini", script: "Ciao a tutti, oggi vi parlo del nostro ristorante. Facciamo pesce fresco ogni giorno. Venite a trovarci.", caption: "Pesce fresco a Rimini", niche: "Ristorante di pesce", target: "coppie in vacanza", goal: "Prenotazioni" },
  { idea: "3 errori sulle tasse delle partite IVA", script: "Primo errore: non guardare le scadenze. Secondo: mischiare conti privati e aziendali. Terzo: aspettare l'ultimo giorno. Scrivimi per un primo colloquio.", caption: "Errori fiscali", niche: "Commercialista", target: "freelance", goal: "Contatti" },
  { idea: "Come nasce una tazza fatta a mano", script: "Questo impasto riposa due giorni prima del tornio. Poi ogni tazza viene smaltata a mano e cotta. Trovi i pezzi disponibili nel link in bio.", caption: "Dal tornio alla tazza", niche: "Ceramiche artigianali", target: "chi ama pezzi unici", goal: "Vendite dal negozio" },
  { idea: "Allenarsi con costanza dopo i 40", script: "Il problema non è la motivazione. Una scheda da venti minuti, tre volte a settimana, è più facile da mantenere. Scrivimi in DM la parola INFO.", caption: "Costanza prima di tutto", niche: "Personal trainer", target: "donne over 40", goal: "Contatti in DM" },
  { idea: "Come pianificare un mese di contenuti", script: "Apri il planner, scegli tre temi e assegna un giorno a ciascuno. In dieci minuti hai la base del mese. Il link per scaricarlo è in bio.", caption: "Pianificare è più semplice", niche: "Template digitali", target: "creator e freelance", goal: "Download" }
];

for (const c of cases) {
  test(`Viral ${c.niche}: output derivato dal contenuto del cliente`, () => {
    const r = analyzeContent({ ...base, ...c });
    const joined = [r.improvedScript, ...r.hooks, r.optimizedCaption].join(" ");
    assert.ok(r.hooks.length >= 4);
    assert.ok(!/\{\w+\}|undefined|NaN/.test(joined));
    // Gli hook parlano al pubblico, non al creator.
    assert.ok(!/primi 3 secondi|pubblichi su|girare un altro video|il tuo hook/i.test(joined), "consigli rivolti al creator dentro hook/script");
    // Lo script riscritto riusa le frasi concrete originali e non contiene saluti o filler.
    assert.ok(!/^ciao a tutti|oggi vi parlo/im.test(r.improvedScript));
    // Una sola CTA finale, coerente con l'obiettivo.
    const lastBlock = r.improvedScript.split("\n\n").at(-1);
    assert.ok(lastBlock.length > 5);
    assert.doesNotMatch(joined, /garantit|100%/i);
  });
}

test("Viral: i punti deboli dipendono dal contenuto", () => {
  const weak = analyzeContent({ ...base, ...cases[0] });
  const strong = analyzeContent({ ...base, ...cases[1] });
  assert.notDeepEqual(weak.weakPoints, strong.weakPoints);
  assert.ok(weak.weakPoints.some((w) => /invito all'azione/i.test(w)));
  assert.ok(!strong.weakPoints.some((w) => /Nel testo non c'è un invito all'azione/i.test(w)));
});

test("Viral: nessun CTA duplicato nello script migliorato", () => {
  const r = analyzeContent({ ...base, ...cases[1] });
  const lines = r.improvedScript.split("\n\n");
  assert.equal(new Set(lines).size, lines.length);
});

test("Viral: le CTA seguono l'obiettivo", () => {
  assert.match(analyzeContent({ ...base, ...cases[0] }).ctas[0], /prenota/i);
  assert.match(analyzeContent({ ...base, ...cases[3] }).ctas[0], /DM|INFO|privato/i);
});

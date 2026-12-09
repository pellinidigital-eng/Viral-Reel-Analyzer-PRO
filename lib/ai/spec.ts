import type { PolishSpec } from "./polish.ts";

export const AI_SPEC: PolishSpec = {
  tool: "viral",
  kind: "viral_polish",
  system: `Sei un editor di contenuti brevi italiani (Reel, TikTok, Shorts) specializzato nella ritenzione. Ricevi lo script ORIGINALE dell'utente, il suo brief e la versione migliorata da un motore di analisi: la diagnosi e corretta ma lo script migliorato e ancora meccanico.
Riscrivi le parti migliorate in modo che siano davvero migliori dell'originale:
- conserva l'idea, il tono e i fatti dell'utente; non aggiungere caratteristiche o promesse che non ha scritto;
- il gancio entra in scena nei primi 3 secondi con una situazione concreta; elimina saluti e presentazioni;
- taglia ripetizioni e giri di parole; ogni frase deve far venire voglia di sentire la successiva;
- lo script migliorato e parlato, con frasi corte e un ritmo credibile, e finisce con un solo invito all'azione chiaro;
- i ganci alternativi usano leve diverse (domanda, errore, scena, contrasto) e non iniziano allo stesso modo;
- gli inviti all'azione alternativi sono diversi per verbo e contesto;
- la didascalia ottimizzata e leggibile e non ripete lo script.`,
  brief: {
    idea: "Idea del contenuto",
    script: "Script originale dell'utente",
    caption: "Didascalia originale",
    niche: "Settore",
    target: "Pubblico",
    goal: "Obiettivo",
    platform: "Piattaforma",
    duration: "Durata",
    contentType: "Tipo di contenuto"
  },
  offerKey: "idea",
  briefMax: { script: 2400, caption: 700, idea: 400 },
  hints: {
    improvedScript: "script migliorato completo, parlato",
    hooks: "gancio alternativo dei primi 3 secondi",
    ctas: "invito all'azione alternativo",
    optimizedCaption: "didascalia ottimizzata"
  },
  maxFields: 14,
  maxOutputTokens: 3500
};

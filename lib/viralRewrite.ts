// Riscrittura e diagnosi basate sul contenuto reale inserito dal cliente (nessun modello esterno).
// Ogni indicazione deriva da segnali misurati nel testo: nessun consiglio scelto a caso, nessun dato inventato.

export type RewriteInput = {
  idea: string;
  script: string;
  caption: string;
  niche: string;
  target: string;
  goal: string;
  contentType: string;
  duration: string;
};

export type RewriteSignals = {
  hasCta: boolean;
  slowHook: boolean;
  tooLong: boolean;
  tooGeneric: boolean;
  scores: { hook: number; curiosity: number; specificity: number; emotion: number; clarity: number; cta: number; retention: number };
};

const filler = /^(ciao|buongiorno|buonasera|salve|oggi (vi|ti) parl|in questo video|benvenut|eccoci|come state)/i;
const ctaStart = /^(prenota|scrivi|salva|segui|clicca|usa|trova|iscriviti|commenta|condividi|richiedi|contattaci|vieni|venite)/i;
const vague = /\b(qualcosa|molto|varie|diverse|interessante|bello|utile|incredibile|pazzesco|top)\b/i;

export function sentences(text: string) {
  return text
    .split(/(?<=[.!?])\s+|\n+/u)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
}

const upper = (v: string) => (v ? v.charAt(0).toLocaleUpperCase("it-IT") + v.slice(1) : v);
const lower = (v: string) => (v ? v.charAt(0).toLocaleLowerCase("it-IT") + v.slice(1) : v);
const strip = (v: string) => v.trim().replace(/[.!?:;,\s]+$/u, "");

function concrete(sentence: string) {
  return /\d/.test(sentence) || (!vague.test(sentence) && sentence.split(/\s+/).length >= 5);
}

export function goalCta(goal: string, which = 0): string {
  const g = goal.toLowerCase();
  const sets: [RegExp, string[]][] = [
    [/prenot|tavolo|appuntament/, ["Prenota il tuo posto: il link è in bio.", "Scrivici «PRENOTO» e ti rispondiamo noi."]],
    [/contatt|lead|richiest|dm|colloqui|preventiv|consulen/, ["Scrivimi in DM la parola «INFO» e ti rispondo.", "Vuoi un primo confronto? Scrivimi in privato."]],
    [/vend|acquist|ordin|compr|negozio|shop/, ["Trovi tutto nel link in bio: guarda i dettagli prima di scegliere.", "Se fa per te, il link è in bio."]],
    [/iscri|segui|community|follower|crescit/, ["Seguimi per il prossimo contenuto della serie.", "Salva questo video e seguimi per i prossimi."]],
    [/sito|click|traffico|landing/, ["Il link per approfondire è in bio.", "Apri il link in bio per vedere i dettagli."]]
  ];
  const hit = sets.find(([re]) => re.test(g));
  const list = hit ? hit[1] : ["Salva questo video e condividilo con chi ne ha bisogno.", "Scrivimi nei commenti cosa ti serve e ti rispondo."];
  return list[which % list.length];
}

export function buildCtas(goal: string) {
  return [goalCta(goal, 0), goalCta(goal, 1), "Commenta con una parola chiave e ti mando i dettagli."];
}

export function buildHooks(i: RewriteInput): string[] {
  const topic = strip(i.idea) || "questo contenuto";
  const target = strip(i.target);
  const lead = sentences(i.script).find((s) => !filler.test(s) && !ctaStart.test(s) && !/^(primo|secondo|terzo|quarto|poi|infine|quindi|e |ma )/i.test(s) && concrete(s));
  const out: string[] = [];
  if (lead) out.push(strip(lead).length <= 110 ? `${upper(strip(lead))}.` : `${upper(strip(lead).slice(0, 107))}…`);
  out.push(`${upper(topic)}: ecco cosa guardare.`);
  if (target) out.push(`Per ${lower(target)}: questo ti riguarda.`);
  out.push(`Il dettaglio su «${lower(topic)}» che quasi nessuno controlla.`);
  if (target) out.push(`${upper(target)}: ecco da dove iniziare.`);
  const ty = i.contentType.toLowerCase();
  if (ty === "educativo" || ty === "tutorial") out.push(`Tre cose da sapere su ${lower(topic)}, in pochi secondi.`);
  if (ty === "storytelling" || ty === "testimonianza") out.push(`Ti racconto com'è andata con ${lower(topic)}.`);
  if (ty === "vendita" || ty === "ugc") out.push(`${upper(topic)}: guarda cosa trovi davvero.`);
  return [...new Set(out)].slice(0, 6);
}

export function buildImprovedScript(i: RewriteInput, hooks: string[], ctas: string[], hasCta: boolean) {
  const all = sentences(i.script);
  const kept = all.filter((s) => !filler.test(s));
  const body = kept.filter((s) => !vague.test(s));
  const seconds = Number(i.duration.match(/\d+/)?.[0] ?? 30);
  const budget = Math.max(2, Math.min(6, Math.round(seconds / 8)));
  const hook = hooks[0];
  const userCta = all.find((s) => ctaStart.test(s) || /link in bio|nel link|link nei commenti/i.test(s));
  const cta = userCta ?? ctas[0];
  const middle = (body.length ? body : kept).filter((s) => strip(s).toLowerCase() !== strip(hook).toLowerCase() && s !== userCta).slice(0, budget);
  const lines = [hook, ...middle.map((s) => (/[.!?]$/.test(s) ? s : `${s}.`))];
  if (middle.length) lines.push("[Mostra qui la prova: un esempio reale, un dettaglio o un prima/dopo dell'attività — non una spiegazione a voce.]");
  lines.push(cta);
  return lines.join("\n\n");
}

export function buildCaption(i: RewriteInput, hooks: string[], ctas: string[]) {
  const target = strip(i.target);
  const key = sentences(i.script).find((s) => !filler.test(s) && !ctaStart.test(s) && concrete(s));
  return [hooks[1] ?? hooks[0], key ? strip(key) + "." : "", target ? `Pensato per ${lower(target)}.` : "", ctas[1] ?? ctas[0]].filter(Boolean).join("\n\n");
}

export function diagnose(i: RewriteInput, sig: RewriteSignals) {
  const first = sentences(i.script)[0] ?? "";
  const firstWords = first.split(/\s+/).filter(Boolean).length;
  const wp: string[] = [];
  const fr: string[] = [];
  const imp: string[] = [];
  if (sig.slowHook) {
    wp.push(`L'apertura («${first.slice(0, 60)}${first.length > 60 ? "…" : ""}») arriva dopo ${firstWords} parole o non promette nulla di preciso.`);
    imp.push("Apri con il dettaglio più concreto del video (un fatto, un prodotto, una situazione) entro la prima frase, prima di salutare o presentarti.");
  }
  if (filler.test(first)) {
    fr.push("Il saluto iniziale occupa i secondi in cui chi guarda decide se restare.");
    imp.push("Elimina saluti e presentazioni dall'inizio: nome e attività possono comparire dopo, in sovrimpressione.");
  }
  if (!sig.hasCta) {
    wp.push("Nel testo non c'è un invito all'azione collegato all'obiettivo dichiarato.");
    imp.push(`Chiudi con una sola azione coerente con «${i.goal || "il tuo obiettivo"}»: ${goalCta(i.goal)}`);
  } else if (sig.scores.cta < 62) {
    wp.push("L'invito all'azione c'è, ma è debole rispetto all'obiettivo dichiarato.");
    imp.push(`Rendi l'azione più specifica: ${goalCta(i.goal)}`);
  }
  if (sig.tooGeneric) {
    wp.push("Diverse frasi sono generiche e potrebbero valere per qualunque attività.");
    imp.push(`Sostituisci aggettivi come «bello», «utile», «molto» con un fatto verificabile su ${lower(strip(i.niche) || "la tua attività")}: un ingrediente, una lavorazione, un passaggio, un tempo.`);
  }
  if (sig.scores.specificity < 55) {
    fr.push("Mancano dati concreti (tempi, quantità, passaggi) che rendono credibile il messaggio.");
    imp.push("Aggiungi un dato reale che conosci già (tempo di preparazione, numero di passaggi, cosa è incluso): solo se è vero e verificabile.");
  }
  if (sig.scores.curiosity < 55) {
    wp.push("Non c'è una domanda o una tensione che spinga a guardare fino alla fine.");
    imp.push("Lascia aperta una domanda nella prima frase e rispondi solo nella seconda metà del video.");
  }
  if (sig.tooLong) {
    fr.push("Il testo è lungo per il formato: oltre una certa lunghezza la tenuta cala.");
    imp.push("Taglia le frasi che spiegano ciò che le immagini possono già mostrare.");
  }
  if (sig.scores.emotion < 55) imp.push("Inserisci una scena riconoscibile per il pubblico (il momento del problema) invece di una descrizione astratta.");
  if (!wp.length) wp.push("Nessuna criticità forte nel testo: il margine è nella prova visiva e nel ritmo delle riprese.");
  if (!imp.length) imp.push("Mantieni la struttura e testa due varianti cambiando solo la prima frase.");
  if (!fr.length) fr.push("Nessun attrito evidente nel testo: controlla la tenuta nelle statistiche dopo la pubblicazione.");
  return { weakPoints: wp.slice(0, 5), friction: fr.slice(0, 4), improvements: imp.slice(0, 6) };
}

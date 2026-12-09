// Collaudo privato: esegue pochi brief con il provider reale sotto un tetto di spesa applicativo.
// Nessun contatto con WordPress, nessun cliente, nessun credito: serve solo a valutare qualita e costo reale prima dell'attivazione.
import type { AiConfig, AiProvider, Budget, HybridResult, SettleOutcome } from "./types.ts";

export type TrialCase = {
  name: string;
  /** Esegue il motore ibrido con il budget e il provider forniti. */
  run: (budget: Budget, provider: AiProvider) => Promise<HybridResult<unknown>>;
  /** Testi del motore locale e del risultato, per il confronto nel rapporto. */
  render: (result: unknown) => string;
  local: () => string;
};

export type TrialRow = { name: string; source: string; reason?: string; problems?: string[]; costMicro: number; inputTokens?: number; outputTokens?: number; ms: number; ai?: string; local: string };

export type TrialReport = { rows: TrialRow[]; spentMicro: number; capMicro: number; providerCalls: number; stoppedByCap: number };

/** Budget locale del collaudo: il tetto e applicato PRIMA di ogni chiamata (si prenota la stima massima) e adeguato al costo reale. */
export function createTrialBudget(capMicro: number, maxCalls: number) {
  const state = { reserved: 0, spent: 0, calls: 0, rejected: 0, open: 0 };
  const budget: Budget = {
    async reserve(estMicro) {
      if (state.open > 0) return { ok: false, reason: "trial_busy" }; // una chiamata alla volta: il tetto non puo essere superato in parallelo
      if (state.calls >= maxCalls) { state.rejected += 1; return { ok: false, reason: "trial_calls_limit" }; }
      if (state.reserved + estMicro > capMicro) { state.rejected += 1; return { ok: false, reason: "trial_cap" }; }
      state.reserved += estMicro;
      state.calls += 1;
      state.open = estMicro;
      return { ok: true };
    },
    async settle(actualMicro: number, outcome: SettleOutcome) {
      const est = state.open;
      state.open = 0;
      const real = outcome === "failed" ? 0 : actualMicro;
      state.reserved += real - est;
      state.spent += real;
    }
  };
  return { budget, state };
}

export async function runTrial(input: { cases: TrialCase[]; provider: AiProvider; capMicro: number; config: AiConfig }): Promise<TrialReport> {
  if (!input.config.enabled) throw new Error(`Configurazione incompleta: ${input.config.configProblems.join("; ") || "AI non abilitata"}`);
  const { budget, state } = createTrialBudget(input.capMicro, input.cases.length);
  let providerCalls = 0;
  const counting: AiProvider = { name: input.provider.name, complete: (req, signal) => { providerCalls += 1; return input.provider.complete(req, signal); } };
  const rows: TrialRow[] = [];
  for (const c of input.cases) {
    const t0 = Date.now();
    const r = await c.run(budget, counting);
    rows.push({ name: c.name, source: r.source, reason: r.reason, problems: r.problems, costMicro: r.costMicro, inputTokens: r.usage?.inputTokens, outputTokens: r.usage?.outputTokens, ms: Date.now() - t0, ai: r.source === "ai" ? c.render(r.result) : undefined, local: c.local() });
  }
  return { rows, spentMicro: state.spent, capMicro: input.capMicro, providerCalls, stoppedByCap: state.rejected };
}

const eur = (micro: number) => `${(micro / 1_000_000).toFixed(4)} €`;

export function trialMarkdown(tool: string, config: AiConfig, report: TrialReport): string {
  const lines = [
    `# Collaudo AI privato: ${tool}`,
    "",
    `Modello: \`${config.model}\` · tetto applicativo: ${eur(report.capMicro)} · speso (costo reale calcolato dai token): ${eur(report.spentMicro)} · chiamate al provider: ${report.providerCalls} · bloccate dal tetto: ${report.stoppedByCap}`,
    "",
    "| Brief | Esito | Costo | Token (in/out) | Tempo |",
    "|---|---|---|---|---|",
    ...report.rows.map((r) => `| ${r.name} | ${r.source}${r.reason ? ` (${r.reason})` : ""} | ${eur(r.costMicro)} | ${r.inputTokens ?? "-"}/${r.outputTokens ?? "-"} | ${(r.ms / 1000).toFixed(1)} s |`),
    ""
  ];
  for (const r of report.rows) {
    lines.push(`## ${r.name}`, "", `Esito: **${r.source}**${r.reason ? ` — ${r.reason}` : ""}${r.problems?.length ? ` — problemi: ${r.problems.join("; ")}` : ""}`, "", "### Motore locale", "", r.local, "");
    if (r.ai) lines.push("### Rielaborato con AI", "", r.ai, "");
  }
  return lines.join("\n");
}

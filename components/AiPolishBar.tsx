"use client";

export type AiSourceState = { kind: "local" | "ai" | "fallback"; note: string };
export type AiCreditsState = { balance: number; cost: number; buyUrl: string } | null;

export function AiPolishBar({ available, busy, source, onImprove, scope, dark, credits }: { available: boolean; busy: boolean; source: AiSourceState; onImprove: () => void; scope?: string; dark?: boolean; credits?: AiCreditsState }) {
  const insufficient = Boolean(credits && credits.cost > 0 && credits.balance < credits.cost);
  const muted = dark ? "text-white/70" : "text-slate-600";
  return (
    <div className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${dark ? "border-white/15 bg-white/[.06]" : "border-slate-200 bg-white"}`} data-testid="source-bar">
      <div>
        <p className={`text-sm font-black ${dark ? "text-white" : "text-slate-900"}`} data-testid="source-label">
          {source.kind === "ai" ? "Rielaborato con AI" : source.kind === "fallback" ? "Motore locale (ripiego)" : "Motore locale"}
        </p>
        {source.note ? <p className={`mt-1 text-sm leading-6 ${muted}`}>{source.note}</p> : null}
        {available && credits ? (
          <p className={`mt-1 text-sm leading-6 ${muted}`} data-testid="credits-info">
            {insufficient
              ? "Crediti AI esauriti. Il motore locale resta sempre disponibile e gratuito."
              : `Rielaborazione AI: ${credits.cost} ${credits.cost === 1 ? "credito" : "crediti"} · Disponibili: ${credits.balance}`}
          </p>
        ) : null}
      </div>
      {available && source.kind !== "ai" ? (
        insufficient ? (
          credits?.buyUrl ? (
            <a
              className={`inline-flex min-h-12 w-full items-center justify-center rounded-2xl px-5 text-sm font-bold transition sm:w-auto ${dark ? "bg-white text-slate-950 hover:bg-slate-200" : "bg-slate-950 text-white hover:bg-slate-800"}`}
              data-testid="buy-credits"
              href={credits.buyUrl}
              rel="noopener"
              target="_blank"
            >
              Acquista crediti
            </a>
          ) : null
        ) : (
          <button
            className={`inline-flex min-h-12 w-full items-center justify-center rounded-2xl px-5 text-sm font-bold transition disabled:opacity-60 sm:w-auto ${dark ? "bg-white text-slate-950 hover:bg-slate-200" : "bg-slate-950 text-white hover:bg-slate-800"}`}
            disabled={busy}
            onClick={onImprove}
            type="button"
          >
            {busy ? "Sto rielaborando..." : scope ? `Migliora con AI: ${scope}` : "Migliora con AI"}
          </button>
        )
      ) : null}
    </div>
  );
}

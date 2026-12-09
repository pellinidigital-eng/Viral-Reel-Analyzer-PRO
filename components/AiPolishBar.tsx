"use client";

export type AiSourceState = { kind: "local" | "ai" | "fallback"; note: string };

export function AiPolishBar({ available, busy, source, onImprove, scope, dark }: { available: boolean; busy: boolean; source: AiSourceState; onImprove: () => void; scope?: string; dark?: boolean }) {
  return (
    <div className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${dark ? "border-white/15 bg-white/[.06]" : "border-slate-200 bg-white"}`} data-testid="source-bar">
      <div>
        <p className={`text-sm font-black ${dark ? "text-white" : "text-slate-900"}`} data-testid="source-label">
          {source.kind === "ai" ? "Rielaborato con AI" : source.kind === "fallback" ? "Motore locale (ripiego)" : "Motore locale"}
        </p>
        {source.note ? <p className={`mt-1 text-sm leading-6 ${dark ? "text-white/70" : "text-slate-600"}`}>{source.note}</p> : null}
      </div>
      {available && source.kind !== "ai" ? (
        <button
          className={`inline-flex min-h-12 w-full items-center justify-center rounded-2xl px-5 text-sm font-bold transition disabled:opacity-60 sm:w-auto ${dark ? "bg-white text-slate-950 hover:bg-slate-200" : "bg-slate-950 text-white hover:bg-slate-800"}`}
          disabled={busy}
          onClick={onImprove}
          type="button"
        >
          {busy ? "Sto rielaborando..." : scope ? `Migliora con AI: ${scope}` : "Migliora con AI"}
        </button>
      ) : null}
    </div>
  );
}

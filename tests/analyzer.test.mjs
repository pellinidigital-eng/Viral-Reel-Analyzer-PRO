import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeContent, sampleInputs } from "../lib/analyzer.ts";

test("the brief and words containing CTA terms do not count as calls to action", () => {
  const result = analyzeContent({
    ...sampleInputs[0],
    idea: "Prenota una consulenza",
    script: "La domanda più frequente riguarda un progetto già approvato. Mostra una prova concreta.",
    caption: "Il progetto approvato."
  });
  assert.equal(result.flags.weakCta, true);
  assert.ok(result.signals.some((signal) => signal.endsWith("Assenza CTA")));
});

test("an explicit CTA in the script or caption is recognized", () => {
  for (const fields of [
    { script: "Apri con un esempio concreto. Salva il video.", caption: "" },
    { script: "Apri con un esempio concreto.", caption: "Prenota una consulenza." }
  ]) {
    const result = analyzeContent({ ...sampleInputs[0], ...fields });
    assert.equal(result.flags.weakCta, false);
  }
});

test("missing captions and unmeasured retention do not invent evidence", () => {
  for (const input of sampleInputs) {
    const result = analyzeContent({ ...input, caption: "" });
    assert.ok(!result.signals.some((signal) => signal.includes("Coerenza caption/script")));
    assert.doesNotMatch(result.retentionEstimate, /\d+%|secondo \d+/);
    assert.ok(result.hooks.every((hook) => !/\d+%/.test(hook)));
  }
});

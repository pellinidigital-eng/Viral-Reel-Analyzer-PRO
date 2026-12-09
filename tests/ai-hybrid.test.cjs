const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const root = path.join(__dirname, "..");
require.extensions[".ts"] = (m, f) => m._compile(ts.transpileModule(fs.readFileSync(f, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, f);
const orig = Module._resolveFilename;
Module._resolveFilename = function (r, ...a) { if (r.startsWith("@/")) r = path.join(root, r.slice(2)); return orig.call(this, r, ...a); };
const lib = (n) => require(path.join(root, "lib", n));
const { runPolish, parsePolishBody } = lib("ai/polish.ts");
const { collectFields, applyFields } = lib("ai/fields.ts");
const { createSimulatedProvider } = lib("ai/providers.ts");
const { loadAiConfig } = lib("ai/config.ts");
const { estimateMaxCostMicro, typicalCostMicro } = lib("ai/cost.ts");
const { AI_SPEC } = lib("ai/spec.ts");
const { VIRAL_SELECTORS } = lib("ai/selectors.ts");
const SELECTORS = VIRAL_SELECTORS;

const { analyzeContent } = lib("analyzer.ts");
function buildCase() {
  const input = { platform: "Instagram Reel", duration: "30 sec", contentType: "Educativo", idea: "Come nasce una tazza fatta a mano", script: "Questo impasto riposa due giorni prima del tornio. Poi ogni tazza viene smaltata a mano e cotta. Trovi i pezzi disponibili nel link in bio.", caption: "Dal tornio alla tazza", niche: "Ceramiche artigianali", target: "chi ama pezzi unici", goal: "Vendite dal negozio" };
  return { brief: input, local: analyzeContent(input) };
}

const on = loadAiConfig({ PD_AI_ENABLED: "true", OPENAI_API_KEY: "test", PD_AI_MODEL: "test-model", PD_AI_PRICE_IN_MICRO_PER_MTOK: "250000", PD_AI_PRICE_OUT_MICRO_PER_MTOK: "2000000" });
const off = loadAiConfig({});
const budget = (log, reject) => ({
  async reserve(est) { log.push(["reserve", est]); return reject ? { ok: false, reason: reject } : { ok: true }; },
  async settle(actual, outcome) { log.push(["settle", actual, outcome]); }
});
const LEADS = ["Ecco", "Pensa", "Immagina", "Ti serve", "Guarda", "Succede", "Parti da qui", "Tieni", "Per oggi", "Nota", "Ricorda", "Vai"];
// Simulazione di una riscrittura: aperture diverse e nome dell'offerta limitato a poche menzioni (come chiede il prompt).
const polished = (fields) => {
  const offer = String(buildCase().brief[AI_SPEC.offerKey]).toLowerCase();
  let seen = 0;
  const dedupe = (text) => offer.length < 6 ? text : text.split(new RegExp(offer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi")).reduce((acc, part, i) => i === 0 ? part : acc + (++seen <= 3 ? offer : "questa proposta") + part, "");
  return JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v], i) => [k, `${LEADS[i % LEADS.length]} ${["alfa", "beta", "gamma", "delta", "sigma"][i % 5]}${"abcdefghijklmnopqrstuvwxyz"[i % 26]}: ${dedupe(v)}`])) });
};

function setup() {
  const { brief, local } = buildCase();
  const fields = collectFields(local, SELECTORS, AI_SPEC.maxFields);
  const body = parsePolishBody({ brief, fields }, AI_SPEC);
  return { brief, local, fields, body };
}

test("il caso di prova produce campi e un corpo valido", () => {
  const { fields, body } = setup();
  assert.ok(Object.keys(fields).length >= 3, "pochi campi");
  assert.ok(Object.keys(fields).length <= AI_SPEC.maxFields);
  assert.ok(body, "corpo non valido");
});

test("AI spenta: nessuna chiamata, nessuna prenotazione", async () => {
  const { body } = setup();
  const log = []; let calls = 0;
  const r = await runPolish({ spec: AI_SPEC, body, config: off, provider: createSimulatedProvider(() => { calls += 1; return "{}"; }), budget: budget(log) });
  assert.equal(r.source, "local"); assert.equal(r.reason, "ai_disabled"); assert.equal(calls, 0); assert.equal(log.length, 0);
});

test("risposta valida: source ai, struttura invariata, budget coerente", async () => {
  const { local, fields, body } = setup();
  const log = [];
  const r = await runPolish({ spec: AI_SPEC, body, config: on, provider: createSimulatedProvider((req) => polished(fields), { inputTokens: 3000, outputTokens: 2500 }), budget: budget(log) });
  assert.equal(r.source, "ai", JSON.stringify(r.problems) + r.reason);
  const merged = applyFields(local, r.result);
  assert.equal(JSON.stringify(Object.keys(merged)), JSON.stringify(Object.keys(local)));
  assert.notEqual(JSON.stringify(merged), JSON.stringify(local));
  assert.deepEqual(log.map((x) => x[0]), ["reserve", "settle"]);
  assert.ok(log[1][1] <= log[0][1] && log[1][2] === "ai");
  assert.equal(r.costMicro, Math.ceil((3000 * on.priceInMicroPerMTok + 2500 * on.priceOutMicroPerMTok) / 1e6));
});

test("fallback locale etichettato: errore, JSON non valido, claim inventati, numeri nuovi", async () => {
  const { fields, body } = setup();
  const first = Object.keys(fields)[0];
  const mut = (fn) => () => { const o = JSON.parse(polished(fields)); fn(o.fields); return JSON.stringify(o); };
  const cases = [
    ["provider_error", () => { throw new Error("rete"); }],
    ["invalid_output", () => "non e json"],
    ["invalid_output", mut((f) => { for (const k of Object.keys(f)) delete f[k]; })],
    ["quality_check_failed", mut((f) => { f[first] += " Risultati garantiti al 100%."; })],
    ["quality_check_failed", mut((f) => { f[first] += " Scegliono 7777 persone."; })],
    ["quality_check_failed", mut((f) => { f[first] += " Come intelligenza artificiale non posso."; })]
  ];
  for (const [reason, handler] of cases) {
    const log = [];
    const r = await runPolish({ spec: AI_SPEC, body, config: on, provider: createSimulatedProvider(handler), budget: budget(log) });
    assert.equal(r.source, "local-fallback"); assert.equal(r.reason, reason);
    assert.deepEqual(r.result, fields);
    assert.deepEqual(log[1], ["settle", reason === "provider_error" ? log[0][1] : log[1][1], "fallback_charged"]);
  }
});

test("limiti persistenti: budget rifiutato senza chiamare il provider", async () => {
  const { body } = setup();
  for (const reason of ["user_daily_calls", "user_daily_budget", "site_monthly_budget", "no_credits", "in_progress", "wordpress_unavailable"]) {
    let calls = 0;
    const r = await runPolish({ spec: AI_SPEC, body, config: on, provider: createSimulatedProvider(() => { calls += 1; return "{}"; }), budget: budget([], reject = reason) });
    assert.equal(r.source, "local-fallback"); assert.equal(r.reason, reason); assert.equal(calls, 0);
  }
});

test("corpo della richiesta: limiti e campi sconosciuti", () => {
  const { brief, fields } = setup();
  assert.equal(parsePolishBody({ brief, fields: { "a b": "x" } }, AI_SPEC), null);
  assert.equal(parsePolishBody({ brief, fields: {} }, AI_SPEC), null);
  assert.equal(parsePolishBody({ brief, fields: { x: "y".repeat(1300) } }, AI_SPEC), null);
  const many = Object.fromEntries(Array.from({ length: AI_SPEC.maxFields + 1 }, (_, i) => ["f" + i, "testo valido numero"]));
  assert.equal(parsePolishBody({ brief, fields: many }, AI_SPEC), null);
  assert.equal(parsePolishBody({ brief: {}, fields }, AI_SPEC), null);
  const ignoredKey = parsePolishBody({ brief: { ...brief, secret: "x" }, fields }, AI_SPEC);
  assert.ok(ignoredKey && !("secret" in ignoredKey.brief));
});

test("costi: stima massima sotto il tetto WordPress, costo tipico per generazione", () => {
  const { fields, body } = setup();
  const inChars = JSON.stringify(fields).length + 2200;
  const est = estimateMaxCostMicro("x".repeat(inChars), { ...on, maxOutputTokens: AI_SPEC.maxOutputTokens });
  assert.ok(est >= 1 && est <= 500000, String(est));
  const typical = typicalCostMicro(Math.ceil(inChars / 3), Math.ceil(JSON.stringify(fields).length / 3), on);
  console.log(`# ${AI_SPEC.tool}: campi=${Object.keys(fields).length}, stima massima=${est} micro-EUR, costo tipico=${typical} micro-EUR`);
  assert.ok(typical < 15000, "costo tipico oltre 1,5 centesimi");
  assert.ok(body);
});

test("configurazione incompleta: AI spenta senza modello, prezzi o chiave", () => {
  const full = { PD_AI_ENABLED: "true", OPENAI_API_KEY: "test", PD_AI_MODEL: "test-model", PD_AI_PRICE_IN_MICRO_PER_MTOK: "250000", PD_AI_PRICE_OUT_MICRO_PER_MTOK: "2000000" };
  assert.equal(loadAiConfig(full).enabled, true);
  for (const k of ["PD_AI_MODEL", "PD_AI_PRICE_IN_MICRO_PER_MTOK", "PD_AI_PRICE_OUT_MICRO_PER_MTOK", "OPENAI_API_KEY"]) {
    const env = { ...full }; delete env[k];
    const c = loadAiConfig(env);
    assert.equal(c.enabled, false, k);
    assert.ok(c.configProblems.length > 0, k);
  }
  assert.equal(loadAiConfig({ ...full, PD_AI_PRICE_IN_MICRO_PER_MTOK: "abc" }).enabled, false);
  assert.equal(loadAiConfig({ ...full, PD_AI_PRICE_OUT_MICRO_PER_MTOK: "0" }).enabled, false);
  assert.equal(loadAiConfig({ ...full, PD_AI_REASONING_EFFORT: "turbo" }).enabled, false);
  assert.equal(loadAiConfig({ ...full, PD_AI_ENABLED: "false" }).enabled, false);
});

test("ragionamento: inviato al provider solo se configurato", async () => {
  const { body, fields } = setup();
  const seen = [];
  const provider = createSimulatedProvider((req) => { seen.push(req.reasoningEffort); return polished(fields); });
  await runPolish({ spec: AI_SPEC, body, config: on, provider, budget: budget([]) });
  await runPolish({ spec: AI_SPEC, body, config: { ...on, reasoningEffort: "low" }, provider, budget: budget([]) });
  assert.deepEqual(seen, [undefined, "low"]);
});

test("errore 4xx del provider: nessun costo, chiamata rilasciata; timeout: stima mantenuta", async () => {
  const { body } = setup();
  const log = [];
  await runPolish({ spec: AI_SPEC, body, config: on, provider: createSimulatedProvider(() => { throw new Error("openai_http_400"); }), budget: budget(log) });
  assert.deepEqual(log[1], ["settle", 0, "failed"]);
  const log2 = [];
  await runPolish({ spec: AI_SPEC, body, config: on, provider: createSimulatedProvider(() => { throw new Error("openai_http_503"); }), budget: budget(log2) });
  assert.deepEqual(log2[1], ["settle", log2[0][1], "fallback_charged"]);
});

test("fallback qualita: il costo reale resta, i crediti tornano al cliente", async () => {
  const { body, fields } = setup();
  const log = [];
  const r = await runPolish({ spec: AI_SPEC, body, config: on, provider: createSimulatedProvider(() => JSON.stringify({ fields: Object.fromEntries(Object.keys(fields).map((k) => [k, "x"])) })), budget: budget(log) });
  assert.equal(r.source, "local-fallback");
  assert.equal(log[1][2], "fallback_charged");
  assert.ok(log[1][1] > 0 && log[1][1] <= log[0][1]);
});

test("collaudo privato: il tetto applicativo ferma le chiamate prima che partano, una alla volta", async () => {
  const { runTrial, createTrialBudget } = lib("ai/trial.ts");
  const { body, fields } = setup();
  let calls = 0;
  const provider = createSimulatedProvider(() => { calls += 1; return polished(fields); }, { inputTokens: 3000, outputTokens: 2500 });
  const mk = (name) => ({ name, local: () => "", render: () => "", run: (b, p) => runPolish({ spec: AI_SPEC, body, config: on, provider: p, budget: b }) });
  let est = 0;
  await runPolish({ spec: AI_SPEC, body, config: on, provider, budget: { async reserve(e) { est = e; return { ok: false, reason: "probe" }; }, async settle() {} } });
  calls = 0;
  const none = await runTrial({ cases: [mk("a"), mk("b")], provider, capMicro: est - 1, config: on });
  assert.equal(calls, 0); assert.equal(none.providerCalls, 0); assert.equal(none.stoppedByCap, 2); assert.equal(none.spentMicro, 0);
  const one = await runTrial({ cases: [mk("a"), mk("b"), mk("c")], provider, capMicro: est + 1, config: on });
  assert.equal(calls, 1); assert.ok(one.spentMicro > 0 && one.spentMicro <= est + 1); assert.ok(one.stoppedByCap >= 1);
  const { budget } = createTrialBudget(est * 3, 5);
  assert.equal((await budget.reserve(est)).ok, true);
  assert.deepEqual(await budget.reserve(est), { ok: false, reason: "trial_busy" });
  await assert.rejects(() => runTrial({ cases: [mk("a")], provider, capMicro: 1000, config: loadAiConfig({}) }), /Configurazione incompleta/);
});

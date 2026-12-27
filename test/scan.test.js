"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { scan } = require("../src/scan");
const { applyFixes } = require("../src/fix");

const FIXTURE = path.join(__dirname, "fixture");
const today = "2026-12-19";

test("finds retired IDs inside string literals only", () => {
  const f = scan(FIXTURE, { today }).filter((x) => x.kind === "model");
  const ids = f.map((x) => x.model.id);
  assert.ok(ids.includes("gpt-3.5-turbo"));
  assert.ok(ids.includes("claude-3-5-sonnet-20241022"));
  assert.ok(!ids.includes("gpt-4"), "comment mention must be ignored");
  const tr = f.find((x) => x.match === "gpt-4o-transcribe");
  assert.equal(tr.model.id, "gpt-4o-transcribe", "gpt-4o-transcribe is its own model, not gpt-4o");
  assert.equal(tr.fixable, false);
});

test("marks tests as passive and not fixable", () => {
  const t = scan(FIXTURE, { today }).find((x) => x.file === "tests/test_app.py");
  assert.equal(t.passive, true);
  assert.equal(t.fixable, false);
});

test("flags a stale per-1K price but leaves a correct one alone", () => {
  const p = scan(FIXTURE, { today }).filter((x) => x.kind === "price");
  assert.equal(p.length, 1);
  assert.equal(p[0].key, "output_cost_per_1k");
  assert.equal(p[0].expected, "0.0006");
});

test("--fix swaps model IDs and never touches prices", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "modelbot-"));
  fs.cpSync(FIXTURE, dir, { recursive: true });
  applyFixes(dir, scan(dir, { today }));
  const src = fs.readFileSync(path.join(dir, "src/app.py"), "utf8");
  assert.match(src, /model="gpt-5.6-terra"/);
  assert.match(src, /"claude-sonnet-5-5"/);
  assert.match(src, /0\.0009/, "price untouched");
  assert.match(src, /gpt-4o-transcribe/, "unrelated model untouched");
  assert.match(fs.readFileSync(path.join(dir, "tests/test_app.py"), "utf8"), /gpt-4o/, "tests untouched");
});

test("every deprecation entry has a replacement priced in the data", () => {
  const { deprecations, prices } = require("../src/scan");
  for (const m of deprecations.models) {
    assert.ok(m.replacement, `${m.id} has no replacement`);
    // gpt-transcribe is billed per minute and has no token price in the table.
    if (m.replacement === "gpt-transcribe") continue;
    assert.ok(prices[m.replacement], `replacement ${m.replacement} for ${m.id} missing from prices.json`);
  }
});

test("flags fine-tuned IDs on retired bases but never rewrites them", () => {
  const ft = scan(FIXTURE, { today }).filter((x) => x.file === "src/finetune.py");
  assert.deepEqual(ft.map((x) => [x.line, x.model.id, x.fineTuned, x.fixable]), [
    [1, "gpt-4o-mini", true, false],
    [2, "gpt-3.5-turbo", true, false],
  ]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "modelbot-ft-"));
  fs.cpSync(FIXTURE, dir, { recursive: true });
  const before = fs.readFileSync(path.join(dir, "src/finetune.py"), "utf8");
  applyFixes(dir, scan(dir, { today }));
  assert.equal(fs.readFileSync(path.join(dir, "src/finetune.py"), "utf8"), before);
});

test("matches LiteLLM provider prefixes but not URL paths", () => {
  const f = scan(FIXTURE, { today }).filter((x) => x.file === "src/litellm.yaml");
  assert.deepEqual(f.map((x) => [x.line, x.model.id]), [
    [4, "claude-3-5-haiku-latest"],
    [7, "claude-3-5-haiku-20241022"],
  ]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "modelbot-prefix-"));
  fs.cpSync(FIXTURE, dir, { recursive: true });
  applyFixes(dir, scan(dir, { today }));
  const out = fs.readFileSync(path.join(dir, "src/litellm.yaml"), "utf8");
  assert.match(out, /model: anthropic\/claude-haiku-4-5-20251001\n/);
  assert.match(out, /vercel_ai_gateway\/anthropic\/claude-haiku-4-5-20251001/);
  assert.match(out, /models\/gpt-4o$/m);
});

test("reports and fixes dated snapshots, and keeps look-alike models out", () => {
  const { deprecations } = require("../src/scan");
  const snapshots = deprecations.models.flatMap((m) => (m.snapshots || []).map((s) => [s, m.id]));
  assert.ok(snapshots.some(([s]) => s === "gpt-4o-2024-08-06"));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "modelbot-snap-"));
  const others = ["gpt-5.4-mini", "gpt-5.1-foo", "gpt-image-2.6-flare", "gpt-realtime-2.1", "gemini-2.5-flash-lite"];
  fs.writeFileSync(path.join(dir, "app.py"), [...snapshots.map(([s]) => s), ...others].map((s) => `m = "${s}"`).join("\n"));
  const f = scan(dir, { today });
  assert.deepEqual(f.map((x) => [x.match, x.model.id]), snapshots);
  applyFixes(dir, f);
  const out = fs.readFileSync(path.join(dir, "app.py"), "utf8");
  const manual = new Set(deprecations.models.filter((m) => m.manual).map((m) => m.id));
  for (const [s, id] of snapshots) if (!manual.has(id)) assert.ok(!out.includes(`"${s}"`), `${s} not replaced`);
  for (const s of others) assert.ok(out.includes(`"${s}"`), `${s} must be untouched`);
});

test("every model ID matches exactly one entry, and replacements are current", () => {
  const { deprecations, compiled } = require("../src/scan");
  const hits = (line) => compiled.filter((m) => { m.re.lastIndex = 0; return m.re.test(line); }).map((m) => m.id);
  for (const m of deprecations.models) {
    for (const id of [m.id, ...(m.snapshots || [])]) assert.deepEqual(hits(`model="${id}"`), [m.id], id);
    assert.deepEqual(hits(`model="${m.replacement}"`), [], `replacement ${m.replacement} is itself retired`);
  }
});

test("bare o1/o3 count only as a model value", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "modelbot-o3-"));
  fs.writeFileSync(path.join(dir, "a.py"), 'call(model="o3")\npollutants = ["o3", "no2"]\nc = {"model": "o1"}\n');
  assert.deepEqual(scan(dir, { today }).map((x) => [x.line, x.model.id]), [[1, "o3"], [3, "o1"]]);
});

test("--fix leaves models that need more than an ID swap", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "modelbot-manual-"));
  const src = 'speak(model="tts-1")\nhear(model="whisper-1")\nthink(model="o3-pro")\n';
  fs.writeFileSync(path.join(dir, "a.py"), src);
  const f = scan(dir, { today });
  assert.equal(f.length, 3);
  assert.ok(f.every((x) => !x.fixable && x.model.hint));
  applyFixes(dir, f);
  assert.equal(fs.readFileSync(path.join(dir, "a.py"), "utf8"), src);
});

test("an announced shutdown counts as shut down after its date", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "modelbot-date-"));
  fs.writeFileSync(path.join(dir, "a.py"), 'call(model="gpt-4o")\n');
  const status = (day) => scan(dir, { today: day })[0].model.status;
  assert.equal(status("2027-01-14"), "deprecated");
  assert.equal(status("2027-01-15"), "shutdown");
});

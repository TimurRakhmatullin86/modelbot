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
  assert.ok(!f.some((x) => x.match.startsWith("gpt-4o-transcribe")), "gpt-4o-transcribe is a different model");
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

"use strict";
// Finds retired / soon-retired LLM model IDs and stale hardcoded token prices.
const fs = require("fs");
const path = require("path");

const DATA = path.join(__dirname, "..", "data");
const deprecations = require(path.join(DATA, "deprecations.json"));
const prices = require(path.join(DATA, "prices.json")).models;

const SCAN_EXT = new Set([".py", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".json", ".yaml", ".yml", ".toml", ".env.example", ".go", ".rb", ".java", ".kt", ".rs", ".cs", ".php"]);
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "vendor", ".venv", "venv", "__pycache__", ".next", "coverage", "site-packages"]);
const LOCKFILES = /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|Cargo\.lock|uv\.lock)$/;
// Files where an old ID is often legitimate: catalogs, price tables, tests, changelogs, docs.
const PASSIVE_PATH = /(^|\/)(tests?|__tests__|spec|fixtures?|docs?|examples?\/legacy|migrations?)(\/|$)|(\.test\.|\.spec\.|_test\.|test_)|CHANGELOG|(models?|pricing|prices?|catalog|registry)\.(json|ya?ml|py|ts|js)$/i;

// LiteLLM-style provider prefixes ("anthropic/claude-3-5-haiku-latest"). Other slashes are
// skipped so URL and file paths that happen to contain a model name are not reported.
const PROVIDER_PREFIX = "(?:openai|anthropic|azure|azure_ai|bedrock|vertex_ai|gemini|openrouter|vercel_ai_gateway|litellm_proxy|together_ai|groq|deepinfra|fireworks_ai)/";
const compiled = deprecations.models.map((m) => ({
  ...m,
  re: new RegExp(`(?:(?<![\\w.\\-/])|(?<=(?<![\\w.\\-])${PROVIDER_PREFIX}))${m.pattern}(?![\\w.\\-])`, "g"),
}));

// Cheap first pass: most lines name no model at all, so skip the per-model checks for them.
const anyModel = new RegExp(deprecations.models.map((m) => `(?:${m.pattern})`).join("|"));

// Fine-tuned IDs such as "ft:gpt-4o-mini-2024-07-18:org::abc123" stop working when their
// base model is shut down. They are reported but never rewritten: swapping in the base
// model's replacement would silently drop the fine-tune.
const FT_RE = /(?<![\w.\-])ft:([a-z0-9][a-z0-9.\-]*):[^"'`\s]*/gi;
const DATE_SUFFIX = /-(\d{4}-\d{2}-\d{2}|\d{4})$/;
const anchored = compiled.map((m) => ({ m, re: new RegExp(`^(?:${m.pattern})$`) }));

function baseModel(base) {
  for (const b of [base, base.replace(DATE_SUFFIX, "")]) {
    const hit = anchored.find((a) => a.re.test(b));
    if (hit) return hit.m;
  }
  return null;
}

// A "deprecated" entry becomes "shutdown" once its date has passed, without a data release.
function atDate(m, today) {
  return m.status === "deprecated" && m.date && m.date < today ? { ...m, status: "shutdown" } : m;
}

function walk(root, out = []) {
  for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
    const p = path.join(root, ent.name);
    if (ent.isDirectory()) {
      if (!SKIP_DIRS.has(ent.name)) walk(p, out);
    } else if (ent.isFile()) {
      const ext = path.extname(ent.name).toLowerCase();
      if ((SCAN_EXT.has(ext) || ent.name.endsWith(".env.example")) && !LOCKFILES.test(ent.name)) out.push(p);
    }
  }
  return out;
}

// Only count a match that sits inside a string literal (or a YAML/TOML value).
function inStringContext(line, idx, ext) {
  if ([".yaml", ".yml", ".toml"].includes(ext) || ext === ".example") return true;
  const before = line.slice(0, idx);
  const quotes = (before.match(/["'`]/g) || []).length;
  return quotes % 2 === 1;
}

const PRICE_KEY = /([A-Za-z_]*(?:cost|price)[A-Za-z0-9_]*)["']?\s*[:=]\s*([0-9]*\.?[0-9]+(?:e-?[0-9]+)?)/gi;

function unitOf(key) {
  const k = key.toLowerCase();
  if (/1k|thousand|per_k(?!_)|_k_/.test(k)) return 1e3;
  if (/1m|million|per_m(?!_)|mtok/.test(k)) return 1e6;
  if (/per_token|pertoken/.test(k)) return 1;
  return null; // unknown unit: report only
}
function sideOf(key) {
  const k = key.toLowerCase();
  if (/cache|cached/.test(k)) return null;
  if (/input|prompt|in_|_in\b/.test(k)) return "in";
  if (/output|completion|out_|_out\b/.test(k)) return "out";
  return null;
}

function fmt(n) {
  return Number(n.toPrecision(6)).toString();
}

function scanFile(file, root, today) {
  const rel = path.relative(root, file).split(path.sep).join("/");
  const ext = path.extname(file).toLowerCase();
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch { return []; }
  if (text.length > 2_000_000 || text.includes("\u0000")) return [];
  const passive = PASSIVE_PATH.test(rel);
  const lines = text.split("\n");
  const findings = [];
  let lastModel = null; // most recent model id seen, for price checks
  lines.forEach((line, i) => {
    if (anyModel.test(line)) for (const m of compiled) {
      m.re.lastIndex = 0;
      let mm;
      while ((mm = m.re.exec(line))) {
        if (!inStringContext(line, mm.index, ext)) continue;
        if (line.slice(0, mm.index).endsWith("ft:")) continue; // handled below
        findings.push({
          kind: "model", file: rel, line: i + 1, match: mm[0], model: atDate(m, today), passive,
          fixable: !passive && Boolean(m.replacement) && !m.manual,
        });
      }
    }
    FT_RE.lastIndex = 0;
    let ft;
    while ((ft = FT_RE.exec(line))) {
      if (!inStringContext(line, ft.index, ext)) continue;
      const m = baseModel(ft[1].toLowerCase());
      if (m) findings.push({ kind: "model", file: rel, line: i + 1, match: ft[0], model: atDate(m, today), passive, fineTuned: true, fixable: false });
    }
    const idMatch = line.match(/["']([a-z0-9][a-z0-9.\-:]{2,60})["']/i);
    if (idMatch && prices[idMatch[1]]) lastModel = { id: idMatch[1], line: i };
    if (!lastModel || i - lastModel.line > 6) return;
    PRICE_KEY.lastIndex = 0;
    let pm;
    while ((pm = PRICE_KEY.exec(line))) {
      const side = sideOf(pm[1]);
      const unit = unitOf(pm[1]);
      if (!side) continue;
      const current = prices[lastModel.id][side];
      const found = parseFloat(pm[2]);
      if (unit == null) {
        // Try to guess: compare against per-1M and per-1K.
        const ok = [1e6, 1e3, 1].some((u) => near(found, current * u / 1e6));
        if (!ok) findings.push({ kind: "price", file: rel, line: i + 1, model: lastModel.id, key: pm[1], found, unit: null, current, passive, fixable: false });
        continue;
      }
      const expected = current * unit / 1e6;
      if (!near(found, expected)) {
        findings.push({ kind: "price", file: rel, line: i + 1, model: lastModel.id, key: pm[1], found, expected: fmt(expected), unit, current, passive, fixable: false });
      }
    }
  });
  return findings;
}

function near(a, b) {
  if (b === 0) return a === 0;
  return Math.abs(a - b) / b < 0.01;
}
function daysBetween(a, b) {
  return Math.round((new Date(b) - new Date(a)) / 86400000);
}

function scan(root, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const files = walk(root);
  return files.flatMap((f) => scanFile(f, root, today));
}

module.exports = { scan, scanFile, compiled, prices, deprecations, daysBetween };

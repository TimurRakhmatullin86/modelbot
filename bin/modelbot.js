#!/usr/bin/env node
"use strict";
const path = require("path");
const { scan } = require("../src/scan");
const { applyFixes } = require("../src/fix");
const { markdown, when } = require("../src/report");

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const VALUE_FLAGS = ["--fail-on", "--today", "--prefix"];
const opt = (n, d) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : d;
};

if (flag("-h") || flag("--help")) {
  console.log(`modelbot [dir] [--fix] [--json] [--markdown] [--annotations] [--fail-on shutdown|deprecated|none]

Finds retired LLM model IDs and stale hardcoded token prices.
  --fix        replace retired IDs with their replacement (prices are never rewritten)
  --json       machine-readable findings
  --markdown   report as Markdown (for PR bodies and job summaries)
  --fail-on    exit 1 if a non-test finding has this status or worse (default: shutdown)`);
  process.exit(0);
}

const dir = args.find((a, i) => !a.startsWith("-") && !VALUE_FLAGS.includes(args[i - 1]));
const root = path.resolve(dir || ".");
const today = opt("--today", new Date().toISOString().slice(0, 10));
const findings = scan(root, { today });

if (flag("--json")) {
  const plain = findings.map(({ model, ...f }) =>
    f.kind === "model"
      ? { ...f, model: model.id, fineTuned: Boolean(f.fineTuned), status: model.status, date: model.date, replacement: model.replacement, source: model.source }
      : { ...f, model });
  console.log(JSON.stringify(plain, null, 2));
} else if (flag("--annotations")) {
  // GitHub Actions workflow commands: shows inline warnings on the PR diff.
  for (const f of findings) {
    if (f.passive) continue;
    const msg = f.kind === "model"
      ? (f.fineTuned
        ? `Fine-tuned model ${f.match} is built on ${f.model.id}, which ${when(f.model, today)}. It stops working with its base model; retrain on a current base (for example ${f.model.replacement}, if it supports fine-tuning). Source: ${f.model.source}`
        : `${f.model.id} ${when(f.model, today)}. Replacement: ${f.model.replacement}. Source: ${f.model.source}`)
      : `Hardcoded price for ${f.model} (${f.key}=${f.found}) differs from current list price ${f.expected ?? f.current + " per 1M tokens"}`;
    const level = f.kind === "model" && f.model.status !== "deprecated" ? "error" : "warning";
    const file = path.posix.join(opt("--prefix", "."), f.file);
    console.log(`::${level} file=${file},line=${f.line},title=modelbot::${msg}`);
  }
} else if (flag("--markdown")) {
  console.log(markdown(findings, { today, mode: flag("--fix") ? "pr" : "warn" }));
} else {
  for (const f of findings) {
    if (f.kind === "model") {
      console.log(`${f.file}:${f.line}  ${f.fineTuned ? `${f.match} (fine-tuned on ${f.model.id})` : f.model.id}  ${when(f.model, today)}  -> ${f.fineTuned ? `retrain on ${f.model.replacement}` : f.model.replacement}${f.passive ? "  (test/catalog)" : ""}`);
    } else {
      console.log(`${f.file}:${f.line}  price ${f.model} ${f.key}=${f.found}  current ${f.expected ?? f.current + " per 1M"}`);
    }
  }
  if (!findings.length) console.log("modelbot: no retired models or stale prices found");
}

if (flag("--fix")) {
  const changed = applyFixes(root, findings);
  console.error(`modelbot: updated ${changed.length} file(s)`);
}

const failOn = opt("--fail-on", "shutdown");
const rank = { rerouted: 2, shutdown: 2, deprecated: 1 };
const need = { shutdown: 2, deprecated: 1, none: 99 }[failOn] ?? 2;
process.exitCode = findings.some((f) => f.kind === "model" && !f.passive && rank[f.model.status] >= need) ? 1 : 0;

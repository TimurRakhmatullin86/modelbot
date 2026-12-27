#!/usr/bin/env node
"use strict";
// Builds site/index.html: an LLM model shutdown calendar and a price table, from data/*.json.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const dep = require(path.join(root, "data", "deprecations.json"));
const prices = require(path.join(root, "data", "prices.json"));
const today = process.argv[2] || new Date().toISOString().slice(0, 10);

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const days = (d) => Math.round((new Date(d) - new Date(today)) / 86400000);
const usd = (n) => (n == null ? "-" : "$" + Number(n.toPrecision(4)));

const upcoming = dep.models.filter((m) => m.date && days(m.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
const past = dep.models.filter((m) => !upcoming.includes(m)).sort((a, b) => (b.date || "").localeCompare(a.date || ""));

function row(m) {
  const p = prices.models[m.replacement];
  const status = m.status === "rerouted" ? "silently rerouted" : m.date && days(m.date) >= 0 ? `in ${days(m.date)} days` : "shut down";
  return `<tr><td><code>${esc(m.id)}</code></td><td>${esc(m.provider)}</td><td>${esc(m.date || m.note || "")}</td>` +
    `<td class="${days(m.date) >= 0 ? "soon" : "gone"}">${esc(status)}</td><td><code>${esc(m.replacement)}</code>${m.hint ? `<br><small>${esc(m.hint)}</small>` : ""}</td>` +
    `<td>${p ? `${usd(p.in)} / ${usd(p.out)}` : "-"}</td><td><a href="${esc(m.source)}" rel="noopener">source</a></td></tr>`;
}

const MAIN = ["openai", "anthropic", "gemini", "vertex_ai-language-models", "mistral", "deepseek", "xai", "groq"];
const priceRows = Object.entries(prices.models)
  .filter(([, v]) => MAIN.includes(v.provider) && (v.in > 0 || v.out > 0))
  .sort((a, b) => a[0].localeCompare(b[0]))
  .map(([id, v]) => `<tr><td><code>${esc(id)}</code></td><td>${esc(v.provider)}</td><td>${usd(v.in)}</td><td>${usd(v.out)}</td><td>${esc(v.deprecation_date || "")}</td></tr>`)
  .join("\n");

const head = `<tr><th>Model</th><th>Provider</th><th>Shutdown</th><th>Status</th><th>Replacement</th><th>Replacement price in / out per 1M</th><th></th></tr>`;

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>LLM model shutdown calendar and prices · modelbot</title>
<meta name="description" content="Which OpenAI, Anthropic and Google models shut down next, what replaces them, and current token prices. Updated ${esc(today)}.">
<style>
:root{--fg:#1b1b1f;--muted:#666;--bg:#fff;--line:#e5e5ea;--soon:#b45309;--gone:#b91c1c;--accent:#6d28d9}
@media (prefers-color-scheme:dark){:root{--fg:#ececf1;--muted:#a1a1aa;--bg:#111114;--line:#2a2a30;--soon:#f59e0b;--gone:#f87171;--accent:#a78bfa}}
body{font:15px/1.5 system-ui,-apple-system,sans-serif;color:var(--fg);background:var(--bg);max-width:1100px;margin:0 auto;padding:24px}
h1{font-size:28px;margin:0 0 4px}h2{margin-top:36px}p.lead{color:var(--muted);margin-top:0}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line)}
th{position:sticky;top:0;background:var(--bg)}code{font-size:13px}.soon{color:var(--soon);font-weight:600}.gone{color:var(--gone)}
a{color:var(--accent)}pre{background:var(--line);padding:12px;border-radius:8px;overflow:auto}
input{padding:6px 10px;width:260px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--fg)}
</style></head><body>
<h1>LLM model shutdown calendar</h1>
<p class="lead">Which models stop working next, what to switch to, and what it costs. Updated ${esc(today)}. Data: <a href="data/deprecations.json">deprecations.json</a>, <a href="data/prices.json">prices.json</a>.</p>

<h2>Find these in your repo automatically</h2>
<p><strong><a href="check.html">Check a GitHub repo now</a></strong>: paste owner/repo and see every retired model ID it still uses. Runs in your browser.</p>
<p>Still on <code>gpt-4o</code>? Read <a href="gpt-4o-shutdown.html">what stops working on January 14 and what to change besides the model name</a>.</p>
<p><a href="https://github.com/marketplace/actions/modelbot-retired-ai-models-and-stale-prices">Install modelbot from the GitHub Marketplace</a>. Free, open source, read-only by default.</p>
<pre>name: modelbot
on: { schedule: [{ cron: "0 6 * * 1" }], pull_request: {} }
permissions: { contents: read }
jobs:
  modelbot:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: TimurRakhmatullin86/modelbot@v0.1.4
        with: { mode: warn }   # report only; nothing in the repo changes</pre>
<p>Or run once: <code>npx modelbot .</code></p>

<h2>Shutting down next</h2>
<table>${head}${upcoming.map(row).join("\n")}</table>

<h2>Already shut down or rerouted</h2>
<table>${head}${past.map(row).join("\n")}</table>

<h2>Current token prices (USD per 1M tokens)</h2>
<p><input id="q" placeholder="Filter models" aria-label="Filter models"></p>
<table id="prices"><tr><th>Model</th><th>Provider</th><th>Input</th><th>Output</th><th>Deprecation date</th></tr>
${priceRows}</table>

<p class="lead" style="margin-top:32px">Open source: <a href="https://github.com/TimurRakhmatullin86/modelbot">modelbot</a> and <a href="https://github.com/TimurRakhmatullin86/llm-price">llm-price</a> (<a href="https://timurrakhmatullin86.github.io/llm-price/">full price table, 5,000+ models</a>). Prices from the public LiteLLM table; shutdown dates from provider deprecation pages. Found a mistake? Open an issue.</p>
<script>
document.getElementById("q").addEventListener("input", (e) => {
  const q = e.target.value.toLowerCase();
  for (const tr of document.querySelectorAll("#prices tr:not(:first-child)")) tr.style.display = tr.textContent.toLowerCase().includes(q) ? "" : "none";
});
</script>
</body></html>
`;

fs.mkdirSync(path.join(root, "site", "data"), { recursive: true });
fs.writeFileSync(path.join(root, "site", "index.html"), html);
const llms = `# modelbot

> Dependabot for LLMs. A GitHub Action and CLI that finds retired or soon-retired AI model IDs (OpenAI, Anthropic, Google) and stale hardcoded token prices in code, and reports the shutdown date, provider notice and replacement. Read-only by default; optional PR mode swaps model IDs. Free, MIT, no dependencies.

## Install
- GitHub Action: \`uses: TimurRakhmatullin86/modelbot@v0.1.4\` (inputs: mode warn|pr, path, fail-on none|deprecated|shutdown)
- CLI: \`npx modelbot .\`
- [Check a repo in the browser](https://timurrakhmatullin86.github.io/modelbot/check.html?repo=owner/repo): lists retired model IDs in any public GitHub repo, no install
- [gpt-4o shutdown on January 14, 2027](https://timurrakhmatullin86.github.io/modelbot/gpt-4o-shutdown.html): what stops working, and which parameters to change when moving to gpt-6-luna

## Data
- [Shutdown calendar](https://timurrakhmatullin86.github.io/modelbot/): upcoming and past LLM model shutdowns with replacements
- [deprecations.json](https://timurrakhmatullin86.github.io/modelbot/data/deprecations.json): model id, provider, status, shutdown date, replacement, source URL
- [prices.json](https://timurrakhmatullin86.github.io/modelbot/data/prices.json): USD per 1M tokens, refreshed daily
- [Full price table, 5,000+ models](https://timurrakhmatullin86.github.io/llm-price/)

## Next shutdowns (as of ${today})
${upcoming.map((m) => `- ${m.id} (${m.provider}): ${m.date}, replace with ${m.replacement}`).join("\n")}

## Docs
- [README](https://github.com/TimurRakhmatullin86/modelbot#readme)
- [Census method](https://github.com/TimurRakhmatullin86/modelbot/blob/main/docs/census.md)
`;
fs.writeFileSync(path.join(root, "site", "llms.txt"), llms);
// Static pages kept in site-src/ (site/ is generated and not committed).
for (const f of fs.readdirSync(path.join(root, "site-src"))) fs.copyFileSync(path.join(root, "site-src", f), path.join(root, "site", f));
for (const f of ["deprecations.json", "prices.json"]) fs.copyFileSync(path.join(root, "data", f), path.join(root, "site", "data", f));
console.log(`site/index.html: ${upcoming.length} upcoming, ${past.length} past, price rows: ${priceRows.split("\n").length}`);

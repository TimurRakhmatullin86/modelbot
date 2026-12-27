"use strict";
const { daysBetween } = require("./scan");

function when(m, today) {
  if (m.status === "rerouted") return `silently rerouted since ${m.date}`;
  if (!m.date) return m.note || "retired";
  const d = daysBetween(today, m.date);
  return d < 0 ? `shut down ${m.date}` : `shuts down ${m.date} (in ${d} days)`;
}

// Models marked "manual" need more than an ID swap, so they are reported but never rewritten.
function advice(m) {
  return `${m.replacement}${m.hint ? ` (${m.hint})` : ""}`;
}

function unitName(u) {
  return u === 1e6 ? "per 1M tokens" : u === 1e3 ? "per 1K tokens" : "per token";
}

function markdown(findings, { today, mode = "warn" } = {}) {
  const models = findings.filter((f) => f.kind === "model");
  const prices = findings.filter((f) => f.kind === "price");
  const out = [`## modelbot: ${models.length} retired model reference(s), ${prices.length} stale price(s)`, ""];
  if (models.length) {
    out.push("| Model | Status | Replacement | Where |", "|---|---|---|---|");
    const grouped = new Map();
    for (const f of models) {
      const key = f.fineTuned ? `${f.model.id} (fine-tuned)` : f.model.id;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(f);
    }
    for (const [id, list] of grouped) {
      const m = list[0].model;
      const where = list.slice(0, 5).map((f) => `\`${f.file}:${f.line}\`${f.passive ? " (test/catalog)" : ""}`).join("<br>") +
        (list.length > 5 ? `<br>+${list.length - 5} more` : "");
      out.push(`| \`${id}\` | [${when(m, today)}](${m.source}) | ${list[0].fineTuned ? `retrain on \`${m.replacement || "a current model"}\`` : `\`${m.replacement || "-"}\`${m.hint ? ` (${m.hint})` : ""}`} | ${where} |`);
    }
    out.push("");
  }
  if (prices.length) {
    out.push("### Hardcoded prices that differ from current list prices", "", "| Model | Where | In code | Current |", "|---|---|---|---|");
    for (const p of prices) {
      const cur = p.unit ? `${p.expected} (${unitName(p.unit)})` : `$${p.current} per 1M tokens`;
      out.push(`| \`${p.model}\` | \`${p.file}:${p.line}\` \`${p.key}\` | ${p.found} | ${cur} |`);
    }
    out.push("", "Current prices: LiteLLM public price table, also served by [llm-price](https://github.com/TimurRakhmatullin86/llm-price). modelbot flags prices and never rewrites them.");
  }
  if (mode === "warn" && models.some((f) => f.fixable)) {
    out.push("", "Set `mode: pr` to let modelbot open one PR that swaps these IDs to the replacements.");
  }
  return out.join("\n");
}

module.exports = { markdown, when, advice };

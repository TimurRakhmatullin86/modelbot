#!/usr/bin/env node
"use strict";
// Rebuilds data/prices.json from the public LiteLLM price table (same source format llm-price uses).
// Keeps bare provider model IDs only (no "azure/..." style routes).
const fs = require("fs");
const path = require("path");

const URL = "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json";

async function main() {
  const res = await fetch(URL);
  if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
  const raw = await res.json();
  const models = {};
  for (const [id, v] of Object.entries(raw)) {
    if (id === "sample_spec" || id.includes("/") || v.input_cost_per_token == null) continue;
    models[id] = {
      in: +(v.input_cost_per_token * 1e6).toPrecision(6),
      out: +((v.output_cost_per_token || 0) * 1e6).toPrecision(6),
      provider: v.litellm_provider || null,
    };
    if (v.deprecation_date) models[id].deprecation_date = v.deprecation_date;
  }
  const out = {
    source: "LiteLLM model_prices_and_context_window.json",
    unit: "USD per 1M tokens",
    updated: new Date().toISOString().slice(0, 10),
    models,
  };
  fs.writeFileSync(path.join(__dirname, "..", "data", "prices.json"), JSON.stringify(out));
  console.log(`prices.json: ${Object.keys(models).length} models`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

#!/usr/bin/env node
"use strict";
// Generates renovate/preset.json from data/deprecations.json.
// Renovate then opens "replace <old model> with <new model>" PRs on its own schedule.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const dep = require(path.join(root, "data", "deprecations.json"));
const DATASOURCE = "llm-models";

// Only models whose replacement is a plain ID swap ("manual" ones are report-only), and only exact IDs (no regex patterns), so every match has a rule.
const models = dep.models.filter((m) => m.replacement && !m.manual);
// Dated snapshots ("gpt-4o-2024-08-06") shut down with the model they belong to.
// "contextual" IDs ("o3") are too short to match in any quoted string, so only their snapshots are listed.
const idsOf = (m) => [...(m.contextual ? [] : [m.id]), ...(m.snapshots || [])];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Longest first so "gpt-4o-mini" wins over "gpt-4o".
const alternation = models.flatMap(idsOf).map(esc).sort((a, b) => b.length - a.length).join("|");

const fileMatch = ["\\.(py|js|mjs|cjs|ts|tsx|jsx|go|rb|java|kt|rs|cs|php)$", "\\.(ya?ml|toml|json)$", "(^|/)\\.env\\.example$"];
const ignorePaths = ["**/node_modules/**", "**/test/**", "**/tests/**", "**/__tests__/**", "**/fixtures/**", "**/docs/**", "**/*.lock", "**/package-lock.json"];

const manager = (quote, extra = "") => ({
  customType: "regex",
  description: `modelbot: retired LLM model IDs in ${quote === '"' ? "double" : "single"}-quoted strings${extra}`,
  managerFilePatterns: fileMatch.map((f) => `/${f}/`),
  matchStrings: [`${quote}(?<depName>${alternation})${quote}`],
  datasourceTemplate: `custom.${DATASOURCE}`,
  currentValueTemplate: "1.0.0",
  versioningTemplate: "loose",
  autoReplaceStringTemplate: `${quote}{{{newName}}}${quote}`,
});

const yamlManager = {
  customType: "regex",
  description: "modelbot: retired LLM model IDs as unquoted YAML values",
  managerFilePatterns: ["/\\.ya?ml$/"],
  matchStrings: [`(?<prefix>:[ \\t]+)(?<depName>${alternation})(?<suffix>[ \\t]*(?:#[^\\n]*)?(?:\\r?\\n|$))`],
  datasourceTemplate: `custom.${DATASOURCE}`,
  currentValueTemplate: "1.0.0",
  versioningTemplate: "loose",
  autoReplaceStringTemplate: "{{{prefix}}}{{{newName}}}{{{suffix}}}",
};

const preset = {
  $schema: "https://docs.renovatebot.com/renovate-schema.json",
  description: `modelbot: replace retired LLM model IDs with the provider's recommended replacement. Data: https://github.com/TimurRakhmatullin86/modelbot (updated ${dep.updated}).`,
  ignorePaths,
  customDatasources: {
    [DATASOURCE]: {
      description: "Static placeholder release so Renovate can resolve model IDs; the real data is the replacement rules below.",
      defaultRegistryUrlTemplate: "https://raw.githubusercontent.com/TimurRakhmatullin86/modelbot/main/renovate/model-release.json",
      format: "json",
    },
  },
  customManagers: [manager('"'), manager("'"), yamlManager],
  packageRules: [
    {
      description: "modelbot: group all model replacements into one PR",
      matchDatasources: [`custom.${DATASOURCE}`],
      groupName: "retired LLM models",
      commitMessageTopic: "LLM model {{depName}}",
      prBodyNotes: [
        "Model IDs replaced with the provider's recommended replacement by the [modelbot](https://github.com/TimurRakhmatullin86/modelbot) Renovate preset. Newer models can reject parameters such as `temperature`, so run your tests or evals before merging.",
      ],
    },
    ...models.map((m) => ({
      description: `${m.id}: ${m.status}${m.date ? " " + m.date : ""}. Source: ${m.source}`,
      matchDatasources: [`custom.${DATASOURCE}`],
      matchPackageNames: idsOf(m),
      replacementName: m.replacement,
      replacementVersion: "1.0.0",
    })),
  ],
};

fs.mkdirSync(path.join(root, "renovate"), { recursive: true });
fs.writeFileSync(path.join(root, "renovate", "preset.json"), JSON.stringify(preset, null, 2) + "\n");
fs.writeFileSync(path.join(root, "renovate", "model-release.json"), JSON.stringify({ releases: [{ version: "1.0.0" }] }, null, 2) + "\n");
console.log(`renovate/preset.json: ${models.length} replacement rules`);

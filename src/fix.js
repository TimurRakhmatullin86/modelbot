"use strict";
// Opt-in: rewrite retired model IDs to their replacement. Prices are never rewritten.
const fs = require("fs");
const path = require("path");

function applyFixes(root, findings, { statuses = ["shutdown", "rerouted", "deprecated"] } = {}) {
  const byFile = new Map();
  for (const f of findings) {
    if (f.kind !== "model" || !f.fixable) continue;
    if (!statuses.includes(f.model.status)) continue;
    if (!byFile.has(f.file)) byFile.set(f.file, []);
    byFile.get(f.file).push(f);
  }
  const changed = [];
  for (const [rel, list] of byFile) {
    const abs = path.join(root, rel);
    const lines = fs.readFileSync(abs, "utf8").split("\n");
    for (const f of list) {
      const re = new RegExp(f.model.re.source, "g");
      lines[f.line - 1] = lines[f.line - 1].replace(re, f.model.replacement);
    }
    fs.writeFileSync(abs, lines.join("\n"));
    changed.push(rel);
  }
  return changed;
}

module.exports = { applyFixes };

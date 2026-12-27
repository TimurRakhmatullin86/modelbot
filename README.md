# modelbot

[![CI](https://github.com/TimurRakhmatullin86/modelbot/actions/workflows/ci.yml/badge.svg)](https://github.com/TimurRakhmatullin86/modelbot/actions/workflows/ci.yml) [![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/TimurRakhmatullin86/modelbot/badge)](https://scorecard.dev/viewer/?uri=github.com/TimurRakhmatullin86/modelbot) [![CodeQL](https://github.com/TimurRakhmatullin86/modelbot/actions/workflows/codeql.yml/badge.svg)](https://github.com/TimurRakhmatullin86/modelbot/actions/workflows/codeql.yml) [![GitHub Marketplace](https://img.shields.io/badge/Marketplace-modelbot-blue?logo=github)](https://github.com/marketplace/actions/modelbot-retired-ai-models-and-stale-prices) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Dependabot for LLMs.** modelbot finds retired and soon-to-retire AI model IDs in your code (OpenAI, Anthropic, Google) and hardcoded token prices that no longer match list prices. It tells you the shutdown date, links the provider's notice, and names the replacement. If you opt in, it opens one PR that swaps the IDs.

It works next to Dependabot and Renovate. They update packages; modelbot updates the model strings and prices those tools don't look at.

Shutdown calendar and price table: **https://timurrakhmatullin86.github.io/modelbot/** · Install from the [GitHub Marketplace](https://github.com/marketplace/actions/modelbot-retired-ai-models-and-stale-prices)

## Why

- `gpt-4o`, `gpt-4o-mini`, `gpt-4.1` and `gpt-4.1-mini` shut down on **2027-01-14**. `claude-opus-4-5` follows on 2027-01-22.
- `gemini-2.5-flash` and `gemini-2.5-pro` have been silently rerouted to other models, at other prices, since 2026-12-01.
- A December 2026 scan of public GitHub found 873 active repos with 20+ stars that still call already-shut-down models in code, and 967 counting models with an announced shutdown date. [Method](docs/census.md).

## GitHub Action

```yaml
# .github/workflows/modelbot.yml
name: modelbot
on:
  pull_request:
  schedule:
    - cron: "0 6 * * 1" # Mondays
permissions:
  contents: read
jobs:
  modelbot:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: TimurRakhmatullin86/modelbot@v0.1.4
        with:
          mode: warn       # report only; see below for mode: pr
          fail-on: none    # none (default) | deprecated | shutdown
```

- **`mode: warn`** adds inline annotations on the diff and a table to the job summary. Nothing in your repo changes.
- **`mode: pr`** also opens one grouped PR, `Replace retired LLM model IDs`, and keeps updating it on later runs. It needs `contents: write` and `pull-requests: write`; warn mode needs only `contents: read`.
- **Some replacements are more than an ID swap** (`tts-1`, `whisper-1`, `o3-pro`, image models). Those are reported with a hint and never rewritten.
- **Prices are never rewritten.** They are flagged with the current list price so you can decide.
- **Fine-tuned models are flagged, never rewritten.** An ID like `ft:gpt-4o-mini-2024-07-18:org::abc` stops working when its base model shuts down, but swapping in a new base would drop the fine-tune, so modelbot only warns and suggests a base to retrain on.
- Tests, fixtures, docs and model catalogs are reported as `(test/catalog)` and never edited.

## CLI

```sh
npx modelbot .                 # list findings
npx modelbot . --markdown      # report for a PR or issue
npx modelbot . --json
npx modelbot . --fix           # swap retired IDs in code (not tests, not prices)
npx modelbot . --fail-on shutdown
```

Example:

```
src/app.py:5   gpt-3.5-turbo  shut down 2026-10-23  -> gpt-6-luna
src/app.py:4   gpt-4o  shuts down 2027-01-14 (in 26 days)  -> gpt-6-luna
src/app.py:8   price gpt-4o-mini output_cost_per_1k=0.0009  current 0.0006
```

## pre-commit

```yaml
# .pre-commit-config.yaml
repos:
  - repo: https://github.com/TimurRakhmatullin86/modelbot
    rev: v0.1.4
    hooks:
      - id: modelbot
```

The commit is blocked only when code uses a model that is already shut down. To block on announced shutdowns too, add `args: [--fail-on, deprecated]`.

## Renovate preset

Already use Renovate? Add one line and Renovate opens a grouped "retired LLM models" PR with the provider's recommended replacements, on its own schedule:

```json
{
  "extends": ["github>TimurRakhmatullin86/modelbot//renovate/preset"]
}
```

The preset is generated from `data/deprecations.json` and matches model IDs in quoted strings (Python, JS/TS, Go, Java and others) and in unquoted YAML values. Tests, fixtures and docs are ignored. Prices are not touched.

## How it decides

- A model ID counts only inside a string literal (or a YAML/TOML value), so comments and prose are skipped. `gpt-4o-transcribe` is not mistaken for `gpt-4o`.
- Price checks look at keys like `input_cost_per_1k`, `output_price_per_million` or `prompt_cost_per_token` within a few lines of a known model ID, and compare against the right unit.
- Data lives in [`data/deprecations.json`](data/deprecations.json) (shutdown dates, replacements, provider links) and [`data/prices.json`](data/prices.json) (USD per 1M tokens, from the public LiteLLM table, the same data [llm-price](https://github.com/TimurRakhmatullin86/llm-price) serves). Both files are plain JSON, so other tools can read them.

Replacements are suggestions. A newer model can behave differently with your prompts, so review the PR and run your evals before merging.

## Security and trust

- **Read-only by default.** In `mode: warn` the Action only reads your checkout and writes annotations and a job summary. It needs no write permissions: `permissions: contents: read` is enough.
- Write access (`contents: write`, `pull-requests: write`) is needed only if you opt in to `mode: pr`. The PR goes to a branch, `modelbot/model-updates`, and never to your default branch.
- No dependencies, no network calls and no telemetry at run time. Everything runs from the files in this repository: `bin/`, `src/` and `data/`, under 300 lines you can read.
- Pin the Action to a full commit SHA for the strongest guarantee, for example `uses: TimurRakhmatullin86/modelbot@<commit-sha> # v0.1.4`. Dependabot keeps SHA pins up to date.
- Every workflow here uses SHA-pinned actions and least-privilege permissions. [OpenSSF Scorecard](https://scorecard.dev/viewer/?uri=github.com/TimurRakhmatullin86/modelbot) and CodeQL run on every push.
- npm releases are published from GitHub Actions with [provenance](https://docs.npmjs.com/generating-provenance-statements). Check them with `npm audit signatures`.
- Report a vulnerability: see [SECURITY.md](SECURITY.md).

## Contributing

A shutdown date is wrong or missing? Open a PR to `data/deprecations.json` with a link to the provider's notice.

## License

MIT

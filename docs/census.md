# Census: retired LLM model IDs in public GitHub code

Date of the scan: **2026-12-18**. This page explains how the numbers quoted in the modelbot README were produced. It reports aggregate counts only.

## What was searched

- **Model list.** 39 model IDs from OpenAI, Anthropic and Google that were either already shut down or had an announced shutdown date on 2026-12-18. Shutdown dates and statuses were checked against each provider's deprecation page on that day. The same IDs and matching patterns are in [`data/deprecations.json`](../data/deprecations.json), which has since gained `gpt-4.1`, `gpt-5` and `gpt-5-nano`.
- **Query.** GitHub code search, one query per model ID and file type: `"<model-id>" extension:<ext>`, for `py`, `ts`, `js`, `json`, `yaml` and `md`.
- **Sample size.** The first page of results (up to 100 files) per query, so at most 600 files per model ID. GitHub code search caps results and does not sort by repository popularity, so this is a sample, not a full count.

## Filters

1. **Confirm the match.** Each hit's text fragment had to match the model's regular expression, which uses word boundaries so that, for example, `gpt-4o-transcribe` does not count as `gpt-4o`. Hits whose fragment did not match were dropped.
2. **No forks.**
3. **Repository metadata** (stars, last push date, archived flag) came from the GitHub repository search API.
4. **Active** means not archived, with a push in the 90 days before the scan (on or after 2026-09-19).
5. **Code, not docs.** For the target counts below, files ending in `.md`, `.mdx`, `.txt`, `.rst` or `.ipynb` were excluded, as were paths containing `/test` or `example`.
6. **Call site vs catalog.** Each remaining file was classified by its path. Paths that look like price tables, model catalogs, registries, locale files, specs or tests (pattern: `pric|cost|token|catalog|registry|lifecycle|locale|i18n|models?.(json|yaml|ts|js|py)|model_(list|info|map|data|config)|spec.|test`) count as **catalog**, because an old ID there is often legitimate. Everything else counts as **call site or default**. This is a heuristic based on the path and can be wrong in both directions.

## Results

| Measure | Count |
|---|---|
| Confirmed matching files in the sample | 24,206 |
| Distinct repositories | 13,738 |
| Active repositories (push in last 90 days, not archived) | 2,703 |
| Active, 20+ stars | 1,519 |
| Active, 100+ stars | 846 |
| Active, 1,000+ stars | 233 |
| **Active, 20+ stars, model ID at a call site or default (code, not docs or tests)** | **967** |
| of which 100+ stars | 532 |
| of which 1,000+ stars | 144 |
| Same, counting only models already shut down on 2026-12-18 | 873 (138 with 1,000+ stars) |

The 967 figure includes models with an announced but not yet reached shutdown date, such as `gpt-4o` and `gpt-4o-mini` (2027-01-14) and `claude-opus-4-5` (2027-01-22). The 873 figure counts only models that had already stopped working on the scan date.

## Hardcoded prices

A separate code search on 2026-12-18 for common price key names (`cost_per_1k`, `price_per_1k`, `input_cost_per_million`) reported about 40,000 matching files. That is the search index's own estimate, not a verified count.

## Limitations

- Code search returns a capped, unsorted sample, so some large repositories are missing and the counts are lower bounds for the sample, not totals for GitHub.
- The call-site classification uses file paths only. Before changing any file, a person should read it.
- A repository was counted once per threshold even if it uses several retired IDs.
- Star counts and push dates are as of the scan date.

## Reproducing

Run the same queries with the GitHub CLI, for example:

```sh
gh api -X GET search/code -f q='"gpt-3.5-turbo" extension:py' -f per_page=100 \
  -H 'Accept: application/vnd.github.text-match+json'
```

Then drop forks, confirm each fragment with the pattern from `data/deprecations.json`, look up repository metadata with `search/repositories` (`repo:owner/name` terms, up to about 95 per query), and apply the filters above. Results will drift as repositories change and as the search index updates.

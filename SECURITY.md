# Security policy

## Reporting a vulnerability

Please report security issues privately through GitHub: **Security → Report a vulnerability** on
https://github.com/TimurRakhmatullin86/modelbot/security/advisories/new

Do not open a public issue for a vulnerability. You will get a reply within 7 days.

## Supported versions

Only the latest release gets fixes.

## What this project does and does not do

- No runtime dependencies. All data ships as JSON files in the package.
- No network calls at runtime. Only the scheduled data-refresh scripts in `scripts/` fetch public price data, and only in this repository's own CI.
- No telemetry.
- npm releases are built in GitHub Actions and published with npm provenance (Sigstore), so you can check that a package came from this repository: `npm audit signatures`.

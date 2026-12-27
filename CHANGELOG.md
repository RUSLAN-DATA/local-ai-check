# Changelog

## 0.4.1 — 2026-12-27

- Fix silent no-op when run via npx/global bin. The CLI now starts even when the executable is named `local-ai-check` without a `.js` suffix.

## 0.4.0 — 2026-12-27

- Fix `--min-score` so a score that meets the threshold exits 0, including in the GitHub Action.
- Pass Action inputs through environment variables instead of interpolating them into the shell command.
- Allow only public HTTP and HTTPS URLs. Block localhost, private and link-local addresses, and redirects into a local network. Limit redirects and response size.
- Treat robots.txt HTTP errors other than 404 as unknown access, not as allowed. Check crawler access for sitemap paths as well as the homepage.
- Require a useful `llms.txt`, a FAQPage with real questions and answers, a parseable sitemap, usable Open Graph URLs, and a fuller LocalBusiness address for the existing score.
- Reject unknown CLI flags, validate `--min-score` as 0-100, escape JSON-LD output, and sync `package-lock.json`.

## 0.3.0 — 2026-12-26

- Add owner-friendly audit and generate notes with `--lang de|en|ru`. The original `audit` and `generate` commands stay compatible; new behaviour is opt-in through flags and commands.
- Add `--format text|html|pdf|json`. HTML is a self-contained printable report. JSON uses format version `1.0.0`. Local PDF generation is not included; the HTML report has a print button.
- Add `compare` to score your site against competitors and list what your site is missing.
- Add `badge` to write a static `badge.svg` plus Markdown and HTML snippets.
- Add a GitHub Action with `url`, `lang`, and `min-score`.
- Warn, without deducting points, about a weak phone number, an address without city or postal code, missing opening hours, a schema name that does not match the page, missing Google Maps or social links, and for Person a missing job title or LinkedIn/GitHub link.
- Add `--history` to store scores in `.local-ai-check-history.json` and show the change since the last run. The tool has no telemetry.

## 0.2.0 — 2026-12-26

Thanks to Jean-Claude Müller and Thivjan Subasharan for the public critique and concrete suggestions.

- Check `OAI-SearchBot` as a required ChatGPT search crawler, and report `ChatGPT-User` and `CCBot` as recommended crawlers. The robots.txt report now names each blocked crawler.
- `generate` reads an existing `robots.txt`, leaves foreign rules untouched, appends only missing AI crawler Allow blocks, and warns when general `Disallow` rules may conflict with bot-specific groups.
- Accept complete `Person` JSON-LD as an equal alternative to `LocalBusiness`. FAQPage scoring is unchanged.
- Warn, without deducting points, when schema `name` is empty, `telephone` does not look like a phone number, or `url` does not match the audited domain.
- Document that `llms.txt` is a structured card for AI systems and, according to Google, does not improve ranking in regular Google search. A high score means technical readiness for AI search, not a guarantee that ChatGPT or Perplexity will recommend the company.

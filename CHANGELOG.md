# Changelog

## 0.5.1 — 2026-12-27

- Investigate a 0.5.0 report that public HTTPS audits scored 0/100 with `Client network socket disconnected before secure TLS connection was established`. On a direct connection, published 0.5.0 still audited `https://example.com` and `https://www.bavarialab.de` correctly. Two real 0.5.0 gaps remain: the client pinned only the first DNS address, and it ignored `HTTP_PROXY` / `HTTPS_PROXY`.
- Try the next validated address when a connection fails before TLS, including IPv4 after a refusing IPv6 address. Some hosts publish IPv6 first; if that path failed, 0.5.0 could score 0/100 even when IPv4 worked.
- Keep DNS-rebinding protection: connect only to a validated public IP, send the original Host header and TLS server name, and verify the certificate against the hostname.
- Honour `HTTP_PROXY` / `HTTPS_PROXY` with CONNECT to the pinned target IP. Do not let the proxy re-resolve the target hostname.

## 0.5.0 — 2026-12-27

- Match robots.txt `*` wildcards and `$` end anchors. When Allow and Disallow both match, the longest rule wins; on equal length, Allow wins.
- Read sitemap indexes, follow at most 5 child sitemaps and 500 page URLs, and do not follow nested indexes. Robots checks use real page paths.
- Validate sitemap XML as well-formed `urlset` or `sitemapindex` documents with a bounded in-repo validator. The project stays dependency-free. A missing sitemap namespace is still accepted.
- Split schema reporting into structure, completeness, and data quality. Numeric scoring is unchanged.
- Pin the validated DNS address for the first request and every redirect, while keeping the original Host header and TLS server name.
- Cap robots rules, line length, and sitemap URLs. Warn when a sitemap is truncated. Ignore sitemap URLs on other hosts.
- Pass the normalised generate URL into starter files. Validate history entries, cap history size, and write the history file atomically.
- Apply `compare --min-score` to the first site. Match company names with Unicode letters and numbers.
- Treat robots.txt 4xx as unavailable and allowed by the robots standard; treat 5xx and timeouts as unconfirmed. Distinguish 404, 403, 5xx, timeout, and wrong format for `llms.txt` and sitemaps.
- Warn when `llms.txt` looks like generic Markdown. Score stays 15 when the file still has a heading, a link, and enough lines.
- Decode response bodies from Content-Type charset, then HTML meta charset, then UTF-8, including Windows-1252 and ISO-8859-1.
- Audit up to 3 service pages from the sitemap as a separate report section. This does not change the main score.
- Keep the default CLI bin test offline. Live site checks stay outside the default suite.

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

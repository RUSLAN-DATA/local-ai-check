# Changelog

## 0.2.0 — 2026-12-26

Thanks to Jean-Claude Müller and Thivjan Subasharan for the public critique and concrete suggestions.

- Check `OAI-SearchBot` as a required ChatGPT search crawler, and report `ChatGPT-User` and `CCBot` as recommended crawlers. The robots.txt report now names each blocked crawler.
- `generate` reads an existing `robots.txt`, leaves foreign rules untouched, appends only missing AI crawler Allow blocks, and warns when general `Disallow` rules may conflict with bot-specific groups.
- Accept complete `Person` JSON-LD as an equal alternative to `LocalBusiness`. FAQPage scoring is unchanged.
- Warn, without deducting points, when schema `name` is empty, `telephone` does not look like a phone number, or `url` does not match the audited domain.
- Document that `llms.txt` is a structured card for AI systems and, according to Google, does not improve ranking in regular Google search. A high score means technical readiness for AI search, not a guarantee that ChatGPT or Perplexity will recommend the company.

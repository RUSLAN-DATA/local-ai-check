# local-ai-check

A free offline check that tells a local business owner whether ChatGPT, Gemini, and Perplexity can find and understand the website.

```bash
npx local-ai-check https://bavariagloss.de --lang de --format html
```

The default `npx local-ai-check <url>` command still prints the technical English report. Add `--lang de`, `--lang ru`, or `--format html` when you want a report a shop owner can read, send, or print.

Example owner report:

```text
Website-Check für KI-Assistenten
https://example.com

Punktzahl: 70/100
Geprüft am 2026-12-26

🔴 Antworten auf häufige Kundenfragen (0/10) — fehlt
   Die KI sieht keine Antworten auf häufige Fragen Ihrer Kunden.
   Fügen Sie einen Block mit Fragen und Antworten ein, zum Beispiel zu Öffnungszeiten, Preisen, Parken und Terminen. (etwa 40 Minuten)
```

- npm: [https://www.npmjs.com/package/local-ai-check](https://www.npmjs.com/package/local-ai-check)
- GitHub: [https://github.com/RUSLAN-DATA/local-ai-check](https://github.com/RUSLAN-DATA/local-ai-check)

llms.txt is a structured card for AI systems; according to Google it does not improve ranking in regular Google search. A high score means the site is technically ready for AI search, not a guarantee that ChatGPT or Perplexity will recommend the company. There is no telemetry: the tool does not send audit results anywhere.

## Install

```bash
npm install -g local-ai-check
```

Or run it without installing:

```bash
npx local-ai-check https://example.com
```

Node.js 18 or newer is required.

## Owner report

```bash
npx local-ai-check https://example.com --lang de
npx local-ai-check https://example.com --lang ru --format html
npx local-ai-check https://example.com --format json
```

`--lang de|en|ru` writes the report in plain language: what the result means for customers, what to do, and about how long it takes. German is the main language for the local market, English is the default for the new owner formats, and Russian is for Russian-speaking owners.

`--format text|html|pdf|json`:

- `text`: owner report when `--lang` or a non-text format is used; otherwise the original technical report
- `html`: one self-contained file, `local-ai-check-report.html`, with a large score, traffic lights, a priority fix list, and the date
- `pdf`: local PDF generation is not included, because a reliable PDF engine would be a heavy extra dependency. The tool writes the same HTML file with a print button so you can print or save as PDF in the browser
- `json`: machine output with format version `1.0.0`

`--history` appends the result to `.local-ai-check-history.json` next to the command and shows the change since the last run. Nothing is uploaded.

## Compare with competitors

```bash
npx local-ai-check compare mein-salon.de nachbar-salon.de anderer-salon.de --lang de
```

The table shows every check for every site, who is ahead, and what your site is missing compared with the strongest competitor. `--min-score` applies to your site, the first URL, and exits with code 2 when that score is below the threshold.

## Score badge

```bash
npx local-ai-check badge https://example.com
```

This writes a static `badge.svg` plus Markdown and HTML snippets. The badge is useful because a customer or partner can see the current AI-readiness score without opening a developer tool.

Example:

![local-ai-check 100/100](docs/example-badge.svg)

```markdown
[![local-ai-check 100/100](badge.svg)](https://example.com)
```

## GitHub Action

```yaml
- uses: RUSLAN-DATA/local-ai-check@v0.5.1
  with:
    url: https://example.com
    lang: de
    min-score: 70
```

The action runs the audit, writes the score to the job summary, and fails when the score is below `min-score`. A score that meets the threshold succeeds even if it is not 100.

Only public HTTP and HTTPS URLs are fetched. Localhost, private IP addresses, and redirects into a local network are rejected.

## Security

The CLI resolves each hostname, rejects private addresses, and connects to a validated IP while keeping the original Host header and TLS server name. Certificate checks use the original hostname, not the IP. If the first validated address fails before TLS, the CLI tries the next validated address, including IPv4 after IPv6. That closes the DNS-rebinding gap between lookup and connect for this local tool. The remaining risk is mainly relevant when auditing untrusted URLs on a machine inside a private network. A future server version must keep the same address pinning.

If `HTTPS_PROXY` or `HTTP_PROXY` is set, the CLI opens an HTTP CONNECT tunnel to the already validated target IP. It does not ask the proxy to resolve the target hostname. `NO_PROXY` is honoured. Node's global `fetch` does not use these variables unless the runtime enables env proxy support.

## Checks

| Check | Points |
| --- | ---: |
| `/llms.txt` | 15 |
| `robots.txt` allows GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended | 20 |
| schema.org `LocalBusiness` JSON-LD with name, address, telephone, and url, or `Person` JSON-LD with name, jobTitle, url, and email or telephone | 20 |
| `FAQPage` schema with at least one question and answer | 10 |
| `/sitemap.xml` with valid XML and absolute URLs | 10 |
| Meta description | 10 |
| Open Graph (`og:title`, `og:description`, `og:url`, `og:image`) | 15 |

Schema quality warnings do not change the score. They cover a phone that does not look like a phone, an address without city or postal code, missing opening hours, a schema name that does not match the page, missing Google Maps or social `sameAs` links, and for Person a missing job title or LinkedIn/GitHub link. The schema section also reports structure, completeness, and data quality separately. A future release may weight data quality. 100/100 means technical readiness, not verified business data.

Recommended crawlers `ChatGPT-User` and `CCBot` are reported by name. They do not change the 20-point robots.txt score.

Exit codes: without `--min-score`, `0` for a perfect score and `2` when fixes remain. With `--min-score`, `0` when the score meets the threshold and `2` when it does not. `1` is used for usage or runtime errors.

## Generate starter files

```bash
npx local-ai-check generate --name "Mitte Bakery" --city "Berlin" --phone "+49 30 123456" --url "https://mitte-bakery.example"
```

This prints `llms.txt`, `robots.txt` additions, and `LocalBusiness` JSON-LD. `generate` still reads an existing `robots.txt`, keeps foreign rules, and appends only missing Allow blocks. `--lang de|en|ru` adds a short owner note around the same files.

## robots.txt warning

Separate bot rules can disable general Disallow rules. Check the result manually.

## Thanks

Thanks to Jean-Claude Müller and Thivjan Subasharan for the public critique that shaped 0.2.0 and the honest score notes kept in 0.3.0.

## Development

```bash
git clone https://github.com/RUSLAN-DATA/local-ai-check.git
cd local-ai-check
npm install
npm test
node dist/cli.js https://example.com
```

## License

MIT

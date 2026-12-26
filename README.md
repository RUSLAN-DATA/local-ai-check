# local-ai-check

[![npm version](https://img.shields.io/npm/v/local-ai-check.svg)](https://www.npmjs.com/package/local-ai-check)
[![license](https://img.shields.io/npm/l/local-ai-check.svg)](LICENSE)
[![node](https://img.shields.io/node/v/local-ai-check.svg)](https://www.npmjs.com/package/local-ai-check)

Audit a local business website for AI visibility in ChatGPT, Gemini, and Perplexity.

`local-ai-check` fetches a public URL and scores the signals assistants use to find, crawl, and cite a local business. It also generates starter files you can publish.

- npm: [https://www.npmjs.com/package/local-ai-check](https://www.npmjs.com/package/local-ai-check)
- GitHub: [https://github.com/RUSLAN-DATA/local-ai-check](https://github.com/RUSLAN-DATA/local-ai-check)

llms.txt is a structured card for AI systems; according to Google it does not improve ranking in regular Google search. A high score means the site is technically ready for AI search, not a guarantee that ChatGPT or Perplexity will recommend the company.

## What's new in 0.2.0

Version 0.2.0 answers public critique from Jean-Claude Müller and Thivjan Subasharan.

- Required robots.txt crawlers now include `OAI-SearchBot`, ChatGPT's search crawler. `ChatGPT-User` and `CCBot` are reported as recommended.
- The robots.txt report names each blocked crawler.
- `generate` reads an existing `robots.txt`, keeps foreign rules, and appends only missing AI crawler Allow blocks.
- Complete `Person` JSON-LD is accepted as an equal alternative to `LocalBusiness`.
- Schema quality problems are reported as warnings and do not change the score.

See [CHANGELOG.md](CHANGELOG.md) for the dated change list.

## Install

```bash
npm install -g local-ai-check
```

Or run it without installing:

```bash
npx local-ai-check https://example.com
```

Node.js 18 or newer is required.

## Usage

### Audit a website

```bash
npx local-ai-check https://example.com
```

The CLI prints a score out of 100 and lists what to fix. Checks:

| Check | Points |
| --- | ---: |
| `/llms.txt` | 15 |
| `robots.txt` allows GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended | 20 |
| schema.org `LocalBusiness` JSON-LD with name, address, telephone, and url, or `Person` JSON-LD with name, jobTitle, url, and email or telephone | 20 |
| `FAQPage` schema | 10 |
| `/sitemap.xml` | 10 |
| Meta description | 10 |
| Open Graph (`og:title`, `og:description`, `og:url`, `og:image`) | 15 |

Recommended crawlers `ChatGPT-User` and `CCBot` are reported by name. They do not change the 20-point robots.txt score.

Exit codes: `0` for a perfect score, `2` when fixes remain, `1` for usage or runtime errors.

### Generate starter files

```bash
npx local-ai-check generate --name "Mitte Bakery" --city "Berlin" --phone "+49 30 123456" --url "https://mitte-bakery.example"
```

This prints:

- `llms.txt`
- `robots.txt` additions that allow the main AI crawlers
- `LocalBusiness` JSON-LD

`generate` reads the existing `robots.txt` at the given URL, does not overwrite foreign rules, and appends only missing Allow blocks for the AI crawlers.

If `robots.txt` already contains general `Disallow` rules and separate bot-specific groups, adding more bot-specific Allow rules can make those general bans ineffective. Review the result manually.

Copy the output onto the site, then run the audit again.

## robots.txt warning

Separate bot rules can disable general Disallow rules. Check the result manually.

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

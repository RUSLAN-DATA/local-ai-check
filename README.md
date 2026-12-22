# local-ai-check

[![npm version](https://img.shields.io/npm/v/local-ai-check.svg)](https://www.npmjs.com/package/local-ai-check)
[![license](https://img.shields.io/npm/l/local-ai-check.svg)](LICENSE)
[![node](https://img.shields.io/node/v/local-ai-check.svg)](https://www.npmjs.com/package/local-ai-check)

Audit a local business website for AI visibility in ChatGPT, Gemini, and Perplexity.

`local-ai-check` fetches a public URL and scores the signals assistants use to find, crawl, and cite a local business. It also generates starter files you can publish.

- npm: [https://www.npmjs.com/package/local-ai-check](https://www.npmjs.com/package/local-ai-check)
- GitHub: [https://github.com/RUSLAN-DATA/local-ai-check](https://github.com/RUSLAN-DATA/local-ai-check)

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
| `robots.txt` allows GPTBot, ClaudeBot, PerplexityBot, Google-Extended | 20 |
| schema.org `LocalBusiness` JSON-LD | 20 |
| `FAQPage` schema | 10 |
| `/sitemap.xml` | 10 |
| Meta description | 10 |
| Open Graph (`og:title`, `og:description`, `og:url`, `og:image`) | 15 |

Exit codes: `0` for a perfect score, `2` when fixes remain, `1` for usage or runtime errors.

### Generate starter files

```bash
npx local-ai-check generate --name "Mitte Bakery" --city "Berlin" --phone "+49 30 123456" --url "https://mitte-bakery.example"
```

This prints:

- `llms.txt`
- `robots.txt` additions that allow the main AI crawlers
- `LocalBusiness` JSON-LD

Copy the output onto the site, then run the audit again.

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

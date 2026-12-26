#!/usr/bin/env node
import { auditSite, formatAuditReport } from "./audit.js";
import { defaultFetch, joinUrl, normalizeSiteUrl, siteOrigin } from "./fetch.js";
import {
  formatGeneratedAssets,
  generateAssets,
  parseGenerateInput,
} from "./generate.js";

function printHelp(): void {
  console.log(`local-ai-check — audit a local business website for AI visibility

Usage:
  npx local-ai-check <url>
  npx local-ai-check generate --name "Name" --city "City" --phone "+49..." --url "https://..."

Commands:
  <url>        Check /llms.txt, AI crawlers in robots.txt, LocalBusiness or
               Person JSON-LD, FAQPage JSON-LD, sitemap.xml, meta description,
               and Open Graph.
  generate     Print llms.txt, robots.txt additions, and LocalBusiness JSON-LD.

Options:
  -h, --help   Show this help
`);
}

function parseFlags(argv: string[]): { flags: Record<string, string>; rest: string[] } {
  const flags: Record<string, string> = {};
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "-h" || token === "--help") {
      flags.help = "true";
      continue;
    }
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) {
        throw new Error(`Missing value for --${key}`);
      }
      flags[key] = next;
      i += 1;
      continue;
    }
    rest.push(token);
  }
  return { flags, rest };
}

async function main(argv: string[]): Promise<number> {
  const { flags, rest } = parseFlags(argv);

  if (flags.help || argv.length === 0) {
    printHelp();
    return argv.length === 0 ? 1 : 0;
  }

  if (rest[0] === "generate") {
    const input = parseGenerateInput(flags);
    const siteUrl = normalizeSiteUrl(input.url);
    const robots = await defaultFetch(joinUrl(siteOrigin(siteUrl), "/robots.txt"));
    const assets = generateAssets(input, robots.ok ? robots.body : null);
    process.stdout.write(formatGeneratedAssets(assets));
    return 0;
  }

  if (rest.length !== 1) {
    printHelp();
    return 1;
  }

  const siteUrl = normalizeSiteUrl(rest[0]);
  const report = await auditSite(siteUrl, defaultFetch);
  process.stdout.write(formatAuditReport(report));
  return report.score === report.maxScore ? 0 : 2;
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error: ${message}`);
    process.exitCode = 1;
  });

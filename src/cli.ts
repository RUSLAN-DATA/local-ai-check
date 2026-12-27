#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { appendFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { auditSite, formatAuditReport } from "./audit.js";
import { writeBadge } from "./badge.js";
import { compareSites, formatCompareJson, formatCompareText } from "./compare.js";
import { auditExitCode, parseMinScore } from "./exit.js";
import { defaultFetch, joinUrl, normalizeSiteUrl, siteOrigin } from "./fetch.js";
import {
  formatGeneratedAssets,
  generateAssets,
  parseGenerateInput,
} from "./generate.js";
import { appendHistory } from "./history.js";
import { messages, parseLang } from "./i18n.js";
import {
  formatHtmlReport,
  formatJsonReport,
  formatOwnerText,
} from "./report.js";
import type { HistoryDelta, ReportFormat, ReportLang } from "./types.js";

const BOOLEAN_FLAGS = new Set(["history", "help"]);
const VALUE_FLAGS = new Set([
  "lang",
  "format",
  "min-score",
  "out",
  "name",
  "city",
  "phone",
  "url",
]);

function printHelp(): void {
  console.log(`local-ai-check — audit a local business website for AI visibility

Usage:
  npx local-ai-check <url>
  npx local-ai-check <url> --lang de --format html
  npx local-ai-check compare my-site.de competitor1.de competitor2.de
  npx local-ai-check badge my-site.de
  npx local-ai-check generate --name "Name" --city "City" --phone "+49..." --url "https://..."

Commands:
  <url>        Check /llms.txt, AI crawlers in robots.txt, LocalBusiness or
               Person JSON-LD, FAQPage JSON-LD, sitemap.xml, meta description,
               and Open Graph.
  compare      Compare your site with competitors and list what you are missing.
  badge        Write badge.svg plus Markdown and HTML snippets.
  generate     Print llms.txt, robots.txt additions, and LocalBusiness JSON-LD.

Options:
  --lang de|en|ru          Owner-friendly report language. Default audit text stays English.
  --format text|html|pdf|json
  --history                Save the score locally and show the change since last time.
  --min-score <n>          Exit with code 2 when the score is below this value.
                           For compare, the threshold applies to your site.
  --out <file>             Write HTML output to a file.
  -h, --help               Show this help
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
      if (BOOLEAN_FLAGS.has(key)) {
        flags[key] = "true";
        continue;
      }
      if (!VALUE_FLAGS.has(key)) {
        throw new Error(`Unknown option --${key}`);
      }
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

function parseFormat(value: string | undefined): ReportFormat {
  if (!value) {
    return "text";
  }
  if (value === "text" || value === "html" || value === "pdf" || value === "json") {
    return value;
  }
  throw new Error("Unsupported --format. Use text, html, pdf, or json.");
}

function ownerMode(flags: Record<string, string>, format: ReportFormat): boolean {
  return Boolean(flags.lang) || format !== "text";
}

async function writeGithubSummary(text: string): Promise<void> {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) {
    return;
  }
  await appendFile(summaryPath, `${text}\n`, "utf8");
}

async function renderAudit(
  reportUrl: string,
  flags: Record<string, string>,
): Promise<number> {
  const format = parseFormat(flags.format);
  const lang: ReportLang = flags.lang ? parseLang(flags.lang) : "en";
  const report = await auditSite(reportUrl, defaultFetch);
  const history: HistoryDelta | null = flags.history ? await appendHistory(report) : null;
  const minScore = parseMinScore(flags["min-score"]);

  if (format === "json") {
    process.stdout.write(formatJsonReport(report, lang, history));
  } else if (format === "html" || format === "pdf") {
    const output = formatHtmlReport(report, lang, history);
    const outFile = flags.out ?? "local-ai-check-report.html";
    await writeFile(outFile, output, "utf8");
    if (format === "pdf") {
      process.stdout.write(`${messages(lang).pdfHint}\nWrote ${outFile}\n`);
    } else {
      process.stdout.write(`Wrote ${outFile}\n`);
    }
  } else if (ownerMode(flags, format)) {
    process.stdout.write(formatOwnerText(report, lang, history));
  } else {
    let output = formatAuditReport(report);
    if (history) {
      output += `\nHistory: ${history.previousScore} -> ${history.currentScore} (${history.delta >= 0 ? "+" : ""}${history.delta})\n`;
    }
    process.stdout.write(output);
  }

  await writeGithubSummary(
    `## local-ai-check\n\n**${report.url}**: ${report.score}/${report.maxScore}\n`,
  );

  return auditExitCode(report.score, report.maxScore, minScore);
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
    const assets = generateAssets({ ...input, url: siteUrl }, robots.ok ? robots.body : null);
    if (flags.lang) {
      const copy = messages(parseLang(flags.lang));
      process.stdout.write(`${copy.generateIntro}\n\n`);
      process.stdout.write(formatGeneratedAssets(assets));
      if (assets.robotsWarnings.length > 0) {
        process.stdout.write(`\n${copy.generateRobotsWarning}\n`);
      }
    } else {
      process.stdout.write(formatGeneratedAssets(assets));
    }
    return 0;
  }

  if (rest[0] === "compare") {
    const urls = rest.slice(1).map((value) => normalizeSiteUrl(value));
    const lang = flags.lang ? parseLang(flags.lang) : "en";
    const format = parseFormat(flags.format);
    const minScore = parseMinScore(flags["min-score"]);
    const result = await compareSites(urls, defaultFetch);
    if (format === "json") {
      process.stdout.write(formatCompareJson(result, lang));
    } else {
      process.stdout.write(formatCompareText(result, flags.lang || format !== "text" ? lang : "en"));
    }
    const mine = result.reports[0];
    if (!mine) {
      return 1;
    }
    return minScore === null ? 0 : auditExitCode(mine.score, mine.maxScore, minScore);
  }

  if (rest[0] === "badge") {
    if (!rest[1]) {
      throw new Error("badge needs a website URL.");
    }
    const lang = flags.lang ? parseLang(flags.lang) : "en";
    const report = await auditSite(normalizeSiteUrl(rest[1]), defaultFetch);
    const badge = await writeBadge(report, lang);
    process.stdout.write(
      [`Wrote ${badge.svgPath}`, "", "Markdown:", badge.markdown, "", "HTML:", badge.html, ""].join(
        "\n",
      ),
    );
    return 0;
  }

  if (rest.length !== 1) {
    printHelp();
    return 1;
  }

  return renderAudit(normalizeSiteUrl(rest[0]), flags);
}

export function runCli(argv: string[]): void {
  main(argv)
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Error: ${message}`);
      process.exitCode = 1;
    });
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  try {
    const invoked = realpathSync(entry);
    const modulePath = realpathSync(fileURLToPath(import.meta.url));
    return process.platform === "win32"
      ? invoked.toLowerCase() === modulePath.toLowerCase()
      : invoked === modulePath;
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  runCli(process.argv.slice(2));
}

export { parseFlags };

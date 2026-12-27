import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { auditSite } from "../src/audit.js";
import { renderBadgeSvg } from "../src/badge.js";
import { compareSites, formatCompareText } from "../src/compare.js";
import { appendHistory, computeDelta, readHistory } from "../src/history.js";
import { formatHtmlReport, formatJsonReport, formatOwnerText, toJsonReport } from "../src/report.js";
import type { AuditReport, FetchLike } from "../src/types.js";

function mockFetch(pages: Record<string, { status: number; body: string; contentType?: string }>): FetchLike {
  return async (url: string) => {
    const page = pages[url] ?? pages[url.replace(/\/$/, "")] ?? pages[`${url}/`];
    if (!page) {
      return { ok: false, status: 404, url, body: "not found", contentType: "text/plain" };
    }
    return {
      ok: page.status >= 200 && page.status < 300,
      status: page.status,
      url,
      body: page.body,
      contentType: page.contentType ?? "text/html",
    };
  };
}

function sitePages(host: string, complete: boolean): Record<string, { status: number; body: string; contentType?: string }> {
  const html = complete
    ? `<html><head>
        <title>Shop ${host}</title>
        <meta name="description" content="Shop in Berlin">
        <meta property="og:title" content="Shop ${host}">
        <meta property="og:description" content="Shop in Berlin">
        <meta property="og:url" content="https://${host}/">
        <meta property="og:image" content="https://${host}/og.jpg">
        <script type="application/ld+json">
          {"@type":"LocalBusiness","name":"Shop ${host}","url":"https://${host}","telephone":"+49 30 123456","address":{"addressLocality":"Berlin","postalCode":"10115"},"openingHours":"Mo-Fr 09:00-18:00","sameAs":["https://maps.google.com/?q=${host}"]}
        </script>
        <script type="application/ld+json">{"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"When are you open?","acceptedAnswer":{"@type":"Answer","text":"We are open Monday to Friday from 9 to 18."}}]}</script>
      </head></html>`
    : `<html><head><title>Thin ${host}</title></head><body>hello</body></html>`;
  return {
    [`https://${host}/`]: { status: 200, body: html },
    [`https://${host}/llms.txt`]: complete
      ? { status: 200, body: `# Shop ${host}\n\n> Local shop in Berlin.\n\n- Phone: +49 30 123456\n- [Home](https://${host}/)\n- [Services](https://${host}/services)\n`, contentType: "text/plain" }
      : { status: 404, body: "missing", contentType: "text/plain" },
    [`https://${host}/robots.txt`]: {
      status: 200,
      body: "User-agent: *\nAllow: /\n",
      contentType: "text/plain",
    },
    [`https://${host}/sitemap.xml`]: complete
      ? {
          status: 200,
          body: `<?xml version="1.0"?><urlset><url><loc>https://${host}/</loc></url></urlset>`,
          contentType: "application/xml",
        }
      : { status: 404, body: "missing", contentType: "text/plain" },
  };
}

const ENGLISH_LEFTOVERS = [
  "What to fix",
  "Score:",
  "JSON-LD",
  "Meta description",
  "Open Graph",
  "Nothing urgent",
  "does not guarantee",
];

describe("v0.3.0 owner reports", () => {
  it("writes German and Russian owner reports without English leftovers", async () => {
    const report = await auditSite(
      "https://thin.example",
      mockFetch(sitePages("thin.example", false)),
    );
    const german = formatOwnerText(report, "de");
    const russian = formatOwnerText(report, "ru");
    assert.match(german, /Die KI sieht keine Antworten auf häufige Fragen Ihrer Kunden/);
    assert.match(german, /Fügen Sie einen Block mit Fragen und Antworten ein/);
    assert.match(russian, /ИИ не видит ответы на частые вопросы клиентов/);
    assert.match(russian, /Добавьте блок вопросов и ответов/);
    for (const leftover of ENGLISH_LEFTOVERS) {
      assert.equal(german.includes(leftover), false, leftover);
      assert.equal(russian.includes(leftover), false, leftover);
    }
  });

  it("compares three sites and lists gaps against the strongest competitor", async () => {
    const pages = {
      ...sitePages("mine.example", false),
      ...sitePages("best.example", true),
      ...sitePages("mid.example", false),
    };
    const result = await compareSites(
      ["https://mine.example", "https://best.example", "https://mid.example"],
      mockFetch(pages),
    );
    const text = formatCompareText(result, "en");
    assert.match(text, /https:\/\/mine\.example/);
    assert.match(text, /https:\/\/best\.example/);
    assert.match(text, /https:\/\/mid\.example/);
    assert.ok(result.gaps.length > 0);
    assert.match(text, /What your site is missing/);
    assert.ok(result.reports[1].score > result.reports[0].score);
  });

  it("creates a valid SVG badge with the score", async () => {
    const report = await auditSite(
      "https://best.example",
      mockFetch(sitePages("best.example", true)),
    );
    const svg = renderBadgeSvg(report, "de");
    assert.match(svg, /<svg[\s\S]*<\/svg>/);
    assert.match(svg, new RegExp(`${report.score}/${report.maxScore}`));
    assert.equal(svg.includes("xmlns=\"http://www.w3.org/2000/svg\""), true);
  });

  it("emits JSON that matches the stable schema", async () => {
    const report = await auditSite(
      "https://best.example",
      mockFetch(sitePages("best.example", true)),
    );
    const json = toJsonReport(report, "en", null);
    const parsed = JSON.parse(formatJsonReport(report, "en", null)) as typeof json;
    assert.equal(parsed.formatVersion, "1.0.0");
    assert.equal(parsed.tool, "local-ai-check");
    assert.equal(parsed.toolVersion, "0.5.0");
    assert.equal(typeof parsed.score, "number");
    assert.equal(typeof parsed.maxScore, "number");
    assert.ok(Array.isArray(parsed.checks));
    assert.ok(parsed.checks.every((check) => typeof check.id === "string" && typeof check.points === "number"));
    assert.equal(parsed.history, null);
  });

  it("records history locally and computes the score delta", async () => {
    const dir = await mkdtemp(join(tmpdir(), "local-ai-check-"));
    const file = join(dir, ".local-ai-check-history.json");
    const first: AuditReport = {
      url: "https://mine.example",
      score: 70,
      maxScore: 100,
      checkedAt: "2026-12-01T00:00:00.000Z",
      checks: [
        { id: "faq", title: "FAQ", status: "fail", points: 0, maxPoints: 10, detail: "" },
        { id: "sitemap", title: "Sitemap", status: "pass", points: 10, maxPoints: 10, detail: "" },
      ],
    };
    await writeFile(
      file,
      JSON.stringify({
        formatVersion: "1",
        entries: [
          {
            url: first.url,
            score: first.score,
            maxScore: first.maxScore,
            checkedAt: first.checkedAt,
            checks: first.checks.map((check) => ({
              id: check.id,
              points: check.points,
              status: check.status,
            })),
          },
        ],
      }),
    );
    const second: AuditReport = {
      ...first,
      score: 80,
      checkedAt: "2026-12-26T00:00:00.000Z",
      checks: [
        { id: "faq", title: "FAQ", status: "pass", points: 10, maxPoints: 10, detail: "" },
        { id: "sitemap", title: "Sitemap", status: "pass", points: 10, maxPoints: 10, detail: "" },
      ],
    };
    const previous = (await readHistory(file)).entries[0];
    const delta = computeDelta(previous ?? null, second);
    assert.equal(delta?.previousScore, 70);
    assert.equal(delta?.currentScore, 80);
    assert.equal(delta?.delta, 10);
    assert.deepEqual(delta?.fixed, ["faq"]);
    const stored = await appendHistory(second, file);
    assert.equal(stored?.delta, 10);
    const history = JSON.parse(await readFile(file, "utf8")) as { entries: unknown[] };
    assert.equal(history.entries.length, 2);
  });

  it("renders a self-contained HTML report", async () => {
    const report = await auditSite(
      "https://thin.example",
      mockFetch(sitePages("thin.example", false)),
    );
    const html = formatHtmlReport(report, "de");
    assert.match(html, /<html lang="de">/);
    assert.match(html, /viewport/);
    assert.match(html, /window.print/);
    assert.equal(html.includes("https://cdn"), false);
    assert.match(html, /Fragen und Antworten/);
  });
});

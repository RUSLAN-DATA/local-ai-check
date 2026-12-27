import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { auditSite, describeResourceProblem, formatAuditReport } from "../src/audit.js";
import { compareSites } from "../src/compare.js";
import { auditExitCode } from "../src/exit.js";
import { createPinnedFetch, decodeBody } from "../src/fetch.js";
import { normalizeSiteUrl } from "../src/fetch.js";
import { generateAssets } from "../src/generate.js";
import { computeDelta, readHistory } from "../src/history.js";
import { looksLikeSitemap, parsePageSignals } from "../src/html.js";
import { evaluateAiCrawlers } from "../src/robots.js";
import { collectSitemapPages, MAX_SITEMAP_URLS } from "../src/sitemap.js";
import { validateXml } from "../src/xml.js";
import { formatHtmlReport, formatJsonReport } from "../src/report.js";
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

describe("0.5.0 accuracy", () => {
  it("matches robots wildcards, end anchors, longest rules, and Allow ties", () => {
    const wildcard = evaluateAiCrawlers("User-agent: *\nDisallow: /private/*\n", ["/private/page", "/public"]);
    assert.equal(wildcard.every((item) => item.allowed), false);
    const publicOnly = evaluateAiCrawlers("User-agent: *\nDisallow: /private/*\n", ["/public"]);
    assert.equal(publicOnly.every((item) => item.allowed), true);

    const anchored = evaluateAiCrawlers("User-agent: *\nDisallow: /\nAllow: /private/public$\n", [
      "/private/public",
    ]);
    assert.equal(anchored.every((item) => item.allowed), true);
    const nested = evaluateAiCrawlers("User-agent: *\nDisallow: /\nAllow: /private/public$\n", [
      "/private/public/sub",
    ]);
    assert.equal(nested.every((item) => item.allowed), false);

    const longest = evaluateAiCrawlers("User-agent: *\nDisallow: /priv\nAllow: /private\n", ["/private/page"]);
    assert.equal(longest.every((item) => item.allowed), true);

    const tie = evaluateAiCrawlers("User-agent: *\nDisallow: /same\nAllow: /same\n", ["/same"]);
    assert.equal(tie.every((item) => item.allowed), true);
  });

  it("collects page URLs from a sitemap index and ignores nested indexes", async () => {
    const pages = {
      "https://shop.example/sitemap.xml": {
        status: 200,
        contentType: "application/xml",
        body: `<?xml version="1.0"?><sitemapindex>
          <sitemap><loc>https://shop.example/a.xml</loc></sitemap>
          <sitemap><loc>https://shop.example/b.xml</loc></sitemap>
          <sitemap><loc>https://shop.example/nested.xml</loc></sitemap>
        </sitemapindex>`,
      },
      "https://shop.example/a.xml": {
        status: 200,
        contentType: "application/xml",
        body: "<urlset><url><loc>https://shop.example/one</loc></url></urlset>",
      },
      "https://shop.example/b.xml": {
        status: 200,
        contentType: "application/xml",
        body: "<urlset><url><loc>https://shop.example/two</loc></url></urlset>",
      },
      "https://shop.example/nested.xml": {
        status: 200,
        contentType: "application/xml",
        body: "<sitemapindex><sitemap><loc>https://shop.example/c.xml</loc></sitemap></sitemapindex>",
      },
      "https://shop.example/c.xml": {
        status: 200,
        contentType: "application/xml",
        body: "<urlset><url><loc>https://shop.example/hidden</loc></url></urlset>",
      },
    };
    const fetchResource = mockFetch(pages);
    const collected = await collectSitemapPages(
      await fetchResource("https://shop.example/sitemap.xml"),
      fetchResource,
      "shop.example",
    );
    assert.deepEqual(collected.pageUrls.sort(), ["https://shop.example/one", "https://shop.example/two"]);
    assert.equal(collected.pageUrls.includes("https://shop.example/hidden"), false);
  });

  it("enforces sitemap URL limits and ignores foreign hosts", async () => {
    const locs = Array.from({ length: 520 }, (_, index) => `<url><loc>https://shop.example/p${index}</loc></url>`).join("");
    const mixed = `<urlset>
      <url><loc>https://shop.example/local</loc></url>
      <url><loc>https://other.example/foreign</loc></url>
    </urlset>`;
    const limited = await collectSitemapPages(
      {
        ok: true,
        status: 200,
        url: "https://shop.example/sitemap.xml",
        body: `<urlset>${locs}</urlset>`,
        contentType: "application/xml",
      },
      mockFetch({}),
      "shop.example",
    );
    assert.equal(limited.pageUrls.length, MAX_SITEMAP_URLS);
    assert.equal(limited.truncated, true);

    const mixedResult = await collectSitemapPages(
      {
        ok: true,
        status: 200,
        url: "https://shop.example/sitemap.xml",
        body: mixed,
        contentType: "application/xml",
      },
      mockFetch({}),
      "shop.example",
    );
    assert.deepEqual(mixedResult.pageUrls, ["https://shop.example/local"]);
    assert.equal(mixedResult.foreignCount, 1);
  });

  it("validates sitemap XML structure", () => {
    assert.equal(validateXml("<urlset><url><loc>https://example.com/</loc></url></urlset>").ok, true);
    assert.equal(validateXml("<sitemapindex><sitemap><loc>https://example.com/a.xml</loc></sitemap></sitemapindex>").ok, true);
    assert.equal(validateXml("<urlset><url></urlset>").ok, false);
    assert.equal(validateXml("<urlset><url></url></sitemapindex>").error, "wrong nesting");
    assert.equal(validateXml("<urlset>\u0001</urlset>").error, "invalid XML character");
    assert.equal(looksLikeSitemap("<urlset><url><loc>https://example.com/</loc></url></urlset>", "application/xml"), true);
    assert.equal(looksLikeSitemap("<rss><loc>https://example.com/</loc></rss>", "application/xml"), false);
    assert.equal(looksLikeSitemap("<urlset><url><loc>https://example.com/</loc></url>", "application/xml"), false);
  });

  it("keeps schema score and prints structure, completeness, and data quality", async () => {
    const warned = parsePageSignals(
      `<title>Shop</title><script type="application/ld+json">
        {"@type":"LocalBusiness","name":"Shop","url":"https://warn.example","telephone":"+49 30 123456","address":{"addressLocality":"Berlin","postalCode":"10115","streetAddress":"Test 1"}}
      </script>`,
      "https://warn.example",
    );
    assert.ok(warned.schemaWarnings.length > 0);

    const report = await auditSite(
      "https://warn.example",
      mockFetch({
        "https://warn.example/": {
          status: 200,
          body: `<html><head><title>Shop</title>
            <meta name="description" content="Shop">
            <script type="application/ld+json">
              {"@type":"LocalBusiness","name":"Shop","url":"https://warn.example","telephone":"+49 30 123456","address":{"addressLocality":"Berlin","postalCode":"10115","streetAddress":"Test 1"}}
            </script></head></html>`,
        },
      }),
    );
    const schema = report.checks.find((check) => check.id === "local-business");
    assert.equal(schema?.points, 20);
    const text = formatAuditReport(report);
    assert.match(text, /Structure:/);
    assert.match(text, /Completeness:/);
    assert.match(text, /Data quality:/);
    assert.match(formatHtmlReport(report, "en"), /Structure:/);
    assert.match(formatJsonReport(report, "en", null), /schemaBreakdown/);

    const clean = await auditSite(
      "https://clean.example",
      mockFetch({
        "https://clean.example/": {
          status: 200,
          body: `<title>Clean Shop</title><script type="application/ld+json">
            {"@type":"LocalBusiness","name":"Clean Shop","url":"https://clean.example","telephone":"+49 30 123456","address":{"addressLocality":"Berlin","postalCode":"10115","streetAddress":"Test 1"},"openingHours":"Mo-Fr 09:00-18:00","sameAs":["https://maps.google.com/?q=Clean"]}
          </script>`,
        },
      }),
    );
    assert.equal(clean.schemaWarnings?.length ?? 0, 0);
    assert.match(clean.schemaBreakdown?.dataQuality ?? "", /no schema warnings/);
  });

  it("pins DNS so a later private answer cannot reach a local server", async () => {
    let hits = 0;
    const server = createServer((_request, response) => {
      hits += 1;
      response.end("private");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    let calls = 0;
    const fetchPinned = createPinnedFetch(async () => {
      calls += 1;
      if (calls === 1) {
        return [{ address: "1.1.1.1", family: 4 }];
      }
      return [{ address: "127.0.0.1", family: 4 }];
    });

    try {
      await fetchPinned(`http://rebind.example:${port}/`);
      assert.equal(hits, 0);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    }
  });

  it("truncates a large robots and sitemap comparison quickly", async () => {
    const rules = Array.from({ length: 2500 }, (_, index) => `Disallow: /tmp/${index}`).join("\n");
    const started = Date.now();
    const access = evaluateAiCrawlers(`User-agent: *\n${rules}\n`, ["/"]);
    assert.equal(access.length, 7);
    const urls = Array.from({ length: 800 }, (_, index) => `<url><loc>https://big.example/p${index}</loc></url>`).join("");
    const report = await auditSite(
      "https://big.example",
      mockFetch({
        "https://big.example/": { status: 200, body: "<html></html>" },
        "https://big.example/robots.txt": { status: 200, body: `User-agent: *\nAllow: /\n${rules}`, contentType: "text/plain" },
        "https://big.example/sitemap.xml": {
          status: 200,
          body: `<urlset>${urls}</urlset>`,
          contentType: "application/xml",
        },
      }),
    );
    assert.ok(Date.now() - started < 3000);
    assert.match(report.checks.find((check) => check.id === "sitemap")?.detail ?? "", /truncated/);
  });

  it("normalizes generate URLs and matches Unicode names", () => {
    const assets = generateAssets({
      name: "Mitte Bakery",
      city: "Berlin",
      phone: "+49 30 123456",
      url: normalizeSiteUrl("example.com"),
    });
    assert.match(assets.llmsTxt, /https:\/\/example.com/);
    assert.equal(JSON.parse(assets.jsonLd).url, "https://example.com");

    const greekMatch = parsePageSignals(
      `<title>Καφενείο Αθήνα</title><script type="application/ld+json">{"@type":"LocalBusiness","name":"Καφενείο Αθήνα","url":"https://greek.example","telephone":"+30 210 123456","address":{"addressLocality":"Athens","postalCode":"10558","streetAddress":"A 1"}}</script>`,
      "https://greek.example",
    );
    const greekMiss = parsePageSignals(
      `<title>Καφενείο Αθήνα</title><script type="application/ld+json">{"@type":"LocalBusiness","name":"完全に違う","url":"https://greek.example","telephone":"+30 210 123456","address":{"addressLocality":"Athens","postalCode":"10558","streetAddress":"A 1"}}</script>`,
      "https://greek.example",
    );
    assert.equal(greekMatch.schemaWarnings.some((warning) => warning.code === "name-mismatch"), false);
    assert.equal(greekMiss.schemaWarnings.some((warning) => warning.code === "name-mismatch"), true);
  });

  it("skips corrupt history checks and reports robots plus HTTP classes", async () => {
    const previous = {
      url: "https://mine.example",
      score: 70,
      maxScore: 100,
      checkedAt: "2026-12-01T00:00:00.000Z",
      checks: [null],
    } as unknown as AuditReport extends never ? never : { url: string; score: number; maxScore: number; checkedAt: string; checks: Array<{ id: string; points: number; status: string }> };
    const delta = computeDelta(previous as never, {
      url: "https://mine.example",
      score: 80,
      maxScore: 100,
      checks: [{ id: "faq", title: "FAQ", status: "pass", points: 10, maxPoints: 10, detail: "" }],
    });
    assert.equal(delta?.delta, 10);

    const dir = await mkdtemp(join(tmpdir(), "local-ai-check-history-"));
    const file = join(dir, "history.json");
    await writeFile(
      file,
      JSON.stringify({
        formatVersion: "1",
        entries: [
          {
            url: "https://mine.example",
            score: 70,
            maxScore: 100,
            checkedAt: "2026-12-01T00:00:00.000Z",
            checks: [null],
          },
        ],
      }),
    );
    const history = await readHistory(file);
    assert.equal(history.entries.length, 0);

    const forbidden = await auditSite(
      "https://four.example",
      mockFetch({
        "https://four.example/": { status: 200, body: "<html></html>" },
        "https://four.example/robots.txt": { status: 403, body: "no", contentType: "text/plain" },
      }),
    );
    assert.match(forbidden.checks.find((check) => check.id === "robots-ai")?.detail ?? "", /unavailable|allowed by the robots standard/i);

    const missing = describeResourceProblem(
      { ok: false, status: 404, url: "https://x", body: "", contentType: "" },
      "/llms.txt",
    );
    const server = describeResourceProblem(
      { ok: false, status: 500, url: "https://x", body: "", contentType: "" },
      "/sitemap.xml",
    );
    const timeout = describeResourceProblem(
      { ok: false, status: 0, url: "https://x", body: "Request timed out.", contentType: "" },
      "/llms.txt",
    );
    assert.match(missing, /not found/);
    assert.match(server, /server error/);
    assert.equal(server.includes("not found"), false);
    assert.match(timeout, /timed out/);
  });

  it("decodes Windows-1252 umlauts and applies compare min-score to the first site", async () => {
    const decoded = decodeBody(Buffer.from([0x4d, 0xfc, 0x6e, 0x63, 0x68, 0x65, 0x6e]), "text/html; charset=windows-1252");
    assert.equal(decoded, "München");

    const result = await compareSites(
      ["https://mine.example", "https://other.example"],
      mockFetch({
        "https://mine.example/": { status: 200, body: "<html></html>" },
        "https://other.example/": { status: 200, body: "<html></html>" },
      }),
    );
    const mine = result.reports[0];
    assert.equal(auditExitCode(mine?.score ?? 0, mine?.maxScore ?? 100, 90), 2);
    assert.equal(auditExitCode(mine?.score ?? 0, mine?.maxScore ?? 100, 0), 0);
  });
});

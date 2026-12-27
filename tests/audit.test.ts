import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { auditSite, formatAuditReport } from "../src/audit.js";
import type { FetchLike } from "../src/types.js";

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

const completeHead = `
  <meta name="description" content="Bakery in Berlin">
  <meta property="og:title" content="Mitte Bakery">
  <meta property="og:description" content="Bakery in Berlin">
  <meta property="og:url" content="https://mitte-bakery.example/">
  <meta property="og:image" content="https://mitte-bakery.example/og.jpg">
`;

describe("auditSite", () => {
  it("scores a complete local business site at 100", async () => {
    const html = `
      <html><head>
        <title>Mitte Bakery</title>
        ${completeHead}
        <script type="application/ld+json">
          {
            "@type":"LocalBusiness",
            "name":"Mitte Bakery",
            "url":"https://mitte-bakery.example",
            "telephone":"+49 30 123456",
            "address":{"@type":"PostalAddress","streetAddress":"Hauptstrasse 1","addressLocality":"Berlin","postalCode":"10115"},
            "openingHours":"Mo-Fr 08:00-18:00",
            "sameAs":["https://maps.google.com/?q=Mitte+Bakery"]
          }
        </script>
        <script type="application/ld+json">
          {"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"When are you open?","acceptedAnswer":{"@type":"Answer","text":"We are open Monday to Friday from 8 to 18."}}]}
        </script>
      </head></html>`;

    const report = await auditSite(
      "https://mitte-bakery.example",
      mockFetch({
        "https://mitte-bakery.example/": { status: 200, body: html },
        "https://mitte-bakery.example/llms.txt": {
          status: 200,
          body: "# Mitte Bakery\n\n> Local bakery in Berlin.\n\n- Phone: +49 30 123456\n- [Home](https://mitte-bakery.example/)\n- [Menu](https://mitte-bakery.example/menu)\n",
          contentType: "text/plain",
        },
        "https://mitte-bakery.example/robots.txt": {
          status: 200,
          body: "User-agent: *\nAllow: /\n",
          contentType: "text/plain",
        },
        "https://mitte-bakery.example/sitemap.xml": {
          status: 200,
          body: '<?xml version="1.0"?><urlset><url><loc>https://mitte-bakery.example/</loc></url></urlset>',
          contentType: "application/xml",
        },
      }),
    );

    assert.equal(report.score, 100);
    assert.equal(report.maxScore, 100);
    assert.ok(report.checks.every((check) => check.status === "pass"));
    assert.match(formatAuditReport(report), /does not improve ranking in regular Google search/);
    assert.match(formatAuditReport(report), /not a guarantee that ChatGPT or Perplexity/);
  });

  it("fails robots.txt when OAI-SearchBot is blocked and names the crawler", async () => {
    const report = await auditSite(
      "https://blocked.example",
      mockFetch({
        "https://blocked.example/": { status: 200, body: "<html></html>" },
        "https://blocked.example/robots.txt": {
          status: 200,
          body: "User-agent: *\nAllow: /\n\nUser-agent: OAI-SearchBot\nDisallow: /\n",
          contentType: "text/plain",
        },
      }),
    );
    const robots = report.checks.find((check) => check.id === "robots-ai");
    assert.equal(robots?.status, "fail");
    assert.match(robots?.detail ?? "", /OAI-SearchBot/);
    assert.match(formatAuditReport(report), /OAI-SearchBot/);
  });

  it("passes schema when complete Person JSON-LD is present", async () => {
    const report = await auditSite(
      "https://person.example",
      mockFetch({
        "https://person.example/": {
          status: 200,
          body: `<script type="application/ld+json">
            {"@type":"Person","name":"Ada","jobTitle":"Consultant","url":"https://person.example","telephone":"+49 30 123456"}
          </script>`,
        },
      }),
    );
    const schema = report.checks.find((check) => check.id === "local-business");
    assert.equal(schema?.points, 20);
    assert.match(schema?.detail ?? "", /Person/);
  });

  it("fails schema when the homepage has no JSON-LD", async () => {
    const report = await auditSite(
      "https://noschema.example",
      mockFetch({
        "https://noschema.example/": { status: 200, body: "<html><head></head></html>" },
      }),
    );
    const schema = report.checks.find((check) => check.id === "local-business");
    assert.equal(schema?.status, "fail");
    assert.equal(schema?.points, 0);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { auditSite } from "../src/audit.js";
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

describe("auditSite", () => {
  it("scores a complete local business site at 100", async () => {
    const html = `
      <html><head>
        <meta name="description" content="Bakery in Berlin">
        <meta property="og:title" content="Mitte Bakery">
        <meta property="og:description" content="Bakery in Berlin">
        <meta property="og:url" content="https://mitte-bakery.example/">
        <meta property="og:image" content="https://mitte-bakery.example/og.jpg">
        <script type="application/ld+json">
          {"@type":"LocalBusiness","name":"Mitte Bakery"}
        </script>
        <script type="application/ld+json">
          {"@type":"FAQPage","mainEntity":[]}
        </script>
      </head></html>`;

    const report = await auditSite(
      "https://mitte-bakery.example",
      mockFetch({
        "https://mitte-bakery.example/": { status: 200, body: html },
        "https://mitte-bakery.example/llms.txt": {
          status: 200,
          body: "# Mitte Bakery\n\n> Local bakery in Berlin.\n",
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
  });
});

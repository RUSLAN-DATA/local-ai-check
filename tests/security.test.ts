import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { auditExitCode, parseMinScore } from "../src/exit.js";
import {
  assertSafeUrlSync,
  defaultFetch,
  isBlockedIp,
  normalizeSiteUrl,
} from "../src/fetch.js";
import { generateAssets, parseGenerateInput } from "../src/generate.js";
import { looksLikeLlmsTxt, looksLikeSitemap, parsePageSignals } from "../src/html.js";
import { evaluateAiCrawlers } from "../src/robots.js";
import { auditSite } from "../src/audit.js";
import type { FetchLike } from "../src/types.js";

describe("0.4.0 security and scoring", () => {
  it("returns exit 0 when the score meets min-score even if it is not 100", () => {
    assert.equal(auditExitCode(85, 100, 70), 0);
    assert.equal(auditExitCode(60, 100, 70), 2);
    assert.equal(auditExitCode(100, 100, null), 0);
    assert.equal(auditExitCode(85, 100, null), 2);
  });

  it("rejects min-score outside 0-100", () => {
    assert.throws(() => parseMinScore("120"), /0 to 100/);
  });

  it("blocks localhost, private IPs, and non-HTTP URLs", async () => {
    assert.equal(isBlockedIp("127.0.0.1"), true);
    assert.equal(isBlockedIp("10.0.0.5"), true);
    assert.equal(isBlockedIp("192.168.1.9"), true);
    assert.equal(isBlockedIp("169.254.169.254"), true);
    assert.equal(isBlockedIp("8.8.8.8"), false);
    assert.throws(() => normalizeSiteUrl("http://localhost"), /Local/);
    assert.throws(() => normalizeSiteUrl("http://127.0.0.1"), /private/);
    assert.throws(() => assertSafeUrlSync(new URL("ftp://example.com")), /HTTP/);
    const local = await defaultFetch("http://127.0.0.1/");
    assert.equal(local.ok, false);
    assert.match(local.body, /private|Local|not allowed/i);
  });

  it("marks sitemap paths blocked by robots.txt", () => {
    const access = evaluateAiCrawlers(
      "User-agent: OAI-SearchBot\nAllow: /\nDisallow: /services/\n",
      ["/", "/services/prices"],
    );
    const searchBot = access.find((item) => item.crawler === "OAI-SearchBot");
    assert.equal(searchBot?.allowed, false);
    assert.match(searchBot?.reason ?? "", /\/services/);
  });

  it("does not treat robots HTTP 500 as allowed crawler access", async () => {
    const fetchResource: FetchLike = async (url) => {
      if (url.endsWith("/robots.txt")) {
        return { ok: false, status: 500, url, body: "error", contentType: "text/plain" };
      }
      return { ok: false, status: 404, url, body: "missing", contentType: "text/plain" };
    };
    const report = await auditSite("https://down.example", fetchResource);
    const robots = report.checks.find((check) => check.id === "robots-ai");
    assert.equal(robots?.points, 0);
    assert.equal(robots?.status, "fail");
    assert.match(robots?.detail ?? "", /unknown|could not be verified/i);
  });

  it("rejects random llms.txt, empty FAQPage, and invalid sitemap XML", () => {
    assert.equal(looksLikeLlmsTxt("Hello world. This is my website."), false);
    assert.equal(
      looksLikeSitemap("<urlset><url>https://example.com</url>", "application/xml"),
      false,
    );
    const signals = parsePageSignals(
      `<script type="application/ld+json">{"@type":"FAQPage","mainEntity":[]}</script>`,
    );
    assert.equal(signals.hasFaqPage, false);
  });

  it("warns about invalid JSON-LD and ignores empty Open Graph URLs", () => {
    const signals = parsePageSignals(`
      <meta property="og:url" content="not-a-url">
      <meta property="og:image" content="">
      <script type="application/ld+json">{bad json</script>
    `);
    assert.equal(signals.invalidJsonLdCount, 1);
    assert.equal(signals.openGraph.url, null);
    assert.equal(signals.openGraph.image, null);
  });

  it("escapes </script> in generated JSON-LD", () => {
    const assets = generateAssets(
      parseGenerateInput({
        name: 'Bakery </script><script>alert(1)</script>',
        city: "Berlin",
        phone: "+49 30 123456",
        url: "https://mitte-bakery.example",
      }),
    );
    assert.equal(assets.jsonLd.includes("</script>"), false);
    assert.match(assets.jsonLd, /\\u003c\/script>/);
  });
});

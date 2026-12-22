import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateAiCrawlers } from "../src/robots.js";

describe("evaluateAiCrawlers", () => {
  it("treats a missing robots.txt as allowed by default", () => {
    const access = evaluateAiCrawlers(null);
    assert.equal(access.length, 4);
    assert.ok(access.every((item) => item.allowed));
  });

  it("detects blocked and allowed AI crawlers", () => {
    const robots = `
User-agent: *
Disallow:

User-agent: GPTBot
Disallow: /

User-agent: ClaudeBot
Allow: /
`;
    const access = evaluateAiCrawlers(robots);
    const byName = Object.fromEntries(access.map((item) => [item.crawler, item.allowed]));
    assert.equal(byName.GPTBot, false);
    assert.equal(byName.ClaudeBot, true);
    assert.equal(byName.PerplexityBot, true);
    assert.equal(byName["Google-Extended"], true);
  });
});

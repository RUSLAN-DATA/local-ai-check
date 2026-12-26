import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildRobotsPatch, evaluateAiCrawlers } from "../src/robots.js";

describe("evaluateAiCrawlers", () => {
  it("treats a missing robots.txt as allowed by default", () => {
    const access = evaluateAiCrawlers(null);
    assert.equal(access.length, 7);
    assert.ok(access.every((item) => item.allowed));
    assert.ok(access.some((item) => item.crawler === "OAI-SearchBot" && item.required));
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
    assert.equal(byName["OAI-SearchBot"], true);
  });

  it("reports a blocked OAI-SearchBot by name", () => {
    const access = evaluateAiCrawlers(`
User-agent: *
Allow: /

User-agent: OAI-SearchBot
Disallow: /
`);
    const searchBot = access.find((item) => item.crawler === "OAI-SearchBot");
    assert.equal(searchBot?.allowed, false);
    assert.equal(searchBot?.required, true);
  });
});

describe("buildRobotsPatch", () => {
  it("warns when general Disallow rules and bot-specific blocks are both present", () => {
    const patch = buildRobotsPatch(`
User-agent: *
Disallow: /

User-agent: GPTBot
Allow: /
`);
    assert.ok(patch.warnings.length > 0);
    assert.match(patch.warnings.join(" "), /Disallow/);
    assert.match(patch.additions, /User-agent: OAI-SearchBot/);
    assert.doesNotMatch(patch.additions, /User-agent: GPTBot/);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { generateAssets, parseGenerateInput } from "../src/generate.js";

describe("generateAssets", () => {
  it("builds llms.txt, robots.txt additions, and LocalBusiness JSON-LD", () => {
    const input = parseGenerateInput({
      name: "Mitte Bakery",
      city: "Berlin",
      phone: "+49 30 123456",
      url: "https://mitte-bakery.example",
    });
    const assets = generateAssets(input);

    assert.match(assets.llmsTxt, /# Mitte Bakery/);
    assert.match(assets.llmsTxt, /Berlin/);
    assert.match(assets.llmsTxt, /\+49 30 123456/);
    assert.match(assets.robotsTxt, /User-agent: GPTBot/);
    assert.match(assets.robotsTxt, /User-agent: OAI-SearchBot/);
    assert.match(assets.robotsTxt, /User-agent: ClaudeBot/);
    assert.match(assets.robotsTxt, /User-agent: PerplexityBot/);
    assert.match(assets.robotsTxt, /User-agent: Google-Extended/);
    assert.match(assets.robotsTxt, /User-agent: ChatGPT-User/);
    assert.match(assets.robotsTxt, /User-agent: CCBot/);

    const jsonLd = JSON.parse(assets.jsonLd) as {
      "@type": string;
      name: string;
      telephone: string;
      address: { addressLocality: string };
    };
    assert.equal(jsonLd["@type"], "LocalBusiness");
    assert.equal(jsonLd.name, "Mitte Bakery");
    assert.equal(jsonLd.telephone, "+49 30 123456");
    assert.equal(jsonLd.address.addressLocality, "Berlin");
  });

  it("warns when existing robots.txt has a general Disallow and bot-specific blocks", () => {
    const input = parseGenerateInput({
      name: "Mitte Bakery",
      city: "Berlin",
      phone: "+49 30 123456",
      url: "https://mitte-bakery.example",
    });
    const assets = generateAssets(
      input,
      "User-agent: *\nDisallow: /private\n\nUser-agent: GPTBot\nAllow: /\n",
    );
    assert.ok(assets.robotsWarnings.length > 0);
    assert.match(assets.robotsWarnings.join(" "), /Disallow/);
  });
});

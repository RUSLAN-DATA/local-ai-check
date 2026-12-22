import { generateRobotsAdditions } from "./robots.js";
import type { GeneratedAssets, GenerateInput } from "./types.js";

function requireField(value: string | undefined, flag: string): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) {
    throw new Error(`Missing required flag ${flag}`);
  }
  return trimmed;
}

export function parseGenerateInput(flags: Record<string, string>): GenerateInput {
  return {
    name: requireField(flags.name, "--name"),
    city: requireField(flags.city, "--city"),
    phone: requireField(flags.phone, "--phone"),
    url: requireField(flags.url, "--url"),
  };
}

export function generateAssets(input: GenerateInput): GeneratedAssets {
  const llmsTxt = [
    `# ${input.name}`,
    "",
    `> ${input.name} is a local business in ${input.city}.`,
    "",
    "## Contact",
    "",
    `- Phone: ${input.phone}`,
    `- Website: ${input.url}`,
    `- City: ${input.city}`,
    "",
    "## About",
    "",
    `${input.name} serves customers in ${input.city}. Use this file to help AI assistants such as ChatGPT, Gemini, and Perplexity cite accurate business details.`,
    "",
    "## Key pages",
    "",
    `- [Home](${input.url}): Official website for ${input.name}`,
    "",
  ].join("\n");

  const jsonLdObject = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: input.name,
    url: input.url,
    telephone: input.phone,
    address: {
      "@type": "PostalAddress",
      addressLocality: input.city,
    },
  };

  return {
    llmsTxt,
    robotsTxt: generateRobotsAdditions(),
    jsonLd: `${JSON.stringify(jsonLdObject, null, 2)}\n`,
  };
}

export function formatGeneratedAssets(assets: GeneratedAssets): string {
  return [
    "===== llms.txt =====",
    assets.llmsTxt.trimEnd(),
    "",
    "===== robots.txt additions =====",
    assets.robotsTxt.trimEnd(),
    "",
    "===== LocalBusiness JSON-LD =====",
    '<script type="application/ld+json">',
    assets.jsonLd.trimEnd(),
    "</script>",
    "",
  ].join("\n");
}

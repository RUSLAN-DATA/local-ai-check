import { AI_CRAWLERS, type AiCrawler } from "./types.js";

interface RobotsGroup {
  agents: string[];
  rules: Array<{ type: "allow" | "disallow"; path: string }>;
}

export interface CrawlerAccess {
  crawler: AiCrawler;
  allowed: boolean;
  reason: string;
}

function parseRobots(content: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let sawRule = false;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) {
      continue;
    }
    const colon = line.indexOf(":");
    if (colon === -1) {
      continue;
    }
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "user-agent") {
      if (!current || sawRule) {
        current = { agents: [], rules: [] };
        groups.push(current);
        sawRule = false;
      }
      current.agents.push(value.toLowerCase());
      continue;
    }

    if (!current) {
      continue;
    }

    if (field === "allow" || field === "disallow") {
      sawRule = true;
      current.rules.push({ type: field, path: value });
    }
  }

  return groups;
}

function matchingGroups(groups: RobotsGroup[], crawler: string): RobotsGroup[] {
  const needle = crawler.toLowerCase();
  const specific = groups.filter((group) =>
    group.agents.some((agent) => agent === needle),
  );
  if (specific.length > 0) {
    return specific;
  }
  return groups.filter((group) => group.agents.includes("*"));
}

function pathMatches(rulePath: string, target: string): boolean {
  if (rulePath === "") {
    return false;
  }
  if (rulePath === "/") {
    return true;
  }
  return target.startsWith(rulePath);
}

function isPathAllowed(groups: RobotsGroup[], targetPath: string): boolean {
  const rules = groups.flatMap((group) => group.rules);
  if (rules.length === 0) {
    return true;
  }

  let winner: { type: "allow" | "disallow"; length: number } | null = null;
  for (const rule of rules) {
    if (!pathMatches(rule.path, targetPath)) {
      continue;
    }
    const length = rule.path.length;
    if (
      !winner ||
      length > winner.length ||
      (length === winner.length && rule.type === "allow")
    ) {
      winner = { type: rule.type, length };
    }
  }

  if (!winner) {
    return true;
  }
  return winner.type === "allow";
}

export function evaluateAiCrawlers(robotsTxt: string | null): CrawlerAccess[] {
  if (robotsTxt === null) {
    return AI_CRAWLERS.map((crawler) => ({
      crawler,
      allowed: true,
      reason: "No robots.txt found; crawlers are allowed by default.",
    }));
  }

  const groups = parseRobots(robotsTxt);
  return AI_CRAWLERS.map((crawler) => {
    const groupsForCrawler = matchingGroups(groups, crawler);
    const allowed = isPathAllowed(groupsForCrawler, "/");
    if (groupsForCrawler.length === 0) {
      return {
        crawler,
        allowed: true,
        reason: "No matching robots.txt rule; allowed by default.",
      };
    }
    return {
      crawler,
      allowed,
      reason: allowed
        ? "Allowed to crawl the homepage."
        : "Disallowed from crawling the homepage.",
    };
  });
}

export function generateRobotsAdditions(): string {
  const blocks = AI_CRAWLERS.map(
    (crawler) => `User-agent: ${crawler}\nAllow: /`,
  );
  return [
    "# Allow AI crawlers used by ChatGPT, Claude, Perplexity, and Gemini",
    ...blocks,
    "",
  ].join("\n\n");
}

import {
  AI_CRAWLERS,
  RECOMMENDED_AI_CRAWLERS,
  REQUIRED_AI_CRAWLERS,
  type AiCrawler,
} from "./types.js";

interface RobotsGroup {
  agents: string[];
  rules: Array<{ type: "allow" | "disallow"; path: string }>;
}

export interface CrawlerAccess {
  crawler: AiCrawler;
  required: boolean;
  allowed: boolean;
  reason: string;
}

export interface RobotsPatch {
  additions: string;
  warnings: string[];
}

const MAX_ROBOTS_RULES = 2000;
const MAX_ROBOTS_LINE_LENGTH = 2000;

function parseRobots(content: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let sawRule = false;
  let ruleCount = 0;

  for (const rawLine of content.split(/\r?\n/)) {
    if (ruleCount >= MAX_ROBOTS_RULES) {
      break;
    }
    const clipped = rawLine.length > MAX_ROBOTS_LINE_LENGTH ? rawLine.slice(0, MAX_ROBOTS_LINE_LENGTH) : rawLine;
    const line = clipped.replace(/#.*$/, "").trim();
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
      ruleCount += 1;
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

function escapeRegex(value: string): string {
  return value.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
}

const patternCache = new Map<string, RegExp | "all">();

function compiledRule(rulePath: string): RegExp | "all" | null {
  if (rulePath === "") {
    return null;
  }
  const cached = patternCache.get(rulePath);
  if (cached) {
    return cached;
  }
  const anchored = rulePath.endsWith("$");
  const pattern = anchored ? rulePath.slice(0, -1) : rulePath;
  if (pattern === "/" && !rulePath.includes("*") && !anchored) {
    patternCache.set(rulePath, "all");
    return "all";
  }
  const compiled = new RegExp(`^${pattern.split("*").map(escapeRegex).join(".*")}${anchored ? "$" : ""}`);
  patternCache.set(rulePath, compiled);
  return compiled;
}

function pathMatches(rulePath: string, target: string): boolean {
  const compiled = compiledRule(rulePath);
  if (!compiled) {
    return false;
  }
  if (compiled === "all") {
    return true;
  }
  return compiled.test(target);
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

function hasSpecificAgent(groups: RobotsGroup[], crawler: string): boolean {
  const needle = crawler.toLowerCase();
  return groups.some((group) => group.agents.includes(needle));
}

function hasGeneralDisallow(groups: RobotsGroup[]): boolean {
  return groups.some(
    (group) =>
      group.agents.includes("*") &&
      group.rules.some((rule) => rule.type === "disallow" && rule.path !== ""),
  );
}

export function evaluateAiCrawlers(
  robotsTxt: string | null,
  paths: string[] = ["/"],
): CrawlerAccess[] {
  const required = new Set<string>(REQUIRED_AI_CRAWLERS);
  const targets = paths.length > 0 ? paths : ["/"];

  if (robotsTxt === null) {
    return AI_CRAWLERS.map((crawler) => ({
      crawler,
      required: required.has(crawler),
      allowed: true,
      reason: "No robots.txt found; crawlers are allowed by default.",
    }));
  }

  const groups = parseRobots(robotsTxt);
  return AI_CRAWLERS.map((crawler) => {
    const groupsForCrawler = matchingGroups(groups, crawler);
    const blockedPaths: string[] = [];
    for (const path of targets) {
      if (!isPathAllowed(groupsForCrawler, path)) {
        blockedPaths.push(path);
        break;
      }
    }
    const allowed = blockedPaths.length === 0;
    if (groupsForCrawler.length === 0) {
      return {
        crawler,
        required: required.has(crawler),
        allowed: true,
        reason: "No matching robots.txt rule; allowed by default.",
      };
    }
    return {
      crawler,
      required: required.has(crawler),
      allowed,
      reason: allowed
        ? "Allowed to crawl the checked pages."
        : `Disallowed from crawling ${blockedPaths.join(", ")}.`,
    };
  });
}

export function pathFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.pathname || "/";
  } catch {
    return "/";
  }
}

export function generateRobotsAdditions(): string {
  return buildRobotsPatch(null).additions;
}

export function buildRobotsPatch(existingRobots: string | null): RobotsPatch {
  const groups = existingRobots ? parseRobots(existingRobots) : [];
  const missing = AI_CRAWLERS.filter((crawler) => {
    if (!existingRobots) {
      return true;
    }
    if (hasSpecificAgent(groups, crawler) && isPathAllowed(matchingGroups(groups, crawler), "/")) {
      return false;
    }
    return !isPathAllowed(matchingGroups(groups, crawler), "/");
  });

  const warnings: string[] = [];
  if (existingRobots && hasGeneralDisallow(groups)) {
    warnings.push(
      "Existing robots.txt has general Disallow rules. Adding separate AI crawler groups can make those general bans ineffective. Review the result manually.",
    );
  }
  if (existingRobots && groups.some((group) => group.agents.some((agent) => agent !== "*"))) {
    warnings.push(
      "Existing robots.txt already has bot-specific rules. Separate bot rules can disable general Disallow rules. Review the result manually.",
    );
  }

  const blocks = missing.map((crawler) => `User-agent: ${crawler}\nAllow: /`);
  const additions =
    blocks.length === 0
      ? "# All listed AI crawlers are already allowed.\n"
      : [
          "# Allow AI crawlers used by ChatGPT search, ChatGPT, Claude, Perplexity, Gemini, and Common Crawl",
          "# Append these blocks. Do not replace existing robots.txt rules.",
          ...blocks,
          "",
        ].join("\n\n");

  return { additions, warnings };
}

export function formatCrawlerReport(access: CrawlerAccess[]): string {
  return access
    .map((item) => {
      const role = item.required ? "required" : "recommended";
      const state = item.allowed ? "allowed" : "blocked";
      return `${item.crawler} (${role}): ${state}`;
    })
    .join("; ");
}

export { RECOMMENDED_AI_CRAWLERS, REQUIRED_AI_CRAWLERS };

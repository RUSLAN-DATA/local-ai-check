export const REQUIRED_AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ClaudeBot",
  "PerplexityBot",
  "Google-Extended",
] as const;

export const RECOMMENDED_AI_CRAWLERS = ["ChatGPT-User", "CCBot"] as const;

export const AI_CRAWLERS = [
  ...REQUIRED_AI_CRAWLERS,
  ...RECOMMENDED_AI_CRAWLERS,
] as const;

export type AiCrawler = (typeof AI_CRAWLERS)[number];
export type RequiredAiCrawler = (typeof REQUIRED_AI_CRAWLERS)[number];

export type CheckStatus = "pass" | "warn" | "fail";

export interface CheckResult {
  id: string;
  title: string;
  status: CheckStatus;
  points: number;
  maxPoints: number;
  detail: string;
  fix?: string;
}

export interface AuditReport {
  url: string;
  score: number;
  maxScore: number;
  checks: CheckResult[];
}

export interface GenerateInput {
  name: string;
  city: string;
  phone: string;
  url: string;
}

export interface GeneratedAssets {
  llmsTxt: string;
  robotsTxt: string;
  jsonLd: string;
  robotsWarnings: string[];
}

export interface FetchedResource {
  ok: boolean;
  status: number;
  url: string;
  body: string;
  contentType: string;
}

export type FetchLike = (url: string) => Promise<FetchedResource>;

export const AI_CRAWLERS = [
  "GPTBot",
  "ClaudeBot",
  "PerplexityBot",
  "Google-Extended",
] as const;

export type AiCrawler = (typeof AI_CRAWLERS)[number];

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
}

export interface FetchedResource {
  ok: boolean;
  status: number;
  url: string;
  body: string;
  contentType: string;
}

export type FetchLike = (url: string) => Promise<FetchedResource>;

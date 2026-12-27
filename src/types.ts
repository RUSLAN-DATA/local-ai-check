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

export type ReportLang = "de" | "en" | "ru";
export type ReportFormat = "text" | "html" | "pdf" | "json";

export interface SchemaBreakdown {
  structure: string;
  completeness: string;
  dataQuality: string;
}

export interface ServicePageFinding {
  url: string;
  title: boolean;
  metaDescription: boolean;
  faqExpected: boolean;
  faqPresent: boolean;
  nameConsistent: boolean;
  detail: string;
}

export interface AuditReport {
  url: string;
  score: number;
  maxScore: number;
  checks: CheckResult[];
  schemaWarnings?: Array<{ code: string; detail: string }>;
  schemaBreakdown?: SchemaBreakdown;
  servicePages?: ServicePageFinding[];
  checkedAt?: string;
}

export interface HistoryDelta {
  previousScore: number;
  currentScore: number;
  delta: number;
  previousCheckedAt: string;
  fixed: string[];
  regressed: string[];
}

export interface JsonAuditReport {
  formatVersion: "1.0.0";
  tool: "local-ai-check";
  toolVersion: string;
  lang: ReportLang;
  url: string;
  score: number;
  maxScore: number;
  checkedAt: string;
  checks: CheckResult[];
  warnings: Array<{ code: string; detail: string }>;
  schemaBreakdown?: SchemaBreakdown;
  servicePages?: ServicePageFinding[];
  history: HistoryDelta | null;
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

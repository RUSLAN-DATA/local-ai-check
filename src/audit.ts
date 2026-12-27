import { hostnameOf } from "./html.js";
import { joinUrl, siteOrigin } from "./fetch.js";
import {
  extractSitemapLocs,
  isCompleteLocalBusiness,
  formatSchemaWarnings,
  isCompletePerson,
  looksLikeLlmsTxt,
  looksLikeSitemap,
  parsePageSignals,
} from "./html.js";
import { evaluateAiCrawlers, formatCrawlerReport, pathFromUrl } from "./robots.js";
import type { AuditReport, CheckResult, FetchLike } from "./types.js";

const LLMS_NOTE =
  "llms.txt is a structured card for AI systems; according to Google it does not improve ranking in regular Google search.";
const SCORE_NOTE =
  "A high score means the site is technically ready for AI search, not a guarantee that ChatGPT or Perplexity will recommend the company.";

function result(
  partial: Omit<CheckResult, "status"> & { status?: CheckResult["status"] },
): CheckResult {
  const status =
    partial.status ??
    (partial.points === partial.maxPoints
      ? "pass"
      : partial.points > 0
        ? "warn"
        : "fail");
  return { ...partial, status };
}

export async function auditSite(
  siteUrl: string,
  fetchResource: FetchLike,
): Promise<AuditReport> {
  const requestedOrigin = siteOrigin(siteUrl);
  const homepage = await fetchResource(siteUrl.endsWith("/") ? siteUrl : `${requestedOrigin}/`);
  const finalOrigin =
    homepage.ok && homepage.url ? siteOrigin(homepage.url) : requestedOrigin;
  const redirectedAcrossHosts =
    homepage.ok && hostnameOf(finalOrigin) !== "" && hostnameOf(finalOrigin) !== hostnameOf(requestedOrigin);
  const [llms, robots, sitemap] = await Promise.all([
    fetchResource(joinUrl(finalOrigin, "/llms.txt")),
    fetchResource(joinUrl(finalOrigin, "/robots.txt")),
    fetchResource(joinUrl(finalOrigin, "/sitemap.xml")),
  ]);

  const checks: CheckResult[] = [];

  if (llms.ok && looksLikeLlmsTxt(llms.body)) {
    checks.push(
      result({
        id: "llms-txt",
        title: "/llms.txt",
        points: 15,
        maxPoints: 15,
        detail: `Found a usable /llms.txt file for AI assistants. ${LLMS_NOTE}`,
      }),
    );
  } else {
    checks.push(
      result({
        id: "llms-txt",
        title: "/llms.txt",
        points: 0,
        maxPoints: 15,
        detail: llms.ok
          ? `/llms.txt was reachable but did not look like a useful llms.txt file. ${LLMS_NOTE}`
          : `/llms.txt was not found (HTTP ${llms.status || "error"}). ${LLMS_NOTE}`,
        fix: "Publish /llms.txt with the business name, city, phone, URL, and key pages.",
      }),
    );
  }

  const sitemapPaths =
    sitemap.ok && looksLikeSitemap(sitemap.body, sitemap.contentType)
      ? ["/", ...extractSitemapLocs(sitemap.body).map(pathFromUrl)]
      : ["/"];
  const uniquePaths = [...new Set(sitemapPaths)];
  const robotsMissing = !robots.ok && robots.status === 404;
  const robotsUnknown = !robots.ok && robots.status !== 404;
  const robotsBody = robots.ok ? robots.body : robotsMissing ? null : "";
  const crawlerAccess = robotsUnknown
    ? evaluateAiCrawlers("User-agent: *\nDisallow: /", uniquePaths).map((item) => ({
        ...item,
        allowed: false,
        reason: `robots.txt could not be verified (HTTP ${robots.status || "error"}).`,
      }))
    : evaluateAiCrawlers(robotsBody, uniquePaths);
  const required = crawlerAccess.filter((item) => item.required);
  const recommended = crawlerAccess.filter((item) => !item.required);
  const allowedRequired = required.filter((item) => item.allowed).length;
  const crawlerPoints = Math.round((allowedRequired / required.length) * 20);
  const blockedRequired = required.filter((item) => !item.allowed).map((item) => item.crawler);
  const blockedRecommended = recommended
    .filter((item) => !item.allowed)
    .map((item) => item.crawler);
  const crawlerDetail = formatCrawlerReport(crawlerAccess);
  checks.push(
    result({
      id: "robots-ai",
      title: "robots.txt AI crawlers",
      points: crawlerPoints,
      maxPoints: 20,
      detail:
        robotsUnknown
          ? `robots.txt could not be verified (HTTP ${robots.status || "error"}). AI crawler access is unknown.`
          : blockedRequired.length === 0 && blockedRecommended.length === 0
            ? robots.ok
              ? crawlerDetail
              : `No robots.txt found; AI crawlers are allowed by default. ${crawlerDetail}`
            : crawlerDetail,
      fix:
        robotsUnknown
          ? "Make /robots.txt publicly reachable, then allow the AI crawlers."
          : blockedRequired.length === 0 && blockedRecommended.length === 0 && robots.ok
            ? undefined
            : blockedRequired.length > 0 || blockedRecommended.length > 0
              ? `Allow ${[...blockedRequired, ...blockedRecommended].join(", ")} in robots.txt for the homepage and sitemap pages.`
              : "Add explicit Allow rules for GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended, ChatGPT-User, and CCBot.",
      status:
        robotsUnknown || blockedRequired.length > 0
          ? "fail"
          : blockedRecommended.length > 0 || robotsMissing
            ? "warn"
            : "pass",
    }),
  );

  if (!homepage.ok) {
    checks.push(
      result({
        id: "homepage",
        title: "Homepage fetch",
        points: 0,
        maxPoints: 0,
        status: "fail",
        detail: `Could not fetch the homepage (HTTP ${homepage.status || "error"}). ${homepage.body}`,
        fix: "Make sure the URL is public and returns HTML.",
      }),
    );
  } else if (redirectedAcrossHosts) {
    checks.push(
      result({
        id: "homepage",
        title: "Homepage fetch",
        points: 0,
        maxPoints: 0,
        status: "warn",
        detail: `The homepage redirected from ${requestedOrigin} to ${finalOrigin}. Other files were checked on the final host.`,
      }),
    );
  }

  const html = homepage.ok ? homepage.body : "";
  const signals = parsePageSignals(html, siteUrl);
  const entity = signals.schemaEntity;
  const complete =
    entity &&
    ((entity.kind === "LocalBusiness" && isCompleteLocalBusiness(entity)) ||
      (entity.kind === "Person" && isCompletePerson(entity)));
  const warningText =
    signals.schemaWarnings.length > 0
      ? ` Warnings: ${formatSchemaWarnings(signals.schemaWarnings)}`
      : "";

  checks.push(
    complete && entity
      ? result({
          id: "local-business",
          title: "LocalBusiness JSON-LD",
          points: 20,
          maxPoints: 20,
          status: signals.schemaWarnings.length > 0 ? "warn" : "pass",
          detail: `Found ${entity.type} schema (${signals.jsonLdTypes.join(", ")}).${warningText}`,
          fix:
            signals.schemaWarnings.length > 0
              ? "Review schema name, telephone, and url. Quality warnings do not change the score."
              : undefined,
        })
      : result({
          id: "local-business",
          title: "LocalBusiness JSON-LD",
          points: 0,
          maxPoints: 20,
          detail: homepage.ok
            ? entity
              ? `Found ${entity.type} schema, but required fields are incomplete.${warningText}`
              : signals.invalidJsonLdCount > 0
                ? `No valid schema.org LocalBusiness or Person JSON-LD found. ${signals.invalidJsonLdCount} JSON-LD block(s) could not be parsed.`
                : "No schema.org LocalBusiness or Person JSON-LD found on the homepage."
            : "Skipped because the homepage could not be fetched.",
          fix: "Add LocalBusiness JSON-LD with name, address, telephone, and url, or Person JSON-LD with name, jobTitle, url, and email or telephone.",
        }),
  );

  checks.push(
    signals.hasFaqPage
      ? result({
          id: "faq",
          title: "FAQPage schema",
          points: 10,
          maxPoints: 10,
          detail: `Found FAQPage JSON-LD with ${signals.faqQuestionCount} question(s) and answers.`,
        })
      : result({
          id: "faq",
          title: "FAQPage schema",
          points: 0,
          maxPoints: 10,
          detail: homepage.ok
            ? "No FAQPage JSON-LD with at least one question and answer found on the homepage."
            : "Skipped because the homepage could not be fetched.",
          fix: "Add FAQPage JSON-LD for common customer questions.",
        }),
  );

  if (sitemap.ok && looksLikeSitemap(sitemap.body, sitemap.contentType)) {
    checks.push(
      result({
        id: "sitemap",
        title: "/sitemap.xml",
        points: 10,
        maxPoints: 10,
        detail: "Found a sitemap at /sitemap.xml.",
      }),
    );
  } else {
    checks.push(
      result({
        id: "sitemap",
        title: "/sitemap.xml",
        points: 0,
        maxPoints: 10,
        detail: sitemap.ok
          ? "/sitemap.xml was reachable but was not a valid sitemap with absolute URLs."
          : `/sitemap.xml was not found (HTTP ${sitemap.status || "error"}).`,
        fix: "Publish /sitemap.xml listing the canonical pages of the site.",
      }),
    );
  }

  checks.push(
    signals.metaDescription
      ? result({
          id: "meta-description",
          title: "Meta description",
          points: 10,
          maxPoints: 10,
          detail: `Meta description: ${signals.metaDescription}`,
        })
      : result({
          id: "meta-description",
          title: "Meta description",
          points: 0,
          maxPoints: 10,
          detail: homepage.ok
            ? "No meta description found."
            : "Skipped because the homepage could not be fetched.",
          fix: "Add a unique meta description that names the business, city, and offer.",
        }),
  );

  const ogFields = [
    signals.openGraph.title,
    signals.openGraph.description,
    signals.openGraph.url,
    signals.openGraph.image,
  ];
  const ogPresent = ogFields.filter(Boolean).length;
  const ogPoints = Math.round((ogPresent / 4) * 15);
  checks.push(
    result({
      id: "open-graph",
      title: "Open Graph",
      points: ogPoints,
      maxPoints: 15,
      detail:
        ogPresent === 4
          ? "Found og:title, og:description, a valid og:url, and a valid og:image URL."
          : `Found ${ogPresent}/4 usable Open Graph tags.`,
      fix:
        ogPresent === 4
          ? undefined
          : "Add og:title, og:description, og:url, and og:image meta tags.",
    }),
  );

  const score = checks.reduce((sum, check) => sum + check.points, 0);
  const maxScore = checks.reduce((sum, check) => sum + check.maxPoints, 0);

  return {
    url: siteUrl,
    score,
    maxScore: maxScore || 100,
    checks,
    schemaWarnings: signals.schemaWarnings,
    checkedAt: new Date().toISOString(),
  };
}

export function formatAuditReport(report: AuditReport): string {
  const lines = [
    `local-ai-check  ${report.url}`,
    "",
    `Score: ${report.score}/${report.maxScore}`,
    "",
  ];

  for (const check of report.checks) {
    const mark = check.status === "pass" ? "PASS" : check.status === "warn" ? "WARN" : "FAIL";
    lines.push(`[${mark}] ${check.title} (${check.points}/${check.maxPoints})`);
    lines.push(`       ${check.detail}`);
  }

  const fixes = report.checks.filter((check) => check.fix);
  lines.push("");
  if (fixes.length === 0) {
    lines.push("What to fix: nothing critical. Keep llms.txt, schema, and crawler access up to date.");
  } else {
    lines.push("What to fix:");
    for (const check of fixes) {
      lines.push(`- ${check.title}: ${check.fix}`);
    }
  }
  lines.push("");
  lines.push(SCORE_NOTE);
  lines.push("");
  return lines.join("\n");
}

export { LLMS_NOTE, SCORE_NOTE };

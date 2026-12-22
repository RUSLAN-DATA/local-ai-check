import { joinUrl, siteOrigin } from "./fetch.js";
import { looksLikeLlmsTxt, looksLikeSitemap, parsePageSignals } from "./html.js";
import { evaluateAiCrawlers } from "./robots.js";
import type { AuditReport, CheckResult, FetchLike } from "./types.js";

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
  const origin = siteOrigin(siteUrl);
  const homepage = await fetchResource(siteUrl.endsWith("/") ? siteUrl : `${origin}/`);
  const llms = await fetchResource(joinUrl(origin, "/llms.txt"));
  const robots = await fetchResource(joinUrl(origin, "/robots.txt"));
  const sitemap = await fetchResource(joinUrl(origin, "/sitemap.xml"));

  const checks: CheckResult[] = [];

  if (llms.ok && looksLikeLlmsTxt(llms.body)) {
    checks.push(
      result({
        id: "llms-txt",
        title: "/llms.txt",
        points: 15,
        maxPoints: 15,
        detail: "Found a usable /llms.txt file for AI assistants.",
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
          ? "/llms.txt was reachable but did not look like a useful llms.txt file."
          : `/llms.txt was not found (HTTP ${llms.status || "error"}).`,
        fix: "Publish /llms.txt with the business name, city, phone, URL, and key pages.",
      }),
    );
  }

  const robotsBody = robots.ok ? robots.body : null;
  const crawlerAccess = evaluateAiCrawlers(robotsBody);
  const allowedCount = crawlerAccess.filter((item) => item.allowed).length;
  const crawlerPoints = allowedCount * 5;
  const blocked = crawlerAccess.filter((item) => !item.allowed).map((item) => item.crawler);
  checks.push(
    result({
      id: "robots-ai",
      title: "robots.txt AI crawlers",
      points: crawlerPoints,
      maxPoints: 20,
      detail:
        blocked.length === 0
          ? robots.ok
            ? "GPTBot, ClaudeBot, PerplexityBot, and Google-Extended can crawl the homepage."
            : "No robots.txt found; AI crawlers are allowed by default."
          : `Blocked crawlers: ${blocked.join(", ")}.`,
      fix:
        blocked.length === 0 && robots.ok
          ? undefined
          : blocked.length > 0
            ? `Allow ${blocked.join(", ")} in robots.txt (Allow: /).`
            : "Add explicit Allow rules for GPTBot, ClaudeBot, PerplexityBot, and Google-Extended.",
      status:
        blocked.length === 0 ? (robots.ok ? "pass" : "warn") : allowedCount > 0 ? "warn" : "fail",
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
        detail: `Could not fetch the homepage (HTTP ${homepage.status || "error"}).`,
        fix: "Make sure the URL is public and returns HTML.",
      }),
    );
  }

  const html = homepage.ok ? homepage.body : "";
  const signals = parsePageSignals(html);

  checks.push(
    signals.hasLocalBusiness
      ? result({
          id: "local-business",
          title: "LocalBusiness JSON-LD",
          points: 20,
          maxPoints: 20,
          detail: `Found LocalBusiness schema (${signals.jsonLdTypes.join(", ")}).`,
        })
      : result({
          id: "local-business",
          title: "LocalBusiness JSON-LD",
          points: 0,
          maxPoints: 20,
          detail: homepage.ok
            ? "No schema.org LocalBusiness JSON-LD found on the homepage."
            : "Skipped because the homepage could not be fetched.",
          fix: "Add LocalBusiness JSON-LD with name, address, telephone, and url.",
        }),
  );

  checks.push(
    signals.hasFaqPage
      ? result({
          id: "faq",
          title: "FAQPage schema",
          points: 10,
          maxPoints: 10,
          detail: "Found FAQPage JSON-LD.",
        })
      : result({
          id: "faq",
          title: "FAQPage schema",
          points: 0,
          maxPoints: 10,
          detail: homepage.ok
            ? "No FAQPage JSON-LD found on the homepage."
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
          ? "/sitemap.xml was reachable but did not look like a sitemap."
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
          ? "Found og:title, og:description, og:url, and og:image."
          : `Found ${ogPresent}/4 core Open Graph tags.`,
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
  return lines.join("\n");
}

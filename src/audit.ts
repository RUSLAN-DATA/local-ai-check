import { hostnameOf } from "./html.js";
import { joinUrl, siteOrigin } from "./fetch.js";
import {
  isCompleteLocalBusiness,
  formatSchemaWarnings,
  isCompletePerson,
  llmsUsefulnessWarning,
  looksLikeLlmsTxt,
  looksLikeSitemap,
  parsePageSignals,
  schemaBreakdown,
} from "./html.js";
import { evaluateAiCrawlers, formatCrawlerReport } from "./robots.js";
import { collectSitemapPages } from "./sitemap.js";
import type { AuditReport, CheckResult, FetchLike, FetchedResource, ServicePageFinding } from "./types.js";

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

export function describeResourceProblem(resource: FetchedResource, label: string): string {
  if (resource.ok) {
    return `${label} was reachable but was not in the expected format.`;
  }
  if (resource.status === 404) {
    return `${label} was not found (HTTP 404).`;
  }
  if (resource.status === 403) {
    return `${label} was forbidden (HTTP 403).`;
  }
  if (resource.status >= 500) {
    return `${label} returned a server error (HTTP ${resource.status}).`;
  }
  if (resource.status === 0) {
    const timeout = /abort|timed out|timeout/i.test(resource.body);
    return timeout
      ? `${label} could not be fetched because the request timed out.`
      : `${label} could not be fetched because of a network error.`;
  }
  return `${label} could not be fetched (HTTP ${resource.status}).`;
}

function robotsState(robots: FetchedResource): "ok" | "unavailable" | "unconfirmed" {
  if (robots.ok) {
    return "ok";
  }
  if (robots.status >= 400 && robots.status < 500) {
    return "unavailable";
  }
  return "unconfirmed";
}

function pickServicePages(urls: string[], homepage: string): string[] {
  const keys = ["leistung", "service", "preis", "angebot"];
  const homepagePath = (() => {
    try {
      return new URL(homepage).pathname.replace(/\/$/, "") || "/";
    } catch {
      return "/";
    }
  })();
  const candidates = urls.filter((url) => {
    try {
      const path = new URL(url).pathname.replace(/\/$/, "") || "/";
      return path !== "/" && path !== homepagePath;
    } catch {
      return false;
    }
  });
  const keyed = candidates.filter((url) => keys.some((key) => url.toLowerCase().includes(key)));
  const chosen = (keyed.length > 0 ? keyed : candidates).slice(0, 3);
  return chosen;
}

async function auditServicePages(
  urls: string[],
  fetchResource: FetchLike,
  homepageName: string,
  homepageHasFaq: boolean,
): Promise<ServicePageFinding[]> {
  const findings: ServicePageFinding[] = [];
  for (const url of urls) {
    const page = await fetchResource(url);
    if (!page.ok) {
      findings.push({
        url,
        title: false,
        metaDescription: false,
        faqExpected: homepageHasFaq,
        faqPresent: false,
        nameConsistent: false,
        detail: describeResourceProblem(page, url),
      });
      continue;
    }
    const signals = parsePageSignals(page.body, url);
    const title = Boolean(signals.pageName);
    const metaDescription = Boolean(signals.metaDescription);
    const faqPresent = signals.hasFaqPage;
    const nameConsistent =
      !homepageName || !signals.schemaEntity?.name
        ? true
        : signals.schemaEntity.name.toLowerCase().includes(homepageName.toLowerCase()) ||
          homepageName.toLowerCase().includes(signals.schemaEntity.name.toLowerCase()) ||
          signals.pageName.toLowerCase().includes(homepageName.toLowerCase());
    const parts = [
      title ? "title present" : "title missing",
      metaDescription ? "meta description present" : "meta description missing",
      homepageHasFaq
        ? faqPresent
          ? "FAQPage present"
          : "FAQPage missing while the homepage has one"
        : "FAQPage not required",
      nameConsistent ? "name consistent with the homepage" : "JSON-LD name differs from the homepage",
    ];
    findings.push({
      url,
      title,
      metaDescription,
      faqExpected: homepageHasFaq,
      faqPresent,
      nameConsistent,
      detail: parts.join("; "),
    });
  }
  return findings;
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
    const generic = llmsUsefulnessWarning(llms.body);
    checks.push(
      result({
        id: "llms-txt",
        title: "/llms.txt",
        points: 15,
        maxPoints: 15,
        status: generic ? "warn" : "pass",
        detail: generic
          ? `Found /llms.txt, but ${generic} ${LLMS_NOTE}`
          : `Found a usable /llms.txt file for AI assistants. ${LLMS_NOTE}`,
        fix: generic
          ? "Add the business name, a short description, services, and links to key pages."
          : undefined,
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
          : `${describeResourceProblem(llms, "/llms.txt")} ${LLMS_NOTE}`,
        fix: "Publish /llms.txt with the business name, city, phone, URL, and key pages.",
      }),
    );
  }

  const sitemapPages = await collectSitemapPages(sitemap, fetchResource, hostnameOf(finalOrigin));
  const uniquePaths = sitemapPages.ok ? sitemapPages.pagePaths : ["/"];
  const robotsKind = robotsState(robots);
  const crawlerAccess =
    robotsKind === "unconfirmed"
      ? evaluateAiCrawlers("User-agent: *\nDisallow: /", uniquePaths).map((item) => ({
          ...item,
          allowed: false,
          reason: `robots.txt access is unconfirmed (HTTP ${robots.status || "error"}).`,
        }))
      : evaluateAiCrawlers(robotsKind === "unavailable" ? null : robots.body, uniquePaths);
  const required = crawlerAccess.filter((item) => item.required);
  const recommended = crawlerAccess.filter((item) => !item.required);
  const allowedRequired = required.filter((item) => item.allowed).length;
  const crawlerPoints = Math.round((allowedRequired / required.length) * 20);
  const blockedRequired = required.filter((item) => !item.allowed).map((item) => item.crawler);
  const blockedRecommended = recommended
    .filter((item) => !item.allowed)
    .map((item) => item.crawler);
  const crawlerDetail = formatCrawlerReport(crawlerAccess);
  const unavailableNote =
    robots.status === 404
      ? "No robots.txt found; AI crawlers are allowed by default."
      : `robots.txt is unavailable (HTTP ${robots.status}); crawling is allowed by the robots standard.`;
  checks.push(
    result({
      id: "robots-ai",
      title: "robots.txt AI crawlers",
      points: robotsKind === "unconfirmed" ? 0 : crawlerPoints,
      maxPoints: 20,
      detail:
        robotsKind === "unconfirmed"
          ? `robots.txt access is unconfirmed (HTTP ${robots.status || "error"}). AI crawler access is unknown.`
          : blockedRequired.length === 0 && blockedRecommended.length === 0
            ? robotsKind === "ok"
              ? crawlerDetail
              : `${unavailableNote} ${crawlerDetail}`
            : crawlerDetail,
      fix:
        robotsKind === "unconfirmed"
          ? "Make /robots.txt publicly reachable, then allow the AI crawlers."
          : blockedRequired.length === 0 && blockedRecommended.length === 0 && robotsKind === "ok"
            ? undefined
            : blockedRequired.length > 0 || blockedRecommended.length > 0
              ? `Allow ${[...blockedRequired, ...blockedRecommended].join(", ")} in robots.txt for the homepage and sitemap pages.`
              : "Add explicit Allow rules for GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended, ChatGPT-User, and CCBot.",
      status:
        robotsKind === "unconfirmed" || blockedRequired.length > 0
          ? "fail"
          : blockedRecommended.length > 0 || robotsKind === "unavailable"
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
  const breakdown = schemaBreakdown(entity, signals.schemaWarnings, signals.invalidJsonLdCount);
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

  if (sitemap.ok && looksLikeSitemap(sitemap.body, sitemap.contentType) && sitemapPages.ok) {
    checks.push(
      result({
        id: "sitemap",
        title: "/sitemap.xml",
        points: 10,
        maxPoints: 10,
        status: sitemapPages.truncated ? "warn" : "pass",
        detail: sitemapPages.detail
          ? `Found a sitemap at /sitemap.xml. ${sitemapPages.detail}`
          : "Found a sitemap at /sitemap.xml.",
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
          : describeResourceProblem(sitemap, "/sitemap.xml"),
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

  const servicePages = sitemapPages.ok
    ? await auditServicePages(
        pickServicePages(sitemapPages.pageUrls, homepage.url || siteUrl),
        fetchResource,
        signals.schemaEntity?.name || signals.pageName,
        signals.hasFaqPage,
      )
    : [];

  const score = checks.reduce((sum, check) => sum + check.points, 0);
  const maxScore = checks.reduce((sum, check) => sum + check.maxPoints, 0);

  return {
    url: siteUrl,
    score,
    maxScore: maxScore || 100,
    checks,
    schemaWarnings: signals.schemaWarnings,
    schemaBreakdown: breakdown,
    servicePages,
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
    if (check.id === "local-business" && report.schemaBreakdown) {
      lines.push(`       ${report.schemaBreakdown.structure}`);
      lines.push(`       ${report.schemaBreakdown.completeness}`);
      lines.push(`       ${report.schemaBreakdown.dataQuality}`);
    }
  }

  if (report.servicePages && report.servicePages.length > 0) {
    lines.push("");
    lines.push("Service pages:");
    for (const page of report.servicePages) {
      lines.push(`- ${page.url}: ${page.detail}`);
    }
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

import { auditSite } from "./audit.js";
import { messages } from "./i18n.js";
import type { AuditReport, FetchLike, ReportLang } from "./types.js";

export interface CompareGap {
  id: string;
  title: string;
  mine: number;
  best: number;
  bestUrl: string;
  maxPoints: number;
}

export interface CompareResult {
  reports: AuditReport[];
  leaderUrl: string;
  gaps: CompareGap[];
}

export async function compareSites(
  urls: string[],
  fetchResource: FetchLike,
): Promise<CompareResult> {
  if (urls.length < 2) {
    throw new Error("compare needs your site and at least one competitor.");
  }
  const reports: AuditReport[] = new Array(urls.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < urls.length) {
      const index = next;
      next += 1;
      reports[index] = await auditSite(urls[index] as string, fetchResource);
    }
  }
  const workers = Array.from({ length: Math.min(3, urls.length) }, () => worker());
  await Promise.all(workers);
  const mine = reports[0];
  const competitors = reports.slice(1);
  const leader = [...reports].sort((a, b) => b.score - a.score)[0] ?? mine;
  const gaps: CompareGap[] = [];
  for (const check of mine.checks) {
    let best = check;
    let bestUrl = mine.url;
    for (const competitor of competitors) {
      const other = competitor.checks.find((item) => item.id === check.id);
      if (other && other.points > best.points) {
        best = other;
        bestUrl = competitor.url;
      }
    }
    if (best.points > check.points) {
      gaps.push({
        id: check.id,
        title: check.title,
        mine: check.points,
        best: best.points,
        bestUrl,
        maxPoints: check.maxPoints,
      });
    }
  }
  gaps.sort((a, b) => b.maxPoints - a.maxPoints || b.best - b.mine - (a.best - a.mine));
  return { reports, leaderUrl: leader.url, gaps };
}

export function formatCompareText(result: CompareResult, lang: ReportLang | null): string {
  const copy = lang ? messages(lang) : null;
  const ids = result.reports[0]?.checks.map((check) => check.id) ?? [];
  const header = [
    copy ? copy.compareTitle : "local-ai-check compare",
    "",
    `${copy ? copy.compareCheck : "Check"}\t${result.reports.map((report) => report.url).join("\t")}`,
  ];
  const rows = ids.map((id) => {
    const title = copy?.checks[id]?.title ?? result.reports[0]?.checks.find((check) => check.id === id)?.title ?? id;
    const cells = result.reports.map((report) => {
      const check = report.checks.find((item) => item.id === id);
      return check ? `${check.points}/${check.maxPoints}` : "-";
    });
    const leader = [...result.reports].sort((a, b) => {
      const left = a.checks.find((item) => item.id === id)?.points ?? 0;
      const right = b.checks.find((item) => item.id === id)?.points ?? 0;
      return right - left;
    })[0];
    return `${title}\t${cells.join("\t")}\t${copy ? copy.compareLeader : "Leader"}: ${leader?.url ?? ""}`;
  });
  const scores = result.reports.map((report) => `${report.url}: ${report.score}/${report.maxScore}`);
  const gapLines =
    result.gaps.length === 0
      ? [copy ? copy.compareNoGaps : "Your site is not behind the compared competitors."]
      : result.gaps.map((gap) => {
          const title = copy?.checks[gap.id]?.title ?? gap.title;
          const fix = copy?.checks[gap.id]?.fix ?? "";
          return `- ${title}: ${gap.mine}/${gap.maxPoints} vs ${gap.best}/${gap.maxPoints} (${gap.bestUrl})${fix ? ` — ${fix}` : ""}`;
        });

  return [
    ...header,
    ...rows,
    "",
    ...scores,
    "",
    copy ? copy.compareGaps : "What your site is missing compared with the strongest competitor",
    ...gapLines,
    "",
  ].join("\n");
}

export function formatCompareJson(result: CompareResult, lang: ReportLang): string {
  return `${JSON.stringify(
    {
      formatVersion: "1.0.0",
      tool: "local-ai-check",
      lang,
      leaderUrl: result.leaderUrl,
      sites: result.reports.map((report) => ({
        url: report.url,
        score: report.score,
        maxScore: report.maxScore,
        checks: report.checks.map((check) => ({
          id: check.id,
          points: check.points,
          maxPoints: check.maxPoints,
          status: check.status,
        })),
      })),
      gaps: result.gaps,
    },
    null,
    2,
  )}\n`;
}

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { messages } from "./i18n.js";
import type { AuditReport, ReportLang } from "./types.js";

export function badgeColor(score: number, maxScore: number): string {
  const ratio = maxScore === 0 ? 0 : score / maxScore;
  if (ratio >= 0.9) {
    return "#2e7d32";
  }
  if (ratio >= 0.6) {
    return "#f9a825";
  }
  return "#c62828";
}

export function renderBadgeSvg(report: AuditReport, lang: ReportLang = "en"): string {
  const copy = messages(lang);
  const label = "local-ai-check";
  const value = `${report.score}/${report.maxScore}`;
  const color = badgeColor(report.score, report.maxScore);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="168" height="28" role="img" aria-label="${escapeXml(copy.badgeAlt)}: ${escapeXml(value)}">
  <title>${escapeXml(copy.badgeAlt)}: ${escapeXml(value)}</title>
  <rect width="108" height="28" fill="#24292f"/>
  <rect x="108" width="60" height="28" fill="${color}"/>
  <text x="54" y="18" fill="#ffffff" text-anchor="middle" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11">${label}</text>
  <text x="138" y="18" fill="#ffffff" text-anchor="middle" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11">${escapeXml(value)}</text>
</svg>
`;
}

export function badgeMarkdown(report: AuditReport, fileName = "badge.svg"): string {
  return `[![local-ai-check ${report.score}/${report.maxScore}](${fileName})](${report.url})`;
}

export function badgeHtml(report: AuditReport, fileName = "badge.svg"): string {
  return `<a href="${escapeXml(report.url)}"><img src="${escapeXml(fileName)}" alt="local-ai-check ${report.score}/${report.maxScore}" width="168" height="28"></a>`;
}

export async function writeBadge(
  report: AuditReport,
  lang: ReportLang,
  cwd = process.cwd(),
): Promise<{ svgPath: string; markdown: string; html: string }> {
  const svgPath = join(cwd, "badge.svg");
  const svg = renderBadgeSvg(report, lang);
  await writeFile(svgPath, svg, "utf8");
  return {
    svgPath,
    markdown: badgeMarkdown(report),
    html: badgeHtml(report),
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

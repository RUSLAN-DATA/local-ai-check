import { fill, messages } from "./i18n.js";
import type {
  AuditReport,
  HistoryDelta,
  JsonAuditReport,
  ReportLang,
} from "./types.js";

export const TOOL_VERSION = "0.5.1";
export const FORMAT_VERSION = "1.0.0" as const;

function statusWord(lang: ReportLang, status: string): string {
  if (lang === "de") {
    return status === "pass" ? "gut" : status === "warn" ? "prüfen" : "fehlt";
  }
  if (lang === "ru") {
    return status === "pass" ? "хорошо" : status === "warn" ? "проверить" : "нет";
  }
  return status === "pass" ? "good" : status === "warn" ? "check" : "missing";
}

function light(status: string): string {
  if (status === "pass") {
    return "🟢";
  }
  if (status === "warn") {
    return "🟡";
  }
  return "🔴";
}

export function formatOwnerText(
  report: AuditReport,
  lang: ReportLang,
  history: HistoryDelta | null = null,
): string {
  const copy = messages(lang);
  const lines = [
    `${copy.reportTitle}`,
    report.url,
    "",
    `${copy.scoreLabel}: ${report.score}/${report.maxScore}`,
    `${copy.dateLabel}: ${(report.checkedAt ?? new Date().toISOString()).slice(0, 10)}`,
    "",
    copy.trafficTitle,
  ];

  for (const check of report.checks) {
    const item = copy.checks[check.id];
    const title = item?.title ?? check.title;
    const meaning =
      check.status === "pass"
        ? item?.meaningPass ?? check.detail
        : check.status === "warn"
          ? item?.meaningWarn ?? item?.meaningFail ?? check.detail
          : item?.meaningFail ?? check.detail;
    lines.push(`${light(check.status)} ${title} (${check.points}/${check.maxPoints}) — ${statusWord(lang, check.status)}`);
    lines.push(`   ${meaning}`);
    if (check.status !== "pass" && item) {
      lines.push(`   ${item.fix} (${item.time})`);
    }
  }

  const warnings = report.schemaWarnings ?? [];
  if (warnings.length > 0) {
    lines.push("");
    lines.push(copy.warningsTitle);
    for (const warning of warnings) {
      lines.push(`- ${copy.warnings[warning.code] ?? warning.detail}`);
    }
  }

  const fixes = report.checks
    .filter((check) => check.status !== "pass")
    .sort((a, b) => b.maxPoints - a.maxPoints);
  lines.push("");
  lines.push(copy.fixesTitle);
  if (fixes.length === 0) {
    lines.push(copy.noFixes);
  } else {
    for (const check of fixes) {
      const item = copy.checks[check.id];
      lines.push(`- ${item?.title ?? check.title}: ${item?.fix ?? check.fix ?? ""} (${item?.time ?? ""})`);
    }
  }

  if (history) {
    lines.push("");
    lines.push(formatHistoryLine(history, lang));
    if (history.fixed.length > 0) {
      lines.push(`${copy.historyFixed}: ${history.fixed.map((id) => copy.checks[id]?.title ?? id).join(", ")}`);
    }
    if (history.regressed.length > 0) {
      lines.push(
        `${copy.historyRegressed}: ${history.regressed.map((id) => copy.checks[id]?.title ?? id).join(", ")}`,
      );
    }
  }

  lines.push("");
  lines.push(copy.llmsNote);
  lines.push(copy.scoreNote);
  lines.push("");
  return lines.join("\n");
}

export function formatHistoryLine(history: HistoryDelta, lang: ReportLang): string {
  const copy = messages(lang);
  if (history.delta > 0) {
    return fill(copy.historyUp, {
      prev: history.previousScore,
      now: history.currentScore,
      delta: history.delta,
    });
  }
  if (history.delta < 0) {
    return fill(copy.historyDown, {
      prev: history.previousScore,
      now: history.currentScore,
      delta: Math.abs(history.delta),
    });
  }
  return fill(copy.historySame, { now: history.currentScore });
}

export function toJsonReport(
  report: AuditReport,
  lang: ReportLang,
  history: HistoryDelta | null,
): JsonAuditReport {
  return {
    formatVersion: FORMAT_VERSION,
    tool: "local-ai-check",
    toolVersion: TOOL_VERSION,
    lang,
    url: report.url,
    score: report.score,
    maxScore: report.maxScore,
    checkedAt: report.checkedAt ?? new Date().toISOString(),
    checks: report.checks,
    warnings: report.schemaWarnings ?? [],
    schemaBreakdown: report.schemaBreakdown,
    servicePages: report.servicePages,
    history,
  };
}

export function formatJsonReport(
  report: AuditReport,
  lang: ReportLang,
  history: HistoryDelta | null,
): string {
  return `${JSON.stringify(toJsonReport(report, lang, history), null, 2)}\n`;
}

export function formatHtmlReport(
  report: AuditReport,
  lang: ReportLang,
  history: HistoryDelta | null = null,
): string {
  const copy = messages(lang);
  const date = (report.checkedAt ?? new Date().toISOString()).slice(0, 10);
  const checks = report.checks
    .map((check) => {
      const item = copy.checks[check.id];
      const meaning =
        check.status === "pass"
          ? item?.meaningPass ?? check.detail
          : check.status === "warn"
            ? item?.meaningWarn ?? item?.meaningFail ?? check.detail
            : item?.meaningFail ?? check.detail;
      const extra =
        check.status === "pass"
          ? ""
          : `<p class="fix">${escapeHtml(item?.fix ?? check.fix ?? "")} · ${escapeHtml(item?.time ?? "")}</p>`;
      return `<article class="check ${check.status}">
        <div class="light">${light(check.status)}</div>
        <div>
          <h3>${escapeHtml(item?.title ?? check.title)} <span>${check.points}/${check.maxPoints}</span></h3>
          <p>${escapeHtml(meaning)}</p>
          ${
            check.id === "local-business" && report.schemaBreakdown
              ? `<p>${escapeHtml(report.schemaBreakdown.structure)}</p><p>${escapeHtml(report.schemaBreakdown.completeness)}</p><p>${escapeHtml(report.schemaBreakdown.dataQuality)}</p>`
              : ""
          }
          ${extra}
        </div>
      </article>`;
    })
    .join("\n");

  const warnings = (report.schemaWarnings ?? [])
    .map((warning) => `<li>${escapeHtml(copy.warnings[warning.code] ?? warning.detail)}</li>`)
    .join("");

  const fixes = report.checks
    .filter((check) => check.status !== "pass")
    .sort((a, b) => b.maxPoints - a.maxPoints)
    .map((check) => {
      const item = copy.checks[check.id];
      return `<li><strong>${escapeHtml(item?.title ?? check.title)}</strong> — ${escapeHtml(item?.fix ?? check.fix ?? "")} <em>${escapeHtml(item?.time ?? "")}</em></li>`;
    })
    .join("");

  const historyBlock = history
    ? `<section class="history"><p>${escapeHtml(formatHistoryLine(history, lang))}</p></section>`
    : "";

  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(copy.reportTitle)} · ${report.score}/${report.maxScore}</title>
  <style>
    :root { color-scheme: light; --bg:#f6f3ee; --card:#fff; --ink:#1f1a17; --muted:#5c564f; --line:#e4ddd4; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: Georgia, "Times New Roman", serif; background:var(--bg); color:var(--ink); }
    main { max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; }
    header { background:var(--card); border:1px solid var(--line); border-radius: 20px; padding: 24px; }
    .score { font-size: 64px; line-height: 1; margin: 8px 0; }
    .muted { color: var(--muted); }
    button { margin-top: 12px; border:0; border-radius: 999px; padding: 10px 16px; background:#1f1a17; color:#fff; font: inherit; }
    .check { display:flex; gap:12px; background:var(--card); border:1px solid var(--line); border-radius:16px; padding:14px; margin:10px 0; }
    .check h3 { margin:0 0 6px; font-size: 1.05rem; }
    .check h3 span { color: var(--muted); font-weight: normal; }
    .light { font-size: 1.4rem; }
    ol, ul { padding-left: 1.2rem; }
    @media (max-width: 600px) { .score { font-size: 48px; } main { padding: 16px 12px 32px; } }
    @media print { button { display:none; } body { background:#fff; } }
  </style>
</head>
<body>
  <main>
    <header>
      <p class="muted">${escapeHtml(copy.reportTitle)}</p>
      <h1>${escapeHtml(report.url)}</h1>
      <p class="score">${report.score}<span class="muted">/${report.maxScore}</span></p>
      <p class="muted">${escapeHtml(copy.dateLabel)} ${escapeHtml(date)}</p>
      <button type="button" onclick="window.print()">${escapeHtml(copy.printButton)}</button>
      <p class="muted">${escapeHtml(copy.pdfHint)}</p>
    </header>
    ${historyBlock}
    <h2>${escapeHtml(copy.trafficTitle)}</h2>
    ${checks}
    ${warnings ? `<h2>${escapeHtml(copy.warningsTitle)}</h2><ul>${warnings}</ul>` : ""}
    ${
      report.servicePages && report.servicePages.length > 0
        ? `<h2>Service pages</h2><ul>${report.servicePages
            .map((page) => `<li>${escapeHtml(page.url)}: ${escapeHtml(page.detail)}</li>`)
            .join("")}</ul>`
        : ""
    }
    <h2>${escapeHtml(copy.fixesTitle)}</h2>
    ${fixes ? `<ol>${fixes}</ol>` : `<p>${escapeHtml(copy.noFixes)}</p>`}
    <p class="muted">${escapeHtml(copy.llmsNote)}</p>
    <p class="muted">${escapeHtml(copy.scoreNote)}</p>
  </main>
</body>
</html>
`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

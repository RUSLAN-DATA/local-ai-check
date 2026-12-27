import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { AuditReport, HistoryDelta } from "./types.js";

export const HISTORY_FILE = ".local-ai-check-history.json";
export const MAX_HISTORY_BYTES = 1_000_000;
export const MAX_HISTORY_ENTRIES = 200;

export interface HistoryEntry {
  url: string;
  score: number;
  maxScore: number;
  checkedAt: string;
  checks: Array<{ id: string; points: number; status: string }>;
}

export interface HistoryFile {
  formatVersion: "1";
  entries: HistoryEntry[];
}

export function historyPath(cwd = process.cwd()): string {
  return join(cwd, HISTORY_FILE);
}

export async function readHistory(filePath: string): Promise<HistoryFile> {
  try {
    const info = await stat(filePath);
    if (info.size > MAX_HISTORY_BYTES) {
      return { formatVersion: "1", entries: [] };
    }
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as HistoryFile;
    if (!parsed || !Array.isArray(parsed.entries)) {
      return { formatVersion: "1", entries: [] };
    }
    return {
      formatVersion: "1",
      entries: parsed.entries.filter(isHistoryEntry).slice(-MAX_HISTORY_ENTRIES),
    };
  } catch {
    return { formatVersion: "1", entries: [] };
  }
}

function isHistoryCheck(value: unknown): value is { id: string; points: number; status: string } {
  if (!value || typeof value !== "object") {
    return false;
  }
  const check = value as { id?: unknown; points?: unknown; status?: unknown };
  return typeof check.id === "string" && typeof check.points === "number" && typeof check.status === "string";
}

function isHistoryEntry(value: unknown): value is HistoryEntry {
  if (!value || typeof value !== "object") {
    return false;
  }
  const entry = value as HistoryEntry;
  return (
    typeof entry.url === "string" &&
    typeof entry.score === "number" &&
    typeof entry.maxScore === "number" &&
    typeof entry.checkedAt === "string" &&
    Array.isArray(entry.checks) &&
    entry.checks.every(isHistoryCheck)
  );
}

export function lastEntryFor(history: HistoryFile, url: string): HistoryEntry | null {
  for (let i = history.entries.length - 1; i >= 0; i -= 1) {
    if (history.entries[i]?.url === url) {
      return history.entries[i] ?? null;
    }
  }
  return null;
}

export function computeDelta(previous: HistoryEntry | null, report: AuditReport): HistoryDelta | null {
  if (!previous || !Array.isArray(previous.checks)) {
    return null;
  }
  const previousById = new Map(
    previous.checks.filter(isHistoryCheck).map((check) => [check.id, check]),
  );
  const fixed: string[] = [];
  const regressed: string[] = [];
  for (const check of report.checks) {
    const before = previousById.get(check.id);
    if (!before) {
      continue;
    }
    if (check.points > before.points) {
      fixed.push(check.id);
    } else if (check.points < before.points) {
      regressed.push(check.id);
    }
  }
  return {
    previousScore: previous.score,
    currentScore: report.score,
    delta: report.score - previous.score,
    previousCheckedAt: previous.checkedAt,
    fixed,
    regressed,
  };
}

export async function appendHistory(
  report: AuditReport,
  filePath = historyPath(),
): Promise<HistoryDelta | null> {
  const history = await readHistory(filePath);
  const previous = lastEntryFor(history, report.url);
  const delta = computeDelta(previous, report);
  history.entries.push({
    url: report.url,
    score: report.score,
    maxScore: report.maxScore,
    checkedAt: report.checkedAt ?? new Date().toISOString(),
    checks: report.checks.map((check) => ({
      id: check.id,
      points: check.points,
      status: check.status,
    })),
  });
  history.entries = history.entries.slice(-MAX_HISTORY_ENTRIES);
  await mkdir(dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(history, null, 2)}\n`, "utf8");
  await rename(tempPath, filePath);
  return delta;
}

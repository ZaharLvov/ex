import { definitionVersion, exercises } from "./practice";
import type { ActionPlan, LocalData, PracticeRecord, StateEntry } from "./storage";

const format = "practices-mvp";
const version = 1;

export class BackupError extends Error {}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function integer(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

function timestamp(value: unknown): value is number {
  return integer(value, 0, 8.64e15);
}

function entry(value: unknown): value is Record<string, unknown> & { id: string } {
  return object(value) && typeof value.id === "string" && value.id.length > 0 &&
    integer(value.revision, 1, Number.MAX_SAFE_INTEGER - 1) && timestamp(value.updatedAt);
}

function practiceRecord(value: unknown): value is PracticeRecord {
  return entry(value) && typeof value.exerciseId === "string" && Object.hasOwn(exercises, value.exerciseId) &&
    (value.definitionVersion === 1 || value.definitionVersion === definitionVersion) &&
    (value.status === "draft" || value.status === "completed") &&
    timestamp(value.createdAt) && (value.completedAt === undefined || timestamp(value.completedAt)) &&
    integer(value.step, 0) && object(value.answers) && Object.values(value.answers).every((answer) => typeof answer === "string") &&
    (value.linkedPlan === undefined || (object(value.linkedPlan) &&
      typeof value.linkedPlan.id === "string" && typeof value.linkedPlan.action === "string"));
}

function actionPlan(value: unknown): value is ActionPlan {
  return entry(value) && typeof value.sourceId === "string" && typeof value.action === "string" &&
    typeof value.cue === "string" && (value.fallback === undefined || typeof value.fallback === "string") &&
    (value.status === undefined || value.status === "open" || value.status === "done" ||
      value.status === "partial" || value.status === "cancelled");
}

function stateEntry(value: unknown): value is StateEntry {
  if (!entry(value) || !/^\d{4}-\d{2}-\d{2}$/.test(value.id) || !object(value.answers)) return false;
  const date = new Date(value.id);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value.id &&
    integer(value.answers.mood, 0, 2) && integer(value.answers.energy, 0, 2) && integer(value.answers.thoughts, 0, 2);
}

function uniqueEntries<T extends { id: string }>(value: unknown, check: (entry: unknown) => entry is T): value is T[] {
  return Array.isArray(value) && value.every(check) && new Set(value.map(({ id }) => id)).size === value.length;
}

export function parseBackup(text: string): LocalData {
  let value: unknown;
  try { value = JSON.parse(text); }
  catch { throw new BackupError("Не удалось прочитать файл. Выберите JSON-копию из приложения."); }
  if (!object(value) || value.format !== format) {
    throw new BackupError("Этот файл не похож на копию данных приложения.");
  }
  if (value.version !== version) throw new BackupError("Эта версия файла пока не поддерживается.");
  if (!uniqueEntries(value.records, practiceRecord) || !uniqueEntries(value.plans, actionPlan) ||
      !uniqueEntries(value.states, stateEntry)) {
    throw new BackupError("В копии есть повреждённые или повторяющиеся записи.");
  }
  return { records: value.records, plans: value.plans, states: value.states };
}

export function downloadBackup(data: LocalData) {
  const backup = new Blob([JSON.stringify({ format, version, ...data }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(backup);
  const link = document.createElement("a");
  link.href = url;
  link.download = "practices-backup.json";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

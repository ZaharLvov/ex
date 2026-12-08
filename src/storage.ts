import { canPlan, definitionVersion, missingResult, type Answers, type ExerciseId, type PlanLink } from "./practice";

type Versioned = { id: string; revision: number; updatedAt: number };
export type PracticeRecord = Versioned & {
  exerciseId: ExerciseId;
  definitionVersion: 1 | typeof definitionVersion;
  status: "draft" | "completed";
  createdAt: number;
  completedAt?: number;
  answers: Answers;
  step: number;
  linkedPlan?: PlanLink;
};
export type PlanStatus = "open" | "done" | "partial" | "cancelled";
export type ActionPlan = Versioned & { sourceId: string; action: string; cue: string; fallback?: string; status?: PlanStatus };
export type StateAnswers = Record<"mood" | "energy" | "thoughts", 0 | 1 | 2>;
export type StateEntry = Versioned & { answers: StateAnswers };
export type History = { records: PracticeRecord[]; plans: ActionPlan[] };
export type LocalData = History & { states: StateEntry[] };
const localStores = ["records", "plans", "states"] as const;
type WriteInput = Pick<PracticeRecord, "id" | "answers" | "step" | "status" | "exerciseId" | "linkedPlan">;

export class WriteConflict extends Error {}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("practices-mvp", 2);
    request.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion < 1) {
        request.result.createObjectStore("records", { keyPath: "id" });
        request.result.createObjectStore("plans", { keyPath: "id" });
      }
      if (oldVersion < 2) request.result.createObjectStore("states", { keyPath: "id" });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
}

export async function readStates(): Promise<StateEntry[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("states");
    const entries = tx.objectStore("states").getAll();
    tx.oncomplete = () => { db.close(); resolve(entries.result); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

export async function readLocalData(): Promise<LocalData> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(localStores);
    const records = tx.objectStore("records").getAll();
    const plans = tx.objectStore("plans").getAll();
    const states = tx.objectStore("states").getAll();
    tx.oncomplete = () => {
      db.close();
      resolve({ records: records.result, plans: plans.result, states: states.result });
    };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

export async function restoreLocalData(data: LocalData): Promise<{ added: number; skipped: number }> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(localStores, "readwrite");
    const result = { added: 0, skipped: 0 };
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onabort = () => { db.close(); reject(tx.error); };
    for (const name of localStores) {
      const store = tx.objectStore(name);
      for (const entry of data[name]) {
        const existing = store.getKey(entry.id);
        existing.onsuccess = () => {
          if (existing.result === undefined) {
            store.add(entry);
            result.added++;
          } else result.skipped++;
        };
      }
    }
  });
}

export async function clearLocalData(): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(localStores, "readwrite");
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onabort = () => { db.close(); reject(tx.error); };
    for (const name of localStores) tx.objectStore(name).clear();
  });
}

export async function writeState(id: string, answers: StateAnswers, expectedRevision: number | null): Promise<StateEntry> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("states", "readwrite");
    const states = tx.objectStore("states");
    const request = states.get(id);
    const entry = { id, answers, revision: (expectedRevision ?? 0) + 1, updatedAt: Date.now() };
    let conflict = false;
    tx.oncomplete = () => { db.close(); resolve(entry); };
    tx.onabort = () => { db.close(); reject(conflict ? new WriteConflict() : tx.error); };
    request.onsuccess = () => {
      if ((request.result?.revision ?? null) !== expectedRevision) {
        conflict = true;
        tx.abort();
      } else states.put(entry);
    };
  });
}

export async function readHistory(): Promise<History> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["records", "plans"]);
    const records = tx.objectStore("records").getAll();
    const plans = tx.objectStore("plans").getAll();
    tx.oncomplete = () => {
      db.close();
      const byDate = (a: Versioned, b: Versioned) => b.updatedAt - a.updatedAt;
      resolve({ records: records.result.sort(byDate), plans: plans.result.sort(byDate) });
    };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

export async function writeRecord(
  input: WriteInput, expectedRevision: number | null, includePlan = false,
): Promise<PracticeRecord> {
  const invalid = input.status === "completed" && missingResult(input.exerciseId, input.answers);
  if (invalid) throw new Error(invalid);
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["records", "plans"], "readwrite");
    const records = tx.objectStore("records");
    const plans = tx.objectStore("plans");
    const existing = records.get(input.id);
    let result: PracticeRecord;
    let conflict = false;
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onabort = () => { db.close(); reject(conflict ? new WriteConflict() : tx.error); };
    existing.onsuccess = () => {
      const previous = existing.result as PracticeRecord | undefined;
      if ((previous?.revision ?? null) !== expectedRevision) {
        conflict = true;
        tx.abort();
        return;
      }
      const now = Date.now();
      result = {
        ...input, definitionVersion,
        revision: (previous?.revision ?? 0) + 1,
        createdAt: previous?.createdAt ?? now,
        updatedAt: now,
        completedAt: input.status === "completed" ? previous?.completedAt ?? now : undefined,
      };
      const standalonePlan = input.exerciseId === "plan" && input.status === "completed";
      if (standalonePlan) records.delete(input.id);
      else records.put(result);
      if ((includePlan || standalonePlan) && canPlan(input.answers)) {
        const id = "plan:" + input.id;
        const plan = plans.get(id);
        plan.onsuccess = () => {
          if (!plan.result) plans.add({
            id, sourceId: input.id, revision: 1, updatedAt: now,
            action: input.answers.action!.trim(), cue: input.answers.cue!.trim(),
            fallback: input.answers.fallback?.trim(), status: "open",
          } satisfies ActionPlan);
        };
      }
    };
  });
}

export async function updatePlan(
  item: ActionPlan, changes: Pick<ActionPlan, "action" | "cue" | "fallback" | "status">,
): Promise<ActionPlan> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("plans", "readwrite");
    const plans = tx.objectStore("plans");
    const request = plans.get(item.id);
    const result = { ...item, ...changes, revision: item.revision + 1, updatedAt: Date.now() };
    let conflict = false;
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onabort = () => { db.close(); reject(conflict ? new WriteConflict() : tx.error); };
    request.onsuccess = () => {
      if (request.result?.revision !== item.revision) {
        conflict = true;
        tx.abort();
      } else plans.put(result);
    };
  });
}

export async function deleteItem(store: "records" | "plans" | "states", item: Versioned): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    const items = tx.objectStore(store);
    const request = items.get(item.id);
    let conflict = false;
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onabort = () => { db.close(); reject(conflict ? new WriteConflict() : tx.error); };
    request.onsuccess = () => {
      if (request.result && request.result.revision !== item.revision) {
        conflict = true;
        tx.abort();
        return;
      }
      items.delete(item.id);
    };
  });
}

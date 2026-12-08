import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ChevronRightIcon, FileTextIcon, LightningBoltIcon, MixIcon, PersonIcon, TargetIcon } from "@radix-ui/react-icons";
import { HelpContent, Panel, Practice, PracticeCard } from "./PracticeFlow";
import { DataSettings } from "./DataSettings";
import { StateCard, StateCheckIn } from "./StateCheckIn";
import { exercises, type Answers, type ExerciseId, type PlanLink } from "./practice";
import { deleteItem, readHistory, updatePlan, WriteConflict, type ActionPlan, type History, type PlanStatus, type PracticeRecord } from "./storage";
import "./style.css";

const sections = [
  { key: "practices", label: "Практики", Icon: TargetIcon },
  { key: "records", label: "Записи", Icon: FileTextIcon },
  { key: "profile", label: "Профиль", Icon: PersonIcon },
] as const;
type Section = typeof sections[number]["key"];
type OpenState = { kind: "card"; exerciseId: ExerciseId } | { kind: "help" }
  | { kind: "data" }
  | { kind: "state"; fromHistory: boolean }
  | { kind: "topic"; topic: "identity" | "activity" }
  | { kind: "practice"; exerciseId: ExerciseId; record?: PracticeRecord; prefill?: Answers; linkedPlan?: PlanLink } | null;
type DeleteTarget = { store: "records"; item: PracticeRecord } | { store: "plans"; item: ActionPlan };
const formatDate = new Intl.DateTimeFormat("ru", { dateStyle: "medium", timeStyle: "short" });
const statusNames: Record<PlanStatus, string> = { open: "Запланировано", done: "Сделано", partial: "Частично", cancelled: "Отменено" };

function PlanDetail({ initial, close, changed, logActivity }: {
  initial: ActionPlan; close: () => void; changed: () => void; logActivity: (plan: ActionPlan) => void;
}) {
  const [plan, setPlan] = useState(initial);
  const [mode, setMode] = useState<"view" | "edit" | "reschedule">("view");
  const [action, setAction] = useState(plan.action);
  const [cue, setCue] = useState(plan.cue);
  const [fallback, setFallback] = useState(plan.fallback ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function start(next: "edit" | "reschedule") {
    setAction(plan.action);
    setCue(next === "reschedule" ? "" : plan.cue);
    setFallback(plan.fallback ?? "");
    setError("");
    setMode(next);
  }

  async function save(changes: Pick<ActionPlan, "action" | "cue" | "fallback" | "status">) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setPlan(await updatePlan(plan, changes));
      setMode("view");
      changed();
    } catch (reason) {
      setError(reason instanceof WriteConflict ? "План изменили в другом окне. Откройте его заново." :
        "Не удалось сохранить план. Попробуйте ещё раз.");
    } finally { setBusy(false); }
  }

  return <Panel title={mode === "reschedule" ? "Перенести план" : "План действия"}
    close={() => { if (!busy) close(); }}>
    <div className="stack">
      {mode === "view" ? <>
        <p><strong>{plan.action}</strong></p><p className="muted">{plan.cue}</p>
        {plan.fallback && <p className="muted">Запасной вариант: {plan.fallback}</p>}
        <p className="small muted" role="status">{statusNames[plan.status ?? "open"]}</p>
        {(plan.status === "done" || plan.status === "partial") &&
          <button className="primary" onClick={() => logActivity(plan)}>Записать, как прошло</button>}
        <div className="plan-actions">
          <button className="quiet" disabled={busy} onClick={() => start("edit")}>Изменить</button>
          <button className="quiet" disabled={busy} onClick={() => start("reschedule")}>Перенести</button>
          {(["done", "partial", "cancelled"] as const).filter((status) => plan.status !== status).map((status) =>
            <button key={status} className="quiet" disabled={busy} onClick={() => void save({ ...plan, status })}>
              {status === "cancelled" ? "Отменить план" : statusNames[status]}
            </button>)}
        </div>
      </> : <form className="stack" onSubmit={(event) => {
        event.preventDefault();
        if (action.trim() && cue.trim()) void save({
          action: action.trim(), cue: cue.trim(), fallback: fallback.trim(),
          status: mode === "reschedule" ? "open" : plan.status,
        });
      }}>
        {mode === "edit" && <label className="field">Дело<input value={action} onChange={(event) => setAction(event.target.value)} required /></label>}
        <label className="field">{mode === "reschedule" ? "Новый момент" : "Когда?"}
          <input value={cue} onChange={(event) => setCue(event.target.value)} required />
        </label>
        {mode === "edit" && <label className="field">Запасной вариант<textarea rows={2} value={fallback} onChange={(event) => setFallback(event.target.value)} /></label>}
        <button className="primary" disabled={busy || !action.trim() || !cue.trim()}>Сохранить</button>
        <button type="button" className="quiet" disabled={busy} onClick={() => setMode("view")}>Назад к плану</button>
      </form>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  </Panel>;
}

function HistoryView({ openRecord, goToPractices, logActivity }: {
  openRecord: (record: PracticeRecord) => void; goToPractices: () => void; logActivity: (plan: ActionPlan) => void;
}) {
  const [history, setHistory] = useState<History>();
  const [selectedPlan, setSelectedPlan] = useState<ActionPlan>();
  const [target, setTarget] = useState<DeleteTarget>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    function refresh() {
      readHistory().then(
        (next) => { if (active) { setHistory(next); setError(""); } },
        () => { if (active) setError("Не удалось открыть записи на этом устройстве."); },
      );
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => { active = false; window.removeEventListener("focus", refresh); };
  }, [revision]);

  async function remove() {
    if (!target || deleting) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await deleteItem(target.store, target.item);
      setSelectedPlan(undefined);
      setTarget(undefined);
      setRevision((value) => value + 1);
    } catch (reason) {
      setDeleteError(reason instanceof WriteConflict
        ? "Запись изменилась в другом окне. Обновите список перед удалением."
        : "Не удалось удалить запись. Попробуйте ещё раз.");
    } finally { setDeleting(false); }
  }

  function askDelete(item: DeleteTarget) {
    setDeleteError("");
    setTarget(item);
  }

  if (error) return <section className="glass block stack">
    <p role="alert">{error}</p><button className="quiet" onClick={() => setRevision((value) => value + 1)}>Повторить</button>
  </section>;
  if (!history) return <p className="muted" role="status">Открываем записи…</p>;

  return <div className="stack">
    {!history.records.length && !history.plans.length &&
      <section className="glass block stack">
        <h2>Пока нет записей упражнений</h2><p className="muted">Здесь будут черновики, результаты упражнений и планы.</p>
        <button className="quiet" onClick={goToPractices}>К практикам</button>
      </section>}
    {history.records.length > 0 && <ul className="record-list stack" aria-label="Записи упражнений">
      {history.records.map((record) => <li className="glass record-row" key={record.id}>
        <button className="record-open" onClick={() => openRecord(record)}>
          <strong>{exercises[record.exerciseId].title}</strong>
          <span>{record.exerciseId === "experiment" && record.status === "draft" && record.step > 0
            ? "Ожидание записано"
            : record.status === "draft" ? "Черновик" : "Завершено"} · {formatDate.format(record.updatedAt)}</span>
          {record.exerciseId === "experiment" && record.answers.task && <span>{record.answers.task}</span>}
          {record.exerciseId === "activity" && record.answers.activity && <span>
            {record.answers.activity}{record.answers.date ? " · " + record.answers.date.split("-").reverse().join(".") : ""}
            {record.answers.moodAfter ? " · " + record.answers.moodAfter : ""}
          </span>}
        </button>
        <button className="quiet" aria-label={"Удалить " + (record.status === "draft" ? "черновик" : "запись")}
          onClick={() => askDelete({ store: "records", item: record })}>Удалить</button>
      </li>)}
    </ul>}
    {history.plans.length > 0 && <section className="stack">
      <h2>Планы</h2>
      <ul className="record-list stack">
        {history.plans.map((plan) => <li className="glass record-row" key={plan.id}>
          <button className="record-open" onClick={() => setSelectedPlan(plan)}>
            <strong>{plan.action}</strong><span>{plan.cue} · {statusNames[plan.status ?? "open"]}</span>
          </button>
          <button className="quiet" aria-label="Удалить план" onClick={() => askDelete({ store: "plans", item: plan })}>Удалить</button>
        </li>)}
      </ul>
    </section>}
    {selectedPlan && !target && <PlanDetail key={selectedPlan.id} initial={selectedPlan}
      close={() => setSelectedPlan(undefined)} changed={() => setRevision((value) => value + 1)}
      logActivity={logActivity} />}
    {target && <Panel title={target.store === "plans" ? "Удалить план?" : "Удалить запись?"}
      close={() => { if (!deleting) setTarget(undefined); }}>
      <div className="stack">
        <p className="muted">{target.store === "records" ? "Отдельно сохранённый план останется в списке." : "План исчезнет из записей."}</p>
        {deleteError && <p className="error" role="alert">{deleteError}</p>}
        <button className="danger" onClick={() => void remove()} disabled={deleting}>Удалить</button>
        <button className="quiet" onClick={() => setTarget(undefined)} disabled={deleting}>Отмена</button>
      </div>
    </Panel>}
  </div>;
}

function App() {
  const [section, setSection] = useState<Section>("practices");
  const [open, setOpen] = useState<OpenState>(null);
  const [notice, setNotice] = useState("");
  const sectionHeading = useRef<HTMLHeadingElement>(null);
  const activeSection = sections.find(({ key }) => key === section)!;
  const inPractice = open?.kind === "practice";

  useEffect(() => { if (!open) sectionHeading.current?.focus({ preventScroll: true }); }, [section, open]);

  function changeSection(next: Section) {
    setNotice("");
    setSection(next);
  }

  return <div className="app">
    <div className="water" aria-hidden="true"><img src={import.meta.env.BASE_URL + "water-ornament.png"} alt="" /></div>
    {inPractice ? <Practice exerciseId={open.exerciseId} initial={open.record} prefill={open.prefill}
      linkedPlan={open.linkedPlan} leave={(showHistory, message) => {
      setOpen(null);
      setSection(showHistory ? "records" : "practices");
      setNotice(message ?? "");
    }} /> : <>
      <main className="section stack">
        <h1 ref={sectionHeading} tabIndex={-1}>{activeSection.label}</h1>
        {notice && <p className="success" role="status">{notice}</p>}
        {section === "practices" && <>
          <button className="glass topic" onClick={() => setOpen({ kind: "card", exerciseId: "thought-loop" })}>
            <span className="topic-icon"><TargetIcon aria-hidden="true" /></span>
            <span><strong>Мысли возвращаются</strong><small>Разберите один случай, когда мысль вернулась</small></span>
            <ChevronRightIcon aria-hidden="true" />
          </button>
          <button className="glass topic" onClick={() => setOpen({ kind: "topic", topic: "identity" })}>
            <span className="topic-icon"><MixIcon aria-hidden="true" /></span>
            <span><strong>Не знаю, чего хочу</strong><small>Разберитесь, что для вас важно и к чему хочется вернуться</small></span>
            <ChevronRightIcon aria-hidden="true" />
          </button>
          <button className="glass topic" onClick={() => setOpen({ kind: "topic", topic: "activity" })}>
            <span className="topic-icon"><LightningBoltIcon aria-hidden="true" /></span>
            <span><strong>Трудно вернуться к делам</strong><small>Разберите, что вас останавливает, или проверьте ожидание на практике</small></span>
            <ChevronRightIcon aria-hidden="true" />
          </button>
          <StateCard open={() => setOpen({ kind: "state", fromHistory: false })} />
        </>}
        {section === "records" && <>
          <StateCard history open={() => setOpen({ kind: "state", fromHistory: true })} />
          <HistoryView openRecord={(record) => setOpen({ kind: "practice", exerciseId: record.exerciseId, record })}
          goToPractices={() => changeSection("practices")} logActivity={(plan) => setOpen({
            kind: "practice", exerciseId: "activity", prefill: { activity: plan.action },
            linkedPlan: { id: plan.id, action: plan.action },
          })} />
        </>}
        {section === "profile" && <>
          <section className="glass block"><h2>Гостевой режим</h2><p className="muted">Для упражнений аккаунт не нужен.</p></section>
          <button className="glass topic" onClick={() => setOpen({ kind: "data" })}>
            <span><strong>Хранение записей</strong><small>Копия, восстановление и удаление данных</small></span>
            <ChevronRightIcon aria-hidden="true" />
          </button>
          <button className="glass topic" onClick={() => setOpen({ kind: "help" })}>Помощь <ChevronRightIcon /></button>
        </>}
      </main>
      <nav className="glass nav" aria-label="Основная навигация">
        {sections.map(({ key, label, Icon }) => <button key={key} type="button" aria-label={label}
          aria-current={section === key ? "page" : undefined} onClick={() => changeSection(key)}><Icon aria-hidden="true" /></button>)}
      </nav>
    </>}
    {open?.kind === "card" && <PracticeCard exerciseId={open.exerciseId} close={() => setOpen(null)}
      onStart={() => setOpen({ kind: "practice", exerciseId: open.exerciseId })} />}
    {open?.kind === "topic" && <Panel title={open.topic === "identity" ? "Не знаю, чего хочу" : "Трудно вернуться к делам"}
      close={() => setOpen(null)}>
      <div className="stack">
        {(open.topic === "identity" ? ["values", "identity"] as const : ["barrier", "experiment"] as const).map((exerciseId) =>
          <button className="quiet topic" key={exerciseId} onClick={() => setOpen({ kind: "card", exerciseId })}>
            <span><strong>{exercises[exerciseId].title}</strong><small>{exercises[exerciseId].description}</small></span>
            <ChevronRightIcon aria-hidden="true" />
          </button>)}
      </div>
    </Panel>}
    {open?.kind === "help" && <Panel title="Помощь" close={() => setOpen(null)}><HelpContent /></Panel>}
    {open?.kind === "data" && <DataSettings close={() => setOpen(null)} />}
    {open?.kind === "state" && <StateCheckIn fromHistory={open.fromHistory} close={() => setOpen(null)} />}
  </div>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);

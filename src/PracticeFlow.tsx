import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeftIcon, ArrowRightIcon, ChevronRightIcon, Cross2Icon, PauseIcon } from "@radix-ui/react-icons";
import { canPlan, effort, exercises, hasAnswers, missingResult, today, trialOutcomes, trialReady, type Answers, type ExerciseId, type Field, type PlanLink } from "./practice";
import { writeRecord, WriteConflict, type PracticeRecord } from "./storage";

type Modal = "pause" | "exit" | "help";
type Status = "draft" | "completed";

export function Panel({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) close(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim" />
        <Dialog.Content className="glass dialog" aria-describedby={undefined}>
          <div className="dialog-heading">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild><button type="button" className="icon-button" aria-label="Закрыть"><Cross2Icon /></button></Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function HelpContent() {
  return <div className="stack muted">
    <p>Если вопрос сейчас слишком тяжёлый, можно остановиться и выйти.</p>
    <p>За поддержкой можно обратиться к близкому человеку или специалисту. При непосредственной опасности обратитесь в местную экстренную службу.</p>
  </div>;
}

export function PauseContent({ resume, exit }: { resume: () => void; exit: () => void }) {
  return <div className="stack">
    <p className="muted">Можно остановиться на несколько секунд. Посмотрите вокруг или прислушайтесь к звукам рядом.</p>
    <button className="primary" onClick={resume}>Вернуться к упражнению</button>
    <button className="quiet" onClick={exit}>Выйти</button>
  </div>;
}

export function Practice({ exerciseId, initial, prefill, linkedPlan, leave }: {
  exerciseId: ExerciseId; initial?: PracticeRecord; prefill?: Answers; linkedPlan?: PlanLink;
  leave: (showHistory: boolean, message?: string) => void;
}) {
  const definition = exercises[exerciseId];
  const { steps } = definition;
  const fields = steps.flatMap((step, index) => step.fields.map((field) => ({ ...field, step: index })));
  const thoughtLoop = exerciseId === "thought-loop";
  const isTrial = exerciseId === "experiment";
  const isBarrier = exerciseId === "barrier";
  const [id] = useState(() => initial?.id ?? crypto.randomUUID());
  const [answers, setAnswers] = useState<Answers>(() => initial?.answers ??
    (exerciseId === "activity" ? { date: today(), ...prefill } : prefill ?? {}));
  const [step, setStep] = useState(Math.min(initial?.step ?? 0, steps.length - 1));
  const [summary, setSummary] = useState(initial?.status === "completed");
  const [returnToSummary, setReturnToSummary] = useState(false);
  const [showConsequence, setShowConsequence] = useState(Boolean(initial?.answers.consequence));
  const [showFallback, setShowFallback] = useState(Boolean(initial?.answers.fallback));
  const [ownArea, setOwnArea] = useState(Boolean(initial?.answers.area &&
    !exercises.values.steps[0].fields[0].options?.includes(initial.answers.area)));
  const [followUpPlan, setFollowUpPlan] = useState<string>();
  const [followUpNotice, setFollowUpNotice] = useState("");
  const [saved, setSaved] = useState(initial);
  const [includePlan, setIncludePlan] = useState(false);
  const [modal, setModal] = useState<Modal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lastIntent, setLastIntent] = useState({ status: "draft" as Status, done: false, trialCheckpoint: false });
  const writing = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const dirty = saved?.answers !== answers || saved?.step !== step;
  const editing = initial?.status === "completed";
  const hasContent = hasAnswers(answers);
  const showPlan = thoughtLoop && canPlan(answers);
  const incomplete = missingResult(exerciseId, answers);
  const planLink = initial?.linkedPlan ?? linkedPlan;
  const trialStarted = isTrial && (saved?.step ?? 0) > 0;
  const tried = answers.outcome === trialOutcomes.done || answers.outcome === trialOutcomes.partial;
  const trialDifference = effort.findIndex((value) => value === answers.actual) - effort.findIndex((value) => value === answers.expected);

  useEffect(() => {
    if (followUpPlan) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest" });
  }, [step, summary, followUpPlan]);

  const persist = useCallback(async (status: Status, done = false, trialCheckpoint = false) => {
    if (writing.current || (status === "completed" && incomplete)) return;
    if (trialCheckpoint && !trialReady(answers)) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setLastIntent({ status, done, trialCheckpoint });
    try {
      setSaved(await writeRecord({ id, answers, step: trialCheckpoint ? 1 : step, status, exerciseId, linkedPlan: planLink }, saved?.revision ?? null,
        status === "completed" && includePlan));
      if (done) leave(true, trialCheckpoint ? "Ожидание записано. Вернитесь сюда после попытки." :
        status === "draft" ? "Черновик сохранён на этом устройстве" :
        exerciseId === "plan" ? "План сохранён на этом устройстве" : "Запись сохранена на этом устройстве");
    } catch (reason) {
      setError(reason instanceof WriteConflict
        ? "Запись изменили в другом окне. Ваш ввод остался здесь. Откройте актуальную запись в разделе «Записи»."
        : "Не удалось сохранить. Ваши ответы пока доступны здесь.");
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }, [id, answers, step, saved, includePlan, leave, exerciseId, planLink, incomplete]);

  useEffect(() => {
    if (saved?.status !== "draft" || !dirty || busy || error) return;
    const timer = window.setTimeout(() => void persist("draft"), 450);
    return () => window.clearTimeout(timer);
  }, [saved, dirty, busy, error, persist]);

  function back() {
    if (summary) {
      if (editing) requestExit();
      else { setStep(steps.length - 1); setSummary(false); }
    } else if (returnToSummary) {
      setSummary(true);
      setReturnToSummary(false);
    } else if (trialStarted) requestExit();
    else if (step > 0) setStep(step - 1);
    else requestExit();
  }

  function requestExit() {
    if (busy) return;
    if (!saved && !hasContent) leave(false);
    else if (saved && !dirty) leave(true);
    else setModal("exit");
  }

  function next() {
    if (returnToSummary || step === steps.length - 1) {
      setReturnToSummary(false);
      setSummary(true);
    } else setStep(step + 1);
  }

  function editStep(index: number) {
    setStep(index);
    setReturnToSummary(true);
    setSummary(false);
  }

  function input(field: Field) {
    const change = (value: string) => setAnswers((previous) => ({
      ...previous, [field.key]: value,
      ...(field.key === "outcome" && value === trialOutcomes.skipped ? { actual: undefined } : {}),
    }));
    if (field.key === "actual" && !tried) return null;
    if (field.key === "chosen") {
      return <fieldset key={field.key} className="choice-group">
        <legend>{field.label}</legend>
        <p className="muted small">Какой вариант сейчас выполним и действительно затрагивает препятствие?</p>
        {(["optionA", "optionB"] as const).map((key) => answers[key]?.trim() && (
          <label className="checkbox" key={key}>
            <input type="radio" name={"option-" + id} checked={answers.chosen === key} onChange={() => change(key)} />
            {answers[key]}
          </label>
        ))}
        {!answers.optionA?.trim() && !answers.optionB?.trim() &&
          <p className="muted">Вернитесь на предыдущий шаг и добавьте варианты.</p>}
      </fieldset>;
    }
    return <div key={field.key} className="stack">
      <label className="field">
        <span>{field.label}</span>
        {field.kind === "choice" ? (
          <select value={field.key === "area" && ownArea ? "Своя тема" : answers[field.key] ?? ""}
            onChange={(event) => {
              const value = event.target.value;
              if (field.key === "area") setOwnArea(value === "Своя тема");
              change(value === "Своя тема" ? "" : value);
            }}>
            <option value="">Не выбрано</option>
            {field.options?.map((option) => <option key={option}>{option}</option>)}
          </select>
        ) : field.kind === "date" ? (
          <input type="date" max={today()} value={answers[field.key] ?? ""}
            onInput={(event) => change(event.currentTarget.value)}
            onChange={(event) => change(event.currentTarget.value)} />
        ) : (
          <textarea rows={2} value={answers[field.key] ?? ""} placeholder={field.example ? "Например, " + field.example : undefined}
            onChange={(event) => change(event.target.value)} />
        )}
      </label>
      {field.key === "area" && ownArea && <label className="field">
        <span>Ваша тема</span>
        <input value={answers.area ?? ""} onChange={(event) => change(event.target.value)} />
      </label>}
    </div>;
  }

  const stepContent = steps[step];
  const nextLabel = returnToSummary ? "Вернуться к итогу" : step === steps.length - 1 ? "Посмотреть итог" :
    (thoughtLoop && step === 2) || stepContent.fields.some(({ key }) => answers[key]?.trim()) ? "Далее" : "Пропустить";

  return (
    <>
    <main className="practice" hidden={Boolean(followUpPlan)}>
      <div className="toolbar">
        <button className="quiet" onClick={back} disabled={busy}><ArrowLeftIcon /> Назад</button>
        <div className="toolbar-end">
          {thoughtLoop && !summary && <button className="quiet" onClick={() => setModal("pause")}><PauseIcon /> Пауза</button>}
          <button className="quiet" onClick={requestExit} disabled={busy}>Выйти</button>
        </div>
      </div>

      <section className="glass exercise stack">
        {summary ? <>
          <h1 ref={heading} tabIndex={-1}>{definition.summary}</h1>
          {planLink && <p className="small muted">Связанный план: {planLink.action}</p>}
          {isBarrier && !incomplete && <div className="comparison">
            <div><span>Что мешает</span><strong>{answers.obstacle}</strong></div>
            <div><span>С чего начать</span><strong>{answers.firstMove}</strong></div>
          </div>}
          {isTrial && answers.expected && <div className="comparison">
            <div><span>Ожидание</span><strong>{answers.expected}</strong></div>
            <div><span>На деле</span><strong>{tried && answers.actual ? answers.actual : answers.outcome === trialOutcomes.skipped ? "Не начали" : "Пока нет ответа"}</strong></div>
            {tried && answers.actual && <p>{trialDifference === 0 ? "Ощущение совпало с ожиданием." :
              trialDifference < 0 ? "Начать оказалось легче, чем ожидалось." : "Начать оказалось труднее, чем ожидалось."}</p>}
          </div>}
          {hasContent ? <dl className="answers">
            {fields.filter(({ key }) => answers[key]?.trim() && !(isTrial && key === "expected")).map(({ key, label, step: fieldStep }) => (
              <div key={key} className="answer">
                <dt>{label}</dt>
                <dd>{key === "date" ? answers[key]?.split("-").reverse().join(".") :
                  key === "chosen" ? (answers.chosen === "optionA" ? answers.optionA : answers.optionB) : answers[key]}</dd>
                {!(isTrial && fieldStep === 0 && trialStarted) &&
                  <button className="quiet" aria-label={"Изменить: " + label}
                    onClick={() => editStep(fieldStep)}>Изменить</button>}
              </div>
            ))}
          </dl> : null}
          {incomplete && <p className="muted">{incomplete}</p>}
          <button className="quiet" onClick={() => { setStep(trialStarted ? 1 : 0); setSummary(false); setReturnToSummary(false); }}>
            {hasContent ? "К вопросам" : "Заполнить ответы"}
          </button>
          {(exerciseId === "values" && answers.action?.trim() || exerciseId === "activity" && editing && answers.activity?.trim() ||
            isBarrier && !incomplete && answers.firstMove?.trim()) &&
            <button type="button" className="quiet" onClick={() => {
              setFollowUpNotice("");
              setFollowUpPlan((exerciseId === "values" ? answers.action : isBarrier ? answers.firstMove : answers.activity)!.trim());
            }}>{exerciseId === "activity" ? "Запланировать повтор" : "Запланировать"}</button>}
          {followUpNotice && <p className="success" role="status">{followUpNotice}</p>}
          {!incomplete && <>
            {showPlan && <label className="checkbox"><input type="checkbox" checked={includePlan}
              onChange={(event) => setIncludePlan(event.target.checked)} /> Сохранить действие отдельным планом</label>}
            <p className="small muted">Запись останется в этом браузере.</p>
            <button className="primary" disabled={busy} onClick={() => void persist("completed", true)}>
              {editing ? "Сохранить изменения" : exerciseId === "plan" ? "Сохранить план" : "Сохранить запись"}
            </button>
          </>}
          <button className="quiet" disabled={busy} onClick={requestExit}>
            {editing ? "Закрыть запись" : saved ? "Выйти, оставив черновик" : "Завершить без записи"}
          </button>
        </> : <>
          {steps.length > 1 && <div className="step-count"><span>Шаг {step + 1} из {steps.length}</span>
            <progress max={steps.length} value={step + 1} aria-label="Шаг упражнения" /></div>}
          <h1 ref={heading} tabIndex={-1}>{stepContent.title}</h1>
          {planLink && <p className="small muted">Связанный план: {planLink.action}</p>}
          {isBarrier && step === 1 && <p className="muted">Один способ может упростить само дело, второй — изменить условия или подключить помощь. Имеет смысл брать то, на что вы можете повлиять.</p>}
          {isTrial && step === 1 && <p className="muted"><strong>{answers.task}</strong><br />Если ещё не пробовали, можно выйти и вернуться позже.</p>}
          {thoughtLoop && step === 1 && <p className="muted">Если ничего не сделали, можно описать, чего захотелось.</p>}
          {thoughtLoop && step === 2 && <>
            <p>Попробуйте сказать про себя, что сейчас происходит. Например: «Я опять думаю, стоило ли тогда ответить по-другому».</p>
            <p className="muted">На этом можно остановиться и решить, чем заняться дальше.</p>
            {answers.thought?.trim() && <details><summary>Посмотреть, что вы записали</summary><p>{answers.thought}</p></details>}
          </>}
          {thoughtLoop && step === 1 ? <>
            {input(stepContent.fields[0])}
            <details open={showConsequence} onToggle={(event) => setShowConsequence(event.currentTarget.open)}>
              <summary>Добавить, что было дальше</summary>
              {input(stepContent.fields[1])}
            </details>
          </> : exerciseId === "plan" ? <>
            <p className="muted">Если дело объёмное, запишите только первую часть. Например, найти договор.</p>
            {stepContent.fields.slice(0, 2).map(input)}
            <details open={showFallback} onToggle={(event) => setShowFallback(event.currentTarget.open)}>
              <summary>Добавить запасной вариант</summary>
              {input(stepContent.fields[2])}
            </details>
          </> : stepContent.fields.map(input)}
        {step === 0 && !saved && <p className="small muted">Ответы сохраняются только по вашему выбору.</p>}
          {isTrial && step === 0 ? <>
            <p className="small muted">Сохраните ожидание до попытки. После дела откройте эту пробу в «Записях».</p>
            <button className="primary" disabled={busy || !trialReady(answers)}
              onClick={() => void persist("draft", true, true)}>Записать ожидание и выйти <ArrowRightIcon /></button>
          </> : <button className="primary" onClick={next}>{nextLabel} <ArrowRightIcon /></button>}
        </>}

        {error && <div className="error stack" role="alert">
          <p>{error}</p>
          <button className="quiet" disabled={busy}
            onClick={() => void persist(lastIntent.status, lastIntent.done, lastIntent.trialCheckpoint)}>Повторить</button>
        </div>}
        {!error && (saved?.status === "draft" || busy) && (
          <p className="small muted" role="status">{busy ? "Сохраняем…" : dirty ? "Есть несохранённые изменения" : "Черновик сохранён на этом устройстве"}</p>
        )}
      </section>
      <button className="quiet help-link" onClick={() => setModal("help")}>Помощь <ChevronRightIcon /></button>

      {modal === "pause" && <Panel title="Сделать паузу" close={() => setModal(null)}>
        <PauseContent resume={() => setModal(null)} exit={() => { setModal(null); requestExit(); }} />
      </Panel>}
      {modal === "help" && <Panel title="Помощь" close={() => setModal(null)}><HelpContent /></Panel>}
      {modal === "exit" && <Panel title={editing ? "Закрыть запись?" : "Выйти из упражнения?"} close={() => setModal(null)}>
        <div className="stack">
          <p className="muted">{saved ? "Без сохранения останется последняя сохранённая версия." : "При выходе без сохранения введённый текст исчезнет."}</p>
          <button className="primary" onClick={() => setModal(null)} disabled={busy}>Продолжить</button>
          {!editing && <button className="quiet" disabled={busy} onClick={() => void persist("draft", true)}>Сохранить черновик</button>}
          <button className="quiet" onClick={() => leave(Boolean(saved))} disabled={busy}>Выйти без сохранения</button>
          {busy && <p className="small muted" role="status">Сохраняем…</p>}
          {error && <p role="alert" className="error">{error}</p>}
        </div>
      </Panel>}
    </main>
    {followUpPlan && <Practice exerciseId="plan" prefill={{ action: followUpPlan }} leave={(_, message) => {
      setFollowUpPlan(undefined);
      setFollowUpNotice(message ?? "");
    }} />}
    </>
  );
}

export function PracticeCard({ exerciseId, onStart, close }: { exerciseId: ExerciseId; onStart: () => void; close: () => void }) {
  const [paused, setPaused] = useState(false);
  const definition = exercises[exerciseId];
  return <Panel title={paused ? "Сделать паузу" : definition.title} close={close}>
    {paused ? <PauseContent resume={() => setPaused(false)} exit={close} /> : <div className="stack">
      <p className="muted">{definition.description}</p>
      <button className="primary" onClick={onStart}>Начать упражнение <ArrowRightIcon /></button>
      {exerciseId === "thought-loop" && <button className="quiet" onClick={() => setPaused(true)}><PauseIcon /> Сделать паузу</button>}
    </div>}
  </Panel>;
}

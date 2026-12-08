import { useEffect, useState } from "react";
import { ActivityLogIcon, ArrowLeftIcon, ArrowRightIcon, ChevronRightIcon } from "@radix-ui/react-icons";
import { Panel } from "./PracticeFlow";
import { today } from "./practice";
import { deleteItem, readStates, writeState, WriteConflict, type StateAnswers, type StateEntry } from "./storage";

const dimensions = [
  { key: "mood", label: "Настроение", question: "Какое сейчас настроение?", options: ["Плохое", "Нейтральное", "Хорошее"] },
  { key: "energy", label: "Силы", question: "Сколько сейчас сил?", options: ["Мало", "Умеренно", "Много"] },
  { key: "thoughts", label: "Мысли", question: "Насколько мысли о разрыве отвлекают?", options: ["Совсем нет", "Немного", "Сильно"] },
] as const;
const levels = [0, 1, 2] as const;
const shortDate = new Intl.DateTimeFormat("ru", { day: "numeric", month: "short", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("ru", { dateStyle: "long", timeZone: "UTC" });

function offsetDate(date: string, days: number) {
  const value = new Date(date);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function StateCard({ history = false, open }: { history?: boolean; open: () => void }) {
  return <button className="glass topic state-card" onClick={open}>
    <span className="topic-icon"><ActivityLogIcon aria-hidden="true" /></span>
    <span><strong>{history ? "История состояния" : "Отметка состояния"}</strong>
      <small>{history ? "Посмотрите отметки по дням" : "Настроение, силы и мысли за несколько нажатий"}</small></span>
    <ChevronRightIcon aria-hidden="true" />
  </button>;
}

function StateHistory({ entries, day, busy, onEdit, onRemove }: {
  entries: StateEntry[]; day: string; busy: boolean; onEdit: () => void; onRemove: (entry: StateEntry) => void;
}) {
  const [offset, setOffset] = useState(0);
  const [selection, setSelection] = useState(day);
  const end = offsetDate(day, offset);
  const dates = Array.from({ length: 7 }, (_, index) => offsetDate(end, index - 6));
  const start = dates[0]!;
  const byDay = new Map(entries.map((entry) => [entry.id, entry]));
  const entry = byDay.get(selection);

  function move(change: number) {
    setOffset(offset + change);
    setSelection(offsetDate(day, offset + change));
  }

  return <div className="stack">
    <div className="state-range">
      <button type="button" className="icon-button" disabled={!entries.some((entry) => entry.id < start)}
        onClick={() => move(-7)} aria-label="Предыдущие семь дней"><ArrowLeftIcon aria-hidden="true" /></button>
      <strong>{shortDate.format(new Date(start))} — {shortDate.format(new Date(end))}</strong>
      <button type="button" className="icon-button" disabled={offset === 0} onClick={() => move(7)}
        aria-label="Следующие семь дней"><ArrowRightIcon aria-hidden="true" /></button>
    </div>
    <table className="state-chart" aria-label="Отметки за семь дней">
      <thead><tr>
        <td />
        {dates.map((date) => <th key={date} scope="col">
          <button type="button" onClick={() => setSelection(date)} aria-pressed={date === selection}
            aria-label={fullDate.format(new Date(date))}>{Number(date.slice(-2))}</button>
        </th>)}
      </tr></thead>
      <tbody>{dimensions.map(({ key, label, options }) => <tr key={key}>
        <th scope="row">{label}</th>
        {dates.map((date) => {
          const value = byDay.get(date)?.answers[key];
          return <td key={date} className={date === selection ? "state-selected" : undefined}>
            <span className="state-sr">{value === undefined ? "Нет отметки" : options[value]}</span>
            <span className="state-cell" aria-hidden="true" data-level={value}>
              {value === undefined ? "·" : <i />}
            </span>
          </td>;
        })}
      </tr>)}</tbody>
    </table>
    <section className="state-day stack" aria-label="Выбранная дата">
      <h3>{selection === day ? "Сегодня" : fullDate.format(new Date(selection))}</h3>
      {entry ? <dl>{dimensions.map(({ key, label, options }) => <div key={key}>
        <dt>{label}</dt><dd>{options[entry.answers[key]]}</dd>
      </div>)}</dl> : <p className="muted">Нет отметки за этот день.</p>}
      {(entry || selection === day) && <div className="plan-actions">
        {selection === day && <button className="quiet" disabled={busy} onClick={onEdit}>
          {entry ? "Изменить отметку" : "Отметить состояние"}
        </button>}
        {entry && <button className="quiet" disabled={busy} onClick={() => onRemove(entry)}>Удалить отметку</button>}
      </div>}
    </section>
  </div>;
}

export function StateCheckIn({ close, fromHistory }: { close: () => void; fromHistory: boolean }) {
  const [day] = useState(today);
  const [entries, setEntries] = useState<StateEntry[]>();
  const [showHistory, setShowHistory] = useState(fromHistory);
  const [answers, setAnswers] = useState<Partial<StateAnswers>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const [removing, setRemoving] = useState<StateEntry>();
  const current = entries?.find((entry) => entry.id === day);

  useEffect(() => {
    let active = true;
    readStates().then(
      (data) => {
        if (!active) return;
        const current = data.find((entry) => entry.id === day);
        setEntries(data);
        setAnswers(current?.answers ?? {});
        setShowHistory(fromHistory || Boolean(current));
      },
      () => { if (active) setError("Не удалось открыть отметки в этом браузере."); },
    );
    return () => { active = false; };
  }, [day, fromHistory, reload]);

  function retry() {
    setError("");
    setNotice("");
    setEntries(undefined);
    setReload((count) => count + 1);
  }

  async function save() {
    const { mood, energy, thoughts } = answers;
    if (busy || mood === undefined || energy === undefined || thoughts === undefined) return;
    if (today() !== day) {
      setError("Наступил новый день. Откройте отметку заново.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const saved = await writeState(day, { mood, energy, thoughts }, current?.revision ?? null);
      setEntries((previous) => [...(previous ?? []).filter((entry) => entry.id !== day), saved]);
      setShowHistory(true);
      setNotice("Отметка сохранена.");
    } catch (reason) {
      if (reason instanceof WriteConflict) {
        retry();
        setError("Отметку изменили в другом окне. Проверьте обновлённую историю.");
      } else setError("Не удалось сохранить отметку. Попробуйте ещё раз.");
    } finally { setBusy(false); }
  }

  async function remove() {
    if (!removing || busy) return;
    setBusy(true);
    setError("");
    try {
      await deleteItem("states", removing);
      setEntries((previous) => previous?.filter((entry) => entry.id !== removing.id));
      setRemoving(undefined);
      setNotice("Отметка удалена.");
    } catch (reason) {
      if (reason instanceof WriteConflict) {
        setRemoving(undefined);
        retry();
        setError("Отметку изменили в другом окне. Проверьте обновлённую историю.");
      } else setError("Не удалось удалить отметку. Попробуйте ещё раз.");
    } finally { setBusy(false); }
  }

  return <Panel title={removing ? "Удалить отметку?" : showHistory ? "История состояния" : "Отметка состояния"}
    close={() => {
      if (busy) return;
      if (removing) { setRemoving(undefined); setError(""); }
      else close();
    }}>
    <div className="stack">
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}
      {!entries ? (error ? <button className="quiet" onClick={retry}>Повторить</button>
        : <p className="muted" role="status">Открываем отметки…</p>) : <>
        <div hidden={!showHistory || Boolean(removing)}>
          <StateHistory entries={entries} day={day} busy={busy} onEdit={() => {
            setNotice(""); setError(""); setAnswers(current?.answers ?? {}); setShowHistory(false);
          }} onRemove={(entry) => { setNotice(""); setError(""); setRemoving(entry); }} />
        </div>
        {removing && <>
          <p>Отметка за {shortDate.format(new Date(removing.id))} исчезнет из истории.</p>
          <button className="danger" disabled={busy} onClick={() => void remove()}>Удалить</button>
          <button className="quiet" disabled={busy} onClick={() => { setRemoving(undefined); setError(""); }}>Отмена</button>
        </>}
        {!showHistory && <form className="stack" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <p className="small muted">Отметьте, как вы себя чувствуете прямо сейчас. На каждый день сохраняется одна отметка.</p>
          {dimensions.map(({ key, question, options }) => <fieldset className="state-field" key={key} disabled={busy}>
            <legend>{question}</legend>
            <div className="state-options">{levels.map((level) => <label key={level}>
              <input className="state-sr" type="radio" name={key} checked={answers[key] === level}
                onChange={() => setAnswers({ ...answers, [key]: level })} />
              <span>{options[level]}</span>
            </label>)}</div>
          </fieldset>)}
          <button className="primary" disabled={busy || dimensions.some(({ key }) => answers[key] === undefined)}>Сохранить отметку</button>
          <button type="button" className="quiet" disabled={busy} onClick={() => { setError(""); setShowHistory(true); }}>История состояния</button>
        </form>}
      </>}
    </div>
  </Panel>;
}

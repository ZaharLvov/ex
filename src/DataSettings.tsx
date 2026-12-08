import { useRef, useState } from "react";
import { BackupError, downloadBackup, parseBackup } from "./backup";
import { Panel } from "./PracticeFlow";
import { clearLocalData, readLocalData, restoreLocalData, type LocalData } from "./storage";

export function DataSettings({ close }: { close: () => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [backup, setBackup] = useState<LocalData>();
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function reset() {
    setBackup(undefined);
    setConfirmClear(false);
    setError("");
    setNotice("");
  }

  async function exportData() {
    reset();
    setBusy(true);
    try { downloadBackup(await readLocalData()); }
    catch { setError("Не удалось выгрузить данные. Попробуйте ещё раз."); }
    finally { setBusy(false); }
  }

  async function chooseFile(file: File) {
    reset();
    setBusy(true);
    try { setBackup(parseBackup(await file.text())); }
    catch (reason) { setError(reason instanceof BackupError ? reason.message : "Не удалось открыть выбранный файл."); }
    finally { setBusy(false); }
  }

  async function restore() {
    if (!backup || busy) return;
    setBusy(true);
    setError("");
    try {
      const { added, skipped } = await restoreLocalData(backup);
      reset();
      setNotice(`Добавлено — ${added}. Уже было в браузере — ${skipped}.`);
    } catch { setError("Не удалось восстановить данные. Можно повторить попытку."); }
    finally { setBusy(false); }
  }

  async function clear() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await clearLocalData();
      reset();
      setNotice("Данные приложения удалены из этого браузера.");
    } catch { setError("Не удалось удалить данные. Попробуйте ещё раз."); }
    finally { setBusy(false); }
  }

  return <Panel title={confirmClear ? "Удалить все данные?" : backup ? "Восстановить из копии" : "Хранение записей"}
    close={() => {
      if (busy) return;
      if (confirmClear || backup) reset();
      else close();
    }}>
    <div className="stack">
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}
      {confirmClear ? <>
        <p>Записи, черновики, планы и отметки исчезнут из этого браузера. Вернуть их можно из сохранённой копии.</p>
        <button className="danger" disabled={busy} onClick={() => void clear()}>Удалить все данные</button>
        <button className="quiet" disabled={busy} onClick={reset}>Отмена</button>
      </> : backup ? <>
        <dl className="backup-counts">
          <div><dt>Записи и черновики</dt><dd>{backup.records.length}</dd></div>
          <div><dt>Планы</dt><dd>{backup.plans.length}</dd></div>
          <div><dt>Отметки состояния</dt><dd>{backup.states.length}</dd></div>
        </dl>
        <p>Если запись из копии уже есть в этом браузере, останется текущая версия.</p>
        <button className="primary" disabled={busy} onClick={() => void restore()}>Восстановить</button>
        <button className="quiet" disabled={busy} onClick={reset}>Отмена</button>
      </> : <>
        <p>Записи остаются в этом браузере и могут исчезнуть при очистке данных сайта. Чтобы перенести их на другой адрес или устройство, скачайте копию и откройте её там.</p>
        <p className="muted small">JSON-файл содержит ваши ответы открытым текстом. Храните его там, где к нему есть доступ только у вас.</p>
        <button className="primary" disabled={busy} onClick={() => void exportData()}>Скачать копию</button>
        <input ref={fileInput} hidden type="file" accept=".json,application/json" onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void chooseFile(file);
        }} />
        <button className="quiet" disabled={busy} onClick={() => fileInput.current?.click()}>Выбрать файл копии</button>
        <button className="quiet" disabled={busy} onClick={() => { reset(); setConfirmClear(true); }}>Удалить все данные</button>
      </>}
    </div>
  </Panel>;
}

"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

type StudySession = {
  id: number;
  studyDate: string;
  subject: string;
  minutes: number;
  note: string;
  createdAt: string;
};

type Tab = "today" | "history" | "settings";

const subjects = ["資格勉強", "語学", "読書", "その他"];
const quickMinutes = [25, 45, 60, 90];

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function shiftDate(date: Date, days: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function formatMinutes(total: number) {
  if (total < 60) return `${total}分`;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return minutes ? `${hours}時間${minutes}分` : `${hours}時間`;
}

function formatSessionDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("ja-JP", {
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(new Date(year, month - 1, day));
}

function getDeviceId() {
  const key = "manabi-log-device-id";
  const existing = window.localStorage.getItem(key);
  if (existing) return existing;
  const created = crypto.randomUUID();
  window.localStorage.setItem(key, created);
  return created;
}

export default function Home() {
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [tab, setTab] = useState<Tab>("today");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [targetMinutes, setTargetMinutes] = useState(120);
  const [studyDate, setStudyDate] = useState(() => dateKey(new Date()));
  const [subject, setSubject] = useState(subjects[0]);
  const [minutes, setMinutes] = useState(45);
  const [note, setNote] = useState("");

  const today = useMemo(() => new Date(), []);
  const todayKey = dateKey(today);

  useEffect(() => {
    const storedTarget = Number(window.localStorage.getItem("manabi-log-target"));
    if (storedTarget >= 15 && storedTarget <= 1440) setTargetMinutes(storedTarget);

    const load = async () => {
      try {
        const response = await fetch("/api/sessions", {
          headers: { "x-manabi-device": getDeviceId() },
        });
        const data = (await response.json()) as { sessions?: StudySession[]; error?: string };
        if (!response.ok) throw new Error(data.error || "記録を読み込めませんでした。");
        setSessions(data.sessions ?? []);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "記録を読み込めませんでした。");
      } finally {
        setIsLoading(false);
      }
    };

    void load();
  }, []);

  const totalsByDate = useMemo(() => {
    const totals = new Map<string, number>();
    for (const session of sessions) {
      totals.set(session.studyDate, (totals.get(session.studyDate) ?? 0) + session.minutes);
    }
    return totals;
  }, [sessions]);

  const week = useMemo(
    () =>
      Array.from({ length: 7 }, (_, index) => {
        const date = shiftDate(today, index - 6);
        const key = dateKey(date);
        return {
          key,
          label: index === 6 ? "今日" : new Intl.DateTimeFormat("ja-JP", { weekday: "short" }).format(date),
          minutes: totalsByDate.get(key) ?? 0,
        };
      }),
    [today, totalsByDate],
  );

  const todayMinutes = totalsByDate.get(todayKey) ?? 0;
  const weekTotal = week.reduce((sum, item) => sum + item.minutes, 0);
  const previousWeekTotal = Array.from({ length: 7 }, (_, index) => {
    const key = dateKey(shiftDate(today, index - 13));
    return totalsByDate.get(key) ?? 0;
  }).reduce((sum, value) => sum + value, 0);
  const weekChange = previousWeekTotal
    ? Math.round(((weekTotal - previousWeekTotal) / previousWeekTotal) * 100)
    : null;
  const progress = Math.min(100, Math.round((todayMinutes / targetMinutes) * 100));
  const chartMax = Math.max(targetMinutes, 60, ...week.map((item) => item.minutes));

  const streak = useMemo(() => {
    const active = new Set([...totalsByDate.entries()].filter(([, value]) => value > 0).map(([key]) => key));
    let cursor = active.has(todayKey) ? today : shiftDate(today, -1);
    let count = 0;
    while (active.has(dateKey(cursor))) {
      count += 1;
      cursor = shiftDate(cursor, -1);
    }
    return count;
  }, [today, todayKey, totalsByDate]);

  const submitSession = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setIsSaving(true);
    try {
      const response = await fetch("/api/sessions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-manabi-device": getDeviceId(),
        },
        body: JSON.stringify({ studyDate, subject, minutes, note }),
      });
      const data = (await response.json()) as { session?: StudySession; error?: string };
      if (!response.ok || !data.session) throw new Error(data.error || "保存できませんでした。");
      setSessions((current) => [data.session!, ...current]);
      setIsFormOpen(false);
      setNote("");
      setMinutes(45);
      setTab("today");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "保存できませんでした。");
    } finally {
      setIsSaving(false);
    }
  };

  const deleteSession = async (session: StudySession) => {
    if (!window.confirm(`${formatSessionDate(session.studyDate)}の記録を削除しますか？`)) return;
    setError("");
    try {
      const response = await fetch(`/api/sessions?id=${session.id}`, {
        method: "DELETE",
        headers: { "x-manabi-device": getDeviceId() },
      });
      if (!response.ok) throw new Error("削除できませんでした。");
      setSessions((current) => current.filter((item) => item.id !== session.id));
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "削除できませんでした。");
    }
  };

  const saveTarget = (value: number) => {
    const next = Math.min(1440, Math.max(15, value || 15));
    setTargetMinutes(next);
    window.localStorage.setItem("manabi-log-target", String(next));
  };

  const title = tab === "today" ? "今日も、少しずつ。" : tab === "history" ? "積み重ねた時間。" : "自分のペースで。";

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">
            {new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long", day: "numeric", weekday: "long" }).format(today)}
          </p>
          <h1>{title}</h1>
        </div>
        <div className="avatar" aria-label="まなびログ">M</div>
      </header>

      {error && <p className="error-banner" role="alert">{error}</p>}

      {tab === "today" && (
        <>
          <section className="today-card" aria-labelledby="today-title">
            <div className="today-copy">
              <span className="status-pill">{streak > 0 ? `${streak}日連続` : "今日からスタート"}</span>
              <p id="today-title">今日の学習</p>
              <strong>{formatMinutes(todayMinutes)}</strong>
              <small>
                {todayMinutes >= targetMinutes
                  ? "今日の目標を達成しました"
                  : `目標まで、あと${formatMinutes(targetMinutes - todayMinutes)}`}
              </small>
            </div>
            <div
              className="progress-ring"
              style={{ "--progress": `${progress}%` } as React.CSSProperties}
              aria-label={`今日の目標の${progress}パーセント`}
            >
              <div><strong>{progress}</strong><span>%</span></div>
            </div>
          </section>

          <button className="record-button" type="button" onClick={() => setIsFormOpen(true)}>
            <span aria-hidden="true">＋</span>
            学習を記録する
          </button>

          <section className="chart-card" aria-labelledby="chart-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">直近7日間</p>
                <h2 id="chart-title">{formatMinutes(weekTotal)}</h2>
              </div>
              <span className="week-change">
                {weekChange === null ? "今週の記録" : `前週より ${weekChange >= 0 ? "+" : ""}${weekChange}%`}
              </span>
            </div>

            <div className="chart" aria-label="直近7日間の勉強時間の棒グラフ">
              {week.map((item) => (
                <div className="bar-column" key={item.key} aria-label={`${item.label} ${formatMinutes(item.minutes)}`}>
                  <div className="bar-track">
                    <div
                      className={`bar ${item.key === todayKey ? "is-today" : ""}`}
                      style={{ height: item.minutes ? `${Math.max(8, (item.minutes / chartMax) * 100)}%` : "0%" }}
                    />
                  </div>
                  <span>{item.label}</span>
                </div>
              ))}
            </div>
          </section>

          {!isLoading && sessions.length === 0 && (
            <section className="empty-card">
              <span aria-hidden="true">01</span>
              <div><strong>最初の記録をつけましょう</strong><p>5分でも大丈夫。続けるほどグラフが育ちます。</p></div>
            </section>
          )}
        </>
      )}

      {tab === "history" && (
        <section className="history-section" aria-labelledby="history-title">
          <div className="section-heading history-heading">
            <div><p className="eyebrow">すべての記録</p><h2 id="history-title">学習履歴</h2></div>
            <button className="compact-add" type="button" onClick={() => setIsFormOpen(true)}>＋ 記録</button>
          </div>
          {isLoading ? (
            <p className="loading-copy">記録を読み込んでいます…</p>
          ) : sessions.length === 0 ? (
            <div className="history-empty"><strong>まだ記録がありません</strong><p>学習を記録すると、ここに一覧で表示されます。</p></div>
          ) : (
            <div className="session-list">
              {sessions.map((session) => (
                <article className="session-row" key={session.id}>
                  <div className="subject-mark" aria-hidden="true" />
                  <div className="session-main">
                    <div><span>{session.subject}</span><strong>{formatMinutes(session.minutes)}</strong></div>
                    <p>{formatSessionDate(session.studyDate)}{session.note ? ` ・ ${session.note}` : ""}</p>
                  </div>
                  <button className="delete-button" type="button" onClick={() => void deleteSession(session)} aria-label={`${formatSessionDate(session.studyDate)}の${session.subject}の記録を削除`}>削除</button>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "settings" && (
        <section className="settings-card" aria-labelledby="settings-title">
          <p className="eyebrow">毎日の目安</p>
          <h2 id="settings-title">1日の目標時間</h2>
          <div className="target-input">
            <input
              id="target-minutes"
              type="number"
              min="15"
              max="1440"
              step="15"
              value={targetMinutes}
              onChange={(event) => setTargetMinutes(Number(event.target.value))}
              onBlur={(event) => saveTarget(Number(event.target.value))}
              aria-label="1日の目標時間（分）"
            />
            <span>分</span>
          </div>
          <div className="target-options" aria-label="目標時間の候補">
            {[30, 60, 90, 120].map((value) => (
              <button className={targetMinutes === value ? "is-selected" : ""} type="button" key={value} onClick={() => saveTarget(value)}>{formatMinutes(value)}</button>
            ))}
          </div>
          <div className="storage-note">
            <strong>記録の保存について</strong>
            <p>学習記録は、このブラウザにひもづけて安全に保存します。同じブラウザなら、次に開いたときも続きから使えます。</p>
          </div>
        </section>
      )}

      <nav className="bottom-nav" aria-label="メインメニュー">
        <button className={tab === "today" ? "is-active" : ""} type="button" onClick={() => setTab("today")}>今日</button>
        <button className={tab === "history" ? "is-active" : ""} type="button" onClick={() => setTab("history")}>履歴</button>
        <button className={tab === "settings" ? "is-active" : ""} type="button" onClick={() => setTab("settings")}>設定</button>
      </nav>

      {isFormOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) setIsFormOpen(false); }}>
          <section className="record-sheet" role="dialog" aria-modal="true" aria-labelledby="record-title">
            <div className="sheet-handle" aria-hidden="true" />
            <div className="sheet-heading">
              <div><p className="eyebrow">新しい記録</p><h2 id="record-title">学習時間を追加</h2></div>
              <button className="close-button" type="button" onClick={() => setIsFormOpen(false)} aria-label="閉じる">×</button>
            </div>

            <form onSubmit={submitSession}>
              <label className="field-label" htmlFor="study-date">日付</label>
              <input className="field-input" id="study-date" type="date" value={studyDate} max={todayKey} onChange={(event) => setStudyDate(event.target.value)} required />

              <fieldset>
                <legend className="field-label">内容</legend>
                <div className="choice-grid">
                  {subjects.map((item) => (
                    <button className={subject === item ? "is-selected" : ""} type="button" key={item} onClick={() => setSubject(item)}>{item}</button>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="field-label">勉強時間</legend>
                <div className="minutes-grid">
                  {quickMinutes.map((value) => (
                    <button className={minutes === value ? "is-selected" : ""} type="button" key={value} onClick={() => setMinutes(value)}>{formatMinutes(value)}</button>
                  ))}
                </div>
                <div className="custom-minutes">
                  <input type="number" min="1" max="1440" value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} aria-label="勉強時間（分）" required />
                  <span>分</span>
                </div>
              </fieldset>

              <label className="field-label" htmlFor="note">ひとこと <span>任意</span></label>
              <input className="field-input" id="note" type="text" maxLength={120} placeholder="例：問題集の3章まで" value={note} onChange={(event) => setNote(event.target.value)} />

              <button className="save-button" type="submit" disabled={isSaving || minutes < 1}>{isSaving ? "保存しています…" : "この内容で保存"}</button>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}

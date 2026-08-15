const SESSION_KEY = "manabi-log-sessions";
const TARGET_KEY = "manabi-log-target";

const elements = {
  currentDate: document.querySelector("#current-date"),
  pageTitle: document.querySelector("#page-title"),
  todayView: document.querySelector("#today-view"),
  historyView: document.querySelector("#history-view"),
  settingsView: document.querySelector("#settings-view"),
  streakLabel: document.querySelector("#streak-label"),
  todayTotal: document.querySelector("#today-total"),
  goalCopy: document.querySelector("#goal-copy"),
  progressRing: document.querySelector("#progress-ring"),
  progressValue: document.querySelector("#progress-value"),
  chartTitle: document.querySelector("#chart-title"),
  weekChange: document.querySelector("#week-change"),
  weekChart: document.querySelector("#week-chart"),
  emptyMessage: document.querySelector("#empty-message"),
  historyEmpty: document.querySelector("#history-empty"),
  sessionList: document.querySelector("#session-list"),
  targetInput: document.querySelector("#target-minutes"),
  targetOptions: document.querySelector("#target-options"),
  modal: document.querySelector("#record-modal"),
  form: document.querySelector("#record-form"),
  studyDate: document.querySelector("#study-date"),
  studyMinutes: document.querySelector("#study-minutes"),
  studyNote: document.querySelector("#study-note"),
  subjectOptions: document.querySelector("#subject-options"),
  minutesOptions: document.querySelector("#minutes-options"),
};

let sessions = loadSessions();
let targetMinutes = loadTarget();
let selectedSubject = "資格勉強";

function loadSessions() {
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function loadTarget() {
  const saved = Number(localStorage.getItem(TARGET_KEY));
  return saved >= 15 && saved <= 1440 ? saved : 120;
}

function saveSessions() {
  localStorage.setItem(SESSION_KEY, JSON.stringify(sessions));
}

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function shiftDate(date, days) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function formatMinutes(total) {
  if (total < 60) return `${total}分`;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return minutes ? `${hours}時間${minutes}分` : `${hours}時間`;
}

function formatSessionDate(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric", weekday: "short" }).format(
    new Date(year, month - 1, day),
  );
}

function escapeHtml(value) {
  const holder = document.createElement("div");
  holder.textContent = value;
  return holder.innerHTML;
}

function totalsByDate() {
  const totals = new Map();
  sessions.forEach((session) => {
    totals.set(session.studyDate, (totals.get(session.studyDate) || 0) + Number(session.minutes));
  });
  return totals;
}

function renderDashboard() {
  const now = new Date();
  const today = dateKey(now);
  const totals = totalsByDate();
  const todayMinutes = totals.get(today) || 0;
  const progress = Math.min(100, Math.round((todayMinutes / targetMinutes) * 100));

  elements.todayTotal.textContent = formatMinutes(todayMinutes);
  elements.progressValue.textContent = String(progress);
  elements.progressRing.style.setProperty("--progress", `${progress}%`);
  elements.progressRing.setAttribute("aria-label", `今日の目標の${progress}パーセント`);
  elements.goalCopy.textContent =
    todayMinutes >= targetMinutes ? "今日の目標を達成しました" : `目標まで、あと${formatMinutes(targetMinutes - todayMinutes)}`;

  const activeDays = new Set([...totals.entries()].filter(([, value]) => value > 0).map(([key]) => key));
  let cursor = activeDays.has(today) ? now : shiftDate(now, -1);
  let streak = 0;
  while (activeDays.has(dateKey(cursor))) {
    streak += 1;
    cursor = shiftDate(cursor, -1);
  }
  elements.streakLabel.textContent = streak ? `${streak}日連続` : "今日からスタート";

  const week = Array.from({ length: 7 }, (_, index) => {
    const date = shiftDate(now, index - 6);
    const key = dateKey(date);
    return {
      key,
      label: index === 6 ? "今日" : new Intl.DateTimeFormat("ja-JP", { weekday: "short" }).format(date),
      minutes: totals.get(key) || 0,
    };
  });
  const weekTotal = week.reduce((sum, item) => sum + item.minutes, 0);
  const previousTotal = Array.from({ length: 7 }, (_, index) => totals.get(dateKey(shiftDate(now, index - 13))) || 0).reduce(
    (sum, value) => sum + value,
    0,
  );
  const change = previousTotal ? Math.round(((weekTotal - previousTotal) / previousTotal) * 100) : null;
  const chartMax = Math.max(targetMinutes, 60, ...week.map((item) => item.minutes));

  elements.chartTitle.textContent = formatMinutes(weekTotal);
  elements.weekChange.textContent = change === null ? "今週の記録" : `前週より ${change >= 0 ? "+" : ""}${change}%`;
  elements.weekChart.innerHTML = week
    .map(
      (item) => `
        <div class="bar-column" aria-label="${item.label} ${formatMinutes(item.minutes)}">
          <div class="bar-track">
            <div class="bar ${item.key === today ? "is-today" : ""}" style="height:${item.minutes ? Math.max(8, (item.minutes / chartMax) * 100) : 0}%"></div>
          </div>
          <span>${item.label}</span>
        </div>`,
    )
    .join("");
  elements.emptyMessage.classList.toggle("hidden", sessions.length > 0);
}

function renderHistory() {
  const sorted = [...sessions].sort((a, b) => b.studyDate.localeCompare(a.studyDate) || b.createdAt.localeCompare(a.createdAt));
  elements.historyEmpty.classList.toggle("hidden", sorted.length > 0);
  elements.sessionList.innerHTML = sorted
    .map(
      (session) => `
        <article class="session-row">
          <div class="subject-mark" aria-hidden="true"></div>
          <div class="session-main">
            <div><span>${escapeHtml(session.subject)}</span><strong>${formatMinutes(Number(session.minutes))}</strong></div>
            <p>${formatSessionDate(session.studyDate)}${session.note ? ` ・ ${escapeHtml(session.note)}` : ""}</p>
          </div>
          <button class="delete-button" type="button" data-delete-id="${escapeHtml(session.id)}" aria-label="${formatSessionDate(session.studyDate)}の${escapeHtml(session.subject)}の記録を削除">削除</button>
        </article>`,
    )
    .join("");

  elements.sessionList.querySelectorAll("[data-delete-id]").forEach((button) => {
    button.addEventListener("click", () => {
      const session = sessions.find((item) => item.id === button.dataset.deleteId);
      if (!session || !confirm(`${formatSessionDate(session.studyDate)}の記録を削除しますか？`)) return;
      sessions = sessions.filter((item) => item.id !== session.id);
      saveSessions();
      renderAll();
    });
  });
}

function renderSettings() {
  elements.targetInput.value = String(targetMinutes);
  elements.targetOptions.querySelectorAll("[data-minutes]").forEach((button) => {
    button.classList.toggle("is-selected", Number(button.dataset.minutes) === targetMinutes);
  });
}

function renderAll() {
  renderDashboard();
  renderHistory();
  renderSettings();
}

function setTab(tab) {
  const titles = { today: "今日も、少しずつ。", history: "積み重ねた時間。", settings: "自分のペースで。" };
  elements.pageTitle.textContent = titles[tab];
  elements.todayView.classList.toggle("hidden", tab !== "today");
  elements.historyView.classList.toggle("hidden", tab !== "history");
  elements.settingsView.classList.toggle("hidden", tab !== "settings");
  document.querySelectorAll("[data-tab]").forEach((button) => button.classList.toggle("is-active", button.dataset.tab === tab));
}

function openModal() {
  elements.studyDate.value = dateKey(new Date());
  elements.studyDate.max = dateKey(new Date());
  elements.modal.classList.remove("hidden");
  document.body.classList.add("modal-open");
  elements.studyDate.focus();
}

function closeModal() {
  elements.modal.classList.add("hidden");
  document.body.classList.remove("modal-open");
}

function saveTarget(value) {
  targetMinutes = Math.min(1440, Math.max(15, Number(value) || 15));
  localStorage.setItem(TARGET_KEY, String(targetMinutes));
  renderAll();
}

elements.currentDate.textContent = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "long",
}).format(new Date());

document.querySelectorAll("[data-tab]").forEach((button) => button.addEventListener("click", () => setTab(button.dataset.tab)));
document.querySelector("#open-record").addEventListener("click", openModal);
document.querySelector("#open-record-history").addEventListener("click", openModal);
document.querySelector("#close-record").addEventListener("click", closeModal);
elements.modal.addEventListener("mousedown", (event) => {
  if (event.target === elements.modal) closeModal();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !elements.modal.classList.contains("hidden")) closeModal();
});

elements.subjectOptions.querySelectorAll("[data-subject]").forEach((button) => {
  button.addEventListener("click", () => {
    selectedSubject = button.dataset.subject;
    elements.subjectOptions.querySelectorAll("[data-subject]").forEach((item) => item.classList.toggle("is-selected", item === button));
  });
});

elements.minutesOptions.querySelectorAll("[data-minutes]").forEach((button) => {
  button.addEventListener("click", () => {
    elements.studyMinutes.value = button.dataset.minutes;
    elements.minutesOptions.querySelectorAll("[data-minutes]").forEach((item) => item.classList.toggle("is-selected", item === button));
  });
});

elements.studyMinutes.addEventListener("input", () => {
  elements.minutesOptions.querySelectorAll("[data-minutes]").forEach((item) => {
    item.classList.toggle("is-selected", item.dataset.minutes === elements.studyMinutes.value);
  });
});

elements.targetOptions.querySelectorAll("[data-minutes]").forEach((button) => {
  button.addEventListener("click", () => saveTarget(button.dataset.minutes));
});
elements.targetInput.addEventListener("change", () => saveTarget(elements.targetInput.value));
elements.targetInput.addEventListener("blur", () => saveTarget(elements.targetInput.value));

elements.form.addEventListener("submit", (event) => {
  event.preventDefault();
  const minutes = Number(elements.studyMinutes.value);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) return;
  sessions.unshift({
    id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    studyDate: elements.studyDate.value,
    subject: selectedSubject,
    minutes,
    note: elements.studyNote.value.trim(),
    createdAt: new Date().toISOString(),
  });
  saveSessions();
  elements.studyNote.value = "";
  elements.studyMinutes.value = "45";
  closeModal();
  setTab("today");
  renderAll();
});

renderAll();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js"));
}

(function () {
  "use strict";

  const STORAGE_KEY = "manabi-log-state-v1";
  const LEGACY_SESSION_KEY = "manabi-log-sessions";
  const LEGACY_TARGET_KEY = "manabi-log-target";
  const SUBJECTS = [
    { id: "mathematics", name: "数学", color: "#749bff", glyph: "Σ" },
    { id: "language", name: "語学", color: "#ff825c", glyph: "A" },
    { id: "science", name: "サイエンス", color: "#6ed6d0", glyph: "◉" },
    { id: "coding", name: "プログラミング", color: "#ffd47a", glyph: "<>" },
    { id: "reading", name: "読書", color: "#c19cff", glyph: "頁" },
    { id: "certification", name: "資格学習", color: "#9ce2bd", glyph: "✓" },
    { id: "other", name: "その他", color: "#9ce2bd", glyph: "✦" }
  ];
  const MOODS = { seed: "🌱 芽生え", flow: "〰 没頭", spark: "✦ ひらめき" };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const pad = (number) => String(number).padStart(2, "0");
  const toISODate = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const parseDate = (value) => new Date(`${value}T12:00:00`);
  const daysAgo = (amount) => { const date = new Date(); date.setHours(12, 0, 0, 0); date.setDate(date.getDate() - amount); return toISODate(date); };
  const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const escapeHTML = (value = "") => String(value).replace(/[&<>'"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#039;", '"': "&quot;" }[char]));
  const getSubject = (id) => SUBJECTS.find(subject => subject.id === id) || SUBJECTS.at(-1);
  const formatDate = (value, options = { month: "short", day: "numeric" }) => new Intl.DateTimeFormat("ja-JP", options).format(parseDate(value));

  function makeDemoSessions() {
    const source = [
      [0, "mathematics", 50, "微分は『変化を小さく切って見る視点』だと捉えると腑に落ちた。", "spark"],
      [1, "coding", 42, "状態を先に設計すると、UIの分岐が驚くほど素直になる。", "flow"],
      [2, "language", 25, "新しい表現を例文ごと覚える。単語だけより記憶に残る。", "seed"],
      [3, "reading", 38, "問いを持って読むと、同じ章でも見えるものが変わる。", "spark"],
      [4, "science", 60, "エントロピーを『散らばり方の数』としてもう一度整理した。", "flow"],
      [6, "mathematics", 30, "証明のゴールから逆向きに補助線を探す。", "seed"],
      [7, "coding", 55, "小さな関数へ分ける基準は、名前を付けたくなる瞬間。", "flow"],
      [9, "reading", 25, "余白に自分の反論を書くと、著者との対話になる。", "spark"],
      [11, "language", 45, "音読してから書くと語順が自然に出てきた。", "flow"],
      [14, "science", 35, "モデルは現実そのものではなく、問いに合わせた地図。", "spark"],
      [18, "mathematics", 50, "具体例から一般形へ移る順番を意識する。", "flow"],
      [22, "coding", 40, "エラー文を仮説として読む。", "seed"],
      [27, "reading", 30, "章ごとに一文で要約すると全体像が残る。", "flow"],
      [31, "science", 70, "観測と解釈を分けてノートに書く。", "spark"],
      [38, "language", 20, "短くても毎日触れる方が、再開の負荷が小さい。", "seed"],
      [45, "mathematics", 45, "式変形の理由を言葉にする。", "flow"],
      [52, "coding", 65, "まず動く最小単位を作り、観察してから広げる。", "spark"],
      [61, "reading", 35, "理解とは、自分の言葉でつなぎ直すこと。", "flow"],
      [72, "science", 50, "似ている概念の違いを表にすると明確になった。", "spark"]
    ];
    return source.map(([ago, subject, minutes, note, mood], index) => ({ id: `demo-${index}`, date: daysAgo(ago), subject, minutes, note, mood }));
  }

  function defaultState() {
    return { version: 1, demo: true, theme: "dark", weeklyGoal: 600, sessions: makeDemoSessions() };
  }

  function loadState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!parsed || !Array.isArray(parsed.sessions)) {
        const legacy = JSON.parse(localStorage.getItem(LEGACY_SESSION_KEY) || "[]");
        if (Array.isArray(legacy) && legacy.length) {
          const legacySubjects = { "資格勉強": "certification", "語学": "language", "読書": "reading", "その他": "other" };
          const legacyTarget = Number(localStorage.getItem(LEGACY_TARGET_KEY));
          const migrated = {
            version: 1,
            demo: false,
            theme: "dark",
            weeklyGoal: legacyTarget >= 15 && legacyTarget <= 1440 ? legacyTarget * 5 : 600,
            sessions: legacy.map((session, index) => ({
              id: session.id || `legacy-${index}-${Date.now()}`,
              date: session.studyDate || toISODate(new Date()),
              subject: legacySubjects[session.subject] || "other",
              minutes: Number(session.minutes) || 1,
              note: session.note || "",
              mood: "flow"
            }))
          };
          localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
          return migrated;
        }
        return defaultState();
      }
      return { ...defaultState(), ...parsed };
    } catch (_) { return defaultState(); }
  }

  let state = loadState();
  let timer = { total: 25 * 60, remaining: 25 * 60, running: false, interval: null };
  let toastTimeout;
  let constellationFrame;

  function saveState() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

  function realSessions() { return state.sessions.filter(session => !String(session.id).startsWith("demo-")); }

  function minutesByDate(sessions = state.sessions) {
    return sessions.reduce((totals, session) => {
      totals[session.date] = (totals[session.date] || 0) + Number(session.minutes);
      return totals;
    }, {});
  }

  function weekStart(date = new Date()) {
    const result = new Date(date); result.setHours(0, 0, 0, 0);
    const day = (result.getDay() + 6) % 7;
    result.setDate(result.getDate() - day);
    return result;
  }

  function sessionsBetween(start, end, sessions = state.sessions) {
    return sessions.filter(session => { const date = parseDate(session.date); return date >= start && date < end; });
  }

  function calculateStreak() {
    const dates = new Set(state.sessions.map(session => session.date));
    let cursor = new Date(); cursor.setHours(12, 0, 0, 0);
    if (!dates.has(toISODate(cursor))) cursor.setDate(cursor.getDate() - 1);
    let streak = 0;
    while (dates.has(toISODate(cursor))) { streak += 1; cursor.setDate(cursor.getDate() - 1); }
    return streak;
  }

  function setTheme(theme) {
    state.theme = theme;
    document.documentElement.dataset.theme = theme;
    $("#themeToggle").textContent = theme === "dark" ? "☼" : "☾";
    saveState();
  }

  function populateSelects() {
    const options = SUBJECTS.map(subject => `<option value="${subject.id}">${subject.name}</option>`).join("");
    $("#focusSubject").innerHTML = options;
    $("#entrySubject").innerHTML = options;
    $("#logFilter").insertAdjacentHTML("beforeend", options);
  }

  function updateDateLabel() {
    const now = new Date();
    $("#todayLabel").textContent = new Intl.DateTimeFormat("en-US", { weekday: "long", day: "numeric", month: "long" }).format(now).toUpperCase();
    $("#entryDate").value = toISODate(now);
  }

  function renderSummary() {
    const now = new Date();
    const start = weekStart(now); const end = new Date(start); end.setDate(end.getDate() + 7);
    const previousStart = new Date(start); previousStart.setDate(previousStart.getDate() - 7);
    const weekMinutes = sessionsBetween(start, end).reduce((sum, session) => sum + Number(session.minutes), 0);
    const previousMinutes = sessionsBetween(previousStart, start).reduce((sum, session) => sum + Number(session.minutes), 0);
    const monthSessions = state.sessions.filter(session => { const date = parseDate(session.date); return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear(); }).length;
    const totalMinutes = state.sessions.reduce((sum, session) => sum + Number(session.minutes), 0);
    const weeklyGoal = Number(state.weeklyGoal) || 600;
    const level = Math.max(1, Math.floor(totalMinutes / 180) + 1);
    const intoLevel = totalMinutes % 180;
    const trend = previousMinutes ? Math.round(((weekMinutes - previousMinutes) / previousMinutes) * 100) : 0;

    $("#weeklyMinutes").textContent = weekMinutes;
    $("#weeklyGoalValue").textContent = weeklyGoal;
    $("#weeklyProgress").style.width = `${Math.min(100, weekMinutes / weeklyGoal * 100)}%`;
    $("#weekHours").innerHTML = `${(weekMinutes / 60).toFixed(1)}<em>h</em>`;
    $("#weekTrend").textContent = trend === 0 ? "STEADY" : `${trend > 0 ? "+" : ""}${trend}%`;
    $("#streakDays").innerHTML = `${calculateStreak()}<em>日</em>`;
    $("#monthSessions").innerHTML = `${monthSessions}<em>回</em>`;
    $("#levelValue").textContent = level;
    $("#levelProgress").style.width = `${(intoLevel / 180) * 100}%`;
    $("#levelCaption").textContent = `次のレベルまで ${180 - intoLevel}分`;
    $("#demoBanner").hidden = !state.demo;
  }

  function renderHeatmap() {
    const container = $("#heatmap");
    const totals = minutesByDate();
    const end = new Date(); end.setHours(12, 0, 0, 0);
    const start = new Date(end); start.setDate(start.getDate() - 83);
    const startDay = (start.getDay() + 6) % 7; start.setDate(start.getDate() - startDay);
    const cells = []; const months = []; let twelveWeekTotal = 0;
    for (let i = 0; i < 84; i += 1) {
      const date = new Date(start); date.setDate(start.getDate() + i);
      const key = toISODate(date); const minutes = totals[key] || 0; twelveWeekTotal += minutes;
      const level = minutes === 0 ? 0 : minutes < 25 ? 1 : minutes < 50 ? 2 : minutes < 90 ? 3 : 4;
      cells.push(`<span class="heatmap-cell" data-level="${level}" title="${formatDate(key, { month: "long", day: "numeric" })}: ${minutes}分" aria-label="${formatDate(key)} ${minutes}分"></span>`);
      if (i % 7 === 0) months.push(date.getDate() <= 7 ? `${date.getMonth() + 1}月` : "");
    }
    container.innerHTML = cells.join("");
    $("#heatmapMonths").innerHTML = months.map(month => `<span>${month}</span>`).join("");
    $("#heatmapHours").textContent = `${(twelveWeekTotal / 60).toFixed(1)}h`;
  }

  function renderSessions() {
    const sorted = [...state.sessions].sort((a, b) => b.date.localeCompare(a.date));
    const recent = sorted.slice(0, 4);
    $("#recentSessions").innerHTML = recent.length ? recent.map(session => {
      const subject = getSubject(session.subject);
      return `<article class="session-row"><span class="session-row__mark" style="background:${subject.color}">${escapeHTML(subject.glyph)}</span><div><h4>${escapeHTML(subject.name)} · ${session.minutes}分</h4><p>${escapeHTML(session.note || MOODS[session.mood] || "学びを記録しました")}</p></div><time>${formatDate(session.date)}</time></article>`;
    }).join("") : `<div class="empty-state"><span>✦</span><p>最初の学びを記録してみよう</p></div>`;

    const query = $("#logSearch").value.trim().toLowerCase();
    const filter = $("#logFilter").value;
    const filtered = sorted.filter(session => {
      const subject = getSubject(session.subject);
      const matchesFilter = filter === "all" || session.subject === filter;
      const matchesQuery = !query || `${subject.name} ${session.note}`.toLowerCase().includes(query);
      return matchesFilter && matchesQuery;
    });
    $("#archiveGrid").innerHTML = filtered.length ? filtered.map(session => {
      const subject = getSubject(session.subject); const note = session.note || MOODS[session.mood] || "学びの余韻を残しました。";
      return `<article class="archive-card" style="--card-color:${subject.color}"><div class="archive-card__top"><span class="subject-pill">${escapeHTML(subject.name)}</span><time>${formatDate(session.date, { year: "numeric", month: "short", day: "numeric" })}</time></div><blockquote class="${session.note ? "" : "is-empty"}">${escapeHTML(note)}</blockquote><div class="archive-card__foot"><span><b>${session.minutes}</b> min · ${escapeHTML(MOODS[session.mood] || "記録")}</span><button class="delete-session" data-delete-session="${escapeHTML(session.id)}" type="button" aria-label="この記録を削除">×</button></div></article>`;
    }).join("") : `<div class="empty-state"><span>⌕</span><p>条件に合う記録はありません</p></div>`;
  }

  function subjectTotals() {
    return SUBJECTS.map(subject => ({ ...subject, minutes: state.sessions.filter(session => session.subject === subject.id).reduce((sum, session) => sum + Number(session.minutes), 0) })).filter(subject => subject.minutes > 0).sort((a, b) => b.minutes - a.minutes);
  }

  function renderInsights() {
    const totals = subjectTotals(); const grandTotal = totals.reduce((sum, subject) => sum + subject.minutes, 0) || 1;
    $("#subjectBars").innerHTML = totals.length ? totals.map(subject => `<div class="subject-bar" style="--bar-color:${subject.color}"><div class="subject-bar__top"><span><i style="background:${subject.color}"></i>${escapeHTML(subject.name)}</span><b>${(subject.minutes / 60).toFixed(1)}h · ${Math.round(subject.minutes / grandTotal * 100)}%</b></div><div class="progress-track"><i style="width:${subject.minutes / totals[0].minutes * 100}%"></i></div></div>`).join("") : `<div class="empty-state"><span>⌁</span><p>記録が増えると関心の重心が見えてきます</p></div>`;

    const daily = minutesByDate(); const days = []; let max = 1; let sum = 0;
    for (let i = 6; i >= 0; i -= 1) { const date = new Date(); date.setDate(date.getDate() - i); const minutes = daily[toISODate(date)] || 0; max = Math.max(max, minutes); sum += minutes; days.push({ date, minutes }); }
    const labels = ["日", "月", "火", "水", "木", "金", "土"];
    $("#weeklyChart").innerHTML = days.map(day => `<div class="chart-column"><div class="chart-rail"><div class="chart-bar" data-value="${day.minutes}m" style="height:${Math.max(3, day.minutes / max * 100)}%"></div></div><small>${labels[day.date.getDay()]}</small></div>`).join("");
    $("#chartTotal").textContent = `${(sum / 60).toFixed(1)}h`;
    const top = totals[0];
    $("#insightMessage").textContent = top ? `今の関心の中心は「${top.name}」。${calculateStreak() >= 3 ? `${calculateStreak()}日続くリズムが、静かな自信になっています。` : "次は短い時間でも、もう一度触れてみよう。"}` : "まだ見えていないリズムも、記録を重ねれば輪郭になる。";
  }

  function renderConstellation() {
    const canvas = $("#constellation"); const context = canvas.getContext("2d"); const parent = canvas.parentElement;
    cancelAnimationFrame(constellationFrame);
    const ratio = Math.min(window.devicePixelRatio || 1, 2); const width = parent.clientWidth; const height = canvas.clientHeight;
    canvas.width = width * ratio; canvas.height = height * ratio; context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const totals = subjectTotals(); const max = Math.max(1, ...totals.map(subject => subject.minutes));
    const seedNodes = totals.length ? totals : SUBJECTS.slice(0, 4).map((subject, index) => ({ ...subject, minutes: (4 - index) * 10 }));
    const nodes = seedNodes.slice(0, 6).map((subject, index) => {
      const angle = (index / seedNodes.length) * Math.PI * 2 - Math.PI / 2;
      const radius = Math.min(width, height) * (.21 + (index % 2) * .09);
      return { ...subject, x: width * .53 + Math.cos(angle) * radius, y: height * .55 + Math.sin(angle) * radius, r: 3 + subject.minutes / max * 7, phase: index * 1.7 };
    });
    const particles = Array.from({ length: 56 }, (_, index) => ({ x: (index * 83.17) % width, y: (index * 47.31) % height, r: .4 + (index % 3) * .35, alpha: .12 + (index % 5) * .08 }));
    $("#constellationLegend").innerHTML = nodes.slice(0, 4).map(node => `<span><i style="background:${node.color}"></i>${escapeHTML(node.name)}</span>`).join("");
    const draw = (time) => {
      context.clearRect(0, 0, width, height);
      const gradient = context.createRadialGradient(width * .52, height * .55, 0, width * .52, height * .55, width * .6); gradient.addColorStop(0, "rgba(32,49,83,.38)"); gradient.addColorStop(1, "rgba(5,10,22,0)"); context.fillStyle = gradient; context.fillRect(0, 0, width, height);
      particles.forEach(particle => { context.beginPath(); context.fillStyle = `rgba(215,226,255,${particle.alpha + Math.sin(time / 1100 + particle.x) * .05})`; context.arc(particle.x, particle.y, particle.r, 0, Math.PI * 2); context.fill(); });
      nodes.forEach((node, index) => {
        const x = node.x + Math.sin(time / 1800 + node.phase) * 3; const y = node.y + Math.cos(time / 2100 + node.phase) * 3;
        nodes.slice(index + 1).forEach(other => { const distance = Math.hypot(x - other.x, y - other.y); if (distance < Math.min(width, 360) * .68) { context.beginPath(); context.moveTo(x, y); context.lineTo(other.x, other.y); context.strokeStyle = `rgba(116,155,255,${Math.max(.025, .16 - distance / 1800)})`; context.lineWidth = .7; context.stroke(); } });
        const glow = context.createRadialGradient(x, y, 0, x, y, node.r * 4.5); glow.addColorStop(0, node.color); glow.addColorStop(.18, `${node.color}bb`); glow.addColorStop(1, `${node.color}00`); context.beginPath(); context.fillStyle = glow; context.arc(x, y, node.r * 4.5, 0, Math.PI * 2); context.fill(); context.beginPath(); context.fillStyle = "#f8fbff"; context.arc(x, y, Math.max(1.4, node.r * .35), 0, Math.PI * 2); context.fill();
      });
      constellationFrame = requestAnimationFrame(draw);
    };
    constellationFrame = requestAnimationFrame(draw);
  }

  function renderAll() { renderSummary(); renderHeatmap(); renderSessions(); renderInsights(); renderConstellation(); }

  function switchView(view) {
    $$('[data-view-panel]').forEach(panel => { const active = panel.dataset.viewPanel === view; panel.hidden = !active; panel.classList.toggle("is-active", active); });
    $$('[data-view]').forEach(button => button.classList.toggle("is-active", button.dataset.view === view));
    const titles = { dashboard: "おかえりなさい。", log: "学習ログ", insights: "インサイト", settings: "設定" };
    $("#viewTitle").textContent = titles[view] || titles.dashboard;
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (view === "dashboard") requestAnimationFrame(renderConstellation);
  }

  function showToast(message) {
    clearTimeout(toastTimeout); $("#toastMessage").textContent = message; $("#toast").classList.add("is-visible");
    toastTimeout = setTimeout(() => $("#toast").classList.remove("is-visible"), 2600);
  }

  function openLogDialog(prefillMinutes) {
    $("#entryDate").value = toISODate(new Date());
    if (prefillMinutes) $("#entryMinutes").value = prefillMinutes;
    $("#logDialog").showModal();
    setTimeout(() => $("#entrySubject").focus(), 80);
  }

  function closeLogDialog() { $("#logDialog").close(); }

  function addSession(event) {
    event.preventDefault();
    const minutes = Number($("#entryMinutes").value); if (!minutes || minutes < 1) return;
    if (state.demo) { state.sessions = []; state.demo = false; }
    state.sessions.push({ id: uid(), subject: $("#entrySubject").value, minutes, date: $("#entryDate").value, note: $("#entryNote").value.trim(), mood: $('input[name="mood"]:checked').value });
    saveState(); closeLogDialog(); $("#logForm").reset(); $("#entryMinutes").value = 25; $("#entryDate").value = toISODate(new Date()); $("#noteCount").textContent = "0"; renderAll(); showToast("学びが新しい星になりました");
  }

  function setTimerMinutes(minutes) {
    if (timer.running) return;
    timer.total = minutes * 60; timer.remaining = timer.total; updateTimerUI();
    $$("[data-minutes]").forEach(button => button.classList.toggle("is-active", Number(button.dataset.minutes) === minutes));
  }

  function updateTimerUI() {
    const minutes = Math.floor(timer.remaining / 60); const seconds = timer.remaining % 60;
    $("#timerDisplay").textContent = `${pad(minutes)}:${pad(seconds)}`;
    $("#timerStatus").textContent = timer.running ? "IN FOCUS" : timer.remaining < timer.total ? "PAUSED" : "READY";
    $("#timerRing").style.setProperty("--progress", `${(1 - timer.remaining / timer.total) * 360}deg`);
    $("#timerToggle").innerHTML = timer.running ? "<span>Ⅱ</span> PAUSE" : "<span>▶</span> START FOCUS";
    $("#timerToggle").classList.toggle("is-running", timer.running);
    document.title = timer.running ? `${pad(minutes)}:${pad(seconds)} · Manabi Log` : "Manabi Log — 学びが星になる";
  }

  function toggleTimer() {
    timer.running = !timer.running; clearInterval(timer.interval);
    if (timer.running) timer.interval = setInterval(() => {
      timer.remaining -= 1;
      if (timer.remaining <= 0) {
        clearInterval(timer.interval); timer.running = false; timer.remaining = 0; updateTimerUI();
        showToast("集中セッション完了。すばらしい時間でした");
        $("#entrySubject").value = $("#focusSubject").value; openLogDialog(Math.round(timer.total / 60));
      } else updateTimerUI();
    }, 1000);
    updateTimerUI();
  }

  function resetTimer() { clearInterval(timer.interval); timer.running = false; timer.remaining = timer.total; updateTimerUI(); }

  function exportData() {
    const blob = new Blob([JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `manabi-log-${toISODate(new Date())}.json`; anchor.click(); URL.revokeObjectURL(url); showToast("バックアップを書き出しました");
  }

  function importData(event) {
    const file = event.target.files[0]; if (!file) return;
    const reader = new FileReader(); reader.onload = () => {
      try { const imported = JSON.parse(reader.result); if (!Array.isArray(imported.sessions)) throw new Error("invalid"); state = { ...defaultState(), ...imported, demo: false }; saveState(); setTheme(state.theme); renderAll(); showToast("バックアップを復元しました"); }
      catch (_) { showToast("このファイルは読み込めませんでした"); }
      event.target.value = "";
    }; reader.readAsText(file);
  }

  function clearData() {
    if (!window.confirm("すべての学習記録を消去しますか？この操作は取り消せません。")) return;
    state = { ...defaultState(), demo: false, sessions: [], theme: state.theme }; saveState(); renderAll(); showToast("記録を消去しました");
  }

  function bindEvents() {
    $$('[data-view]').forEach(button => button.addEventListener("click", () => switchView(button.dataset.view)));
    $$('[data-open-log]').forEach(button => button.addEventListener("click", () => openLogDialog()));
    $$('[data-go-log]').forEach(button => button.addEventListener("click", () => switchView("log")));
    $("#jumpToFocus").addEventListener("click", () => $("#focusPanel").scrollIntoView({ behavior: "smooth", block: "center" }));
    $("#themeToggle").addEventListener("click", () => setTheme(state.theme === "dark" ? "light" : "dark"));
    $("#dismissDemo").addEventListener("click", () => { state.sessions = []; state.demo = false; saveState(); renderAll(); showToast("まっさらな星図を用意しました"); });
    $("#logForm").addEventListener("submit", addSession);
    $$(".dialog-close, .dialog-cancel").forEach(button => button.addEventListener("click", closeLogDialog));
    $("#logDialog").addEventListener("click", event => { if (event.target === $("#logDialog")) closeLogDialog(); });
    $("#entryNote").addEventListener("input", event => $("#noteCount").textContent = event.target.value.length);
    $("#logSearch").addEventListener("input", renderSessions); $("#logFilter").addEventListener("change", renderSessions);
    $("#archiveGrid").addEventListener("click", event => { const button = event.target.closest("[data-delete-session]"); if (!button) return; if (!window.confirm("この記録を削除しますか？")) return; state.sessions = state.sessions.filter(session => session.id !== button.dataset.deleteSession); saveState(); renderAll(); showToast("記録を削除しました"); });
    $$("[data-minutes]").forEach(button => button.addEventListener("click", () => setTimerMinutes(Number(button.dataset.minutes))));
    $("#timerToggle").addEventListener("click", toggleTimer); $("#focusReset").addEventListener("click", resetTimer);
    $("#exportData").addEventListener("click", exportData); $("#importData").addEventListener("click", () => $("#importFile").click()); $("#importFile").addEventListener("change", importData); $("#clearData").addEventListener("click", clearData);
    let resizeTimer; window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(renderConstellation, 180); });
    document.addEventListener("visibilitychange", () => { if (document.hidden) cancelAnimationFrame(constellationFrame); else if (!$('[data-view-panel="dashboard"]').hidden) renderConstellation(); });
  }

  function init() {
    populateSelects(); updateDateLabel(); setTheme(state.theme || "dark"); bindEvents(); updateTimerUI(); renderAll();
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) window.addEventListener("load", () => navigator.serviceWorker.register("service-worker.js").catch(() => {}));
  }

  init();
})();


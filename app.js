const BASE_CHALLENGE = [
  { day: 1, reps: 20 },
  { day: 2, reps: 35 },
  { day: 3, reps: 15 },
  { day: 4, reps: 45 },
  { day: 5, reps: 25 },
  { day: 6, reps: 50 },
  { day: 7, reps: 15 },
  { day: 8, reps: 30 },
  { day: 9, reps: 60 },
  { day: 10, reps: 20 },
  { day: 11, reps: 40 },
  { day: 12, reps: 100 },
  { day: 13, reps: 20 },
  { day: 14, reps: 30 },
  { day: 15, reps: 65 },
  { day: 16, reps: 40 },
  { day: 17, reps: 20 },
  { day: 18, reps: 150 },
  { day: 19, reps: 10 },
  { day: 20, reps: 50 },
  { day: 21, reps: 20 },
  { day: 22, reps: 80 },
  { day: 23, reps: 10 },
  { day: 24, reps: 200 },
];

const STORAGE_KEY = "pushup_advent_tracker_v2";
const LEGACY_STORAGE_KEY = "pushup_advent_tracker_v1";

function detectDefaultDecemberDay() {
  const now = new Date();
  if (now.getMonth() === 11) {
    return Math.min(24, Math.max(1, now.getDate()));
  }
  return 1;
}

function clampDay(day) {
  const num = Number(day);
  if (!Number.isFinite(num)) return 1;
  return Math.min(24, Math.max(1, Math.round(num)));
}

function createInitialState() {
  const today = detectDefaultDecemberDay();
  return {
    currentDay: today,
    logDay: today,
    intensity: 1,
    entries: [],
  };
}

function getTargetForDay(day, intensity = 1) {
  const entry = BASE_CHALLENGE.find((d) => d.day === day);
  if (!entry) return 0;
  return Math.max(1, Math.round(entry.reps * intensity));
}

function convertLegacyDayLogsToEntries(dayLogs, intensity = 1) {
  if (!dayLogs || typeof dayLogs !== "object") return [];
  const entries = [];
  for (let d = 1; d <= 24; d++) {
    const log = dayLogs[String(d)];
    if (!log) continue;
    let sum = 0;
    if (Array.isArray(log.sets)) {
      log.sets.forEach((item) => {
        if (typeof item === "number" && Number.isFinite(item) && item > 0) {
          entries.push({ id: `mig-${d}-${entries.length}`, day: d, reps: Math.round(item) });
          sum += Math.round(item);
        } else if (item && typeof item === "object") {
          const reps = Math.round(Number(item.reps));
          if (Number.isFinite(reps) && reps > 0) {
            const performedDay = clampDay(item.performedOnDay ?? d);
            entries.push({ id: `mig-${d}-${entries.length}`, day: performedDay, reps });
            sum += reps;
          }
        }
      });
    }
    const target = getTargetForDay(d, intensity);
    if (log.done && sum < target) {
      entries.push({
        id: `mig-done-${d}`,
        day: clampDay(log.doneOnDay ?? d),
        reps: target - sum,
      });
    }
  }
  return entries;
}

function normalizeEntries(rawEntries) {
  if (!Array.isArray(rawEntries)) return [];
  return rawEntries
    .map((item, idx) => {
      if (!item || typeof item !== "object") return null;
      const reps = Math.round(Number(item.reps));
      if (!Number.isFinite(reps) || reps <= 0) return null;
      return {
        id: typeof item.id === "string" ? item.id : `entry-${idx}-${Date.now()}`,
        day: clampDay(item.day),
        reps,
      };
    })
    .filter(Boolean);
}

function loadState() {
  const fallback = createInitialState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const currentDay = clampDay(parsed.currentDay ?? fallback.currentDay);
      return {
        currentDay,
        logDay: clampDay(parsed.logDay ?? currentDay),
        intensity: Number(parsed.intensity) || 1,
        entries: normalizeEntries(parsed.entries),
      };
    }

    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      const currentDay = clampDay(legacy.currentDay ?? fallback.currentDay);
      const intensity = Number(legacy.intensity) || 1;
      return {
        currentDay,
        logDay: currentDay,
        intensity,
        entries: convertLegacyDayLogsToEntries(legacy.dayLogs, intensity),
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return fallback;
}

let state = loadState();
let toastTimeout = null;

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function formatNumber(n) {
  return new Intl.NumberFormat("nl-NL").format(Math.round(n));
}

function addReps(amount, day = state.logDay) {
  const reps = Math.round(Number(amount));
  if (!Number.isFinite(reps) || reps <= 0) return;
  const targetDay = clampDay(day);
  state.entries.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    day: targetDay,
    reps,
  });
  saveState();
}

function undoLastEntry() {
  if (state.entries.length === 0) return null;
  const removed = state.entries.pop();
  saveState();
  return removed;
}

function removeEntriesForDay(day) {
  const targetDay = clampDay(day);
  state.entries = state.entries.filter((e) => e.day !== targetDay);
  saveState();
}

function computeAdventState() {
  const totalReps = state.entries.reduce((sum, e) => sum + e.reps, 0);
  const todayReps = state.entries
    .filter((e) => e.day === state.currentDay)
    .reduce((sum, e) => sum + e.reps, 0);

  let remainingPool = totalReps;
  let totalTarget = 0;
  let expectedUpToToday = 0;
  let openDoorsCount = 0;

  const doors = BASE_CHALLENGE.map((entry) => {
    const target = getTargetForDay(entry.day, state.intensity);
    const filled = Math.min(target, remainingPool);
    remainingPool = Math.max(0, remainingPool - filled);
    const done = filled >= target;

    totalTarget += target;
    if (entry.day <= state.currentDay) {
      expectedUpToToday += target;
    }
    if (done) {
      openDoorsCount++;
    }

    return {
      day: entry.day,
      target,
      filled,
      remaining: Math.max(0, target - filled),
      done,
      pct: Math.min(100, Math.round((filled / target) * 100)),
    };
  });

  const behindReps = Math.max(0, expectedUpToToday - totalReps);
  const aheadReps = Math.max(0, totalReps - expectedUpToToday);

  return {
    totalReps,
    todayReps,
    totalTarget,
    expectedUpToToday,
    behindReps,
    aheadReps,
    openDoorsCount,
    doors,
  };
}

function showToast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.classList.add("visible");
  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    el.classList.remove("visible");
  }, 2400);
}

// --- Rendering ---

function populateDayOptions(selectEl, selectedDay, markToday = false) {
  selectEl.innerHTML = "";
  for (let d = 1; d <= 24; d++) {
    const opt = document.createElement("option");
    opt.value = String(d);
    opt.textContent =
      markToday && d === state.currentDay ? `${d} dec (Vandaag)` : `Dag ${d} (${d} dec)`;
    if (d === selectedDay) opt.selected = true;
    selectEl.appendChild(opt);
  }
}

function initControls() {
  populateDayOptions(document.getElementById("currentDaySelect"), state.currentDay, false);
  populateDayOptions(document.getElementById("logDaySelect"), state.logDay, true);
  document.getElementById("intensitySelect").value = String(state.intensity);
}

function renderCounters(summary) {
  document.getElementById("dailyCounterEyebrow").textContent =
    `Dagelijkse rep counter • ${state.currentDay} december`;
  document.getElementById("todayRepsValue").textContent = formatNumber(summary.todayReps);
  document.getElementById("undoBtn").disabled = state.entries.length === 0;

  const behindCard = document.getElementById("behindCard");
  behindCard.className = "counter-card behind-counter-card";

  document.getElementById("behindEyebrow").textContent =
    `Achterstand t/m ${state.currentDay} december`;
  document.getElementById("doorsOpenPill").textContent =
    `${summary.openDoorsCount} / 24 open`;

  const behindValEl = document.getElementById("behindBigValue");
  if (summary.behindReps > 0) {
    behindCard.classList.add("status-behind");
    behindValEl.textContent = `${formatNumber(summary.behindReps)} reps achter`;
  } else if (summary.aheadReps > 0) {
    behindCard.classList.add("status-ahead");
    behindValEl.textContent = `+${formatNumber(summary.aheadReps)} reps voor`;
  } else {
    behindCard.classList.add("status-ontrack");
    behindValEl.textContent = "0 reps achter ✓";
  }

  document.getElementById("behindDetail").textContent =
    `Verwacht t/m vandaag: ${formatNumber(summary.expectedUpToToday)} reps • Totaal gedaan: ${formatNumber(summary.totalReps)} reps`;

  const pct = summary.totalTarget > 0
    ? Math.min(100, Math.round((summary.totalReps / summary.totalTarget) * 100))
    : 0;
  const expectedPct = summary.totalTarget > 0
    ? Math.min(100, (summary.expectedUpToToday / summary.totalTarget) * 100)
    : 0;

  document.getElementById("totalProgressText").textContent =
    `${formatNumber(summary.totalReps)} / ${formatNumber(summary.totalTarget)} reps totaal`;
  document.getElementById("totalProgressPct").textContent = `${pct}%`;
  document.getElementById("totalProgressFill").style.width = `${pct}%`;
  document.getElementById("targetMarker").style.left = `${expectedPct}%`;
}

function renderAdventCalendar(summary) {
  const grid = document.getElementById("adventGrid");
  grid.innerHTML = "";

  summary.doors.forEach((door) => {
    const isToday = door.day === state.currentDay;
    const isFuture = door.day > state.currentDay;
    const isBehind = door.day < state.currentDay && !door.done;

    const card = document.createElement("article");
    card.className = "advent-door";

    if (door.done) {
      card.classList.add("state-open");
    } else if (isToday) {
      card.classList.add("state-today");
    } else if (isBehind) {
      card.classList.add("state-behind");
    } else if (isFuture && door.filled === 0) {
      card.classList.add("state-future");
    }

    if (isToday && door.done) {
      card.classList.add("state-today");
    }

    let sealHtml = `<span class="door-seal locked" title="Opent op ${door.day} december">🎁</span>`;
    if (door.done) {
      sealHtml = `<span class="door-seal checked" title="Deurtje ${door.day} voltooid">✓</span>`;
    } else if (isToday) {
      sealHtml = `<span class="door-seal today-mark" title="Deurtje van vandaag">★</span>`;
    } else if (isBehind) {
      sealHtml = `<span class="door-seal pending" title="Nog ${formatNumber(door.remaining)} reps nodig">!</span>`;
    }

    let statusText = `Opent ${door.day} dec`;
    if (door.done) {
      statusText = isFuture ? "Vooruit gehaald ✓" : "Geopend ✓";
    } else if (door.filled > 0) {
      statusText = `${formatNumber(door.filled)} / ${formatNumber(door.target)} reps`;
    } else if (isToday) {
      statusText = `Vandaag: nog ${formatNumber(door.remaining)}`;
    } else if (isBehind) {
      statusText = `Nog ${formatNumber(door.remaining)} reps`;
    }

    card.innerHTML = `
      <div class="door-top">
        <span class="door-number">${door.day}</span>
        ${sealHtml}
      </div>
      <div class="door-center">
        <div class="door-reps">${formatNumber(door.target)}<span>push-ups</span></div>
      </div>
      <div class="door-footer">
        <div class="door-mini-track">
          <div class="door-mini-fill" style="width:${door.pct}%"></div>
        </div>
        <div class="door-status">${statusText}</div>
      </div>
    `;

    grid.appendChild(card);
  });
}

function renderLogbook() {
  const container = document.getElementById("logbookList");
  const clearBtn = document.getElementById("clearAllLogsBtn");
  container.innerHTML = "";

  if (state.entries.length === 0) {
    clearBtn.hidden = true;
    const empty = document.createElement("span");
    empty.className = "logbook-empty";
    empty.textContent = "Nog geen reps gelogd. Gebruik de knoppen hierboven om te starten!";
    container.appendChild(empty);
    return;
  }

  clearBtn.hidden = false;

  const grouped = new Map();
  state.entries.forEach((entry) => {
    grouped.set(entry.day, (grouped.get(entry.day) || 0) + entry.reps);
  });

  const sortedDays = Array.from(grouped.keys()).sort((a, b) => b - a);
  sortedDays.forEach((day) => {
    const reps = grouped.get(day);
    const chip = document.createElement("div");
    chip.className = "log-chip";

    const label = document.createElement("span");
    label.innerHTML = `<span class="log-chip-date">${day} dec:</span> <strong>${formatNumber(reps)} reps</strong>`;
    chip.appendChild(label);

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.title = `Verwijder reps van ${day} december`;
    removeBtn.setAttribute("aria-label", `Verwijder reps van ${day} december`);
    removeBtn.textContent = "×";
    removeBtn.addEventListener("click", () => {
      removeEntriesForDay(day);
      renderAll();
      showToast(`Reps van ${day} dec verwijderd`);
    });
    chip.appendChild(removeBtn);

    container.appendChild(chip);
  });
}

function renderAll() {
  const summary = computeAdventState();
  renderCounters(summary);
  renderAdventCalendar(summary);
  renderLogbook();
}

// --- Events ---

function bindEvents() {
  document.getElementById("currentDaySelect").addEventListener("change", (e) => {
    state.currentDay = clampDay(e.target.value);
    state.logDay = state.currentDay;
    saveState();
    populateDayOptions(document.getElementById("logDaySelect"), state.logDay, true);
    renderAll();
  });

  document.getElementById("logDaySelect").addEventListener("change", (e) => {
    state.logDay = clampDay(e.target.value);
    saveState();
  });

  document.getElementById("intensitySelect").addEventListener("change", (e) => {
    state.intensity = Number(e.target.value) || 1;
    saveState();
    renderAll();
    showToast(`Niveau aangepast naar ${e.target.selectedOptions[0].textContent}`);
  });

  document.querySelectorAll("[data-add-reps]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const reps = Number(btn.dataset.addReps);
      addReps(reps, state.logDay);
      renderAll();
      showToast(`+${formatNumber(reps)} reps toegevoegd (${state.logDay} dec)`);
    });
  });

  document.getElementById("customRepForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("customRepInput");
    const reps = Math.round(Number(input.value));
    if (!Number.isFinite(reps) || reps <= 0) return;
    addReps(reps, state.logDay);
    input.value = "";
    renderAll();
    showToast(`+${formatNumber(reps)} reps toegevoegd (${state.logDay} dec)`);
  });

  document.getElementById("undoBtn").addEventListener("click", () => {
    const removed = undoLastEntry();
    if (!removed) return;
    renderAll();
    showToast(`-${formatNumber(removed.reps)} reps (${removed.day} dec) ongedaan gemaakt`);
  });

  document.getElementById("clearAllLogsBtn").addEventListener("click", () => {
    if (!window.confirm("Weet je zeker dat je alle gelogde reps wilt wissen?")) {
      return;
    }
    state.entries = [];
    saveState();
    renderAll();
    showToast("Alle gelogde reps gewist.");
  });

  document.getElementById("exportBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pushup-advent-dag-${state.currentDay}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Backup gedownload!");
  });

  document.getElementById("importBtn").addEventListener("click", () => {
    document.getElementById("importFileInput").click();
  });

  document.getElementById("importFileInput").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(String(reader.result));
        if (!imported || typeof imported !== "object") {
          throw new Error("Ongeldig bestand");
        }
        const currentDay = clampDay(imported.currentDay ?? state.currentDay);
        const intensity = Number(imported.intensity) || 1;
        let entries = [];
        if (Array.isArray(imported.entries)) {
          entries = normalizeEntries(imported.entries);
        } else if (imported.dayLogs) {
          entries = convertLegacyDayLogsToEntries(imported.dayLogs, intensity);
        } else {
          throw new Error("Geen geldige logdata");
        }

        state = {
          currentDay,
          logDay: clampDay(imported.logDay ?? currentDay),
          intensity,
          entries,
        };
        saveState();
        initControls();
        renderAll();
        showToast("Backup hersteld!");
      } catch {
        showToast("Kon backup-bestand niet lezen.");
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  document.getElementById("resetBtn").addEventListener("click", () => {
    if (!window.confirm("Weet je zeker dat je alle voortgang wilt resetten?")) {
      return;
    }
    state = createInitialState();
    saveState();
    initControls();
    renderAll();
    showToast("Voortgang gereset.");
  });
}

// Init
initControls();
bindEvents();
renderAll();

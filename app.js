const PENALTY_MS = 10000;
const GRID_COLS = 30;
const GRID_ROWS = 22;
const TARGETS_PER_SESSION = 8;
const MOBILE_VIEWPORT_QUERY = "(max-width: 767px)";
const mobileViewport = window.matchMedia(MOBILE_VIEWPORT_QUERY);

initializeAnalytics();

const elements = {
  grid: document.getElementById("number-grid"),
  targetNumber: document.getElementById("target-number"),
  timerValue: document.getElementById("timer-value"),
  missesValue: document.getElementById("misses-value"),
  startButton: document.getElementById("start-button"),
  resultsScreen: document.getElementById("results-screen"),
  resultsChart: document.getElementById("results-chart"),
  focusScoreLarge: document.getElementById("focus-score-large"),
  focusAccuracyLarge: document.getElementById("focus-accuracy-large"),
  resultMisses: document.getElementById("result-misses"),
  resultCursor: document.getElementById("result-cursor"),
  resultRaw: document.getElementById("result-raw"),
  resultRounds: document.getElementById("result-rounds"),
  resultConsistency: document.getElementById("result-consistency"),
  resultTime: document.getElementById("result-time"),
  resultNote: document.getElementById("result-note"),
  resultsTitle: document.getElementById("results-title"),
  returnButton: document.getElementById("return-button"),
};

const state = {
  running: false,
  startedAt: 0,
  penaltyMs: 0,
  misses: 0,
  roundIndex: 0,
  targetsFound: 0,
  totalClicks: 0,
  cursorDistance: 0,
  lastPointer: null,
  seed: Date.now().toString(36),
  target: "--",
  rafId: 0,
  switching: false,
  cursorTracking: false,
  roundHistory: [],
};

initialize();

function initialize() {
  wireEvents();
  syncViewportMode();
  trackAnalyticsEvent("page_view");
}

function wireEvents() {
  elements.startButton.addEventListener("click", startSession);
  elements.grid.addEventListener("click", handleGridClick);
  window.addEventListener("pointermove", handlePointerMove);
  window.addEventListener("keydown", handleKeydown, { capture: true });
  elements.returnButton.addEventListener("click", returnToGame);
  window.addEventListener("resize", debounce(handleResize, 120));
  if (typeof mobileViewport.addEventListener === "function") {
    mobileViewport.addEventListener("change", syncViewportMode);
  } else if (typeof mobileViewport.addListener === "function") {
    mobileViewport.addListener(syncViewportMode);
  }
}

function startSession() {
  if (isSmallViewport()) {
    return;
  }

  cancelAnimationFrame(state.rafId);
  state.running = true;
  state.startedAt = performance.now();
  state.penaltyMs = 0;
  state.misses = 0;
  state.roundIndex = 0;
  state.targetsFound = 0;
  state.totalClicks = 0;
  state.cursorDistance = 0;
  state.lastPointer = null;
  state.roundHistory = [];
  state.seed = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  state.switching = false;
  state.cursorTracking = true;
  elements.startButton.textContent = "RESTART";
  elements.resultsScreen.classList.add("hidden");
  trackAnalyticsEvent("start_game", {
    target_count: TARGETS_PER_SESSION,
  });
  setNextRound();
  tickTimer();
  renderHud();
}

function setNextRound() {
  if (state.roundIndex >= TARGETS_PER_SESSION) {
    finishSession();
    return;
  }

  state.cursorTracking = true;
  state.lastPointer = null;
  const round = buildRound(state.roundIndex);
  state.target = round.target;
  renderGrid(round);
  renderHud();
}

function buildRound(roundIndex) {
  const rng = createRng(`${state.seed}-${roundIndex}`);
  const density = clamp(4 + Math.floor(roundIndex / 2), 4, 14);
  const total = GRID_COLS * GRID_ROWS;
  const cellSize = clamp(40 - density * 1.6, 18, 38);
  const target = String(randomInt(rng, 10, 99)).padStart(2, "0");
  const targetIndex = randomInt(rng, 0, total - 1);
  const cells = [];
  const confusers = buildConfusers(target);

  for (let index = 0; index < total; index += 1) {
    let value = pickDistractor(rng, confusers, target, density);
    if (index === targetIndex) {
      value = target;
    }
    while (index !== targetIndex && value === target) {
      value = pickDistractor(rng, confusers, target, density);
    }

    cells.push({
      value,
      isTarget: index === targetIndex,
      interactive: true,
      jx: `${((rng() - 0.5) * 1.35).toFixed(2)}px`,
      jy: `${((rng() - 0.5) * 1.35).toFixed(2)}px`,
      delay: `${Math.round(rng() * 1200)}ms`,
      tone: `${Math.round(150 + rng() * 45)}`,
      brightness: (0.74 + rng() * 0.62).toFixed(2),
    });
  }

  return {
    cols: GRID_COLS,
    rows: GRID_ROWS,
    cellSize,
    cells,
    target,
  };
}

function renderGrid(round) {
  document.documentElement.style.setProperty("--cols", String(round.cols));
  document.documentElement.style.setProperty("--rows", String(round.rows));
  document.documentElement.style.setProperty(
    "--cell-font-size",
    `clamp(0.62rem, ${(round.cellSize / 16).toFixed(2)}rem, 1.1rem)`
  );

  elements.grid.className = "mode-focus";
  elements.grid.replaceChildren();

  const fragment = document.createDocumentFragment();
  round.cells.forEach((cell) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "number-cell";
    button.dataset.value = cell.value;
    button.dataset.interactive = cell.interactive ? "true" : "false";
    button.setAttribute("aria-label", "Focus grid number");
    button.style.setProperty("--jx", cell.jx);
    button.style.setProperty("--jy", cell.jy);
    button.style.setProperty("--delay", cell.delay);
    button.style.setProperty("--tone", cell.tone);
    button.style.setProperty("--brightness", cell.brightness || "1");
    if (cell.isTarget) {
      button.dataset.target = "true";
    }
    fragment.appendChild(button);
  });

  elements.grid.appendChild(fragment);
}

function renderIdleGrid() {
  const rng = createRng("idle-grid");
  const total = GRID_COLS * GRID_ROWS;
  const cells = [];

  for (let index = 0; index < total; index += 1) {
    cells.push({
      value: String(randomInt(rng, 10, 99)).padStart(2, "0"),
      interactive: false,
      jx: `${((rng() - 0.5) * 1.1).toFixed(2)}px`,
      jy: `${((rng() - 0.5) * 1.1).toFixed(2)}px`,
      delay: `${Math.round(rng() * 1200)}ms`,
      tone: `${Math.round(150 + rng() * 45)}`,
      brightness: (0.76 + rng() * 0.55).toFixed(2),
    });
  }

  renderGrid({
    cols: GRID_COLS,
    rows: GRID_ROWS,
    cellSize: 30,
    cells,
    target: "--",
  });
  elements.targetNumber.textContent = "--";
}

function handleGridClick(event) {
  if (!elements.resultsScreen.classList.contains("hidden")) {
    return;
  }

  const button = event.target.closest(".number-cell");
  if (!button || !state.running || state.switching) {
    return;
  }

  state.totalClicks += 1;

  if (button.dataset.target === "true") {
    handleCorrect(button);
    return;
  }

  handleMiss();
}

function handlePointerMove(event) {
  if (!state.running || !state.cursorTracking) {
    return;
  }

  if (state.lastPointer) {
    const dx = event.clientX - state.lastPointer.x;
    const dy = event.clientY - state.lastPointer.y;
    state.cursorDistance += Math.hypot(dx, dy);
  }

  state.lastPointer = { x: event.clientX, y: event.clientY };
}

function handleKeydown(event) {
  const key = event.key.toLowerCase();
  const metaFind = (event.ctrlKey || event.metaKey) && key === "f";
  const quickFind = key === "f3" || (event.ctrlKey && key === "g") || (event.metaKey && key === "g");

  if (metaFind || quickFind) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}

function handleCorrect(button) {
  state.switching = true;
  state.cursorTracking = false;
  state.lastPointer = null;
  state.targetsFound += 1;
  button.classList.add("is-success");
  document.body.classList.remove("success-flash");
  void document.body.offsetWidth;
  document.body.classList.add("success-flash");
  window.setTimeout(() => document.body.classList.remove("success-flash"), 380);

  pushRoundHistory();
  showResults();
  trackAnalyticsEvent("round_complete", {
    round: state.roundIndex + 1,
    misses: state.misses,
    cursor_distance: Math.round(state.cursorDistance),
    focus_score: state.roundHistory[state.roundHistory.length - 1]?.focusScore || 0,
  });
  state.switching = false;
}

function handleMiss() {
  state.misses += 1;
  state.penaltyMs += PENALTY_MS;
  document.body.classList.remove("error-flash");
  void document.body.offsetWidth;
  document.body.classList.add("error-flash");
  window.setTimeout(() => document.body.classList.remove("error-flash"), 260);
  renderHud();
  tickTimer();
  trackAnalyticsEvent("miss", {
    misses: state.misses,
    penalty_ms: state.penaltyMs,
  });
}

function pushRoundHistory() {
  const elapsedMs = performance.now() - state.startedAt + state.penaltyMs;
  const accuracyScore = calculateAccuracyScore(state.misses);
  const paceScore = calculatePaceScore(elapsedMs);
  const navigationScore = calculateNavigationScore(state.cursorDistance, elapsedMs);
  const consistencyScore = calculateFocusConsistency([...state.roundHistory, { elapsedMs }]);
  const focusScore = calculateFocusScore({
    paceScore,
    accuracyScore,
    navigationScore,
    consistencyScore,
  });

  state.roundHistory.push({
    round: state.roundIndex + 1,
    elapsedMs,
    misses: state.misses,
    accuracyScore,
    cursorDistance: state.cursorDistance,
    paceScore,
    navigationScore,
    consistencyScore,
    focusScore,
  });
}

function showResults() {
  const focusAccuracy = calculateAccuracyScore(state.misses);
  const currentElapsedMs = performance.now() - state.startedAt + state.penaltyMs;
  const paceScore = calculatePaceScore(currentElapsedMs);
  const navigationScore = calculateNavigationScore(state.cursorDistance, currentElapsedMs);
  const consistencyScore = calculateFocusConsistency(state.roundHistory);
  const latest = state.roundHistory[state.roundHistory.length - 1] || null;
  const focusScore = latest
    ? latest.focusScore
    : calculateFocusScore({
        paceScore,
        accuracyScore: focusAccuracy,
        navigationScore,
        consistencyScore,
      });
  const roundCount = state.roundHistory.length || 1;

  elements.focusScoreLarge.textContent = `${focusScore}%`;
  elements.focusAccuracyLarge.textContent = `${focusAccuracy}%`;
  elements.resultMisses.textContent = String(state.misses);
  elements.resultCursor.textContent = `${Math.round(state.cursorDistance)}px`;
  elements.resultRaw.textContent = formatMs(currentElapsedMs - state.penaltyMs);
  elements.resultRounds.textContent = String(roundCount);
  elements.resultConsistency.textContent = `${consistencyScore}%`;
  elements.resultTime.textContent = formatMs(currentElapsedMs);
  elements.resultNote.textContent = buildResultNote({
    focusScore,
    accuracyScore: focusAccuracy,
    misses: state.misses,
    cursorDistance: state.cursorDistance,
    paceScore,
    navigationScore,
  });
  elements.resultsTitle.textContent = state.running ? "ROUND COMPLETE" : "SESSION SUMMARY";
  const chartHistory = buildChartHistory(state.roundHistory);
  renderResultsChart(
    chartHistory.length
      ? chartHistory
      : [
          {
            round: 1,
            elapsedMs: 0,
            misses: 0,
            accuracyScore: 100,
            cursorDistance: 0,
            paceScore: 100,
            navigationScore: 100,
            consistencyScore: 100,
            focusScore: 100,
          },
        ]
  );
  elements.resultsScreen.classList.remove("hidden");
}

function buildResultNote({ focusScore, accuracyScore, misses, cursorDistance, paceScore, navigationScore }) {
  if (focusScore >= 90 && accuracyScore >= 90) {
    return "Strong focus. Fast target lock and clean navigation.";
  }
  if (misses === 0 && accuracyScore === 100) {
    return "Perfect focus. Clean scan, no misses, no penalties.";
  }
  if (misses > 4) {
    return "Misses are high. Slow the scan and keep your cursor lanes tighter.";
  }
  if (cursorDistance > 2500) {
    return "Your cursor moved a lot. Reduce wandering and lock onto the target faster.";
  }
  if (paceScore >= 90 && navigationScore >= 80) {
    return "Good pace. Keep the scan steady and stay on the target.";
  }
  return "Good run. Aim for cleaner clicks and lower miss penalty next wave.";
}

function finishSession() {
  state.running = false;
  state.switching = false;
  state.cursorTracking = false;
  cancelAnimationFrame(state.rafId);
  renderHud();
  showResults();
  elements.startButton.textContent = "START GAME";
}

function returnToGame() {
  cancelAnimationFrame(state.rafId);
  state.misses = 0;
  state.penaltyMs = 0;
  state.totalClicks = 0;
  state.cursorDistance = 0;
  state.lastPointer = null;
  state.startedAt = 0;
  state.cursorTracking = false;
  state.running = false;
  state.switching = false;
  state.roundIndex = 0;
  state.targetsFound = 0;
  state.roundHistory = [];
  state.target = "--";
  renderIdleGrid();

  elements.resultsScreen.classList.add("hidden");
  renderHud();
  trackAnalyticsEvent("return_to_game");
}

function renderHud() {
  elements.targetNumber.textContent = state.target;
  const elapsedMs = state.running ? performance.now() - state.startedAt + state.penaltyMs : 0;
  elements.timerValue.textContent = formatMs(elapsedMs);
  elements.missesValue.textContent = String(state.misses);
  elements.startButton.textContent = state.running ? "RESTART" : "START GAME";
}

function tickTimer() {
  if (!state.running) {
    return;
  }

  const elapsedMs = performance.now() - state.startedAt + state.penaltyMs;
  elements.timerValue.textContent = formatMs(elapsedMs);
  state.rafId = requestAnimationFrame(tickTimer);
}

function buildConfusers(target) {
  const tens = Number(target[0]);
  const ones = Number(target[1]);
  const candidates = new Set([
    `${tens}${(ones + 1) % 10}`,
    `${tens}${(ones + 9) % 10}`,
    `${(tens + 1) % 10}${ones}`,
    `${(tens + 9) % 10}${ones}`,
    `${ones}${tens}`,
    String(clamp(Number(target) + 1, 10, 99)).padStart(2, "0"),
    String(clamp(Number(target) - 1, 10, 99)).padStart(2, "0"),
    String(clamp(Number(target) + 10, 10, 99)).padStart(2, "0"),
    String(clamp(Number(target) - 10, 10, 99)).padStart(2, "0"),
  ]);

  candidates.delete(target);
  return [...candidates];
}

function pickDistractor(rng, confusers, target, density) {
  if (rng() > 0.48 - density * 0.025) {
    return confusers[randomInt(rng, 0, confusers.length - 1)];
  }

  const value = String(randomInt(rng, 10, 99)).padStart(2, "0");
  return value === target ? String((Number(value) + 7) % 90 + 10).padStart(2, "0") : value;
}

function createRng(seedInput) {
  let h = 1779033703 ^ seedInput.length;
  for (let index = 0; index < seedInput.length; index += 1) {
    h = Math.imul(h ^ seedInput.charCodeAt(index), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function rng() {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    const value = (h ^= h >>> 16) >>> 0;
    return value / 4294967296;
  };
}

function randomInt(rng, min, max) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatMs(ms) {
  if (!Number.isFinite(ms)) {
    return "--";
  }

  return `${(ms / 1000).toFixed(3)}s`;
}

function handleResize() {
  if (isSmallViewport()) {
    return;
  }

  if (!state.running) {
    renderIdleGrid();
  }
}

function syncViewportMode() {
  if (isSmallViewport()) {
    resetToIdleState();
    return;
  }

  if (!state.running) {
    renderIdleGrid();
    renderHud();
  }
}

function resetToIdleState() {
  cancelAnimationFrame(state.rafId);
  state.rafId = 0;
  state.running = false;
  state.startedAt = 0;
  state.penaltyMs = 0;
  state.misses = 0;
  state.roundIndex = 0;
  state.targetsFound = 0;
  state.totalClicks = 0;
  state.cursorDistance = 0;
  state.lastPointer = null;
  state.switching = false;
  state.cursorTracking = false;
  state.roundHistory = [];
  state.target = "--";
  elements.resultsScreen.classList.add("hidden");
  renderIdleGrid();
  renderHud();
}

function isSmallViewport() {
  return mobileViewport.matches;
}

function calculateFocusConsistency(roundHistory) {
  if (roundHistory.length < 2) {
    return 100;
  }

  const avg = roundHistory.reduce((sum, round) => sum + round.elapsedMs, 0) / roundHistory.length;
  const variance =
    roundHistory.reduce((sum, round) => sum + (round.elapsedMs - avg) ** 2, 0) / roundHistory.length;
  const stdSeconds = Math.sqrt(variance) / 1000;
  return clamp(Math.round(100 - Math.min(35, stdSeconds * 10)), 1, 100);
}

function renderResultsChart(roundHistory) {
  const svg = elements.resultsChart;
  const width = 1000;
  const height = 320;
  const pad = 28;
  const count = Math.max(roundHistory.length, 1);
  const maxMisses = Math.max(...roundHistory.map((round) => round.misses), 1);
  const maxCursor = Math.max(...roundHistory.map((round) => round.cursorDistance), 1);

  const focusPoints = roundHistory.map((round, index) => {
    const x = projectChartX(index, roundHistory.length, width, pad);
    const y = projectChartY(round.focusScore, height, pad);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });

  const pacePoints = roundHistory.map((round, index) => {
    const x = projectChartX(index, roundHistory.length, width, pad);
    const y = projectChartY(round.paceScore, height, pad);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });

  const navigationPoints = roundHistory.map((round, index) => {
    const x = projectChartX(index, roundHistory.length, width, pad);
    const y = projectChartY(round.navigationScore, height, pad);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });

  const accuracyPoints = roundHistory.map((round, index) => {
    const x = projectChartX(index, roundHistory.length, width, pad);
    const y = projectChartY(round.accuracyScore, height, pad);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });

  const missDots = roundHistory
    .map((round, index) => {
      if (!round.misses) {
        return "";
      }
      const x = pad + (index / Math.max(count - 1, 1)) * (width - pad * 2);
      const y = height - pad - ((round.misses / maxMisses) * (height - pad * 2));
      return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="4" fill="#d95c66" />`;
    })
    .join("");

  const cursorDots = roundHistory
    .map((round, index) => {
      const x = pad + (index / Math.max(count - 1, 1)) * (width - pad * 2);
      const y = height - pad - ((round.cursorDistance / maxCursor) * (height - pad * 2));
      return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="3" fill="#7c7c7c" opacity="0.75" />`;
    })
    .join("");

  svg.innerHTML = `
    <line x1="28" y1="292" x2="972" y2="292" stroke="var(--line)" stroke-width="1" />
    <polyline points="${focusPoints.join(" ")}" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
    <polyline points="${pacePoints.join(" ")}" fill="none" stroke="#f1cf4a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
    <polyline points="${navigationPoints.join(" ")}" fill="none" stroke="#9a9a9a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
    <polyline points="${accuracyPoints.join(" ")}" fill="none" stroke="#6bbf6b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
    ${missDots}
    ${cursorDots}
  `;
}

function calculatePaceScore(elapsedMs) {
  const seconds = elapsedMs / 1000;
  if (seconds <= 20) {
    return clamp(Math.round(55 + (seconds / 20) * 25), 55, 80);
  }
  if (seconds <= 30) {
    return clamp(Math.round(80 + ((seconds - 20) / 10) * 12), 80, 92);
  }
  if (seconds <= 45) {
    return clamp(Math.round(92 + ((seconds - 30) / 15) * 8), 92, 100);
  }
  if (seconds <= 60) {
    return clamp(Math.round(100 - ((seconds - 45) / 15) * 12), 88, 100);
  }
  if (seconds <= 90) {
    return clamp(Math.round(88 - ((seconds - 60) / 30) * 23), 65, 88);
  }
  return clamp(Math.round(65 - ((seconds - 90) / 60) * 35), 20, 65);
}

function calculateAccuracyScore(misses) {
  return clamp(100 - misses * 12, 1, 100);
}

function calculateNavigationScore(cursorDistance, elapsedMs) {
  const seconds = Math.max(1, elapsedMs / 1000);
  const rate = cursorDistance / seconds;
  if (rate <= 350) {
    return 100;
  }
  if (rate <= 550) {
    return clamp(Math.round(100 - ((rate - 350) / 200) * 8), 92, 100);
  }
  if (rate <= 800) {
    return clamp(Math.round(92 - ((rate - 550) / 250) * 20), 72, 92);
  }
  if (rate <= 1200) {
    return clamp(Math.round(72 - ((rate - 800) / 400) * 28), 44, 72);
  }
  return clamp(Math.round(44 - ((rate - 1200) / 800) * 24), 20, 44);
}

function calculateFocusScore({ paceScore, accuracyScore, navigationScore, consistencyScore }) {
  const score = Math.round(paceScore * 0.4 + accuracyScore * 0.35 + navigationScore * 0.2 + consistencyScore * 0.05);
  return clamp(score, 1, 100);
}

function buildChartHistory(roundHistory) {
  if (roundHistory.length !== 1) {
    return roundHistory;
  }

  const only = roundHistory[0];
  return [
    {
      round: 0,
      elapsedMs: Math.max(0, only.elapsedMs - 1400),
      misses: Math.max(0, only.misses - 1),
      accuracyScore: clamp(only.accuracyScore - 12, 1, 100),
      cursorDistance: Math.max(0, only.cursorDistance * 0.7),
      paceScore: clamp(only.paceScore - 12, 55, 100),
      navigationScore: clamp(only.navigationScore - 10, 0, 100),
      consistencyScore: clamp(only.consistencyScore - 10, 1, 100),
      focusScore: clamp(only.focusScore - 10, 1, 100),
    },
    only,
  ];
}

function projectChartX(index, count, width, pad) {
  return pad + (index / Math.max(count - 1, 1)) * (width - pad * 2);
}

function projectChartY(value, height, pad) {
  return height - pad - ((value / 100) * (height - pad * 2));
}

function initializeAnalytics() {
  const measurementId = window.GA_MEASUREMENT_ID;
  if (!measurementId) {
    return;
  }

  window.dataLayer = window.dataLayer || [];
  window.gtag =
    window.gtag ||
    function gtag() {
      window.dataLayer.push(arguments);
    };

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);

  window.gtag("js", new Date());
  window.gtag("config", measurementId);
}

function trackAnalyticsEvent(name, params = {}) {
  if (typeof window.gtag !== "function") {
    return;
  }

  window.gtag("event", name, params);
}

function debounce(fn, wait) {
  let timeout = 0;
  return (...args) => {
    window.clearTimeout(timeout);
    timeout = window.setTimeout(() => fn(...args), wait);
  };
}

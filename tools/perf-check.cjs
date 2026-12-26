#!/usr/bin/env node
/**
 * Repeatable performance measurement script (SE128).
 * Measures per-frame draw calls, gradient allocations, shadowBlur writes,
 * glass.capture readbacks, idle RAF callbacks, touch/pointer coalescing,
 * DPR pixel count, and frame render duration across all key screens.
 *
 * Usage:
 *   node tools/perf-check.cjs [--json]
 */

const fs = require("node:fs");
const path = require("node:path");
const { performance } = require("node:perf_hooks");

const ROOT = path.resolve(__dirname, "..");

function createCountingCanvas(width, height, counters, isMain) {
  let _shadowBlur = 0;
  const ctx = {
    font: "12px sans-serif",
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    textAlign: "left",
    textBaseline: "alphabetic",
    globalCompositeOperation: "source-over",
    shadowColor: "rgba(0,0,0,0)",
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    get shadowBlur() {
      return _shadowBlur;
    },
    set shadowBlur(v) {
      _shadowBlur = v;
      if (v > 0) counters.shadowBlur++;
    },
    save() { counters.save++; },
    restore() {},
    setTransform() {},
    transform() {},
    translate() {},
    scale() {},
    rotate() {},
    setLineDash() {},
    beginPath() { counters.paths++; },
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    arc() {},
    ellipse() {},
    rect() {},
    clip() { counters.clip++; },
    fill() { counters.drawCalls++; counters.fill++; },
    stroke() { counters.drawCalls++; counters.stroke++; },
    fillRect() { counters.drawCalls++; counters.fillRect++; },
    strokeRect() { counters.drawCalls++; counters.stroke++; },
    clearRect() {},
    drawImage(src) {
      counters.drawCalls++;
      counters.drawImage++;
      if (!isMain && src && src.__isMainCanvas) {
        counters.glassCaptures++;
      }
    },
    fillText() { counters.drawCalls++; counters.fillText++; },
    strokeText() { counters.drawCalls++; counters.stroke++; },
    measureText(t) { return { width: String(t || "").length * 8 }; },
    createLinearGradient() {
      counters.gradients++;
      return { addColorStop() {} };
    },
    createRadialGradient() {
      counters.gradients++;
      return { addColorStop() {} };
    },
  };
  return {
    width,
    height,
    __isMainCanvas: Boolean(isMain),
    getContext() { return ctx; },
  };
}

function makeCounters() {
  return {
    drawCalls: 0,
    fill: 0,
    stroke: 0,
    fillRect: 0,
    drawImage: 0,
    fillText: 0,
    paths: 0,
    clip: 0,
    save: 0,
    gradients: 0,
    shadowBlur: 0,
    glassCaptures: 0,
    offscreenAllocs: 0,
  };
}

function freshLoad() {
  for (const key of Object.keys(require.cache)) {
    if (key.includes(path.join("game", "js"))) {
      delete require.cache[key];
    }
  }
  const env = require("../game/js/env.js");
  const draw = require("../game/js/draw.js");
  const animation = require("../game/js/animation.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  const render = require("../game/js/render.js");
  const todayCard = require("../game/js/today-card.js");
  const packview = require("../game/js/packview.js");
  const starfield = require("../game/js/starfield.js");
  const glass = require("../game/js/glass.js");
  const roles = require("../shared/roles.json").roles;
  return { env, draw, animation, store, app, render, todayCard, packview, starfield, glass, roles };
}

function measureScenario(name, setupFn, opts = {}) {
  const { env, app, store, todayCard, packview, render, animation, roles } = freshLoad();
  const counters = makeCounters();
  const vpW = 375;
  const vpH = 812;
  const dpr = opts.dpr || 2;
  const mainCanvas = createCountingCanvas(vpW * dpr, vpH * dpr, counters, true);

  let rafQueue = [];
  let rafIdSeq = 1;
  globalThis.requestAnimationFrame = (cb) => {
    const id = rafIdSeq++;
    rafQueue.push({ id, cb });
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    rafQueue = rafQueue.filter((x) => x.id !== id);
  };

  const storage = {};
  const mockWx = {
    getStorageSync: (k) => storage[k] || "",
    setStorageSync: (k, v) => { storage[k] = String(v); },
    removeStorageSync: (k) => { delete storage[k]; },
    login: (o) => o.success({ code: "perf" }),
    request: () => {},
    getWindowInfo: () => ({
      windowWidth: vpW,
      windowHeight: vpH,
      screenWidth: vpW,
      screenHeight: vpH,
      pixelRatio: dpr,
      safeArea: { top: 44, bottom: vpH - 34, right: vpW },
    }),
    getSystemInfoSync: () => mockWx.getWindowInfo(),
    createCanvas: () => mainCanvas,
    createOffscreenCanvas: (o) => {
      counters.offscreenAllocs++;
      return createCountingCanvas((o && o.width) || 32, (o && o.height) || 32, counters, false);
    },
    showToast: () => {},
    vibrateShort: () => {},
    onTouchStart: () => {},
    onTouchMove: () => {},
    onTouchEnd: () => {},
  };

  env.setWx(mockWx);
  env.refreshMetrics();
  app.setCanvas(mainCanvas);

  // Set up state for this scenario
  setupFn({ store, todayCard, packview, render, roles, vp: env.viewport() });

  // Warmup render (past 220ms entry animation)
  let simTime = opts.startTime || 5000;
  rafQueue = [];
  app.render(simTime);
  // Advance past ENTRY_MS (220ms) so we measure steady-state / active state cleanly
  simTime += 300;
  app.render(simTime);

  // Measure idle RAF callbacks over 60 frames (1 second)
  rafQueue = [];
  let idleRafFrames = 0;
  // Trigger one requestFrame to see if loop keeps spinning
  let busyOnStart = app.render(simTime);
  if (busyOnStart) {
    // Simulate frameLoop behavior: if render returns true, next RAF fires
    let t = simTime;
    for (let i = 0; i < 60; i++) {
      t += 16.67;
      idleRafFrames++;
      const keepGoing = app.render(t);
      if (!keepGoing) break;
    }
  }

  // Measure steady-state per-frame metrics over N frames
  const sampleFrames = opts.sampleFrames || 30;
  Object.keys(counters).forEach((k) => { counters[k] = 0; });
  const t0 = performance.now();
  let tSample = simTime + 1000;
  for (let i = 0; i < sampleFrames; i++) {
    tSample += 16.67;
    app.render(tSample);
  }
  const elapsedMs = performance.now() - t0;

  return {
    scenario: name,
    idleRafIn60: idleRafFrames,
    drawCallsPerFrame: +(counters.drawCalls / sampleFrames).toFixed(1),
    pathsPerFrame: +(counters.paths / sampleFrames).toFixed(1),
    clipPerFrame: +(counters.clip / sampleFrames).toFixed(1),
    fillTextPerFrame: +(counters.fillText / sampleFrames).toFixed(1),
    gradientsPerFrame: +(counters.gradients / sampleFrames).toFixed(2),
    shadowBlurPerFrame: +(counters.shadowBlur / sampleFrames).toFixed(2),
    glassCapturesPerFrame: +(counters.glassCaptures / sampleFrames).toFixed(2),
    offscreenAllocsPerFrame: +(counters.offscreenAllocs / sampleFrames).toFixed(2),
    avgFrameMs: +(elapsedMs / sampleFrames).toFixed(3),
    canvasPixels: mainCanvas.width * mainCanvas.height,
  };
}

function measurePointerCoalescing() {
  // Test web/wx-bridge.js raw pointermove burst coalescing & getBoundingClientRect calls
  const bridgeSrc = fs.readFileSync(path.join(ROOT, "web", "wx-bridge.js"), "utf8");
  const moduleCode = bridgeSrc.replace(/export function installWechatBridge/, "function installWechatBridge") + "\nreturn { installWechatBridge };";
  let rectCalls = 0;
  let moveEmits = 0;
  let hoverEmits = 0;
  const listeners = {};
  const docListeners = {};
  const fakeCanvas = {
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    getBoundingClientRect() { rectCalls++; return { left: 0, top: 0, width: 375, height: 812 }; },
    setPointerCapture() {},
    releasePointerCapture() {},
  };
  const fakeSurface = { clientWidth: 375, clientHeight: 812 };
  const pendingRafs = [];
  const savedDoc = globalThis.document;
  const savedLoc = globalThis.location;
  const savedWin = globalThis.window;
  const savedNav = globalThis.navigator;
  const savedDpr = globalThis.devicePixelRatio;
  const savedRaf = globalThis.requestAnimationFrame;
  const savedCancelRaf = globalThis.cancelAnimationFrame;

  globalThis.document = {
    hidden: false,
    addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); },
    createElement() { return { getContext() { return null; } }; },
  };
  globalThis.location = { href: "http://127.0.0.1:4173/" };
  globalThis.window = { addEventListener() {} };
  globalThis.navigator = { platform: "Linux" };
  globalThis.devicePixelRatio = 3;
  globalThis.requestAnimationFrame = (cb) => { pendingRafs.push(cb); return pendingRafs.length; };
  globalThis.cancelAnimationFrame = () => {};

  try {
    const factory = new Function(moduleCode);
    const { installWechatBridge } = factory();
    installWechatBridge({
      canvas: fakeCanvas,
      surface: fakeSurface,
      api: { request: () => ({ statusCode: 200, data: {} }) },
      modal: () => {},
    });
    globalThis.wx.onTouchMove(() => { moveEmits++; });
    globalThis.wx.onMouseMove(() => { hoverEmits++; });

    // Burst 60 hover pointermove events within a single frame
    for (let i = 0; i < 60; i++) {
      for (const fn of (listeners.pointermove || [])) {
        fn({ pointerType: "mouse", pointerId: 1, clientX: 100 + i, clientY: 200, preventDefault() {} });
      }
    }
    // Flush one animation frame
    const hoverRafs = pendingRafs.splice(0);
    hoverRafs.forEach((cb) => cb(16));

    // Burst 60 drag pointermove events within a single frame
    for (const fn of (listeners.pointerdown || [])) {
      fn({ pointerType: "touch", pointerId: 2, button: 0, clientX: 100, clientY: 200, preventDefault() {} });
    }
    for (let i = 0; i < 60; i++) {
      for (const fn of (listeners.pointermove || [])) {
        fn({ pointerType: "touch", pointerId: 2, clientX: 100 + i, clientY: 200 + i, preventDefault() {} });
      }
    }
    const moveRafs = pendingRafs.splice(0);
    moveRafs.forEach((cb) => cb(32));

    return {
      burstInputEvents: 60,
      hoverEmitsPerBurst: hoverEmits,
      dragMoveEmitsPerBurst: moveEmits,
      getBoundingClientRectCalls: rectCalls,
    };
  } finally {
    globalThis.document = savedDoc;
    globalThis.location = savedLoc;
    globalThis.window = savedWin;
    globalThis.navigator = savedNav;
    globalThis.devicePixelRatio = savedDpr;
    globalThis.requestAnimationFrame = savedRaf;
    globalThis.cancelAnimationFrame = savedCancelRaf;
  }
}

function measureDpr3() {
  const res = measureScenario("dpr3-check", ({ store, roles }) => {
    const offer9 = Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);
    Object.assign(store.state, {
      tab: "today",
      status: "ready",
      date: "2026-12-25",
      offer: offer9,
      inPackFlow: true,
      draw: null,
      drawsToday: [],
      quota: { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 0, remaining: 2 },
      anim: { kind: "pack", at: 1000, series: "joy" },
    });
  }, { dpr: 3, sampleFrames: 5 });
  return { dpr3CanvasPixels: res.canvasPixels };
}

function runAll() {
  const results = [];

  // 1. Pack idle
  results.push(measureScenario("pack-idle", ({ store, roles }) => {
    const offer9 = Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);
    Object.assign(store.state, {
      tab: "today",
      status: "ready",
      date: "2026-12-25",
      offer: offer9,
      inPackFlow: true,
      draw: null,
      drawsToday: [],
      quota: { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 0, remaining: 2 },
      anim: { kind: "pack", at: 1000, series: "joy" },
    });
  }));

  // 2. Ring idle (stationary, not sliding, not flipping)
  for (const kind of ["packPick", "quantity"]) {
    results.push(measureScenario(kind + "-idle", ({ store, roles }) => {
      Object.assign(store.state, {
        tab: "today", status: "ready", date: "2026-12-26", offer: roles,
        inPackFlow: true, draw: null, drawsToday: [], drawCount: 3, selectedPacks: [0, 2, 5],
        quota: { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 0, remaining: 3 },
        anim: { kind, at: 1000, series: "joy" },
      });
    }));
  }
  results.push(measureScenario("ring-idle", ({ store, roles }) => {
    const offer9 = Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);
    Object.assign(store.state, {
      tab: "today",
      status: "ready",
      date: "2026-12-25",
      offer: offer9,
      inPackFlow: true,
      draw: null,
      drawsToday: [],
      picked: [],
      pickedAt: {},
      flippedSlots: {},
      ringSpin: 0,
      ringMotion: { sliding: false, velocity: 0 },
      quota: { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 0, remaining: 2 },
      anim: { kind: "ring", at: 1000, series: "joy" },
    });
  }));

  // 3. Today idle (Lv1 plain card)
  results.push(measureScenario("today-idle-lv1", ({ store, roles }) => {
    const d1 = { date: "2026-12-25", seed: "s1", role: roles[0], tasks: [], checkins: [], seq: 1 };
    Object.assign(store.state, {
      tab: "today",
      status: "ready",
      date: "2026-12-25",
      offer: [],
      inPackFlow: false,
      draw: d1,
      drawsToday: [d1],
      activeDrawIndex: 0,
      quota: { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 1, remaining: 1 },
      fusion: { version: 1, roles: { athena: { plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1 } } },
      anim: { kind: "" },
    });
  }));

  // 4. Today idle (Lv3 Athena effect tier)
  results.push(measureScenario("today-idle-lv3-athena", ({ store, roles }) => {
    const d1 = { date: "2026-12-25", seed: "s1", role: roles[0], tasks: [], checkins: [], seq: 1 };
    Object.assign(store.state, {
      tab: "today",
      status: "ready",
      date: "2026-12-25",
      offer: [],
      inPackFlow: false,
      draw: d1,
      drawsToday: [d1],
      activeDrawIndex: 0,
      quota: { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 1, remaining: 1 },
      fusion: { version: 1, roles: { athena: { plain: 0, holo: 0, effect: 1, seenTimes: 4, displayTier: 3 } } },
      anim: { kind: "" },
    });
  }));

  // 5. Collection idle
  results.push(measureScenario("collection-idle", ({ store, roles }) => {
    const cards = roles.map((r) => ({ ...r, owned: true, days: 1, times: 2, tier: 1, level: 1 }));
    Object.assign(store.state, {
      tab: "collection",
      status: "ready",
      date: "2026-12-25",
      collection: { cards, loading: false, error: "" },
      fusion: { version: 1, roles: { athena: { plain: 2, holo: 0, effect: 0, seenTimes: 2, displayTier: 1 } } },
      quota: { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 1, remaining: 1 },
      selected: null,
      scroll: 0,
      anim: { kind: "" },
    });
  }));

  // 6. Detail sheet idle (Lv3 Athena)
  results.push(measureScenario("sheet-idle-lv3-athena", ({ store, roles }) => {
    const cards = roles.map((r) => ({ ...r, owned: true, days: 1, times: 4, tier: 3, level: 3 }));
    Object.assign(store.state, {
      tab: "collection",
      status: "ready",
      date: "2026-12-25",
      collection: { cards, loading: false, error: "" },
      fusion: { version: 1, roles: { athena: { plain: 0, holo: 0, effect: 1, seenTimes: 4, displayTier: 3 } } },
      quota: { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 1, remaining: 1 },
      selected: cards[0],
      scroll: 0,
      sheetScroll: 0,
      anim: { kind: "" },
    });
  }));

  // 7. Reveal active frame (peak animation)
  results.push(measureScenario("reveal-active", ({ store, roles }) => {
    const d1 = { date: "2026-12-25", seed: "s1", role: roles[0], tasks: [], checkins: [], seq: 1 };
    Object.assign(store.state, {
      tab: "today",
      status: "ready",
      date: "2026-12-25",
      offer: [],
      inPackFlow: true,
      draw: d1,
      drawsToday: [d1],
      quota: { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 1, remaining: 1 },
      anim: { kind: "reveal", at: 6300, series: "joy", moreLeft: true },
    });
  }, { startTime: 6500, sampleFrames: 20 }));

  const pointer = measurePointerCoalescing();
  const dpr3 = measureDpr3();

  return { scenarios: results, pointer, dpr3 };
}

const report = runAll();
if (process.argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log("=== Perf Check Report ===");
  console.log("Scenario               | IdleRAF/60 | DrawCalls | Paths | Clips | FillText | Grads | ShadowBlur | GlassCap | AvgMs");
  console.log("-----------------------+------------+-----------+-------+-------+----------+-------+------------+----------+------");
  for (const s of report.scenarios) {
    console.log(
      `${s.scenario.padEnd(22)} | ${String(s.idleRafIn60).padStart(10)} | ${String(s.drawCallsPerFrame).padStart(9)} | ${String(s.pathsPerFrame).padStart(5)} | ${String(s.clipPerFrame).padStart(5)} | ${String(s.fillTextPerFrame).padStart(8)} | ${String(s.gradientsPerFrame).padStart(5)} | ${String(s.shadowBlurPerFrame).padStart(10)} | ${String(s.glassCapturesPerFrame).padStart(8)} | ${String(s.avgFrameMs).padStart(5)}`
    );
  }
  console.log("\nPointer burst (60 raw events in 1 frame):", report.pointer);
  console.log("DPR=3 canvas pixel count:", report.dpr3);
}

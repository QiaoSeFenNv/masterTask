const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const animation = require("../game/js/animation.js");
const pack = require("../game/js/pack.js");
const BASE = 1700000000000;

function harness(render, cancelWorks = true) {
  let wall = BASE;
  let nextId = 0;
  const queue = new Map();
  const frames = [];
  const loop = animation.createLoop({
    now: () => wall,
    request: (fn) => { const id = nextId++; queue.set(id, fn); return id; },
    cancel: (id) => { if (cancelWorks) queue.delete(id); },
    render: (time) => { frames.push(time); return render(time); },
  });
  return {
    loop, queue, frames,
    frame(stamp, time = wall) {
      wall = time;
      const callbacks = [...queue.values()];
      queue.clear();
      callbacks.forEach((fn) => fn(stamp));
    },
  };
}

function loadModule(file, dependencies = {}, globals = {}) {
  const context = {
    module: { exports: {} }, Date, console,
    require: (name) => {
      assert.ok(name in dependencies, "unexpected dependency: " + name);
      return dependencies[name];
    },
    ...globals,
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), context, { filename: file });
  return context.module.exports;
}

test("tween respects delay, exact endpoints, zero duration and registered easing", () => {
  assert.equal(animation.tween(10, 20, 100, 200, "outBack", 99), 10);
  assert.equal(animation.tween(10, 20, 100, 200, "outBack", 300), 20);
  assert.equal(animation.tween(10, 20, 100, 0, "linear", 99), 10);
  assert.equal(animation.tween(10, 20, 100, 0, "linear", 100), 20);
  animation.register("quad", (t) => t * t);
  assert.equal(animation.tween(0, 8, 100, 200, "quad", 200), 2);
  assert.throws(() => animation.tween(0, 1, 0, 1, "toString", 0), /unknown easing/);
  assert.throws(() => animation.register("bad", null), /invalid easing/);
});

test("nested frame clocks restore after rendering errors", () => {
  animation.withTime(100, () => {
    assert.equal(animation.now(), 100);
    animation.withTime(200, () => assert.equal(animation.now(), 200));
    assert.equal(animation.now(), 100);
  });
  assert.throws(() => animation.withTime(123, () => { throw new Error("paint failed"); }), /paint failed/);
  assert.ok(animation.now() > BASE);
});

test("invalidations coalesce into one callback and idle rendering stops", () => {
  const h = harness(() => false);
  for (let i = 0; i < 20; i++) h.loop.request();
  assert.equal(h.queue.size, 1);
  h.frame(0);
  assert.equal(h.frames.length, 1);
  assert.equal(h.queue.size, 0);
});

test("relative and epoch RAF timestamps share the event clock", () => {
  for (const start of [0, BASE]) {
    const h = harness(() => h.frames.length < 3);
    h.loop.request();
    h.frame(start, BASE);
    h.frame(start + 16, BASE + 70);
    h.frame(start + 32, BASE + 150);
    assert.deepEqual(h.frames, [BASE, BASE + 16, BASE + 32]);
  }
});

test("30, 60 and 120 FPS produce the same position and duration", () => {
  for (const fps of [30, 60, 120]) {
    const positions = new Map();
    const h = harness((time) => {
      positions.set(Math.round(time - BASE), animation.tween(0, 100, BASE, 1000, "outCubic", time));
      return time < BASE + 1000;
    });
    h.loop.request();
    for (let i = 0; i <= fps; i++) {
      const elapsed = i * 1000 / fps;
      h.frame(500 + elapsed, BASE + elapsed);
    }
    assert.equal(positions.get(0), 0);
    assert.equal(positions.get(500), 87.5);
    assert.equal(positions.get(1000), 100);
    assert.equal(h.queue.size, 0);
  }
});

test("hiding cancels frame ID zero and resume catches up after a long gap", () => {
  const h = harness((time) => time < BASE + 1000);
  h.loop.request();
  assert.ok(h.queue.has(0));
  h.loop.pause();
  assert.equal(h.queue.size, 0);
  h.loop.request();
  assert.equal(h.queue.size, 0);
  h.loop.resume();
  h.frame(10, BASE + 5000);
  assert.deepEqual(h.frames, [BASE + 5000]);
  assert.equal(h.queue.size, 0);
});

test("uncancellable stale callbacks cannot create a second frame loop", () => {
  const h = harness(() => h.frames.length < 2, false);
  h.loop.request();
  h.frame(0);
  h.loop.pause();
  h.loop.resume();
  assert.equal(h.queue.size, 2);
  h.frame(5, BASE + 4000);
  assert.equal(h.frames.length, 2);
  assert.equal(h.queue.size, 0);
});

test("reset and missing RAF timestamps do not move animation time backwards", () => {
  const h = harness(() => h.frames.length < 4);
  h.loop.request();
  h.frame(100);
  h.frame(10, BASE + 50);
  h.frame(undefined, BASE + 20);
  h.frame(NaN, BASE + 100);
  assert.deepEqual(h.frames, [BASE, BASE + 50, BASE + 50, BASE + 100]);
});

test("runtime adapter prefers global RAF and can cancel frame ID zero", () => {
  let callback;
  let cancelled;
  const env = loadModule("game/js/env.js", {}, {
    requestAnimationFrame: (fn) => { callback = fn; return 0; },
    cancelAnimationFrame: function (id) { assert.notEqual(this, ticket); cancelled = id; },
  });
  const paint = () => {};
  const ticket = env.requestFrame(paint, { requestAnimationFrame: () => assert.fail("global RAF should win") });
  assert.equal(callback, paint);
  env.cancelFrame(ticket);
  assert.equal(cancelled, 0);
});

test("runtime adapter preserves canvas binding and falls back to a 16 ms timer", () => {
  const env = loadModule("game/js/env.js");
  let cancelled = false;
  const canvas = {
    requestAnimationFrame() { assert.equal(this, canvas); return 5; },
    cancelAnimationFrame(id) { assert.equal(this, canvas); cancelled = id === 5; },
  };
  env.cancelFrame(env.requestFrame(() => {}, canvas));
  assert.equal(cancelled, true);
  let timer;
  let delay;
  const fallback = loadModule("game/js/env.js", {}, {
    setTimeout: (fn, ms) => { timer = fn; delay = ms; return 0; },
    clearTimeout: (id) => assert.equal(id, 0),
  });
  let stamp;
  const ticket = fallback.requestFrame((time) => { stamp = time; });
  timer();
  assert.equal(delay, 16);
  assert.ok(stamp > BASE);
  fallback.cancelFrame(ticket);
});

function storeWith(api, feedback = []) {
  const store = loadModule("game/js/store.js", {
    "./api.js": api,
    "./layout.js": { normalizeDraw: (d) => d },
    "./pack.js": pack,
    "./animation.js": animation,
    "./sfx.js": { play: (name) => feedback.push(name) },
  });
  Object.assign(store.state, {
    status: "ready", draw: null, offer: [{ id: "a" }, { id: "b" }, { id: "c" }],
    picked: [], pickedAt: {}, slot: "", shifting: false,
    anim: { kind: "ring", at: BASE, series: "dusk" },
  });
  return store;
}

test("confirmation failure preserves the flipped card and allows retry", async () => {
  let calls = 0;
  let resolveDraw;
  const feedback = [];
  const store = storeWith({
    post: (url, body) => {
      calls++;
      assert.equal(body.roleId, "b");
      if (calls === 1) return Promise.reject(new Error("offline"));
      return new Promise((resolve) => { resolveDraw = resolve; });
    },
    get: () => Promise.resolve({}),
  }, feedback);
  animation.withTime(BASE, () => store.flipCard("b"));
  assert.equal(store.state.anim.kind, "top");
  assert.deepEqual(store.state.picked, ["b"]);
  assert.equal(store.state.slot, "b");
  assert.equal(store.state.pickedAt.b, BASE);
  await assert.rejects(store.confirmPick(), /offline/);
  assert.equal(store.state.shifting, false);
  assert.equal(store.stage(), "ring");
  assert.equal(store.state.anim.series, "dusk");
  assert.deepEqual(store.state.picked, ["b"]);
  assert.equal(store.state.slot, "b");
  assert.equal(store.state.pickedAt.b, BASE);
  assert.equal(store.state.offer.length, 3);
  assert.equal(store.state.draw, null);
  assert.deepEqual(feedback, ["flip"], "A failed confirmation has no settle cue");
  // Tapping a different card while one is flipped does nothing.
  store.flipCard("a");
  assert.deepEqual(store.state.picked, ["b"]);
  assert.equal(store.state.anim.kind, "ring");
  assert.deepEqual(feedback, ["flip"]);
  assert.equal(calls, 1);
  // Tapping the flipped card again re-arms the fly-up without a second flip sound.
  animation.withTime(BASE + 1000, () => store.flipCard("b"));
  assert.equal(store.state.anim.kind, "top");
  assert.equal(store.state.anim.at, BASE + 1000 + pack.FLIP_MS);
  assert.deepEqual(store.state.picked, ["b"]);
  assert.equal(store.state.slot, "b");
  assert.equal(store.state.pickedAt.b, BASE);
  assert.deepEqual(feedback, ["flip"]);
  const pending = store.confirmPick();
  assert.equal(calls, 2);
  const draw = { date: "2026-11-24", role: { id: "b", name: "角色" }, tasks: [], noteDraft: "" };
  resolveDraw(draw);
  await pending;
  assert.deepEqual(feedback, ["flip", "settle"]);
  assert.equal(store.stage(), "reveal");
  assert.equal(store.state.anim.slotIndex, 0);
  assert.equal(store.state.offer.length, 0);
  store.finishReveal();
  assert.equal(store.stage(), "");
  assert.equal(store.state.draw, draw);
});

test("confirmation happens once and reveal completion preserves the saved draw", async () => {
  let resolveDraw;
  let calls = 0;
  const feedback = [];
  const store = storeWith({
    post: (url, body) => {
      calls++;
      assert.equal(body.roleId, "b");
      return new Promise((resolve) => { resolveDraw = resolve; });
    },
    get: () => Promise.resolve({}),
  }, feedback);
  store.state.anim = { kind: "tear", series: "dusk", doneAt: BASE };
  store.state.picked = [];
  store.enterRing();
  assert.equal(store.state.anim.series, "dusk");
  store.flipCard("b");
  assert.equal(store.state.anim.kind, "top");
  assert.equal(store.state.anim.series, "dusk");
  assert.deepEqual(store.state.picked, ["b"]);
  assert.equal(store.state.slot, "b");
  const pending = store.confirmPick();
  store.flipCard("a");
  await store.confirmPick();
  assert.equal(calls, 1);
  assert.deepEqual(feedback, ["flip"], "The network response has not settled yet");
  assert.equal(store.state.slot, "b");
  const draw = { date: "2026-11-24", role: { id: "b", name: "角色" }, tasks: [], noteDraft: "" };
  resolveDraw(draw);
  await pending;
  assert.deepEqual(feedback, ["flip", "settle"]);
  await store.confirmPick();
  assert.equal(feedback.filter((name) => name === "settle").length, 1);
  assert.equal(store.stage(), "reveal");
  assert.equal(store.state.anim.series, "dusk");
  assert.equal(store.state.anim.slotIndex, 0);
  assert.equal(store.state.offer.length, 0);
  store.finishReveal();
  assert.equal(store.stage(), "");
  assert.equal(store.state.draw, draw);
});

test("flipping a second card is a no-op", () => {
  let calls = 0;
  const feedback = [];
  const store = storeWith({
    post: () => {
      calls++;
      return Promise.reject(new Error("should not post"));
    },
    get: () => Promise.resolve({}),
  }, feedback);
  store.flipCard("b");
  assert.deepEqual(store.state.picked, ["b"]);
  assert.equal(store.state.slot, "b");
  assert.equal(store.state.anim.kind, "top");
  const pickedAt = store.state.pickedAt.b;
  store.flipCard("a");
  assert.deepEqual(store.state.picked, ["b"]);
  assert.equal(store.state.slot, "b");
  assert.equal(store.state.pickedAt.b, pickedAt);
  assert.equal(store.state.anim.kind, "top");
  assert.deepEqual(feedback, ["flip"]);
  assert.equal(calls, 0);
});

test("flipped card flies up and reveals from the centre, never the left edge", () => {
  const layout = require("../game/js/layout.js");
  const translates = [];
  const saved = [];
  const ctx = {
    globalAlpha: 1,
    save() { saved.push(this.globalAlpha); },
    restore() { this.globalAlpha = saved.pop(); },
    translate(x, y) { translates.push({ x, y }); },
    rotate() {},
    scale() {},
    beginPath() {},
    rect() {},
    clip() {},
    fillRect() {},
  };
  const noop = () => {};
  const packview = loadModule("game/js/packview.js", {
    "./draw.js": { getCtx: () => ctx, text: noop },
    "./theme.js": {},
    "./layout.js": layout,
    "./pack.js": pack,
    "./assets.js": {},
    "./animation.js": animation,
    "./effects.js": { halo: noop, sweep: noop, burst: noop },
    "./pag-reveal.js": { paint: () => false },
    "./pag-tear.js": {},
    "./pag-tear-template.js": {},
    "./tear-stage-layout.js": require("../game/js/tear-stage-layout.js"),
    "./packet-surface.js": {},
    "./pack-motion.js": { reduced: () => false, leave: noop, reset: noop },
    "./tear-flight.js": { plan: () => [] },
    "./cardface.js": { paint: noop },
  });
  // Real layout vp shape: { width, height, safeTop, safeBottom }.
  const vp = { width: 375, height: 812, safeTop: 0, safeBottom: 0 };
  const offer = Array.from({ length: 9 }, (_, i) => ({
    id: "role-" + i, name: "Role " + i, accent: "#ffffff",
  }));
  const role = offer[4];
  const topAt = BASE + pack.FLIP_MS;
  const state = {
    offer,
    picked: [role.id],
    pickedAt: { [role.id]: BASE },
    ringSpin: 0,
    anim: { kind: "top", at: topAt, series: "dusk" },
  };

  const result = animation.withTime(topAt + pack.TOP_MS, () => packview.render(vp, state));
  assert.equal(result.done, true);
  assert.equal(translates.length, 1);
  const topEndX = translates[0].x;
  // pickCardRect(1) centre is 187.5 up to float error (187.49999999999997).
  assert.ok(Math.abs(topEndX - 187.5) < 0.01, "the fly-up ends in the centred slot, got " + topEndX);
  assert.ok(Math.abs(topEndX - 72) > 1, "the fly-up must not end near the left edge");

  translates.length = 0;
  const revealAt = topAt + pack.TOP_MS;
  state.offer = [];
  state.draw = { role };
  state.anim = { kind: "reveal", at: revealAt, series: "dusk", slotIndex: 0 };
  animation.withTime(revealAt, () => packview.render(vp, state));
  assert.equal(translates.length, 1);
  const revealStartX = translates[0].x;
  assert.ok(Math.abs(revealStartX - 187.5) < 0.01, "the reveal starts in the centred slot, got " + revealStartX);
  assert.ok(Math.abs(revealStartX - 72) > 1, "the reveal must not start near the left edge");
});

test("particles stay bounded and light effects restore canvas opacity", () => {
  const draw = require("../game/js/draw.js");
  const effects = require("../game/js/effects.js");
  let particles = 0;
  const saved = [];
  const ctx = {
    globalAlpha: 0.7,
    save() { saved.push(this.globalAlpha); },
    restore() { this.globalAlpha = saved.pop(); },
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
    quadraticCurveTo() {}, clip() {}, fillRect() {}, fill() {},
    arc(...values) { assert.ok(values.every(Number.isFinite)); particles++; },
    stroke() { particles++; },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
  };
  draw.init({ getContext: () => ctx });
  const rect = { x: 100, y: 100, w: 140, h: 210 };
  effects.burst(rect, 0.4, "#ffffff", 1, 1000);
  assert.equal(particles, effects.MAX_PARTICLES);
  effects.halo(rect, "#ffffff", 1);
  effects.sweep(rect, 0.5);
  assert.equal(ctx.globalAlpha, 0.7);
  effects.burst(rect, 1, "#ffffff", 1);
  assert.equal(particles, effects.MAX_PARTICLES);
});

test("env.js prefers wx.getWindowInfo and falls back to wx.getSystemInfoSync", () => {
  const envMod = loadModule("game/js/env.js", {}, { process });
  // Default Node mock exposes both getWindowInfo and getSystemInfoSync.
  const mockWx = envMod.getWx();
  assert.equal(typeof mockWx.getWindowInfo, "function");
  assert.equal(typeof mockWx.getSystemInfoSync, "function");

  let winCalls = 0, sysCalls = 0;
  envMod.setWx({
    getWindowInfo: () => { winCalls++; return { windowWidth: 400, windowHeight: 800, pixelRatio: 3, safeArea: { top: 48, bottom: 766 } }; },
    getSystemInfoSync: () => { sysCalls++; return { windowWidth: 320, windowHeight: 568, pixelRatio: 2, safeArea: { top: 20, bottom: 568 } }; },
  });
  let m = envMod.refreshMetrics();
  assert.equal(winCalls, 1);
  assert.equal(sysCalls, 0);
  assert.deepEqual({ ...m }, { width: 400, height: 800, pixelRatio: 3, safeTop: 48, safeBottom: 34 });

  // Missing getWindowInfo falls back to getSystemInfoSync.
  envMod.setWx({
    getSystemInfoSync: () => { sysCalls++; return { windowWidth: 320, windowHeight: 568, pixelRatio: 2, safeArea: { top: 20, bottom: 568 } }; },
  });
  m = envMod.refreshMetrics();
  assert.equal(sysCalls, 1);
  assert.deepEqual({ ...m }, { width: 320, height: 568, pixelRatio: 2, safeTop: 20, safeBottom: 0 });

  // Throwing getWindowInfo falls back to getSystemInfoSync.
  envMod.setWx({
    getWindowInfo: () => { throw new Error("not supported"); },
    getSystemInfoSync: () => { sysCalls++; return { windowWidth: 360, windowHeight: 640, pixelRatio: 2, safeArea: { top: 24, bottom: 640 } }; },
  });
  m = envMod.refreshMetrics();
  assert.equal(sysCalls, 2);
  assert.deepEqual({ ...m }, { width: 360, height: 640, pixelRatio: 2, safeTop: 24, safeBottom: 0 });
});

test("layout.sheetRect clamps ultra-short viewports without altering normal screens", () => {
  const layout = require("../game/js/layout.js");
  // Normal screens keep exact legacy geometry.
  assert.deepEqual(layout.sheetRect({ width: 375, height: 812, safeTop: 44, safeBottom: 34 }), { x: 0, y: 238, w: 375, h: 520 });
  assert.deepEqual(layout.sheetRect({ width: 375, height: 667, safeTop: 20, safeBottom: 0 }), { x: 0, y: 127, w: 375, h: 520 });
  assert.deepEqual(layout.sheetRect({ width: 375, height: 540, safeTop: 0, safeBottom: 0 }), { x: 0, y: 0, w: 375, h: 520 });

  // Short / ultra-short viewports clamp y >= safeTop >= 0 and keep close control inside viewport.
  for (const vp of [
    { width: 375, height: 539, safeTop: 0, safeBottom: 0 },
    { width: 375, height: 480, safeTop: 0, safeBottom: 0 },
    { width: 375, height: 460, safeTop: 20, safeBottom: 0 },
    { width: 375, height: 500, safeTop: 44, safeBottom: 34 },
    { width: 375, height: 543.75, safeTop: 18.75, safeBottom: 14.0625 },
  ]) {
    const r = layout.sheetRect(vp);
    assert.ok(r.y >= 0, "y must not be negative for h=" + vp.height);
    assert.ok(r.y >= vp.safeTop, "y must respect safeTop for h=" + vp.height);
    assert.ok(r.h > 0, "height stays positive for h=" + vp.height);
    assert.ok(r.y + r.h <= vp.height - vp.safeBottom - 20 + 1e-9, "bottom respects safeBottom margin for h=" + vp.height);
  }
});

test("renderSheet caches static glass backdrop across card drag and flip frames", () => {
  const layout = require("../game/js/layout.js");
  const theme = require("../game/js/theme.js");
  const holoCard = require("../game/js/holo-card.js");
  let captures = 0, glassPaints = 0, cardDraws = 0, backdropTexts = 0;
  const assetListeners = [];
  function makeCtx(onDraw) {
    return new Proxy({
      globalAlpha: 1,
      globalCompositeOperation: "source-over",
      measureText: (s) => ({ width: String(s).length * 6 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      drawImage: (...args) => onDraw("drawImage", args),
      fillText: (...args) => onDraw("fillText", args),
    }, { get(t, k) { return k in t ? t[k] : () => {}; } });
  }
  const offscreens = [];
  const mainOps = [];
  const mainCtx = makeCtx((op, args) => mainOps.push([op, args]));
  const mainCanvas = { width: 750, height: 1624, getContext: () => mainCtx };
  const fakeWx = {
    getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778 } }),
    createOffscreenCanvas: ({ width, height }) => {
      const ops = [];
      const ctx = makeCtx((op, args) => {
        ops.push([op, args]);
        if (op === "fillText") backdropTexts++;
      });
      const cv = { width, height, ops, getContext: () => ctx };
      offscreens.push(cv);
      return cv;
    },
  };
  const fakeEnv = {
    DESIGN_WIDTH: 375,
    getWx: () => fakeWx,
    size: () => ({ width: 375, height: 812, pixelRatio: 2, safeTop: 44, safeBottom: 34 }),
    scale: () => 1,
    viewport: () => ({ width: 375, height: 812, safeTop: 44, safeBottom: 34 }),
  };
  const drawMod = loadModule("game/js/draw.js", { "./env.js": fakeEnv }, { WeakMap, Map, Array });
  drawMod.init(mainCanvas);
  const fakeCardface = { paint: () => { cardDraws++; } };
  const fakeGlass = {
    capture: () => { captures++; return true; },
    paint: () => { glassPaints++; return true; },
  };
  const renderMod = loadModule("game/js/render.js", {
    "./draw.js": drawMod,
    "./layout.js": layout,
    "./animation.js": animation,
    "./theme.js": theme,
    "./env.js": fakeEnv,
    "./today-card.js": {},
    "./cardface.js": fakeCardface,
    "./holo-card.js": holoCard,
    "./role-art.js": {},
    "./assets.js": { onLoad: (fn) => assetListeners.push(fn), role: () => null },
    "./glass.js": fakeGlass,
  }, { Math, JSON, Array, Object, String });

  const vp = fakeEnv.viewport();
  const sel = { id: "shenhuo", name: "沈火", tagline: "火候到了", intro: "介绍文案", times: 2, gradient: ["#111", "#222"] };
  const cardRect = layout.sheetCardRect(vp);
  const cx = cardRect.x + cardRect.w / 2, cy = cardRect.y + cardRect.h / 2;

  // Frame 1: builds static glass backdrop once.
  const z1 = animation.withTime(1000, () => renderMod.renderSheet(vp, { selected: sel }));
  assert.deepEqual(Array.from(z1, (z) => z.id), ["sheet-card", "sheet-close"]);
  assert.equal(captures, 1);
  assert.equal(glassPaints, 1);
  const initialBackdropTexts = backdropTexts;
  assert.ok(initialBackdropTexts > 0);

  // Dragging across multiple frames must NOT recapture glass or repaint static backdrop.
  assert.equal(renderMod.sheetHolo.begin(cx, cy), true);
  for (let i = 1; i <= 5; i++) {
    renderMod.sheetHolo.move(cx + i * 10, cy + i * 8);
    animation.withTime(1000 + i * 16, () => renderMod.renderSheet(vp, { selected: sel }));
  }
  assert.equal(captures, 1, "dragging holo card must not call glass.capture()");
  assert.equal(glassPaints, 1, "dragging holo card must not repaint static glass");
  assert.equal(backdropTexts, initialBackdropTexts, "dragging holo card must not repaint static text");
  assert.ok(renderMod.sheetHolo.snapshot().nx > 0);

  // Flipping to back across animation frames must NOT recapture glass either.
  animation.withTime(1200, () => {
    renderMod.sheetHolo.end(false, false);
    renderMod.sheetHolo.begin(cx, cy);
    renderMod.sheetHolo.end(false, true);
  });
  for (const t of [1300, 1410, 1620]) {
    animation.withTime(t, () => renderMod.renderSheet(vp, { selected: sel }));
  }
  assert.equal(captures, 1, "flipping card must not call glass.capture()");
  assert.equal(glassPaints, 1, "flipping card must not repaint static glass");
  assert.equal(renderMod.sheetHolo.snapshot().back, true);

  // Asset load invalidates static cache cleanly and recaptures once.
  assetListeners.forEach((fn) => fn());
  animation.withTime(1700, () => renderMod.renderSheet(vp, { selected: sel }));
  assert.equal(captures, 2);
  assert.equal(glassPaints, 2);

  // Switching selected role recaptures once.
  animation.withTime(1800, () => renderMod.renderSheet(vp, { selected: { ...sel, id: "bailu", name: "白露" } }));
  assert.equal(captures, 3);
  assert.equal(glassPaints, 3);
  assert.equal(renderMod.sheetHolo.snapshot().back, false);
  assert.ok(cardDraws >= 1);
});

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
      if (!(name in dependencies) && name === "./cardback.js" && "./draw.js" in dependencies && "./assets.js" in dependencies) {
        dependencies[name] = loadModule("game/js/cardback.js", {
          "./draw.js": dependencies["./draw.js"],
          "./assets.js": dependencies["./assets.js"],
        }, globals);
      }
      if (!(name in dependencies) && name === "./parallax-card.js" && "./draw.js" in dependencies && "./assets.js" in dependencies) {
        dependencies[name] = loadModule("game/js/parallax-card.js", {
          "./env.js": dependencies["./env.js"] || { getWx: () => null, size: () => ({ width: 375, height: 812, pixelRatio: 1 }) },
          "./draw.js": dependencies["./draw.js"],
          "./theme.js": dependencies["./theme.js"] || { frame: "rgba(255,255,255,0.2)" },
          "./animation.js": dependencies["./animation.js"] || animation,
          "./assets.js": dependencies["./assets.js"],
        }, globals);
      }
      if (!(name in dependencies) && name === "./fusion.js") {
        dependencies[name] = loadModule("game/js/fusion.js", {
          "./env.js": dependencies["./env.js"] || { getWx: () => null, size: () => ({ width: 375, height: 812, pixelRatio: 1 }) },
        }, globals);
      }
      if (!(name in dependencies) && name === "./athena-fx.js" && "./draw.js" in dependencies) {
        dependencies[name] = loadModule("game/js/athena-fx.js", {
          "./draw.js": dependencies["./draw.js"],
        }, globals);
      }
      if (!(name in dependencies) && name === "./effects.js" && "./draw.js" in dependencies) {
        dependencies[name] = { sweep: () => {}, burst: () => {}, halo: () => {} };
      }
      if (!(name in dependencies) && name === "./pack.js") {
        dependencies[name] = require("../game/js/pack.js");
      }
      if (!(name in dependencies) && name === "./sfx.js") {
        dependencies[name] = { play: () => {}, unlock: () => {}, pause: () => {}, resume: () => {} };
      }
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
    "./role-lines.js": require("../game/js/role-lines.js"),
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
  assert.deepEqual({ ...m }, { width: 400, height: 800, pixelRatio: 3, safeTop: 48, safeBottom: 34, safeRight: 0 });

  // Missing getWindowInfo falls back to getSystemInfoSync.
  envMod.setWx({
    getSystemInfoSync: () => { sysCalls++; return { windowWidth: 320, windowHeight: 568, pixelRatio: 2, safeArea: { top: 20, bottom: 568 } }; },
  });
  m = envMod.refreshMetrics();
  assert.equal(sysCalls, 1);
  assert.deepEqual({ ...m }, { width: 320, height: 568, pixelRatio: 2, safeTop: 20, safeBottom: 0, safeRight: 0 });

  // Throwing getWindowInfo falls back to getSystemInfoSync.
  envMod.setWx({
    getWindowInfo: () => { throw new Error("not supported"); },
    getSystemInfoSync: () => { sysCalls++; return { windowWidth: 360, windowHeight: 640, pixelRatio: 2, safeArea: { top: 24, bottom: 640 } }; },
  });
  m = envMod.refreshMetrics();
  assert.equal(sysCalls, 2);
  assert.deepEqual({ ...m }, { width: 360, height: 640, pixelRatio: 2, safeTop: 24, safeBottom: 0, safeRight: 0 });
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

test("renderSheet caches static opaque backdrop across card drag and flip frames without glass bleed", () => {
  const layout = require("../game/js/layout.js");
  const theme = require("../game/js/theme.js");
  const holoCard = require("../game/js/holo-card.js");
  let captures = 0, glassPaints = 0, cardDraws = 0, backdropTexts = 0, clearCount = 0;
  const offFillRects = [];
  const assetListeners = [];
  function makeCtx(onDraw) {
    const ctx = {
      globalAlpha: 1,
      globalCompositeOperation: "source-over",
      fillStyle: "",
      measureText: (s) => ({ width: String(s).length * 6 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      clearRect: (...args) => onDraw("clearRect", args),
      fillRect: (...args) => onDraw("fillRect", [...args, ctx.fillStyle, ctx.globalAlpha, ctx.globalCompositeOperation]),
      fill: (...args) => onDraw("fill", [ctx.fillStyle, ctx.globalAlpha, ctx.globalCompositeOperation]),
      drawImage: (...args) => onDraw("drawImage", args),
      fillText: (...args) => onDraw("fillText", args),
    };
    return new Proxy(ctx, { get(t, k) { return k in t ? t[k] : () => {}; } });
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
        if (op === "clearRect") clearCount++;
        if (op === "fillRect" || op === "fill") offFillRects.push([op, args]);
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
    "./role-lines.js": require("../game/js/role-lines.js"),
    "./role-video.js": { isActive: () => false, canPlay: () => false },
  }, { Math, JSON, Array, Object, String });

  const vp = fakeEnv.viewport();
  const sel = { id: "shenhuo", name: "沈火", tagline: "火候到了", intro: "介绍文案", times: 2, gradient: ["#111", "#222"] };
  const cardRect = layout.sheetCardRect(vp);
  const cx = cardRect.x + cardRect.w / 2, cy = cardRect.y + cardRect.h / 2;

  // Frame 1: builds static opaque sheet backdrop once (zero translucent glass capture/paint).
  const z1 = animation.withTime(1000, () => renderMod.renderSheet(vp, { selected: sel }));
  assert.deepEqual(Array.from(z1, (z) => z.id), ["sheet-card", "sheet-tier", "sheet-tier", "sheet-tier", "sheet-fusion-jump", "sheet-close"]);
  assert.equal(captures, 0, "opaque detail sheet must not capture underlying page into glass");
  assert.equal(glassPaints, 0, "opaque detail sheet must not call translucent glass.paint()");
  assert.equal(clearCount, 1, "offscreen sheet cache cleared once on initial build");
  const sheetR = layout.sheetRect(vp);
  assert.ok(
    offFillRects.some(([op, a]) =>
      (op === "fillRect" && a[0] === 0 && a[1] === sheetR.y && a[2] === layout.W && a[4] === theme.sheetFill && a[5] === 1 && a[6] === "source-over") ||
      (op === "fill" && a[0] === theme.sheetFill && a[1] === 1 && a[2] === "source-over")
    ),
    "detail sheet fills body with 100% opaque light sheetFill base (SE128/#125)"
  );
  const initialBackdropTexts = backdropTexts;
  assert.ok(initialBackdropTexts > 0);

  // Dragging across multiple frames must NOT repaint static opaque backdrop.
  assert.equal(renderMod.sheetHolo.begin(cx, cy), true);
  for (let i = 1; i <= 5; i++) {
    renderMod.sheetHolo.move(cx + i * 10, cy + i * 8);
    animation.withTime(1000 + i * 16, () => renderMod.renderSheet(vp, { selected: sel }));
  }
  assert.equal(captures, 0);
  assert.equal(glassPaints, 0);
  assert.equal(clearCount, 1, "dragging holo card reuses cached static sheet without rebuilding");
  assert.equal(backdropTexts, initialBackdropTexts, "dragging holo card must not repaint static text");
  assert.ok(renderMod.sheetHolo.snapshot().nx > 0);

  // Tapping sheet card opens viewer (stays front), then flipping in viewer across animation frames must NOT rebuild static sheet either.
  animation.withTime(1200, () => {
    renderMod.sheetHolo.end(false, false);
    renderMod.sheetHolo.begin(cx, cy);
    renderMod.sheetHolo.end(false, true);
  });
  assert.equal(renderMod.cardViewer.isOpen(), true, "tap opens card viewer");
  assert.equal(renderMod.sheetHolo.snapshot().back, false, "tap does not flip card");
  animation.withTime(1200, () => renderMod.cardViewer.flip());
  for (const t of [1300, 1410, 1620]) {
    animation.withTime(t, () => renderMod.renderSheet(vp, { selected: sel }));
  }
  assert.equal(captures, 0);
  assert.equal(glassPaints, 0);
  assert.equal(clearCount, 1, "flipping card in viewer reuses cached static sheet");
  assert.equal(renderMod.sheetHolo.snapshot().back, true);

  // Asset load invalidates static cache cleanly and rebuilds once (with clearRect).
  assetListeners.forEach((fn) => fn());
  animation.withTime(1700, () => renderMod.renderSheet(vp, { selected: sel }));
  assert.equal(clearCount, 2);

  // Switching selected role clears cache cleanly once and closes viewer back to front.
  animation.withTime(1800, () => renderMod.renderSheet(vp, { selected: { ...sel, id: "bailu", name: "白露" } }));
  assert.equal(clearCount, 3);
  assert.equal(captures, 0);
  assert.equal(glassPaints, 0);
  assert.equal(renderMod.cardViewer.isOpen(), false);
  assert.equal(renderMod.sheetHolo.snapshot().back, false);
  assert.ok(cardDraws >= 1);
});

test("tearLine and tearFlash draw system-blue seam energy, cache gradients, and respect reduced motion", () => {
  const draw = require("../game/js/draw.js");
  const effects = require("../game/js/effects.js");
  let radialCreated = 0;
  const strokes = [];
  const fills = [];
  const arcs = [];
  const saved = [];
  let pathPoints = [];
  const ctx = {
    globalAlpha: 0.85,
    strokeStyle: "",
    fillStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    shadowBlur: 0,
    save() { saved.push({ a: this.globalAlpha, cap: this.lineCap, lw: this.lineWidth, ss: this.strokeStyle, fs: this.fillStyle }); },
    restore() {
      const s = saved.pop();
      this.globalAlpha = s.a; this.lineCap = s.cap; this.lineWidth = s.lw; this.strokeStyle = s.ss; this.fillStyle = s.fs;
    },
    translate() {},
    scale() {},
    beginPath() { pathPoints = []; },
    moveTo(x, y) { pathPoints.push([x, y]); },
    lineTo(x, y) { pathPoints.push([x, y]); },
    closePath() {},
    stroke() { strokes.push({ style: this.strokeStyle, lw: this.lineWidth, alpha: this.globalAlpha, pts: pathPoints.slice() }); },
    fill() { fills.push({ style: this.fillStyle, alpha: this.globalAlpha, pts: pathPoints.slice() }); },
    fillRect() {},
    arc(x, y, r) { assert.ok(Number.isFinite(x) && Number.isFinite(y) && r > 0); arcs.push([x, y, r]); },
    createRadialGradient() { radialCreated++; return { addColorStop() {} }; },
  };
  draw.init({ width: 750, height: 1624, getContext: () => ctx });
  const seam = { x: 82.5, y: 190, w: 210 };

  // Sealed pack (p = 0) draws nothing.
  effects.tearLine(seam, 0, 1);
  assert.equal(strokes.length, 0);
  assert.equal(ctx.globalAlpha, 0.85);

  // Left-to-right swipe at p = 0.5 stays strictly inside [seam.x, seam.x + seam.w] with restrained 5-layer gold-teal glow (not overpowering neon), rounded/tapered left end, organic tear jag, and no shadowBlur.
  effects.tearLine(seam, 0.5, 1, { showTip: true });
  assert.ok(strokes.length >= 5, "tearLine draws 5 layered glow strokes");
  assert.ok(strokes.some((s) => s.style === "#0E7C7B"));
  assert.ok(strokes.some((s) => s.style === "#FFFFFF"));
  const maxLw = Math.max(...strokes.map((s) => s.lw));
  assert.ok(maxLw >= 5 && maxLw <= 10, "outer glow stays slim and restrained so foil interior reads clearly, got " + maxLw);
  assert.ok(strokes[0].alpha <= 0.12, "outer blue halo stays subtle instead of overpowering neon, got " + strokes[0].alpha);
  // Outer glow strokes inset further from the left edge than the core to eliminate hard vertical block overhang.
  assert.ok(strokes[0].pts[0][0] > strokes[strokes.length - 1].pts[0][0], "outer glow tapers inside left seam edge");
  assert.ok(arcs.length >= 2, "tear tip emits sparkling particles");
  assert.equal(ctx.shadowBlur, 0);
  for (const st of strokes) {
    assert.ok(st.pts.length > 2, "tearLine should have organic tear jag, not a 2-point laser");
    const firstX = st.pts[0][0], lastX = st.pts[st.pts.length - 1][0];
    assert.ok(firstX >= seam.x + 2 && firstX <= seam.x + 12, "left end stays inside packet edge, got " + firstX);
    assert.ok(Math.abs(lastX - (seam.x + seam.w * 0.5)) < 4, "tip reaches halfway across seam, got " + lastX);
    for (const [px, py] of st.pts) {
      assert.ok(px >= seam.x + 2 && px <= seam.x + seam.w - 2, "point x must stay strictly inside packet width, got " + px);
      assert.ok(Math.abs(py - seam.y) <= 2.5, "jag amplitude stays subtle, got " + Math.abs(py - seam.y));
    }
    assert.ok(st.pts.some(([, py]) => Math.abs(py - seam.y) > 0.1), "non-reduced tear line has subtle organic jag");
  }
  assert.equal(ctx.globalAlpha, 0.85);

  // Right-to-left swipe at p = 0.4 extends from right edge inward without poking past seam.x + seam.w.
  strokes.length = 0;
  effects.tearLine(seam, 0.4, -1, { showTip: true });
  for (const st of strokes) {
    const firstX = st.pts[0][0], lastX = st.pts[st.pts.length - 1][0];
    assert.ok(Math.abs(firstX - (seam.x + seam.w * 0.6)) < 4);
    assert.ok(lastX <= seam.x + seam.w - 2 && lastX >= seam.x + seam.w - 12);
  }
  // Reduced motion keeps a clean flat line inside seam bounds.
  strokes.length = 0;
  effects.tearLine(seam, 0.5, 1, { reduced: true, showTip: false });
  assert.ok(strokes.length >= 3);
  for (const st of strokes) {
    for (const [, py] of st.pts) assert.equal(py, seam.y);
  }
  // Repeated frames reuse the cached unit tip radial gradient (zero per-frame gradient allocation).
  for (let i = 1; i <= 10; i++) effects.tearLine(seam, i / 10, 1, { showTip: i < 10 });
  assert.equal(radialCreated, 1);

  // tearFlash: silent outside (0, 1), draws focused seam burst + sparks + cached radial gradients inside (0, 1).
  strokes.length = 0; fills.length = 0; arcs.length = 0;
  effects.tearFlash(seam, 0);
  effects.tearFlash(seam, 1);
  assert.equal(strokes.length, 0);
  assert.equal(fills.length, 0);
  assert.equal(arcs.length, 0);

  for (const p of [0.1, 0.2, 0.45, 0.75, 0.92]) effects.tearFlash(seam, p);
  assert.ok(strokes.length >= 40, "boosted tearFlash emits slit glow, shockwaves, diagonals, and flying light shards");
  assert.ok(fills.length >= 25, "boosted tearFlash emits layered starbursts and star sparks");
  assert.ok(arcs.length >= 50, "boosted tearFlash emits dual shockwaves and 16 flying sparks per frame");
  // Horizontal white slit glint stays within packet width, and sparks stay above/along seam (no downward dust dots on archway).
  for (const st of strokes.filter((s) => s.style === "#FFFFFF")) {
    for (const [px] of st.pts) {
      assert.ok(px >= seam.x && px <= seam.x + seam.w, "flash slit must stay inside packet width, got " + px);
    }
  }
  const sparkArcs = arcs.filter(([, , r]) => r < 10);
  assert.ok(sparkArcs.length >= 40 && sparkArcs.every(([, y]) => y <= seam.y + 4), "flash sparks stay above/along seam instead of littering archway below");
  assert.equal(ctx.globalAlpha, 0.85);
  // Only 2 additional cached unit radial gradients (halo + flare) across all flash frames.
  assert.equal(radialCreated, 3);

  // Reduced motion skips starburst/ring/sparks and stops early.
  strokes.length = 0; fills.length = 0; arcs.length = 0;
  effects.tearFlash(seam, 0.2, { reduced: true });
  effects.tearFlash(seam, 0.6, { reduced: true });
  assert.equal(strokes.length, 0);
  assert.equal(fills.length, 0);
  assert.equal(arcs.length, 0);
  assert.equal(ctx.globalAlpha, 0.85);
});

test("rainbowCharge, rainbowBurst, and rainbowDissipate render converging rainbow energy, cache gradients, and restore alpha", () => {
  const draw = require("../game/js/draw.js");
  const effects = require("../game/js/effects.js");
  let radialCreated = 0;
  const strokes = [];
  const fills = [];
  const arcs = [];
  const saved = [];
  const ctx = {
    globalAlpha: 0.9,
    strokeStyle: "",
    fillStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    shadowBlur: 0,
    save() { saved.push(this.globalAlpha); },
    restore() { this.globalAlpha = saved.pop(); },
    translate() {},
    scale() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    closePath() {},
    clip() {},
    stroke() { strokes.push({ style: this.strokeStyle, lw: this.lineWidth, alpha: this.globalAlpha }); },
    fill() { fills.push({ style: this.fillStyle, alpha: this.globalAlpha }); },
    fillRect() {},
    arc(x, y, r) { assert.ok(Number.isFinite(x) && Number.isFinite(y) && r > 0); arcs.push([x, y, r]); },
    createRadialGradient() { radialCreated++; return { addColorStop() {} }; },
  };
  draw.init({ width: 750, height: 1624, getContext: () => ctx });
  const rect = { x: 47.5, y: 180, w: 280, h: 420, r: 18 };

  // Silent at p = 0.
  effects.rainbowCharge(rect, 0);
  assert.equal(strokes.length, 0);
  assert.equal(ctx.globalAlpha, 0.9);

  // Charging across 0 -> 1 draws multi-hue perimeter progress + converging particles + cached core gradients.
  for (const p of [0.15, 0.5, 0.85, 1]) effects.rainbowCharge(rect, p);
  const chargeColors = new Set(strokes.map((s) => s.style));
  assert.ok(chargeColors.size >= 5, "rainbowCharge uses multi-hue rainbow spectrum");
  assert.ok(arcs.length > 0 && fills.length > 0, "rainbowCharge emits converging particles and stars");
  assert.equal(ctx.shadowBlur, 0);
  assert.equal(ctx.globalAlpha, 0.9);
  const radAfterCharge = radialCreated;
  assert.ok(radAfterCharge <= 2, "rainbowCharge caches its unit radial gradients");

  // Repeated frames allocate zero new gradients.
  effects.rainbowCharge(rect, 0.65);
  assert.equal(radialCreated, radAfterCharge);

  // Burst silent outside (0, 1), draws intense burst inside (0, 1) with 1 extra cached gradient.
  strokes.length = 0; fills.length = 0; arcs.length = 0;
  effects.rainbowBurst(rect, 0);
  effects.rainbowBurst(rect, 1);
  assert.equal(strokes.length, 0);
  for (const p of [0.15, 0.45, 0.8]) effects.rainbowBurst(rect, p);
  assert.ok(strokes.length > 20 && fills.length > 10 && arcs.length > 10);
  assert.equal(ctx.globalAlpha, 0.9);
  assert.ok(radialCreated <= 3);

  // Dissipate silent outside (0, 1) or when fromP=0; dissipates smoothly otherwise.
  strokes.length = 0; fills.length = 0; arcs.length = 0;
  effects.rainbowDissipate(rect, 0, 0.5);
  effects.rainbowDissipate(rect, 0.6, 0);
  effects.rainbowDissipate(rect, 0.6, 1);
  assert.equal(strokes.length, 0);
  for (const p of [0.2, 0.6]) effects.rainbowDissipate(rect, 0.6, p);
  assert.ok(strokes.length > 0 && arcs.length > 0);
  assert.equal(ctx.globalAlpha, 0.9);
  assert.ok(radialCreated <= 3);
});

test("packview renders tear blue line and completion flash on both PAG and Canvas fallback paths", () => {
  const layout = require("../game/js/layout.js");
  const tearTemplate = require("../game/js/pag-tear-template.js");
  const packetSurface = require("../game/js/packet-surface.js");
  const tearFlight = require("../game/js/tear-flight.js");
  const events = [];
  const saved = [];
  const ctx = {
    globalAlpha: 1,
    save() { saved.push(this.globalAlpha); },
    restore() { this.globalAlpha = saved.pop(); },
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    clip() {},
    rect() {},
    fillRect() {},
    stroke() {},
    fill() {},
  };
  const noop = () => {};
  let pagPaintResult = true;
  const packview = loadModule("game/js/packview.js", {
    "./draw.js": { getCtx: () => ctx, text: noop, image: () => false, fillGradientRect: noop },
    "./theme.js": { bodyBright: "#000" },
    "./layout.js": layout,
    "./pack.js": pack,
    "./assets.js": { pack: () => null, cardBack: () => null },
    "./animation.js": animation,
    "./effects.js": {
      halo: noop,
      sweep: noop,
      burst: noop,
      tearLine: (seam, p, dir, opts) => events.push({ kind: "line", seam: { ...seam }, p, dir, alpha: opts.alpha, showTip: opts.showTip }),
      tearFlash: (seam, p, opts) => events.push({ kind: "flash", seam: { ...seam }, p, reduced: opts.reduced }),
    },
    "./pag-reveal.js": { paint: () => false },
    "./pag-tear.js": { paint: () => { events.push({ kind: "pag" }); return pagPaintResult; } },
    "./pag-tear-template.js": tearTemplate,
    "./tear-stage-layout.js": require("../game/js/tear-stage-layout.js"),
    "./packet-surface.js": {
      WIDTH: packetSurface.WIDTH,
      HEIGHT: packetSurface.HEIGHT,
      SEAM: packetSurface.SEAM,
      DISPLAY_H: packetSurface.DISPLAY_H,
      draw: noop,
      interior: noop,
    },
    "./pack-motion.js": { reduced: () => false, sample: () => ({ rx: 0, ry: 0, mx: 0.5, my: 0.5, glow: 0 }), leave: noop, reset: noop, busy: () => false },
    "./tear-flight.js": tearFlight,
    "./role-lines.js": require("../game/js/role-lines.js"),
    "./cardface.js": { paint: noop },
  });
  const vp = { width: 375, height: 812, safeTop: 44, safeBottom: 34 };
  const top = layout.contentTop(vp);
  const expectedPacket = pack.tearRect(top, vp);
  const expectedSeamY = expectedPacket.y + packetSurface.SEAM * expectedPacket.h / packetSurface.HEIGHT;
  const offer = Array.from({ length: 9 }, (_, i) => ({ id: "r" + i, name: "R" + i, accent: "#fff" }));

  // 1. Sealed pack (p = 0): no blue line or flash.
  events.length = 0;
  animation.withTime(BASE, () => packview.render(vp, { offer, anim: { kind: "tear", series: "joy", p: 0, doneAt: 0 } }));
  assert.equal(events.length, 0);

  // 2. Interactive swipe (p = 0.6): blue line aligned to tearRect seam, no flash yet.
  events.length = 0;
  animation.withTime(BASE + 100, () => packview.render(vp, { offer, anim: { kind: "tear", series: "joy", p: 0.6, doneAt: 0, tearDirection: 1, tilt: 4.8 } }));
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, "line");
  assert.equal(events[0].p, 0.6);
  assert.equal(events[0].showTip, true);
  assert.ok(Math.abs(events[0].seam.x - expectedPacket.x) < 1e-9);
  assert.ok(Math.abs(events[0].seam.w - expectedPacket.w) < 1e-9);
  assert.ok(Math.abs(events[0].seam.y - expectedSeamY) < 1e-9);

  // 3. PAG tearFinish path: overlay draws AFTER pagTear.paint, aligned to seam, then clears after 420ms.
  pagPaintResult = true;
  events.length = 0;
  const pagState = { offer, anim: { kind: "tearFinish", series: "joy", p: 1, doneAt: BASE + 200, finishMode: "pag", finishMs: 2200, tearDirection: -1 } };
  animation.withTime(BASE + 280, () => packview.render(vp, pagState));
  assert.deepEqual(events.map((e) => e.kind), ["pag", "line", "flash"]);
  assert.equal(events[1].dir, -1);
  assert.ok(events[1].alpha > 0 && events[1].alpha < 1);
  assert.ok(events[2].p > 0 && events[2].p < 1);
  assert.ok(Math.abs(events[2].seam.y - expectedSeamY) < 1e-9);

  events.length = 0;
  animation.withTime(BASE + 200 + 450, () => packview.render(vp, pagState));
  assert.deepEqual(events.map((e) => e.kind), ["pag"]);

  // 4. Canvas fallback tearFinish path: draws both blue line tail and completion flash, then clears after 420ms.
  events.length = 0;
  const fbState = { offer, anim: { kind: "tearFinish", series: "joy", p: 1, doneAt: BASE + 200, finishMode: "fallback", finishMs: 2200, tearDirection: 1 } };
  animation.withTime(BASE + 280, () => packview.render(vp, fbState));
  assert.deepEqual(events.map((e) => e.kind), ["line", "flash"]);
  assert.ok(Math.abs(events[1].seam.y - expectedSeamY) < 1e-9);

  events.length = 0;
  animation.withTime(BASE + 200 + 450, () => packview.render(vp, fbState));
  assert.equal(events.length, 0);

  // Redline constants unchanged.
  assert.equal(pack.TEAR_SWIPE, 150);
  assert.equal(pack.OPEN_MS, 480);
  assert.equal(pack.TEAR_FINISH_MS, 480);
  assert.equal(pack.FLIP_MS, 420);
  assert.equal(pack.PACK_FLIP_MS, 340);
  assert.equal(pack.REVEAL_MS, 2400);
});

test("tear-flight executes 3-beat choreography: unhurried readable slide-out, extended showcase hold with early-fading pouch above nav bar, and direct final-height ring unfold", () => {
  const layout = require("../game/js/layout.js");
  const tearFlight = require("../game/js/tear-flight.js");
  const packetSurface = require("../game/js/packet-surface.js");
  const vp = { width: 375, height: 812, safeTop: 44, safeBottom: 34 };
  const top = layout.contentTop(vp);
  const contentBottom = layout.contentBottom(vp);
  const pkt = pack.tearRect(top, vp);
  const localPkt = { x: pkt.x, y: pkt.y - top, w: pkt.w, h: pkt.h };
  const stageScale = pkt.h / packetSurface.HEIGHT;
  const seamLocalY = localPkt.y + localPkt.h * (packetSurface.SEAM / packetSurface.HEIGHT);
  const cards = tearFlight.plan(9);
  assert.equal(cards.length, 9);

  const front = cards[cards.length - 1];
  const back = cards[0];
  const backRight = cards.find((c) => c.slot.i === 4);
  const sideRight = cards.find((c) => c.slot.i === 2);
  const slideEndMs = Math.ceil(cards[0].start * tearFlight.DURATION_MS + tearFlight.SLIDE_MS);
  const holdEndMs = slideEndMs + tearFlight.HOLD_MS;

  // Beat 1 (40..940ms): cards start tucked just inside pouch mouth, glide monotonically straight up,
  // and spend a clear readable window half-emerged from the mouth instead of jumping out in one frame.
  const frontStart = tearFlight.sample(front, 0, localPkt);
  const frontEarly = tearFlight.sample(front, 180 / tearFlight.DURATION_MS, localPkt);
  const frontMid = tearFlight.sample(front, 580 / tearFlight.DURATION_MS, localPkt);
  const frontEndSlide = tearFlight.sample(front, slideEndMs / tearFlight.DURATION_MS, localPkt);
  const startTop = frontStart.y - (frontStart.scaleY * 138) / 2;
  assert.ok(startTop > seamLocalY + 2, `cards start tucked inside pouch below seam (${startTop} <= ${seamLocalY})`);
  const totalRise = frontStart.y - frontEndSlide.y;
  assert.ok((frontStart.y - frontEarly.y) / totalRise < 0.12, "early Beat 1 only peeks gently instead of shooting out on frame 1");
  assert.ok((frontStart.y - frontMid.y) / totalRise > 0.40 && (frontStart.y - frontMid.y) / totalRise < 0.72, "mid-slide glides steadily upward");

  // Half-emerged intermediate state (30%..70% exposed out of the mouth) remains clearly readable for >= 220ms.
  let halfEmergedMs = 0;
  for (let ms = 40; ms <= slideEndMs; ms += 10) {
    const f = tearFlight.sample(front, ms / tearFlight.DURATION_MS, localPkt);
    const ex = tearFlight.packet(ms / tearFlight.DURATION_MS);
    const ch = f.scaleY * 138;
    const mouthY = seamLocalY + ex.drop * stageScale;
    const exposed = (mouthY - (f.y - ch / 2)) / ch;
    if (exposed >= 0.30 && exposed <= 0.70) halfEmergedMs += 10;
  }
  assert.ok(halfEmergedMs >= 220, `half-emerged slide-out state should read clearly for >=220ms, got ${halfEmergedMs}ms`);

  for (const card of cards) {
    let prevY = Infinity;
    for (let ms = Math.ceil(card.start * tearFlight.DURATION_MS) + 1; ms <= slideEndMs; ms += 16) {
      const f = tearFlight.sample(card, ms / tearFlight.DURATION_MS, localPkt);
      assert.ok(f.y <= prevY + 1e-6, `card ${card.slot.i} must rise monotonically during Beat 1 at ${ms}ms (${f.y} > ${prevY})`);
      assert.equal(f.spread, 0, `card ${card.slot.i} must not scatter prematurely during Beat 1`);
      assert.equal(f.rotation, 0, "deck stays vertical during Beat 1 slide-out");
      prevY = f.y;
    }
    const end = tearFlight.sample(card, 1, localPkt);
    assert.ok(Math.abs(end.x - card.slot.x) < 1e-9);
    assert.ok(Math.abs(end.y - card.slot.y) < 1e-9);
    assert.ok(Math.abs(end.scaleX * 92 - card.slot.w * card.slot.scale * card.slot.wscale) < 1e-9);
    assert.ok(Math.abs(end.scaleY * 138 - card.slot.h * card.slot.scale) < 1e-9);
  }

  // Pouch stays solid during half-emerged mid-slide well above the tabbar, converges drop distance,
  // clears card bottom by Beat 1 end, and fades cleanly before pressing into the bottom nav bar.
  const exitMidSlide = tearFlight.packet(640 / tearFlight.DURATION_MS);
  assert.equal(exitMidSlide.opacity, 1, "pouch stays 100% solid while stack is half-emerged");
  assert.ok(pkt.y + pkt.h + exitMidSlide.drop * stageScale < contentBottom - 30, "solid pouch stays well above bottom nav bar");

  const exitAtSlideEnd = tearFlight.packet(slideEndMs / tearFlight.DURATION_MS);
  const mouthAtSlideEnd = seamLocalY + exitAtSlideEnd.drop * stageScale;
  const frontBottomAtSlideEnd = frontEndSlide.y + (frontEndSlide.scaleY * 138) / 2;
  assert.ok(mouthAtSlideEnd > frontBottomAtSlideEnd, `pouch mouth (${mouthAtSlideEnd}) clears card bottom (${frontBottomAtSlideEnd}) by Beat 1 end`);
  assert.ok(exitAtSlideEnd.opacity < 0.25, `pouch fades early before hitting bottom nav bar, got opacity=${exitAtSlideEnd.opacity}`);

  // Beat 2 (940..1560ms, extended 620ms hold): stronger tilt/yaw showcasing 9-card side thickness,
  // while the converged pouch finishes vanishing cleanly (max drop <= 115) and stack seats at final ring height before Beat 3.
  assert.ok(tearFlight.HOLD_MS >= 600, `Beat 2 hold is extended by half a beat, got ${tearFlight.HOLD_MS}ms`);
  const peakHoldMs = slideEndMs + tearFlight.HOLD_MS * 0.45;
  const backAtHold = tearFlight.sample(back, peakHoldMs / tearFlight.DURATION_MS, localPkt);
  const frontAtHold = tearFlight.sample(front, peakHoldMs / tearFlight.DURATION_MS, localPkt);
  assert.equal(frontAtHold.spread, 0, "Beat 2 holds full cohesive stack before spreading");
  assert.equal(backAtHold.spread, 0, "Beat 2 holds back card inside stack before spreading");
  assert.ok(frontAtHold.rotation <= -8 && frontAtHold.rotation >= -10, `Beat 2 tilts deck noticeably to expose thickness, got ${frontAtHold.rotation}`);
  assert.ok(backAtHold.x - frontAtHold.x >= 24, `Beat 2 showcase yaw exposes clear 9-card side thickness, got ${backAtHold.x - frontAtHold.x}`);
  assert.ok(frontAtHold.y - backAtHold.y >= 15, "Beat 2 exposes clear top-edge 9-card thickness");
  assert.equal(frontAtHold.stackStrength, 1);

  const exitMidHold = tearFlight.packet(peakHoldMs / tearFlight.DURATION_MS);
  const exitEndHold = tearFlight.packet(holdEndMs / tearFlight.DURATION_MS);
  assert.equal(exitMidHold.opacity, 0, "pouch has already faded out cleanly before mid Beat 2");
  assert.ok(exitEndHold.drop <= 115 && exitEndHold.opacity === 0, `pouch descent converges above nav bar instead of plunging 476du, got drop=${exitEndHold.drop}`);

  // Front card reaches full 140x210 height during Beat 1, NEVER enlarges again, and sits at exact final ring height throughout Beat 3 (no post-ring rise/enlarge tail).
  assert.ok(Math.abs(frontEndSlide.scaleY * 138 - pack.RING.cardH) < 1e-6, "front card reaches full final height by end of Beat 1");
  const finalFrontY = pack.RING.cyOff + pack.RING.ry;
  let prevH = 0;
  for (let ms = Math.ceil(front.start * tearFlight.DURATION_MS) + 1; ms <= tearFlight.DURATION_MS; ms += 32) {
    const f = tearFlight.sample(front, ms / tearFlight.DURATION_MS, localPkt);
    const h = f.scaleY * 138;
    assert.ok(h >= prevH - 1e-6, "front card must not shrink during slide-out or unfold");
    if (ms >= slideEndMs) {
      assert.ok(Math.abs(h - pack.RING.cardH) < 1e-6, `front card must not undergo secondary enlargement at ${ms}ms (${h})`);
    }
    if (ms >= holdEndMs) {
      assert.ok(Math.abs(f.y - finalFrontY) < 1e-6, `front card lands directly at final ring height without Beat 3 vertical drift at ${ms}ms (${f.y} vs ${finalFrontY})`);
    }
    prevH = h;
  }

  // Beat 3 (1560..2200ms): cards orbit along the 3D ring circumference directly at final height/size,
  // back-row cards stay tucked below front card top (zero gray cap), and side cards avoid harsh squashing.
  const b4MidOrbit = tearFlight.sample(backRight, 1920 / tearFlight.DURATION_MS, localPkt);
  assert.ok(b4MidOrbit.x > backRight.slot.x + 65, `back-right card orbits around outer ring rim (${b4MidOrbit.x} vs final ${backRight.slot.x})`);
  assert.equal(b4MidOrbit.opacity, 1, "orbiting cards stay solid instead of fading in gray behind the front card");
  assert.ok(b4MidOrbit.scaleX * 92 >= 40, `orbiting card avoids flat mid-turn squashing, got width ${(b4MidOrbit.scaleX * 92).toFixed(1)}`);

  const sideFinal = tearFlight.sample(sideRight, 1, localPkt);
  assert.ok(sideFinal.scaleX * 92 >= 42, `final side card reduces horizontal squashing, got width ${(sideFinal.scaleX * 92).toFixed(1)}`);

  const frontFinal = tearFlight.sample(front, 1, localPkt);
  const backFinal = tearFlight.sample(back, 1, localPkt);
  const frontTopFinal = frontFinal.y - (frontFinal.scaleY * 138) / 2;
  const backTopFinal = backFinal.y - (backFinal.scaleY * 138) / 2;
  assert.ok(backTopFinal > frontTopFinal + 10, `back-row card top (${backTopFinal}) stays cleanly tucked below front card top (${frontTopFinal}) without gray cap`);

  const midSpreads = new Set(cards.map((c) => Number(tearFlight.sample(c, 1750 / tearFlight.DURATION_MS, localPkt).spread.toFixed(3))));
  assert.ok(midSpreads.size >= 5, "expected staggered orbital peel-out across cards, got " + midSpreads.size);

  // Packet curls outward cleanly in Beat 1, stays solid through half-emerged slide, then fades out early.
  assert.equal(tearFlight.packet(0).opacity, 1);
  assert.equal(tearFlight.packet(0).curl, 0);
  assert.equal(tearFlight.packet(0).flare, 0);
  assert.ok(tearFlight.packet(0.08).curl > 0.35 && tearFlight.packet(0.08).curl < 0.70, "early curl opens mouth while cards begin pushing out");
  assert.ok(tearFlight.packet(0.32).curl >= 0.99 && tearFlight.packet(0.32).flare >= 0.99, "card stack pushes front wall fully curled and flared open");
  assert.equal(tearFlight.packet(0.30).opacity, 1, "pouch remains solid during mid-slide");
  assert.ok(tearFlight.packet(0.38).opacity > 0.2 && tearFlight.packet(0.38).opacity < 0.95, "pouch fades out smoothly before reaching bottom nav bar");
  assert.equal(tearFlight.packet(1).opacity, 0);
});

test("opening zooms pack toward user and flips smoothly back to front when clicked from back", () => {
  const layout = require("../game/js/layout.js");
  const packetSurface = require("../game/js/packet-surface.js");
  const drawn = [];
  const saved = [];
  const ctx = {
    globalAlpha: 1,
    save() { saved.push(this.globalAlpha); },
    restore() { this.globalAlpha = saved.pop(); },
    translate() {},
    scale() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    closePath() {},
    clip() {},
    fill() {},
    fillRect() {},
    stroke() {},
    rect() {},
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  const noop = () => {};
  const packview = loadModule("game/js/packview.js", {
    "./draw.js": { getCtx: () => ctx, text: noop, gradient: () => ({}) },
    "./theme.js": { text: "#000", muted: "#666", bodyBright: "#333" },
    "./layout.js": layout,
    "./pack.js": pack,
    "./assets.js": { pack: () => null },
    "./animation.js": animation,
    "./effects.js": { halo: noop, sweep: noop, burst: noop },
    "./pag-reveal.js": { paint: () => false },
    "./pag-tear.js": {},
    "./pag-tear-template.js": {},
    "./tear-stage-layout.js": require("../game/js/tear-stage-layout.js"),
    "./packet-surface.js": {
      WIDTH: packetSurface.WIDTH,
      HEIGHT: packetSurface.HEIGHT,
      SEAM: packetSurface.SEAM,
      DISPLAY_H: packetSurface.DISPLAY_H,
      draw: (c, img, rect, s, opts) => drawn.push({ rect: { ...rect }, back: Boolean(opts && opts.back) }),
    },
    "./pack-motion.js": { reduced: () => false, sample: () => ({ rx: 0, ry: 0, mx: 0.5, my: 0.5, glow: 0 }), leave: noop, reset: noop, busy: () => false },
    "./tear-flight.js": { plan: () => [] },
    "./role-lines.js": require("../game/js/role-lines.js"),
    "./cardface.js": { paint: noop },
  });

  // Picker pack is strictly smaller than tearRect across normal and compact viewports.
  for (const vp of [
    { width: 375, height: 812, safeTop: 44, safeBottom: 34 },
    { width: 375, height: 667, safeTop: 0, safeBottom: 0 },
    { width: 375, height: 540, safeTop: 0, safeBottom: 0 },
  ]) {
    const offer = [{ id: "r0", name: "R0" }];
    const pickRes = animation.withTime(BASE, () => packview.render(vp, { offer, anim: { kind: "pack", at: BASE } }));
    const pickH = pickRes.zones[0].rect.h - 48;
    const pickCy = pickRes.zones[0].rect.y + pickH / 2;
    const tear = pack.tearRect(layout.contentTop(vp), vp);
    const tearCy = tear.y + tear.h / 2;
    assert.ok(pickH < tear.h, `picker pack (${pickH}) should enlarge into tearRect (${tear.h})`);
    assert.ok(pickCy <= tearCy + 4, `picker pack center (${pickCy}) should not retreat upward to tearRect (${tearCy})`);
  }

  // Clicking when flipped to back records flipFrom=1 and flips smoothly back to front during opening.
  const store = storeWith({ post: () => Promise.resolve({}), get: () => Promise.resolve({}) });
  store.state.anim = { kind: "pack", at: BASE, series: "", flipAt: 0, flipFrom: 0, flipTo: 1 };
  animation.withTime(BASE + 100, () => store.chooseSeries("joy"));
  assert.equal(store.state.anim.kind, "opening");
  assert.equal(store.state.anim.flipFrom, 1);
  assert.equal(store.state.anim.flipTo, 0);
  assert.equal(store.state.anim.flipAt, BASE + 100);

  const vp = { width: 375, height: 812, safeTop: 44, safeBottom: 34 };
  const offer = [{ id: "r0", name: "R0" }];
  drawn.length = 0;
  animation.withTime(BASE + 110, () => packview.render(vp, { offer, anim: store.state.anim }));
  assert.equal(drawn[drawn.length - 1].back, true, "early opening frame still shows back while flipping");
  drawn.length = 0;
  animation.withTime(BASE + 100 + pack.PACK_FLIP_MS, () => packview.render(vp, { offer, anim: store.state.anim }));
  assert.equal(drawn[drawn.length - 1].back, false, "pack arrives front-facing before opening completes");
});

test("selected card flies monotonically to center while enlarging, fades others, and ring chevrons point outward", () => {
  const layout = require("../game/js/layout.js");
  const scales = [];
  const translates = [];
  const texts = [];
  const strokes = [];
  let pathPts = [];
  const saved = [];
  const ctx = {
    globalAlpha: 1,
    save() { saved.push(this.globalAlpha); },
    restore() { this.globalAlpha = saved.pop(); },
    translate(x, y) { translates.push({ x, y, alpha: this.globalAlpha }); },
    rotate() {},
    scale(sx, sy) { scales.push({ sx, sy }); },
    beginPath() { pathPts = []; },
    moveTo(x, y) { pathPts.push(["M", x, y]); },
    lineTo(x, y) { pathPts.push(["L", x, y]); },
    closePath() {},
    rect() {},
    clip() {},
    fill() {},
    fillRect() {},
    stroke() { strokes.push(pathPts.slice()); },
  };
  const noop = () => {};
  const packview = loadModule("game/js/packview.js", {
    "./draw.js": {
      getCtx: () => ctx,
      text: (str, x, y, opts) => texts.push({ str, x, y, alpha: opts && opts.alpha }),
      image: () => false,
      fillGradientRect: noop,
    },
    "./theme.js": { bg: "#fff", text: "#000", muted: "#666", bodyBright: "#333", faint: "#999", gold: "#d4af37" },
    "./layout.js": layout,
    "./pack.js": pack,
    "./assets.js": { cardBack: () => null },
    "./animation.js": animation,
    "./effects.js": { halo: noop, sweep: noop, burst: noop },
    "./pag-reveal.js": { paint: () => false },
    "./pag-tear.js": {},
    "./pag-tear-template.js": {},
    "./tear-stage-layout.js": require("../game/js/tear-stage-layout.js"),
    "./packet-surface.js": {},
    "./pack-motion.js": { reduced: () => false, leave: noop, reset: noop },
    "./tear-flight.js": { plan: () => [] },
    "./role-lines.js": require("../game/js/role-lines.js"),
    "./cardface.js": { paint: noop },
  });
  const vp = { width: 375, height: 812, safeTop: 44, safeBottom: 34 };
  const offer = Array.from({ length: 9 }, (_, i) => ({ id: "r" + i, name: "角色" + i, accent: "#ffd700" }));
  const frontRole = offer[0];

  // Ring chevrons point outward (< on left, > on right), not inward (> <).
  strokes.length = 0;
  animation.withTime(BASE, () => packview.render(vp, { offer, picked: [], pickedAt: {}, ringSpin: 0, anim: { kind: "ring", at: BASE, series: "joy" } }));
  const chevronPath = strokes.find((pts) => pts.length === 6);
  assert.ok(chevronPath, "expected ring count chevrons stroke");
  // Left chevron: middle vertex x < arm x (points left). Right chevron: middle vertex x > arm x (points right).
  assert.ok(chevronPath[1][1] < chevronPath[0][1] && chevronPath[1][1] < chevronPath[2][1], "left chevron must point outward left");
  assert.ok(chevronPath[4][1] > chevronPath[3][1] && chevronPath[4][1] > chevronPath[5][1], "right chevron must point outward right");

  // Mid-flight of renderTop: other 8 cards are still visible fading out, not vanished on frame 1.
  const topAt = BASE + pack.FLIP_MS;
  const topState = { offer, picked: [frontRole.id], pickedAt: { [frontRole.id]: BASE }, ringSpin: 0, anim: { kind: "top", at: topAt, series: "joy" } };
  translates.length = 0; scales.length = 0; texts.length = 0;
  animation.withTime(topAt + 120, () => packview.render(vp, topState));
  assert.equal(translates.length, 9, "other 8 cards fade out gradually during early flight");
  const labelMid = texts.find((t) => t.str === "就这张了");
  assert.ok(labelMid && labelMid.alpha > 0 && labelMid.alpha < 1, "就这张了 fades in smoothly");

  // Monotonic enlargement from ring front card (140x210) -> top end -> reveal end (180x270), with continuous center y.
  const targetH = Math.min(270, layout.contentH(vp) * 0.58);
  let prevScaleY = 0;
  let topEndPos = null;
  let topEndScaleY = 0;
  for (const dt of [0, 150, 310, 480, pack.TOP_MS]) {
    translates.length = 0; scales.length = 0;
    animation.withTime(topAt + dt, () => packview.render(vp, topState));
    const lastScale = scales[scales.length - 1];
    assert.ok(lastScale.sy >= prevScaleY - 1e-6, `card must enlarge monotonically at dt=${dt}`);
    prevScaleY = lastScale.sy;
    if (dt === pack.TOP_MS) {
      topEndPos = translates[translates.length - 1];
      topEndScaleY = lastScale.sy;
    }
  }
  assert.ok(topEndScaleY * targetH > pack.RING.cardH, "top landing size exceeds ring card height");

  // Reveal starts at the exact landing center and size of renderTop, continuing monotonically to 1.00.
  const revealAt = topAt + pack.TOP_MS;
  const revealState = { offer: [], draw: { role: frontRole }, anim: { kind: "reveal", at: revealAt, series: "joy", slotIndex: 0 } };
  translates.length = 0; scales.length = 0;
  animation.withTime(revealAt, () => packview.render(vp, revealState));
  assert.ok(Math.abs(translates[0].x - topEndPos.x) < 1e-6);
  assert.ok(Math.abs(translates[0].y - topEndPos.y) < 1e-6);
  assert.ok(Math.abs(scales[0].sy - topEndScaleY) < 1e-6);
  scales.length = 0;
  animation.withTime(revealAt + pack.REVEAL_FOCUS_MS, () => packview.render(vp, revealState));
  assert.ok(scales[0].sy > topEndScaleY && Math.abs(scales[0].sy - 1) < 1e-6);
});

test("tear tilt returns smoothly over 420ms instead of snapping back", () => {
  const store = storeWith({ post: () => Promise.resolve({}), get: () => Promise.resolve({}) });
  store.state.anim = { kind: "tear", at: BASE, series: "joy", p: 0, doneAt: 0, recoilAt: 0, tilt: 0, tiltAt: 0, tearDirection: 1 };
  animation.withTime(BASE + 100, () => store.swipeTear(pack.TEAR_SWIPE, 1));
  assert.equal(store.state.anim.tilt, 8);
  assert.ok(store.state.anim.tiltAt > 0);
  // Still smoothly returning past old 260ms cutoff, fully upright by 420ms.
  assert.equal(store.tickTear(BASE + 100 + 260), true);
  assert.ok(store.state.anim.tilt > 0.3 && store.state.anim.tilt < 8);
  store.tickTear(BASE + 100 + 420);
  assert.equal(store.state.anim.tilt, 0);
  assert.equal(store.state.anim.tiltAt, 0);
});

test("Greek 2-card test pool has client-side reveal/today lines, fills 9 ring slots cleanly, handles duplicate ids on ring & old localStorage records safely", async () => {
  const shared = JSON.parse(fs.readFileSync(path.join(__dirname, "../shared/roles.json"), "utf8"));
  const roleLines = require("../game/js/role-lines.js");
  assert.equal(shared.roles.length, 2);
  assert.deepEqual(shared.roles.map((r) => r.id), ["athena", "psycheeros"]);
  assert.ok(shared.roles[0].name.includes("雅典娜·清醒"));
  assert.ok(shared.roles[1].name.includes("普绪克与厄洛斯·心动"));
  for (const role of shared.roles) {
    assert.ok(role.camp && role.emoji && role.accent && Array.isArray(role.gradient) && role.gradient.length >= 2, `metadata missing for ${role.id}`);
    assert.ok(role.tagline && role.intro && role.trait, `copy missing for ${role.id}`);
    const reveal = roleLines.revealOf(role);
    const today = roleLines.todayOf(role);
    assert.ok(reveal && reveal.length >= 10, `missing reveal line for ${role.id}`);
    assert.ok(today && today.length >= 10, `missing today line for ${role.id}`);
    assert.equal(roleLines.revealOf(role.id), reveal);
    assert.equal(roleLines.todayOf(role.id), today);
    assert.equal(roleLines.hasVideo(role), false);
    assert.equal(roleLines.videoHintOf(role), "");
    assert.ok(Array.isArray(role.tasks) && role.tasks.length >= 4, `missing tasks for ${role.id}`);
  }
  assert.equal(roleLines.revealOf("unknown"), "");
  assert.equal(roleLines.todayOf(null), "");

  // Preview mock API fills all 9 ring slots from the 2-card pool, allows drawing any slot,
  // and keeps stats/calendar/collection safe when legacy localStorage contains removed roles.
  const { pathToFileURL } = require("node:url");
  const { createPreviewAPI } = await import(pathToFileURL(path.resolve(__dirname, "../web/preview-api.js")).href);
  const prevStorage = globalThis.localStorage;
  const prevLocation = globalThis.location;
  const kv = new Map();
  // Seed legacy fairytale draw record from yesterday in localStorage.
  kv.set("roles.web-preview.v1", JSON.stringify({
    version: 1,
    visitor: "legacy-visitor",
    draws: {
      "2026-12-01": {
        date: "2026-12-01",
        role: { id: "alice", name: "爱丽丝", emoji: "🐇", gradient: ["#9cd5f6", "#235c8a"], tagline: "legacy" },
        tasks: [{ id: "al-1", tag: "拐弯", text: "legacy task" }],
        checkins: [{ taskId: "al-1", done: true, note: "" }],
        seed: "legacy-seed",
      },
    },
    rounds: {},
  }));
  globalThis.localStorage = { getItem: (k) => kv.get(k) ?? null, setItem: (k, v) => kv.set(k, String(v)) };
  globalThis.location = { href: "http://127.0.0.1/" };
  try {
    const preview = createPreviewAPI(shared.roles);
    const legacyStats = preview.request("GET", "/api/stats");
    assert.equal(legacyStats.statusCode, 200);
    assert.deepEqual(legacyStats.data.data.collected, [], "legacy roles outside new pool are filtered cleanly without crashing");
    const legacyCal = preview.request("GET", "/api/calendar?from=2026-12-01&to=2026-12-31");
    assert.equal(legacyCal.statusCode, 200);
    assert.equal(legacyCal.data.data.entries.length, 1);

    const todayRes = preview.request("GET", "/api/draw/today");
    assert.equal(todayRes.statusCode, 200);
    const offer = todayRes.data.data.offer;
    assert.equal(offer.length, 9, "preview mock fills all 9 ring slots from the 2-card pool");
    assert.equal(new Set(offer.map((r) => r.id)).size, 2, "both Greek test cards appear on the 9-slot ring");
    // Every single slot on the 9-card ring can be drawn cleanly without duplicate-id errors.
    for (let slotIdx = 0; slotIdx < offer.length; slotIdx++) {
      const slotDraw = preview.request("POST", "/api/draw", { roleId: offer[slotIdx].id });
      assert.equal(slotDraw.statusCode, 200);
      assert.equal(slotDraw.data.data.role.id, offer[slotIdx].id);
      if (slotIdx < offer.length - 1) {
        const redraw = preview.request("POST", "/api/draw/redraw");
        assert.equal(redraw.statusCode, 200);
      }
    }
    const afterStats = preview.request("GET", "/api/stats");
    assert.equal(afterStats.statusCode, 200);
    assert.equal(afterStats.data.data.collected.length, 1);
  } finally {
    globalThis.localStorage = prevStorage;
    globalThis.location = prevLocation;
  }

  // Picking one slot on a 9-card ring with duplicate ids flips only that single slot, never all copies.
  const offer9 = Array.from({ length: 9 }, (_, i) => shared.roles[i % 2]);
  const st = storeWith({
    get: (url) => {
      if (url === "/api/draw/today") return Promise.resolve({ date: "2026-12-21", drawn: false, offer: offer9 });
      return Promise.resolve({ streak: 0, totalDays: 0, totalTasks: 0, doneTasks: 0, completionRate: 0, collected: [] });
    },
    post: (url, body) => Promise.resolve({ date: "2026-12-21", role: shared.roles.find((r) => r.id === body.roleId), tasks: [], checkins: [] }),
  });
  await st.loadToday();
  assert.equal(st.state.offer.length, 9);
  st.state.anim = { kind: "ring", at: BASE, series: "joy" };
  animation.withTime(BASE + 100, () => st.flipCard(offer9[4].id, 4));
  assert.equal(st.state.pickedIndex, 4);
  assert.deepEqual(Array.from(st.state.picked), [offer9[4].id]);
  assert.equal(st.state.anim.kind, "top");

  // Store caps server offers > 9 to 9 cards cleanly so the ring always renders 9 cards.
  const offer12 = Array.from({ length: 12 }, (_, i) => shared.roles[i % 2]);
  const stCap = storeWith({
    get: (url) => {
      if (url === "/api/draw/today") return Promise.resolve({ date: "2026-12-21", drawn: false, offer: offer12 });
      return Promise.resolve({ streak: 0, totalDays: 0, totalTasks: 0, doneTasks: 0, completionRate: 0, collected: [] });
    },
    post: () => Promise.resolve({}),
  });
  await stCap.loadToday();
  assert.equal(stCap.state.offer.length, 9);
});

test("packet-surface paint stays self-contained, cover-crops 9:16 Greek art without stretching or face-blocking text, and renders Greek 2-card back copy", () => {
  const surface = require("../game/js/packet-surface.js");
  function makeCtx() {
    const ops = [], stack = [];
    const c = new Proxy({
      globalAlpha: 1,
      save() { stack.push(this.globalAlpha); },
      restore() { this.globalAlpha = stack.pop() ?? 1; },
      createLinearGradient: (...args) => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      measureText: (s) => ({ width: String(s).length * 6 }),
    }, { get: (o, key) => (key in o ? o[key] : (...args) => ops.push([key, ...args])) });
    return { c, ops };
  }
  const isolated = vm.runInNewContext("(" + surface.paint.toString() + ")");
  const front = makeCtx();
  const image = { width: 1152, height: 2048 };
  isolated(front.c, image, { x: 0, y: 0, w: 139, h: 278 }, pack.SERIES[0], { shadow: false });
  assert.equal(front.c.globalAlpha, 1);
  const drawImages = front.ops.filter((op) => op[0] === "drawImage");
  assert.equal(drawImages.length, 1, "single cover-cropped drawImage embeds 9:16 Greek cover cleanly");
  const [, , csx, csy, csw, csh, cdx, cdy, cdw, cdh] = drawImages[0];
  assert.equal(csx, 0);
  assert.equal(csw, 1152);
  assert.ok(Math.abs((csw / csh) - (cdw / cdh)) < 1e-6, "9:16 cover crop preserves exact aspect ratio with zero stretching");
  assert.ok(csy >= 0 && csy <= 40 && csy + csh <= 2048, "upper-biased vertical crop keeps two-person faces well below top seal");
  assert.ok(cdx >= 2.5 && cdx <= 3.5 && cdx + cdw >= 135.5 && cdx + cdw <= 136.5);
  assert.ok(cdy <= 278 * 0.08 && cdy + cdh >= 278 * 0.90);
  assert.ok(!front.ops.some(op => op[0] === "fillText"), "front cover draws zero text over faces");
  assert.ok(!front.ops.some(op => op[0] === "fillRect" && op[3] === 139 && op[4] > 28));
  assert.equal(front.ops.filter(op => op[0] === "fillRect" && op[4] === 1).length, 2);
  // Narrow crimped foil side heat-seals with vertical flutes, micro-serrated teeth, fold crease lines, and zero wide smooth gray vertical side bands.
  assert.ok(front.ops.some((op) => op[0] === "fillRect" && op[1] === 0 && op[3] > 2 && op[3] <= 4 && op[4] > 200));
  assert.ok(front.ops.some((op) => op[0] === "fillRect" && Math.abs(op[1] + op[3] - 139) < 1e-6 && op[3] > 2 && op[3] <= 4 && op[4] > 200));
  assert.ok(front.ops.filter((op) => op[0] === "rect" && op[1] < 4 && op[4] < 1 && op[3] > 2 && op[3] < 4).length >= 100);
  assert.ok(front.ops.filter((op) => op[0] === "rect" && op[1] > 134 && op[4] < 1 && op[3] > 2 && op[3] < 4).length >= 100);
  assert.equal(front.ops.filter((op) => op[0] === "scale" && op[1] >= 10 && op[2] >= 50).length, 0);

  // materialOnly stays text-free and clean (zero corner crease smudges or wide smooth gray side bands).
  const mat = makeCtx();
  isolated(mat.c, null, { x: 0, y: 0, w: 139, h: 278 }, pack.SERIES[0], { shadow: false, materialOnly: true, sheen: false });
  assert.equal(mat.ops.filter((op) => op[0] === "fillText").length, 0);
  assert.ok(mat.ops.filter((op) => op[0] === "stroke").length <= 5, "materialOnly avoids corner crease smudge strokes");
  assert.equal(mat.ops.filter((op) => op[0] === "scale" && op[1] >= 10 && op[2] >= 50).length, 0);

  // Back paints blue-gold seal strip, warm-gold wax seal, and concise Greek 2-card test copy.
  const back = makeCtx();
  isolated(back.c, null, { x: 0, y: 0, w: 139, h: 278 }, pack.SERIES[0], { shadow: false, back: true });
  assert.equal(back.c.globalAlpha, 1);
  assert.ok(back.ops.some((op) => op[0] === "fillRect" && op[3] === 139 && Math.abs(op[2] - 36) < 1 && Math.abs(op[4] - 20.85) < 0.5));
  assert.ok(back.ops.some((op) => op[0] === "arc"));
  const backTexts = back.ops.filter((op) => op[0] === "fillText").map((op) => op[1]);
  assert.ok(backTexts.includes("每日角色"));
  assert.ok(!backTexts.includes("今天先不当自己了"), "packet back must not duplicate hero slogan 今天先不当自己了");
  assert.ok(backTexts.includes("希腊神话角色卡包"));
  assert.ok(backTexts.includes("雅典娜 · 普绪克与厄洛斯"));
  assert.ok(backTexts.includes("希腊神话"));
  assert.ok(backTexts.includes("九张盲抽 · 翻一张"));
  assert.ok(backTexts.includes("每天抽一张 · 扮演这个角色"));
  assert.ok(!backTexts.some((t) => /扮演[他她]/.test(t)), "packet back slogan is gender-neutral");
  assert.ok(backTexts.includes("每日一抽"));
  assert.ok(!backTexts.some((t) => /测试|stub|童话弹|18/.test(t)), "packet back uses pure player copy without internal jargon");

  // Directional studio foil lighting: top-left lit -> translucent center -> marine shadow + warm gold bounce, top seal brighter than bottom seal, hover angle-responsive sheen.
  const grads = [];
  const lightCtx = new Proxy({
    globalAlpha: 1,
    save() {},
    restore() {},
    createLinearGradient: (...args) => { const st = []; grads.push([args, st]); return { addColorStop: (...s) => st.push(s) }; },
    createRadialGradient: () => ({ addColorStop() {} }),
  }, { get: (o, key) => (key in o ? o[key] : () => {}) });
  isolated(lightCtx, image, { x: 0, y: 0, w: 139, h: 278 }, pack.SERIES[0], { shadow: false });
  assert.ok(grads.some(([a, st]) => a[0] > 0 && a[0] < 10 && a[2] > 130 && a[3] > 240 && st.length >= 5), "inner body has restrained diagonal light-to-shadow gradient");
  const topSeal = grads.find(([a, st]) => a[0] === 0 && a[1] === 0 && a[2] === 0 && Math.abs(a[3] - 278 * 0.08) < 1 && /^#[0-9a-f]{6}$/i.test(st[0]?.[1] || ""));
  const botSeal = grads.find(([a, st]) => a[0] === 0 && Math.abs(a[1] - 278 * 0.90) < 1 && a[2] === 0 && Math.abs(a[3] - 278) < 1 && /^#[0-9a-f]{6}$/i.test(st[0]?.[1] || ""));
  assert.ok(topSeal && botSeal && parseInt(topSeal[1][0][1].slice(5, 7), 16) > parseInt(botSeal[1][0][1].slice(5, 7), 16) + 20, "top seal is visibly brighter than bottom seal");
  const hoverCountBefore = grads.length;
  surface.draw(lightCtx, image, { x: 0, y: 0, w: 139, h: 278 }, pack.SERIES[0], { shadow: false, pose: { rx: 8, ry: -10, mx: 0.2, my: 0.2, glow: 1 } });
  const hoverCountMid = grads.length;
  surface.draw(lightCtx, image, { x: 0, y: 0, w: 139, h: 278 }, pack.SERIES[0], { shadow: false, pose: { rx: -8, ry: 10, mx: 0.8, my: 0.8, glow: 1 } });
  assert.ok(hoverCountMid > hoverCountBefore && grads.length > hoverCountMid, "hover pose emits angle-responsive foil lighting gradients");
});

test("reveal stage and today card back use exclusive/unified card-back without code-drawn motto or legacy cream panel", () => {
  const shared = JSON.parse(fs.readFileSync(path.join(__dirname, "../shared/roles.json"), "utf8"));
  const roleLines = require("../game/js/role-lines.js");
  const draw = require("../game/js/draw.js");
  const env = require("../game/js/env.js");
  const win = () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778 } });
  env.setWx({ getWindowInfo: win, getSystemInfoSync: win });
  const textOps = [];
  const filledGradientStops = [];
  const stack = [];
  const ctx = new Proxy({
    globalAlpha: 1,
    fillStyle: null,
    save() { stack.push(this.globalAlpha); },
    restore() { this.globalAlpha = stack.pop() ?? 1; },
    measureText: (s) => ({ width: Array.from(String(s)).length * 6 }),
    createLinearGradient: () => {
      const stops = [];
      return { stops, addColorStop: (...s) => stops.push(s[1]) };
    },
    createRadialGradient: () => ({ addColorStop() {} }),
    fill() { if (this.fillStyle && Array.isArray(this.fillStyle.stops)) filledGradientStops.push(...this.fillStyle.stops); },
    fillRect() { if (this.fillStyle && Array.isArray(this.fillStyle.stops)) filledGradientStops.push(...this.fillStyle.stops); },
    fillText: (...args) => textOps.push(args),
  }, { get: (o, k) => (k in o ? o[k] : () => {}) });
  draw.init({ width: 750, height: 1624, getContext: () => ctx });
  const vp = env.viewport();

  // Check packview reveal renders new copy + role reveal quote.
  const packview = require("../game/js/packview.js");
  const athena = shared.roles.find((r) => r.id === "athena");
  const psycheeros = shared.roles.find((r) => r.id === "psycheeros");
  textOps.length = 0;
  animation.withTime(BASE + pack.REVEAL_FOCUS_MS + 10, () => {
    packview.render(vp, { offer: [], draw: { role: athena }, anim: { kind: "reveal", at: BASE, series: "joy" } });
  });
  const revealStrs = textOps.map((op) => op[0]);
  assert.ok(revealStrs.includes("今天你是" + athena.name));
  assert.ok(revealStrs.includes("点一下，开始今天"));
  assert.ok(revealStrs.join("").includes(roleLines.revealOf(athena)));

  // Check today-card front and back (direct paintFace fallback path without offscreen canvas).
  const layout = require("../game/js/layout.js");
  const todayCard = require("../game/js/today-card.js");
  for (const role of [athena, psycheeros]) {
    todayCard.reset();
    const state = { status: "ready", tab: "today", draw: { date: "2026-12-21", seed: role.id, role, tasks: [] }, anim: { kind: "" }, scroll: 0 };
    textOps.length = 0;
    const topRes = animation.withTime(BASE, () => todayCard.render(vp, state));
    const frontStrs = textOps.map((op) => op[0]);
    assert.ok(frontStrs.some((s) => s.includes("按住看反光 · 点一下翻面")), `missing unified front hint for ${role.id}`);
    assert.ok(!frontStrs.join("").includes(roleLines.todayOf(role)), `first screen (scroll=0) keeps task panel below fold for ${role.id}`);
    assert.equal(topRes.zones.find((z) => z.id === "today-task"), undefined, `no task hit zone on first screen for ${role.id}`);
    const maxScroll = Math.max(0, topRes.contentH - layout.contentH(vp));
    assert.ok(maxScroll > 0, `scroll range exposes task panel below fold for ${role.id}`);
    textOps.length = 0;
    animation.withTime(BASE, () => todayCard.render(vp, { ...state, scroll: maxScroll }));
    const scrolledFrontStrs = textOps.map((op) => op[0]);
    assert.ok(scrolledFrontStrs.join("").includes(roleLines.todayOf(role)), `missing scrolled front today line for ${role.id}`);
    assert.ok(!scrolledFrontStrs.join("").includes("For the one who doesn"), `task panel must not duplicate motto on front for ${role.id}`);
    assert.ok(!scrolledFrontStrs.join("").includes("心有所向"), `task panel must not duplicate Chinese motto on front for ${role.id}`);

    // Flip to back: render with hint:false to inspect strictly card-back face drawing (no page hint/task panel).
    animation.withTime(BASE, () => todayCard.flip());
    textOps.length = 0;
    filledGradientStops.length = 0;
    animation.withTime(BASE + todayCard.TURN_MS, () => todayCard.render(vp, state, { hint: false }));
    const backFaceStrs = textOps.map((op) => op[0]);
    const backFaceJoined = backFaceStrs.join(" ");
    // Deep-blue glass placeholder from cardback.js (never old cream panel #f8f4e9 / #eee7d8).
    assert.ok(filledGradientStops.includes("#152c52") && filledGradientStops.includes("#0e1d3b"), `back uses cardback deep-blue fallback for ${role.id}`);
    assert.ok(!filledGradientStops.includes("#f8f4e9") && !filledGradientStops.includes("#eee7d8"), `legacy cream gradient removed for ${role.id}`);
    for (const banned of ["今天这位", "人物小记", "今天可以试试", "人物一句", "每日角色", role.name, role.tagline, role.intro, "For the one who doesn", "心有所向"]) {
      assert.ok(!backFaceJoined.includes(banned), `text "${banned}" must not be drawn over ${role.id} back`);
    }
    assert.equal(backFaceStrs.length, 0, `${role.id} back draws zero fillText overlay (motto is baked into exclusive back image)`);

    // With normal page chrome (hint enabled) scrolled to bottom: flip hint + task panel render cleanly below card without code-drawn motto.
    textOps.length = 0;
    animation.withTime(BASE + todayCard.TURN_MS, () => todayCard.render(vp, { ...state, scroll: maxScroll }));
    const pageStrs = textOps.map((op) => op[0]);
    assert.ok(pageStrs.includes("点一下翻回正面"), `missing back flip hint for ${role.id}`);
    assert.ok(pageStrs.join("").includes(roleLines.lineOf(role)), `task panel line still shown after scrolling for ${role.id}`);
    assert.equal(pageStrs.filter((s) => s.includes("心有所向") || s.includes("For the one who doesn")).length, 0, `${role.id} never draws fillText motto on back or task panel`);
  }
  todayCard.reset();
});

test("today-card back renders exclusive back-psyche-eros.jpg for psycheeros and unified card-back-greek.jpg for athena without fillText motto, invalidating cached surface on late load", () => {
  const shared = JSON.parse(fs.readFileSync(path.join(__dirname, "../shared/roles.json"), "utf8"));
  const psycheeros = shared.roles.find((r) => r.id === "psycheeros");
  const athena = shared.roles.find((r) => r.id === "athena");
  const draw = require("../game/js/draw.js");
  const env = require("../game/js/env.js");
  const win = () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778 } });

  function runWithMode(useOffscreen) {
    const requests = [];
    const mainDrawImages = [];
    const mainTexts = [];
    const offCanvases = [];
    function makeCtx(drawLog, textLog, gradLog) {
      const stack = [];
      return new Proxy({
        globalAlpha: 1,
        save() { stack.push(this.globalAlpha); },
        restore() { this.globalAlpha = stack.pop() ?? 1; },
        measureText: (s) => ({ width: Array.from(String(s)).length * 6 }),
        createLinearGradient: () => ({ addColorStop: (...s) => gradLog && gradLog.push(s[1]) }),
        createRadialGradient: () => ({ addColorStop() {} }),
        drawImage: (...args) => drawLog.push(args),
        fillText: (...args) => textLog.push(args),
      }, { get: (o, k) => (k in o ? o[k] : () => {}) });
    }
    const mainCtx = makeCtx(mainDrawImages, mainTexts, null);
    const mainCanvas = { width: 750, height: 1624, getContext: () => mainCtx };
    const wx = {
      getWindowInfo: win,
      getSystemInfoSync: win,
      createImage: () => {
        const img = { width: 512, height: 768 };
        Object.defineProperty(img, "src", { set(src) { img.source = src; requests.push(img); } });
        return img;
      },
    };
    if (useOffscreen) {
      wx.createOffscreenCanvas = ({ width, height }) => {
        const draws = [], texts = [], grads = [];
        const c = makeCtx(draws, texts, grads);
        const cv = { width, height, draws, texts, grads, getContext: () => c };
        offCanvases.push(cv);
        return cv;
      };
    }
    env.setWx(wx);
    env.refreshMetrics();
    draw.init(mainCanvas);
    for (const mod of ["assets", "cardback", "cardface", "holo-card", "parallax-card", "today-card"]) {
      delete require.cache[require.resolve("../game/js/" + mod + ".js")];
    }
    const todayCard = require("../game/js/today-card.js");
    const vp = env.viewport();
    const state = { status: "ready", tab: "today", draw: { date: "2026-12-21", seed: "cb-1", role: psycheeros, tasks: [] }, anim: { kind: "" } };

    // Flip to back while back-psyche-eros.jpg and unified card-back-greek.jpg are still loading.
    animation.withTime(BASE, () => {
      todayCard.render(vp, state, { hint: false });
      todayCard.flip();
    });
    mainDrawImages.length = 0;
    mainTexts.length = 0;
    const offBeforeFlip = offCanvases.length;
    animation.withTime(BASE + todayCard.TURN_MS, () => todayCard.render(vp, state, { hint: false }));
    const psycheBackReq = requests.find((r) => r.source === "https://roles-api.keyseek.online/cards/back-psyche-eros.jpg");
    const sharedBackReq = requests.find((r) => r.source === "https://roles-api.keyseek.online/cards/card-back-greek.jpg");
    assert.ok(psycheBackReq, `mode=${useOffscreen ? "offscreen" : "direct"} requests back-psyche-eros.jpg for psycheeros back`);
    assert.ok(sharedBackReq, `mode=${useOffscreen ? "offscreen" : "direct"} falls back to shared card-back-greek.jpg while exclusive back loads`);

    if (useOffscreen) {
      assert.equal(offCanvases.length, offBeforeFlip + 1, "caches back surface on first back render");
      const firstBack = offCanvases[offCanvases.length - 1];
      assert.equal(firstBack.draws.filter((d) => d[0] === psycheBackReq || d[0] === sharedBackReq).length, 0, "placeholder before load does not draw unloaded images");
      assert.ok(firstBack.grads.includes("#152c52"), "placeholder uses deep-blue glass gradient");
      assert.equal(firstBack.texts.length, 0, "psycheeros back placeholder never draws fillText motto");

      // Second frame before load reuses cached back surface (no extra allocation).
      const countBeforeReuse = offCanvases.length;
      animation.withTime(BASE + todayCard.TURN_MS + 16, () => todayCard.render(vp, state, { hint: false }));
      assert.equal(offCanvases.length, countBeforeReuse, "cached back surface is reused before image loads");

      // Shared back arriving first updates cache from gradient -> shared fallback.
      sharedBackReq.onload();
      animation.withTime(BASE + todayCard.TURN_MS + 24, () => todayCard.render(vp, state, { hint: false }));
      assert.equal(offCanvases.length, countBeforeReuse + 1, "shared back load updates fallback surface while exclusive back is pending");
      assert.ok(offCanvases[offCanvases.length - 1].draws.some((d) => d[0] === sharedBackReq), "draws shared back while exclusive back is still loading");
      assert.equal(offCanvases[offCanvases.length - 1].texts.length, 0, "zero fillText over shared fallback");

      // Late exclusive back load invalidates cached back surface again and paints back-psyche-eros.jpg with zero fillText.
      const countBeforeExclusive = offCanvases.length;
      psycheBackReq.onload();
      animation.withTime(BASE + todayCard.TURN_MS + 32, () => todayCard.render(vp, state, { hint: false }));
      assert.equal(offCanvases.length, countBeforeExclusive + 1, "exclusive back load invalidates cached back surface and repaints");
      const loadedBack = offCanvases[offCanvases.length - 1];
      assert.ok(loadedBack.draws.some((d) => d[0] === psycheBackReq), "rebuilt back surface draws exclusive back-psyche-eros.jpg");
      assert.equal(loadedBack.texts.length, 0, "psycheeros exclusive back draws zero fillText motto");

      // Athena back uses unified card-back-greek.jpg with zero text.
      todayCard.reset();
      const athenaState = { status: "ready", tab: "today", draw: { date: "2026-12-21", seed: "cb-2", role: athena, tasks: [] }, anim: { kind: "" } };
      animation.withTime(BASE + 2000, () => {
        todayCard.render(vp, athenaState, { hint: false });
        todayCard.flip();
      });
      animation.withTime(BASE + 2000 + todayCard.TURN_MS, () => todayCard.render(vp, athenaState, { hint: false }));
      const athenaBack = offCanvases[offCanvases.length - 1];
      assert.ok(athenaBack.draws.some((d) => d[0] === sharedBackReq), "athena back draws unified card-back-greek.jpg");
      assert.equal(athenaBack.draws.filter((d) => d[0] === psycheBackReq).length, 0, "athena back never draws psycheeros exclusive back");
      assert.equal(athenaBack.texts.length, 0, "athena back draws zero text over card-back-greek.jpg");
    } else {
      assert.equal(mainDrawImages.filter((d) => d[0] === psycheBackReq || d[0] === sharedBackReq).length, 0);
      assert.equal(mainTexts.length, 0, "direct paintFace path draws zero fillText motto before load");

      // Direct paintFace path draws loaded exclusive back-psyche-eros.jpg on next frame with zero fillText.
      sharedBackReq.onload();
      psycheBackReq.onload();
      mainDrawImages.length = 0;
      mainTexts.length = 0;
      animation.withTime(BASE + todayCard.TURN_MS + 32, () => todayCard.render(vp, state, { hint: false }));
      assert.ok(mainDrawImages.some((d) => d[0] === psycheBackReq), "direct paintFace path draws exclusive back-psyche-eros.jpg");
      assert.equal(mainTexts.length, 0, "direct paintFace path draws zero fillText motto over back-psyche-eros.jpg");

      // Direct paintFace path for athena draws unified card-back-greek.jpg and zero text.
      todayCard.reset();
      const athenaState = { status: "ready", tab: "today", draw: { date: "2026-12-21", seed: "cb-3", role: athena, tasks: [] }, anim: { kind: "" } };
      animation.withTime(BASE + 2000, () => {
        todayCard.render(vp, athenaState, { hint: false });
        todayCard.flip();
      });
      mainDrawImages.length = 0;
      mainTexts.length = 0;
      animation.withTime(BASE + 2000 + todayCard.TURN_MS, () => todayCard.render(vp, athenaState, { hint: false }));
      assert.ok(mainDrawImages.some((d) => d[0] === sharedBackReq), "direct paintFace path draws unified card-back-greek.jpg for athena");
      assert.equal(mainTexts.length, 0, "direct paintFace path draws zero text for athena");
    }
    todayCard.reset();
  }

  runWithMode(true);
  runWithMode(false);
});

test("today page task area renders v2 line/task without motto duplication below card, keeps short viewports readable, and persists checkmark toggle by date+roleId", () => {
  const shared = JSON.parse(fs.readFileSync(path.join(__dirname, "../shared/roles.json"), "utf8"));
  const roleLines = require("../game/js/role-lines.js");
  const config = require("../game/js/config.js");
  const draw = require("../game/js/draw.js");
  const env = require("../game/js/env.js");
  const layout = require("../game/js/layout.js");
  const todayCard = require("../game/js/today-card.js");
  const cardback = require("../game/js/cardback.js");

  // 1. Unified Greek card-back & exclusive Psyche back filenames + v2 copy assertions.
  assert.equal(config.CARD_FILES.cardBack, "card-back-greek.jpg");
  assert.equal(config.CARD_FILES.backPsycheeros, "back-psyche-eros.jpg");
  assert.equal(roleLines.lineOf("psycheeros"), "心里挑个人，今天的事就当做给他看。");
  assert.equal(
    roleLines.taskOf("psycheeros"),
    "心里选定一个人，今晚睡前默默做完一件拖了很久的正事，别发朋友圈。"
  );
  assert.equal(roleLines.mottoOf("psycheeros"), "For the one who doesn't know. 心有所向，行有所往。");
  assert.equal(roleLines.lineOf("athena"), "别光在脑子里想了，真动手干一件。");
  assert.equal(
    roleLines.taskOf("athena"),
    "把最近拖着没办的一件事写下来，今晚九点前先动手做完第一步。"
  );
  assert.equal(roleLines.mottoOf("athena"), "");

  // 2. Local storage persistence keyed by date + roleId, isolated per date and per role.
  const storage = new Map();
  const win = () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778 } });
  env.setWx({
    getWindowInfo: win,
    getSystemInfoSync: win,
    getStorageSync: (k) => (storage.has(k) ? storage.get(k) : ""),
    setStorageSync: (k, v) => storage.set(k, String(v)),
    removeStorageSync: (k) => storage.delete(k),
  });
  const textOps = [];
  const stack = [];
  const ctx = new Proxy({
    globalAlpha: 1,
    save() { stack.push(this.globalAlpha); },
    restore() { this.globalAlpha = stack.pop() ?? 1; },
    measureText: (s) => ({ width: Array.from(String(s)).length * 10 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    fillText: (...args) => textOps.push(args),
  }, { get: (o, k) => (k in o ? o[k] : () => {}) });
  draw.init({ width: 750, height: 1624, getContext: () => ctx });

  // Card back never overlays any text (neither 希腊弹 nor motto).
  textOps.length = 0;
  cardback.paint(20, 40, 160, 240, 14, 1);
  assert.equal(textOps.length, 0, "cardback.paint never overlays text");

  // Task completion toggles cleanly and isolates across dates and roles.
  assert.equal(todayCard.isTaskDone("2026-12-21", "psycheeros"), false);
  assert.equal(todayCard.toggleTaskDone("2026-12-21", "psycheeros"), true);
  assert.equal(todayCard.isTaskDone("2026-12-21", "psycheeros"), true);
  assert.equal(storage.get(todayCard.taskDoneKey("2026-12-21", "psycheeros")), "1");
  assert.equal(todayCard.isTaskDone("2026-12-22", "psycheeros"), false, "different date is independent");
  assert.equal(todayCard.isTaskDone("2026-12-21", "athena"), false, "different role is independent");
  assert.equal(todayCard.toggleTaskDone("2026-12-21", "psycheeros"), false);
  assert.equal(todayCard.isTaskDone("2026-12-21", "psycheeros"), false);

  // 3. Today page keeps first screen purely for appreciating large centered card; task panel sits below fold and becomes fully visible/clickable when scrolled across normal & short viewports.
  const psycheeros = shared.roles.find((r) => r.id === "psycheeros");
  const athena = shared.roles.find((r) => r.id === "athena");
  for (const height of [540, 667, 812]) {
    const vp = { width: 375, height, safeTop: height >= 800 ? 44 : 20, safeBottom: height >= 800 ? 34 : 0 };
    const viewH = layout.contentH(vp), contentTop = layout.contentTop(vp), contentBottom = layout.contentBottom(vp);
    const legacyCardH = Math.max(216, Math.min(348, viewH - 216));
    for (const role of [psycheeros, athena]) {
      todayCard.reset();
      const baseState = { status: "ready", tab: "today", draw: { date: "2026-12-21", seed: role.id, role, tasks: [] }, anim: { kind: "" }, scroll: 0 };
      textOps.length = 0;
      const topRes = animation.withTime(BASE, () => todayCard.render(vp, baseState));
      const cardRect = todayCard.rect(vp);
      assert.ok(cardRect.h > legacyCardH, `card height at h=${height} (${cardRect.h}) must exceed legacy reserved height (${legacyCardH})`);
      assert.ok(cardRect.y >= contentTop && cardRect.y + cardRect.h < contentBottom, `card fits inside content area at h=${height}`);
      assert.equal(topRes.zones.find((z) => z.id === "today-task"), undefined, `first screen (scroll=0) must not expose today-task hit zone at h=${height}`);
      const topJoined = textOps.map((op) => op[0]).join("");
      assert.ok(!topJoined.includes(roleLines.lineOf(role)), `first screen (scroll=0) must not render task line for ${role.id} at h=${height}`);
      const maxScroll = topRes.contentH - viewH;
      assert.ok(maxScroll > 0, `today page must expose scroll range for task panel at h=${height}`);

      // Scroll to bottom: full v2 line + task panel visible inside viewport and clickable.
      textOps.length = 0;
      const botRes = animation.withTime(BASE, () => todayCard.render(vp, { ...baseState, scroll: maxScroll }));
      const joined = textOps.map((op) => op[0]).join("");
      assert.ok(joined.includes(roleLines.lineOf(role)), `missing v2 line after scroll for ${role.id} at h=${height}`);
      assert.ok(joined.includes(roleLines.taskOf(role)), `missing full v2 task after scroll for ${role.id} at h=${height}`);
      assert.ok(!joined.includes("For the one who doesn"), `task area must not duplicate motto for ${role.id} at h=${height}`);
      assert.ok(!joined.includes("心有所向"), `task area must not duplicate Chinese motto for ${role.id} at h=${height}`);
      assert.ok(textOps.some((op) => op[0] === "点此打勾"), `unchecked status shown after scroll for ${role.id}`);
      const taskZone = botRes.zones.find((z) => z.id === "today-task");
      assert.ok(taskZone && taskZone.rect.h > 0, `clickable today-task zone present after scroll at h=${height}`);
      assert.ok(taskZone.rect.y >= contentTop && taskZone.rect.y + taskZone.rect.h <= contentBottom, `scrolled task zone stays strictly within [contentTop, contentBottom] at h=${height}`);
      assert.ok(taskZone.rect.y > cardRect.y - maxScroll + cardRect.h, `task panel sits below scrolled card at h=${height}`);
    }
  }

  // 4. Wiring through app.js: vertical drag on card scrolls to task panel (while horizontal drag keeps holo), clicking today-task toggles storage & label, and downward drag scrolls back up.
  const app = require("../game/js/app.js");
  const store = require("../game/js/store.js");
  todayCard.reset();
  env.refreshMetrics();
  Object.assign(store.state, {
    tab: "today",
    status: "ready",
    date: "2026-12-21",
    draw: { date: "2026-12-21", seed: "pe-click", role: psycheeros, tasks: [] },
    offer: [],
    anim: { kind: "", at: 0, series: "" },
    selected: null,
    scroll: 0,
    scrollMax: 0,
  });
  app.setCanvas({ width: 750, height: 1624, getContext: () => ctx });
  textOps.length = 0;
  app.render(BASE);
  const vp812 = env.viewport();
  const r812 = todayCard.rect(vp812);
  assert.ok(store.state.scrollMax > 0, "app.render computes positive scrollMax for today page");
  assert.equal(animation.withTime(BASE, () => todayCard.render(vp812, store.state)).zones.find((z) => z.id === "today-task"), undefined, "task zone absent before scrolling");

  // Horizontal drag on card stays in holo mode without scrolling.
  const cx = r812.x + r812.w / 2, cy = r812.y + r812.h / 2;
  animation.withTime(BASE + 10, () => {
    app.onTouchStart({ touches: [{ identifier: 1, clientX: cx, clientY: cy }] });
    app.onTouchMove({ touches: [{ identifier: 1, clientX: cx + 60, clientY: cy + 10 }] });
    app.render(BASE + 26);
  });
  assert.equal(store.state.scroll, 0, "horizontal drag on card does not scroll page");
  assert.ok(todayCard.snapshot().holo.tiltY > 0, "horizontal drag still drives holo tilt");
  animation.withTime(BASE + 30, () => {
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 1, clientX: cx + 60, clientY: cy + 10 }] });
  });
  animation.withTime(BASE + 500, () => app.render(BASE + 500));
  assert.equal(todayCard.snapshot().back, false, "horizontal drag release does not flip");

  // Vertical upward drag starting directly on the card transitions to page scroll and reveals task panel.
  animation.withTime(BASE + 600, () => {
    app.onTouchStart({ touches: [{ identifier: 2, clientX: cx, clientY: cy }] });
    app.onTouchMove({ touches: [{ identifier: 2, clientX: cx + 4, clientY: cy - 260 }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 2, clientX: cx + 4, clientY: cy - 260 }] });
    app.render(BASE + 616);
  });
  assert.equal(store.state.scroll, store.state.scrollMax, "vertical upward drag on card scrolls smoothly to task panel bottom");
  assert.equal(todayCard.snapshot().back, false, "vertical scroll drag does not flip card");
  assert.equal(todayCard.snapshot().dragging, false, "vertical scroll handoff releases card drag state");

  const resScrolled = animation.withTime(BASE + 616, () => todayCard.render(vp812, store.state));
  const tz = resScrolled.zones.find((z) => z.id === "today-task");
  assert.ok(tz && tz.rect.y >= layout.contentTop(vp812) && tz.rect.y + tz.rect.h <= layout.contentBottom(vp812));
  assert.equal(todayCard.isTaskDone("2026-12-21", "psycheeros"), false);
  app.dispatch(tz.rect.x + tz.rect.w / 2, tz.rect.y + tz.rect.h / 2);
  assert.equal(todayCard.isTaskDone("2026-12-21", "psycheeros"), true);
  textOps.length = 0;
  app.render(BASE + 632);
  assert.ok(textOps.some((op) => String(op[0]).startsWith("已完成")), "checked status rendered after click");
  app.dispatch(tz.rect.x + tz.rect.w / 2, tz.rect.y + tz.rect.h / 2);
  assert.equal(todayCard.isTaskDone("2026-12-21", "psycheeros"), false);
  textOps.length = 0;
  app.render(BASE + 648);
  assert.ok(textOps.some((op) => op[0] === "点此打勾"), "unchecked status rendered after second click");

  // Vertical downward drag on the visible lower portion of the scrolled card scrolls back up to top.
  const scrolledCardMidY = r812.y - store.state.scroll + r812.h * 0.75;
  animation.withTime(BASE + 700, () => {
    app.onTouchStart({ touches: [{ identifier: 3, clientX: cx, clientY: scrolledCardMidY }] });
    app.onTouchMove({ touches: [{ identifier: 3, clientX: cx, clientY: scrolledCardMidY + 260 }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 3, clientX: cx, clientY: scrolledCardMidY + 260 }] });
    app.render(BASE + 716);
  });
  assert.equal(store.state.scroll, 0, "vertical downward drag on scrolled card returns to top");

  // Mouse wheel (scrollOnly) over card scrolls without arming card drag or flip.
  animation.withTime(BASE + 800, () => {
    app.onTouchStart({ touches: [{ identifier: 4, clientX: cx, clientY: cy }], scrollOnly: true });
    app.onTouchMove({ touches: [{ identifier: 4, clientX: cx, clientY: cy - 80 }], scrollOnly: true });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 4, clientX: cx, clientY: cy - 80 }], scrollOnly: true });
    app.render(BASE + 816);
  });
  assert.equal(store.state.scroll, 80, "scrollOnly wheel gesture scrolls page over card");
  assert.equal(todayCard.snapshot().back, false, "scrollOnly wheel gesture does not flip card");
  todayCard.reset();
});

test("tearStripPose detaches cleanly, flips early to silver back, arcs upper-right with a gravity-droop tail, and mirrors left swipes", () => {
  const layout = require("../game/js/layout.js");
  const packview = require("../game/js/packview.js");
  const flyMs = packview.TEAR_STRIP_FLY_MS;
  assert.ok(flyMs >= 700 && flyMs <= 900, "strip fling duration should be 700-900ms, got " + flyMs);

  for (const vp of [
    { width: 375, height: 812, safeTop: 44, safeBottom: 34 },
    { width: 375, height: 540, safeTop: 0, safeBottom: 0 },
  ]) {
    const packet = pack.tearRect(layout.contentTop(vp), vp);
    // Interactive pre-threshold peel already exhibits curl and twist (not a rigid flat plank).
    const peelMid = packview.tearStripPose(packet, 0.5, 1, 0, false, 4, false);
    assert.equal(peelMid.active, true);
    assert.ok(peelMid.curl >= 0.14, "pre-threshold peel should curl noticeably");
    assert.ok(peelMid.twist >= 0.12, "pre-threshold peel should lift free end with twist");

    // Exact handoff continuity from p=1 interactive peel to detached t=0.
    const peelEnd = packview.tearStripPose(packet, 1, 1, 0, false, 8, false);
    const launch = packview.tearStripPose(packet, 1, 1, 0, true, 8, false);
    assert.equal(peelEnd.active, true);
    assert.equal(launch.active, true);
    for (const k of ["x", "y", "rotDeg", "rollRad", "curl", "twist", "droop", "scaleX", "scaleY", "skewX", "back", "opacity"]) {
      assert.ok(Math.abs(Number(launch[k]) - Number(peelEnd[k])) < 1e-9, `handoff mismatch on ${k}: ${launch[k]} vs ${peelEnd[k]}`);
    }

    // Default / right swipe arcs cleanly up and right (never dropping down across the archway or title typography),
    // flips promptly onto brushed dark-silver foil back inside upper-right viewport, and exits cleanly off right edge.
    const seamY = packet.y + packet.h * (46.5 / 278);
    let prevX = launch.x;
    let prevRot = launch.rotDeg;
    let sawBackInFrame = false;
    let stayedBackAfterFlip = true;
    let flippedOnce = false;
    let sawSkew = false;
    let visibleFrames = 0;
    for (let ms = 16; ms < flyMs; ms += 16) {
      const f = packview.tearStripPose(packet, 1, 1, ms, true, 8, false);
      assert.equal(f.active, true);
      assert.equal(f.offscreen, false);
      if (ms / flyMs < 0.85) {
        assert.equal(f.opacity, 1, `strip must stay fully opaque without premature fade at ${ms}ms`);
      } else {
        assert.ok(f.opacity >= 0.25 && f.opacity <= 1, `strip keeps soft tail opacity near screen edge at ${ms}ms`);
      }
      assert.ok(f.x > prevX, `strip x must move rightward along swipe momentum at ${ms}ms`);
      assert.ok(f.rotDeg > prevRot, `strip rotDeg must rotate smoothly outward at ${ms}ms`);
      assert.ok(f.y <= seamY + 12, `strip must stay above archway and title instead of dropping across packet at ${ms}ms, got y=${f.y} vs seamY=${seamY}`);
      assert.ok(f.curl >= peelEnd.curl - 1e-9 && f.curl <= 1 + 1e-9);
      assert.ok(f.twist >= peelEnd.twist - 1e-9 && f.twist <= 1 + 1e-9);
      assert.ok(f.scaleY >= 0.44 - 1e-9 && f.scaleY <= 1 + 1e-9);
      if (f.x > 0 && f.x < layout.W && f.y > 0) visibleFrames++;
      if (f.back) flippedOnce = true;
      else if (flippedOnce) stayedBackAfterFlip = false;
      if (f.back && f.x > 0 && f.x < layout.W && f.y > 0) sawBackInFrame = true;
      if (Math.abs(f.skewX) > 0.08) sawSkew = true;
      prevX = f.x;
      prevRot = f.rotDeg;
    }
    const atMid = packview.tearStripPose(packet, 1, 1, 260, true, 8, false);
    const atTail = packview.tearStripPose(packet, 1, 1, flyMs - 60, true, 8, false);
    assert.ok(atMid.x > launch.x + 80 && atMid.y < launch.y, `strip arcs cleanly upper-right above mouth at 260ms, got (${atMid.x}, ${atMid.y})`);
    assert.ok(atTail.y > atMid.y && atTail.droop > 0.7, "strip has a gentle gravity-droop tail after clearing packet");
    assert.equal(flyMs, 780, "detached strip clears cleanly in 780ms");
    assert.ok(visibleFrames >= 14, `strip remains visibly inside upper-right viewport while flipping, got ${visibleFrames} frames`);
    assert.equal(sawBackInFrame, true, "strip should visibly flip over to show brushed foil back while inside viewport");
    assert.equal(stayedBackAfterFlip, true, "strip stays foil-back through its upper-right exit");
    assert.equal(sawSkew, true, "strip should carry aerodynamic skew while flying");

    // Fully exits viewport right edge by flyMs and stops drawing.
    const end = packview.tearStripPose(packet, 1, 1, flyMs, true, 8, false);
    assert.equal(end.active, false);
    assert.equal(end.offscreen, true);
    assert.equal(end.back, true);
    assert.ok(end.x > layout.W + packet.w * 0.45, `strip must exit right edge, got x=${end.x}`);
    assert.ok(end.y <= seamY + 24, `strip stays well clear of lower packet title through exit, got y=${end.y}`);
  }

  // Left swipe mirrors cleanly to upper-left off left edge.
  const vp = { width: 375, height: 812, safeTop: 44, safeBottom: 34 };
  const packet = pack.tearRect(layout.contentTop(vp), vp);
  const leftStart = packview.tearStripPose(packet, 1, -1, 0, true, -8, false);
  const leftMid = packview.tearStripPose(packet, 1, -1, 260, true, -8, false);
  const leftEnd = packview.tearStripPose(packet, 1, -1, flyMs, true, -8, false);
  assert.ok(leftMid.x < leftStart.x && leftMid.y < leftStart.y);
  assert.ok(leftMid.rotDeg < leftStart.rotDeg);
  assert.ok(leftEnd.x < -packet.w * 0.45);

  // Reduced motion glides off-screen gently to upper-right without rapid 3D tumble or skew.
  const redStart = packview.tearStripPose(packet, 1, 1, 0, true, 8, true);
  const redMid = packview.tearStripPose(packet, 1, 1, 260, true, 8, true);
  assert.equal(redMid.active, true);
  assert.equal(redMid.opacity, 1);
  assert.equal(redMid.rollRad, 0);
  assert.equal(redMid.back, false);
  assert.equal(redMid.skewX, 0);
  assert.ok(redMid.x > redStart.x && redMid.y < redStart.y);
});

test("both PAG and Canvas fallback render the curling upper-right flying strip above seam flash while keeping seam blue line and flash", () => {
  const layout = require("../game/js/layout.js");
  const tearTemplate = require("../game/js/pag-tear-template.js");
  const packetSurface = require("../game/js/packet-surface.js");
  const tearFlight = require("../game/js/tear-flight.js");
  const ops = [];
  const events = [];
  const saved = [];
  const ctx = {
    globalAlpha: 0.9,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    save() { saved.push(this.globalAlpha); },
    restore() { this.globalAlpha = saved.pop(); },
    translate(x, y) { ops.push(["translate", x, y, this.globalAlpha]); },
    rotate(rad) { ops.push(["rotate", rad]); },
    transform(a, b, c, d, e, f) { ops.push(["transform", a, b, c, d, e, f]); },
    scale(sx, sy) { ops.push(["scale", sx, sy]); },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo(...args) { ops.push(["quad", ...args]); },
    closePath() {},
    clip() {},
    rect() {},
    fillRect() {},
    stroke() { ops.push(["stroke", this.strokeStyle, this.globalAlpha]); },
    fill() { ops.push(["fill", this.fillStyle, this.globalAlpha]); },
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  const noop = () => {};
  let packetDraws = 0;
  const packview = loadModule("game/js/packview.js", {
    "./draw.js": { getCtx: () => ctx, text: noop, image: () => false, fillGradientRect: noop, gradient: () => ({}) },
    "./theme.js": { bodyBright: "#000" },
    "./layout.js": layout,
    "./pack.js": pack,
    "./assets.js": { pack: () => null, cardBack: () => null },
    "./animation.js": animation,
    "./effects.js": {
      halo: noop,
      sweep: noop,
      burst: noop,
      tearLine: (seam, p, dir, o) => { events.push({ kind: "line", p, dir, alpha: o.alpha }); ops.push(["effect-line"]); },
      tearFlash: (seam, p) => { events.push({ kind: "flash", p }); ops.push(["effect-flash"]); },
    },
    "./pag-reveal.js": { paint: () => false },
    "./pag-tear.js": { paint: () => { events.push({ kind: "pag" }); return true; } },
    "./pag-tear-template.js": tearTemplate,
    "./tear-stage-layout.js": require("../game/js/tear-stage-layout.js"),
    "./packet-surface.js": {
      WIDTH: packetSurface.WIDTH,
      HEIGHT: packetSurface.HEIGHT,
      SEAM: packetSurface.SEAM,
      DISPLAY_H: packetSurface.DISPLAY_H,
      draw: (c, img, rect, s, opts) => {
        if (!opts || !opts.shadowOnly) packetDraws++;
      },
      interior: noop,
    },
    "./pack-motion.js": { reduced: () => false, sample: () => ({ rx: 0, ry: 0, mx: 0.5, my: 0.5, glow: 0 }), leave: noop, reset: noop, busy: () => false },
    "./tear-flight.js": tearFlight,
    "./role-lines.js": require("../game/js/role-lines.js"),
    "./cardface.js": { paint: noop },
  });

  const vp = { width: 375, height: 812, safeTop: 44, safeBottom: 34 };
  const packet = pack.tearRect(layout.contentTop(vp), vp);
  const offer = Array.from({ length: 9 }, (_, i) => ({ id: "r" + i, name: "R" + i, accent: "#fff" }));
  const doneAt = BASE + 500;

  // Interactive peel before threshold: curved path + multi-slice bend + skew.
  ops.length = 0; packetDraws = 0;
  animation.withTime(BASE + 120, () => packview.render(vp, {
    offer,
    anim: { kind: "tear", series: "joy", p: 0.6, doneAt: 0, tearDirection: 1, tilt: 4.8 },
  }));
  assert.ok(ops.some((op) => op[0] === "quad"), "pre-threshold peel renders curved strip");
  assert.ok(ops.some((op) => op[0] === "transform"), "pre-threshold peel applies soft curl skew");
  assert.ok(packetDraws >= 5, "pre-threshold peel bends strip artwork in curved slices");

  for (const finishMode of ["pag", "fallback"]) {
    const state = {
      offer,
      anim: { kind: "tearFinish", series: "joy", p: 1, doneAt, finishMode, finishMs: 2200, tearDirection: 1, tilt: 8, tiltFrom: 8 },
    };

    // Early flight (60ms): front face curling + upper-right translate drawn AFTER seam flash so flash never hides strip.
    ops.length = 0; events.length = 0; packetDraws = 0;
    const poseEarly = packview.tearStripPose(packet, 1, 1, 60, true, 8, false);
    assert.equal(poseEarly.back, false);
    animation.withTime(doneAt + 60, () => packview.render(vp, state));
    assert.equal(ctx.globalAlpha, 0.9);
    const flashIdx = ops.findIndex((op) => op[0] === "effect-flash");
    const earlyIdx = ops.findIndex((op) => op[0] === "translate" && Math.abs(op[1] - poseEarly.x) < 1e-6 && Math.abs(op[2] - poseEarly.y) < 1e-6);
    assert.ok(earlyIdx > flashIdx && flashIdx >= 0, `${finishMode} must draw flying strip above seam flash`);
    const earlyStripTranslate = ops[earlyIdx];
    assert.ok(Math.abs(earlyStripTranslate[3] - 0.9) < 1e-9, `${finishMode} keeps strip at full base opacity`);
    assert.ok(ops.some((op) => op[0] === "quad"), `${finishMode} draws curved curling strip`);
    assert.ok(ops.some((op) => op[0] === "transform"), `${finishMode} applies aerodynamic skew`);
    assert.ok(packetDraws >= 5, `${finishMode} bends real packet top artwork along curved front strip`);
    assert.ok(events.some((e) => e.kind === "line") && events.some((e) => e.kind === "flash"), `${finishMode} preserves seam blue line and flash`);

    // Mid-flight (240ms): strip has promptly flipped to brushed dark-silver foil underside while arcing upper-right above pouch.
    ops.length = 0; events.length = 0; packetDraws = 0;
    const poseMid = packview.tearStripPose(packet, 1, 1, 240, true, 8, false);
    assert.equal(poseMid.back, true);
    assert.ok(poseMid.x > 0 && poseMid.x < layout.W && poseMid.y > 0, "mid-flight flipped strip stays inside phone frame");
    animation.withTime(doneAt + 240, () => packview.render(vp, state));
    assert.equal(ctx.globalAlpha, 0.9);
    const midStripTranslate = ops.find((op) => op[0] === "translate" && Math.abs(op[1] - poseMid.x) < 1e-6 && Math.abs(op[2] - poseMid.y) < 1e-6);
    assert.ok(midStripTranslate, `${finishMode} must draw flipped foil strip arcing upper-right`);
    assert.ok(midStripTranslate[1] > earlyStripTranslate[1] && midStripTranslate[2] < earlyStripTranslate[2]);
    assert.ok(ops.some((op) => op[0] === "quad"), `${finishMode} keeps curved silhouette on foil back`);
    if (finishMode === "pag") assert.equal(packetDraws, 0, "flipped foil back paints silver lining instead of front artwork");

    // Tail droop frame (580ms & 680ms): brushed foil back stays clear of archway/title before exiting right edge at 780ms.
    ops.length = 0;
    const poseTail = packview.tearStripPose(packet, 1, 1, 580, true, 8, false);
    assert.equal(poseTail.back, true);
    assert.ok(poseTail.x > poseMid.x && poseTail.y > poseMid.y && poseTail.droop > 0.35, "tail frame shows upper-right exit with gentle gravity droop");
    animation.withTime(doneAt + 580, () => packview.render(vp, state));
    assert.ok(ops.some((op) => op[0] === "translate" && Math.abs(op[1] - poseTail.x) < 1e-6 && Math.abs(op[2] - poseTail.y) < 1e-6));

    ops.length = 0;
    const poseLate = packview.tearStripPose(packet, 1, 1, 680, true, 8, false);
    assert.equal(poseLate.active, true);
    assert.equal(poseLate.back, true);
    animation.withTime(doneAt + 680, () => packview.render(vp, state));
    assert.ok(ops.some((op) => op[0] === "translate" && Math.abs(op[1] - poseLate.x) < 1e-6 && Math.abs(op[2] - poseLate.y) < 1e-6), `${finishMode} keeps flying strip on topmost layer at 680ms while clearing right edge`);

    // Post-exit: strip has left viewport completely and is no longer drawn (only curled front wall remains).
    ops.length = 0; packetDraws = 0;
    const poseEnd = packview.tearStripPose(packet, 1, 1, packview.TEAR_STRIP_FLY_MS + 20, true, 8, false);
    assert.equal(poseEnd.active, false);
    animation.withTime(doneAt + packview.TEAR_STRIP_FLY_MS + 20, () => packview.render(vp, state));
    assert.equal(ctx.globalAlpha, 0.9);
    if (finishMode === "pag") {
      assert.equal(packetDraws, 0);
      assert.equal(ops.some((op) => op[0] === "translate" && Math.abs(op[1] - poseEnd.x) < 1e-6), false);
    }
  }
});

test("packet-surface.interior is self-contained and renders neutral fine-crinkled silver foil inner wall, non-uniform complementary jagged torn edges, and outward-curling front flap", () => {
  const surface = require("../game/js/packet-surface.js");
  const isolated = vm.runInNewContext("(" + surface.interior.toString() + ")");
  function hexRgb(hex) {
    const m = /^#([0-9a-f]{6})$/i.exec(hex);
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function makeCtx(minimal) {
    const ops = [];
    const stopsList = [];
    const stack = [];
    const base = {
      globalAlpha: 0.85,
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      save() { stack.push(this.globalAlpha); },
      restore() { this.globalAlpha = stack.pop() ?? 1; },
      translate(...args) { ops.push(["translate", ...args]); },
      scale(...args) { ops.push(["scale", ...args]); },
      beginPath() { ops.push(["beginPath"]); },
      moveTo(...args) { ops.push(["moveTo", ...args]); },
      lineTo(...args) { ops.push(["lineTo", ...args]); },
      closePath() { ops.push(["closePath"]); },
      clip() { ops.push(["clip"]); },
      fillRect(...args) { ops.push(["fillRect", ...args]); },
      fill() { ops.push(["fill", this.fillStyle]); },
      stroke() { ops.push(["stroke", this.strokeStyle, this.lineWidth]); },
    };
    if (!minimal) {
      base.quadraticCurveTo = (...args) => ops.push(["quad", ...args]);
      base.createLinearGradient = (...args) => {
        const stops = [];
        stopsList.push({ args, stops });
        return { addColorStop: (p, col) => stops.push([p, col]) };
      };
    }
    return { c: base, ops, stopsList };
  }

  // Zero tear progress is a clean no-op.
  const zero = makeCtx(false);
  isolated(zero.c, { x: 0, y: 0, w: 149, h: 40 }, pack.SERIES[0], 1, { part: "full", tearP: 0 });
  assert.equal(zero.ops.length, 0);
  assert.equal(zero.c.globalAlpha, 0.85);

  // Full mouth: neutral silver metallic stops (no blue tint), fine micro-wrinkle facets (small scale, no giant low-poly slabs), curved wrinkle folds, and delicate metallic rim.
  const full = makeCtx(false);
  isolated(full.c, { x: 0, y: 0, w: 149, h: 40 }, pack.SERIES[0], 1);
  assert.equal(full.c.globalAlpha, 0.85);
  const allStopColors = full.stopsList.flatMap((g) => g.stops.map((s) => s[1]));
  const hexStops = allStopColors.map(hexRgb).filter(Boolean);
  assert.ok(hexStops.length >= 12, "foil gradients define smooth continuous multi-band metallic stops without vertical striping");
  for (const [r, g, b] of hexStops) {
    assert.ok(b - r <= 12, `foil stop rgb(${r},${g},${b}) must stay neutral silver without heavy blue tint`);
  }
  const avgLum = hexStops.reduce((acc, [r, g, b]) => acc + (r + g + b) / 3, 0) / hexStops.length;
  assert.ok(avgLum >= 95 && avgLum <= 170, `foil base average luminance stays neutral medium gray, got ${avgLum.toFixed(1)}`);
  assert.equal(full.ops.filter((op) => op[0] === "fill" && typeof op[1] === "string" && op[1].startsWith("rgba(24,26,30,")).length, 0, "flexible silver foil avoids crystal-facet triangle polygon fills");
  assert.ok(full.ops.filter((op) => op[0] === "stroke" && typeof op[1] === "string" && op[1].startsWith("rgba(246,248,252,")).length >= 6, "flexible silver foil draws continuous curved bend sheen waves");
  assert.ok(full.ops.filter((op) => op[0] === "stroke" && typeof op[1] === "string" && op[1].startsWith("rgba(28,30,35,")).length >= 16, "flexible silver foil draws irregular oblique foil micro-wrinkles");
  assert.ok(full.ops.filter((op) => op[0] === "stroke" && typeof op[1] === "string" && op[1].startsWith("rgba(250,252,255,")).length >= 16, "flexible silver foil draws paired oblique satin wrinkle highlights");
  assert.ok(full.ops.filter((op) => op[0] === "quad").length >= 30, "flexible silver foil uses continuous curved bend waves and fine curved wrinkles");
  assert.ok(full.ops.some((op) => op[0] === "stroke" && op[1] === "rgba(202,206,214,0.62)" && op[2] <= 0.6), "front jagged cut-edge draws delicate metallic glint without whitish gap band");

  // Soft pliable rear silver inner wall rises gently and uses non-uniform opposite-phase spacing (not a parallel in-phase wave).
  const backFull = makeCtx(false);
  isolated(backFull.c, { x: 0, y: 0, w: 149, h: 40 }, pack.SERIES[0], 1, { part: "back", tearP: 1, open: 1 });
  const backRimStrokes = backFull.ops.filter((op) => op[0] === "stroke" && (op[1] === "rgba(42,45,50,0.44)" || op[1] === "rgba(228,232,238,0.68)"));
  assert.equal(backRimStrokes.length, 2, "rear foil rim uses delicate pliable strokes");
  assert.ok(backRimStrokes.every((op) => op[2] <= 0.8), "rear foil rim stays thin and pliable");
  const firstContourEnd = backFull.ops.findIndex((op) => op[0] === "closePath");
  const contourPts = backFull.ops.slice(0, firstContourEnd).filter((op) => op[0] === "lineTo" && op[1] > 10 && op[1] < 150);
  const contourYs = contourPts.map((op) => op[2]);
  assert.ok(Math.min(...contourYs) >= 6.0 && Math.min(...contourYs) <= 13.5, `soft rear foil wall stays low and pliable, got minY=${Math.min(...contourYs)}`);
  // Verify non-uniform horizontal knot spacing (breaks uniform sine/lace rhythm).
  const dxs = [];
  for (let i = 1; i < contourPts.length; i++) dxs.push(contourPts[i][1] - contourPts[i - 1][1]);
  assert.ok(Math.max(...dxs) / Math.min(...dxs) >= 2.0, "torn fracture knots use irregular non-uniform horizontal spacing");

  // Front lip traces sharp irregular non-uniform tear fracture along seamY=20 (opposite-phase to rear, zero whitish gap band) and curls softly outward without sharp V-notch when frontCurl > 0.
  const frontFull = makeCtx(false);
  isolated(frontFull.c, { x: 0, y: 0, w: 149, h: 40 }, pack.SERIES[0], 1, { part: "front", tearP: 1, open: 1, frontCurl: 0 });
  const frontTopPts = frontFull.ops.filter((op) => op[0] === "lineTo" && op[2] >= 16 && op[2] <= 24);
  assert.ok(frontTopPts.some((op) => op[2] < 18.4) && frontTopPts.some((op) => op[2] > 21.5), "front torn foil lip has sharp pronounced irregular variation around seamY");
  assert.equal(frontFull.ops.filter((op) => op[0] === "fillRect").length, 0, "front jagged edge at frontCurl=0 avoids smooth translucent whitish bands");

  const frontCurled = makeCtx(false);
  isolated(frontCurled.c, { x: 0, y: 0, w: 149, h: 40 }, pack.SERIES[0], 1, { part: "front", tearP: 1, open: 1, dir: 1, frontCurl: 1 });
  const curledPts = frontCurled.ops.filter((op) => op[0] === "lineTo");
  const curledYs = curledPts.map((op) => op[2]);
  const curledXs = curledPts.map((op) => op[1]);
  const maxCurledY = Math.max(...curledYs);
  assert.ok(maxCurledY >= 23.0 && maxCurledY <= 28.0, `compact torn-foil burr rim avoids thick smooth wave, got maxY=${maxCurledY}`);
  assert.ok(Math.min(...curledXs) >= 6.5 && Math.max(...curledXs) <= 153.5, `torn front burr stays strictly inset inside pouch width without side wings, got [${Math.min(...curledXs)}, ${Math.max(...curledXs)}]`);
  // Retains crisp jagged foil tear variation even when frontCurl=1 (not smoothed into liquid wave).
  const curledTopPts = curledPts.slice(0, 28);
  let signFlips = 0;
  for (let i = 2; i < curledTopPts.length; i++) {
    const d1 = curledTopPts[i - 1][2] - curledTopPts[i - 2][2];
    const d2 = curledTopPts[i][2] - curledTopPts[i - 1][2];
    if (d1 * d2 < -0.15) signFlips++;
  }
  assert.ok(signFlips >= 8, `curled front lip retains sharp torn-foil burr jaggedness instead of smooth wave, got ${signFlips} flips`);
  assert.ok(frontCurled.ops.some((op) => op[0] === "stroke" && op[1] === "rgba(240,243,248,0.58)"), "front torn burr adds discontinuous foil micro-burr glints");

  // Partial right swipe (dir=1, tearP=0.5): stays within torn left half [5.37, ~82].
  const partRight = makeCtx(false);
  isolated(partRight.c, { x: 0, y: 0, w: 149, h: 40 }, pack.SERIES[0], 1, { part: "back", tearP: 0.5, dir: 1 });
  assert.equal(partRight.c.globalAlpha, 0.85);
  const rightMoves = partRight.ops.filter((op) => op[0] === "moveTo" && op[2] >= 18);
  assert.ok(rightMoves.length > 0 && rightMoves.every((op) => op[1] <= 84), "right swipe starts from left side");
  const rightQuads = partRight.ops.filter((op) => op[0] === "quad");
  assert.ok(rightQuads.length >= 1 && rightQuads[0][3] <= 84, "right swipe cavity pinches at tear tip near midpoint");
  const rightEnd = partRight.ops.findIndex((op) => op[0] === "closePath");
  const rightContourXs = partRight.ops.slice(0, rightEnd).filter((op) => op[0] === "lineTo").map((op) => op[1]);
  assert.ok(rightContourXs.length > 0 && rightContourXs.every((x) => x <= 84), "right swipe contour stays in left torn half");

  // Partial left swipe (dir=-1, tearP=0.5): stays within torn right half [~78, 154.63].
  const partLeft = makeCtx(false);
  isolated(partLeft.c, { x: 0, y: 0, w: 149, h: 40 }, pack.SERIES[0], 1, { part: "front", tearP: 0.5, dir: -1 });
  assert.equal(partLeft.c.globalAlpha, 0.85);
  const leftMoves = partLeft.ops.filter((op) => op[0] === "moveTo");
  assert.ok(leftMoves.length > 0 && leftMoves.every((op) => op[1] >= 74), "left swipe stays in right torn half");

  // Minimal ctx without gradients or quadraticCurveTo still executes cleanly and restores alpha.
  const minimal = makeCtx(true);
  isolated(minimal.c, { x: 0, y: 0, w: 149, h: 40 }, pack.SERIES[0], 1, { part: "full", tearP: 0.7 });
  assert.equal(minimal.c.globalAlpha, 0.85);
  assert.ok(minimal.ops.some((op) => op[0] === "fill"));
});

test("both PAG and Canvas paths render silver foil pouch interior during drag and tear completion with proper 3D card layering", () => {
  const layout = require("../game/js/layout.js");
  const tearTemplate = require("../game/js/pag-tear-template.js");
  const packetSurface = require("../game/js/packet-surface.js");
  const tearFlight = require("../game/js/tear-flight.js");
  const log = [];
  const saved = [];
  const ctx = {
    globalAlpha: 0.9,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    save() { saved.push(this.globalAlpha); },
    restore() { this.globalAlpha = saved.pop(); },
    translate() {},
    rotate() {},
    transform() {},
    scale() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    closePath() {},
    clip() {},
    rect() {},
    fillRect() {},
    stroke() {},
    fill() {},
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  const noop = () => {};
  const packview = loadModule("game/js/packview.js", {
    "./draw.js": {
      getCtx: () => ctx,
      text: noop,
      image: () => { log.push({ kind: "card" }); return true; },
      fillGradientRect: () => log.push({ kind: "card" }),
      gradient: () => ({}),
    },
    "./theme.js": { bodyBright: "#000" },
    "./layout.js": layout,
    "./pack.js": pack,
    "./assets.js": { pack: () => null, cardBack: () => ({ width: 92, height: 138 }) },
    "./animation.js": animation,
    "./effects.js": { halo: noop, sweep: noop, burst: noop, tearLine: noop, tearFlash: noop },
    "./pag-reveal.js": { paint: () => false },
    "./pag-tear.js": { paint: () => { log.push({ kind: "pag" }); return true; } },
    "./pag-tear-template.js": tearTemplate,
    "./tear-stage-layout.js": require("../game/js/tear-stage-layout.js"),
    "./packet-surface.js": {
      WIDTH: packetSurface.WIDTH,
      HEIGHT: packetSurface.HEIGHT,
      SEAM: packetSurface.SEAM,
      DISPLAY_H: packetSurface.DISPLAY_H,
      draw: (c, img, rect, s, opts) => {
        if (!opts || !opts.shadowOnly) log.push({ kind: "body" });
      },
      interior: (c, rect, s, op, opts) => {
        log.push({
          kind: "interior",
          part: opts && opts.part,
          tearP: opts && opts.tearP,
          dir: opts && opts.dir,
          open: opts && opts.open,
          showCardEdge: opts && opts.showCardEdge,
          alpha: c.globalAlpha * (op == null ? 1 : op),
          rect: { ...rect },
        });
      },
    },
    "./pack-motion.js": { reduced: () => false, sample: () => ({ rx: 0, ry: 0, mx: 0.5, my: 0.5, glow: 0 }), leave: noop, reset: noop, busy: () => false },
    "./tear-flight.js": tearFlight,
    "./role-lines.js": require("../game/js/role-lines.js"),
    "./cardface.js": { paint: noop },
  });

  const vp = { width: 375, height: 812, safeTop: 44, safeBottom: 34 };
  const packet = pack.tearRect(layout.contentTop(vp), vp);
  const stageScale = packet.h / packetSurface.HEIGHT;
  const expectedSeamY = packet.y + packetSurface.SEAM * stageScale;
  const offer = Array.from({ length: 9 }, (_, i) => ({ id: "r" + i, name: "R" + i, accent: "#fff" }));
  const doneAt = BASE + 500;

  // 1. Sealed pack (p = 0): no silver interior drawn.
  log.length = 0;
  animation.withTime(BASE, () => packview.render(vp, { offer, anim: { kind: "tear", series: "joy", p: 0, doneAt: 0 } }));
  assert.equal(log.filter((e) => e.kind === "interior").length, 0);

  // 2. Interactive drag (p = 0.55): renders silver back inner wall BEFORE front body, and silver front cut-edge AFTER front body.
  log.length = 0;
  animation.withTime(BASE + 120, () => packview.render(vp, {
    offer,
    anim: { kind: "tear", series: "joy", p: 0.55, doneAt: 0, tearDirection: 1, tilt: 4.4 },
  }));
  const backIdx = log.findIndex((e) => e.kind === "interior" && e.part === "back");
  const bodyIdx = log.findIndex((e) => e.kind === "body");
  const frontIdx = log.findIndex((e) => e.kind === "interior" && e.part === "front");
  assert.ok(backIdx >= 0 && bodyIdx > backIdx && frontIdx > bodyIdx, "drag renders back silver wall -> front body -> front silver cut-edge");
  assert.equal(log[backIdx].tearP, 0.55);
  assert.equal(log[frontIdx].tearP, 0.55);
  assert.equal(log[backIdx].dir, 1);
  assert.equal(log[backIdx].showCardEdge, true);
  assert.ok(Math.abs(log[backIdx].rect.w - 149 * stageScale) < 1e-6, "mouth width matches scaled 149 template width");
  assert.ok(Math.abs(log[backIdx].rect.h - 40 * stageScale) < 1e-6, "mouth height matches scaled 40 template height");
  assert.ok(Math.abs(log[backIdx].rect.y + log[backIdx].rect.h / 2 - expectedSeamY) < 1e-6, "mouth centered on seamY");

  // 3. Canvas fallback tearFinish at 300ms (cards emerging): back silver wall -> cards -> front body -> front silver cut-edge.
  log.length = 0;
  animation.withTime(doneAt + 300, () => packview.render(vp, {
    offer,
    anim: { kind: "tearFinish", series: "joy", p: 1, doneAt, finishMode: "fallback", finishMs: 2200, tearDirection: 1, tilt: 2, tiltFrom: 8 },
  }));
  const fbBack = log.findIndex((e) => e.kind === "interior" && e.part === "back");
  const fbCard = log.findIndex((e) => e.kind === "card");
  const fbBody = log.findIndex((e) => e.kind === "body");
  const fbFront = log.findIndex((e) => e.kind === "interior" && e.part === "front");
  assert.ok(fbBack >= 0 && fbCard > fbBack && fbBody > fbCard && fbFront > fbBody, "Canvas fallback sandwiches emerging cards between silver back wall and front body/silver lip");
  assert.equal(log[fbBack].tearP, 1);
  assert.equal(log[fbBack].showCardEdge, false);

  // 4. PAG tearFinish at 300ms: back silver wall -> cards -> PAG front body + packet-mouth silver front lip.
  log.length = 0;
  animation.withTime(doneAt + 300, () => packview.render(vp, {
    offer,
    anim: { kind: "tearFinish", series: "joy", p: 1, doneAt, finishMode: "pag", finishMs: 2200, tearDirection: -1, tilt: -2, tiltFrom: -8 },
  }));
  const pagBack = log.findIndex((e) => e.kind === "interior" && e.part === "back");
  const pagCard = log.findIndex((e) => e.kind === "card");
  const pagPaint = log.findIndex((e) => e.kind === "pag");
  assert.ok(pagBack >= 0 && pagCard > pagBack && pagPaint > pagCard, "PAG path sandwiches emerging cards between silver back inner wall and PAG packet-body/packet-mouth");
  assert.equal(log[pagBack].dir, -1);
  assert.equal(log[pagBack].tearP, 1);
  assert.equal(ctx.globalAlpha, 0.9);

  // 5. PAG rear silver wall fades cleanly with packet exit opacity and stops once exited (2000ms).
  log.length = 0;
  animation.withTime(doneAt + 2000, () => packview.render(vp, {
    offer,
    anim: { kind: "tearFinish", series: "joy", p: 1, doneAt, finishMode: "pag", finishMs: 2200, tearDirection: 1, tilt: 0, tiltFrom: 8 },
  }));
  assert.equal(log.filter((e) => e.kind === "interior").length, 0);
  assert.equal(ctx.globalAlpha, 0.9);
});

test("torn strip curls wide neutral-gray aluminum underside during drag, flips onto full foil back in-frame, and Canvas body clips jagged tear edge", () => {
  const layout = require("../game/js/layout.js");
  const tearTemplate = require("../game/js/pag-tear-template.js");
  const packetSurface = require("../game/js/packet-surface.js");
  const tearFlight = require("../game/js/tear-flight.js");
  const ops = [];
  const gradientStops = [];
  const saved = [];
  const ctx = {
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    save() { saved.push(this.globalAlpha); },
    restore() { this.globalAlpha = saved.pop(); },
    translate() {},
    rotate() {},
    transform() {},
    scale() {},
    beginPath() {},
    moveTo(...a) { ops.push(["moveTo", ...a]); },
    lineTo(...a) { ops.push(["lineTo", ...a]); },
    quadraticCurveTo(...a) { ops.push(["quad", ...a]); },
    closePath() {},
    clip() {},
    rect() {},
    fillRect() {},
    stroke() { ops.push(["stroke", this.strokeStyle, this.lineWidth]); },
    fill() { ops.push(["fill", this.fillStyle]); },
    createLinearGradient: () => {
      const stops = [];
      gradientStops.push(stops);
      return { addColorStop: (p, col) => stops.push([p, col]) };
    },
  };
  const noop = () => {};
  const packview = loadModule("game/js/packview.js", {
    "./draw.js": {
      getCtx: () => ctx,
      text: noop,
      image: () => false,
      fillGradientRect: noop,
      gradient: (x0, y0, x1, y1, stops) => { gradientStops.push(stops); return {}; },
    },
    "./theme.js": { bodyBright: "#000" },
    "./layout.js": layout,
    "./pack.js": pack,
    "./assets.js": { pack: () => null, cardBack: () => null },
    "./animation.js": animation,
    "./effects.js": { halo: noop, sweep: noop, burst: noop, tearLine: noop, tearFlash: noop },
    "./pag-reveal.js": { paint: () => false },
    "./pag-tear.js": { paint: () => true },
    "./pag-tear-template.js": tearTemplate,
    "./tear-stage-layout.js": require("../game/js/tear-stage-layout.js"),
    "./packet-surface.js": {
      WIDTH: packetSurface.WIDTH,
      HEIGHT: packetSurface.HEIGHT,
      SEAM: packetSurface.SEAM,
      DISPLAY_H: packetSurface.DISPLAY_H,
      draw: noop,
      interior: noop,
    },
    "./pack-motion.js": { reduced: () => false, sample: () => ({ rx: 0, ry: 0, mx: 0.5, my: 0.5, glow: 0 }), leave: noop, reset: noop, busy: () => false },
    "./tear-flight.js": tearFlight,
    "./role-lines.js": require("../game/js/role-lines.js"),
    "./cardface.js": { paint: noop },
  });

  const vp = { width: 375, height: 812, safeTop: 44, safeBottom: 34 };
  const packet = pack.tearRect(layout.contentTop(vp), vp);
  const seamY = packet.y + packetSurface.SEAM * packet.h / packetSurface.HEIGHT;
  const offer = Array.from({ length: 9 }, (_, i) => ({ id: "r" + i, name: "R" + i, accent: "#fff" }));

  // 1. Drag peel at p = 0.65: curls compact brushed aluminum underside along torn edge while keeping top seal unified, and clips Canvas body with jagged tear edge strictly inside packet bounds.
  const dragPose = packview.tearStripPose(packet, 0.65, 1, 0, false, 5.2, false);
  assert.ok(dragPose.curl >= 0.28, "drag peel curls noticeably to show torn foil edge, got " + dragPose.curl);
  ops.length = 0; gradientStops.length = 0;
  animation.withTime(BASE + 120, () => packview.render(vp, {
    offer,
    anim: { kind: "tear", series: "joy", p: 0.65, doneAt: 0, tearDirection: 1, tilt: 5.2 },
  }));
  const bodyJagLines = ops.filter((op) => op[0] === "lineTo" && op[1] > packet.x + 2 && op[1] < packet.x + packet.w - 2 && Math.abs(op[2] - seamY) < 6);
  assert.ok(bodyJagLines.some((op) => op[2] < seamY - 1.5) && bodyJagLines.some((op) => op[2] > seamY + 1.5), "Canvas packet body clips along irregular jagged tear edge matching strip tooth depth");
  assert.ok(ops.some((op) => op[0] === "stroke" && op[1] === "rgba(10,12,18,0.62)"), "curled foil underside casts dark fold shadow onto strip front");
  assert.ok(ops.some((op) => op[0] === "stroke" && op[1] === "rgba(10,12,20,0.52)"), "un-torn top seal draws crisp vertical tear-split seam at tearX");
  assert.equal(ops.filter((op) => op[0] === "fill" && typeof op[1] === "string" && op[1].startsWith("rgba(24,26,30,")).length, 0, "curled foil underside avoids crystal triangle polygon fills");
  assert.ok(ops.filter((op) => op[0] === "stroke" && typeof op[1] === "string" && op[1].startsWith("rgba(246,248,252,")).length >= 6, "curled foil underside draws crinkled multi-angle bend sheen bands");
  assert.ok(ops.filter((op) => op[0] === "stroke" && typeof op[1] === "string" && op[1].startsWith("rgba(26,28,33,0.1")).length >= 8, "curled foil underside draws delicate irregular oblique foil micro-wrinkles");
  assert.ok(ops.filter((op) => op[0] === "stroke" && typeof op[1] === "string" && (op[1].startsWith("rgba(26,28,33,0.2") || op[1].startsWith("rgba(26,28,33,0.3"))).length >= 10, "curled foil underside adds pronounced primary crinkle creases (not smooth silver tape)");
  assert.ok(ops.filter((op) => op[0] === "stroke" && typeof op[1] === "string" && op[1].startsWith("rgba(250,252,255,")).length >= 18, "curled foil underside draws paired satin wrinkle ridge highlights");
  const halfStripH = (seamY - packet.y) / 2;
  const stripLocalMoves = ops.filter((op) => op[0] === "moveTo" && op[1] > -packet.w / 2 && op[1] < packet.w / 2 && op[2] < -halfStripH - 8);
  assert.ok(stripLocalMoves.length >= 1, "mid-tear torn strip lifts top purple seal noticeably upward so seal splits as one piece");
  assert.ok(stripLocalMoves.every((op) => op[1] >= -packet.w / 2 + 5), "mid-tear torn strip free left end stays inset inside pouch left edge without grey corner nub");
  const hexStops = gradientStops.flat().map((s) => s[1]).filter((c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c));
  assert.ok(hexStops.length >= 5);
  for (const hex of hexStops) {
    const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, b = n & 255;
    assert.ok(b - r <= 12, `strip foil stop ${hex} must stay neutral metallic without pale blue cast`);
  }

  // 2. Post-tear mid-flight (240ms & 340ms): strip flips promptly onto brushed dark-pewter foil back with reverse crimp ribs and synchronized jagged bottom tear edge.
  const pose240 = packview.tearStripPose(packet, 1, 1, 240, true, 8, false);
  const pose340 = packview.tearStripPose(packet, 1, 1, 340, true, 8, false);
  assert.equal(pose240.back, true, "strip flips to brushed foil back early enough to read clearly inside viewport");
  assert.equal(pose340.back, true);
  assert.ok(pose340.scaleY >= 0.70, "flipped foil back opens wide inside viewport, got scaleY=" + pose340.scaleY);
  ops.length = 0;
  animation.withTime(BASE + 500 + 340, () => packview.render(vp, {
    offer,
    anim: { kind: "tearFinish", series: "joy", p: 1, doneAt: BASE + 500, finishMode: "pag", finishMs: 2200, tearDirection: 1, tilt: 0, tiltFrom: 8 },
  }));
  assert.ok(ops.some((op) => op[0] === "stroke" && op[1] === "rgba(34,36,44,0.78)"), "flipped foil back strokes crisp dark outer contour for readability");
  assert.ok(ops.some((op) => op[0] === "fill" && op[1] === "rgba(12,14,20,0.22)"), "flipped foil back includes reverse vertical crimp ribs proving seal and flap are one foil piece");
  assert.ok(ops.filter((op) => op[0] === "quad").length >= 16, "flipped foil back renders flexible curved micro-wrinkle creases");
  const stripBotLines = ops.filter((op) => op[0] === "lineTo" && op[1] > -packet.w / 2 + 4 && op[1] < packet.w / 2 - 4 && op[2] > 0 && op[2] < 60);
  assert.ok(stripBotLines.length >= 20, "torn strip bottom edge traces synchronized non-uniform jagged tear fracture");
});

test("both PAG and Canvas tearFinish keep pouch face clean, clip extracted stack inside mouth, and paint soft low-contrast rounded-corner card edges", () => {
  const layout = require("../game/js/layout.js");
  const tearTemplate = require("../game/js/pag-tear-template.js");
  const packetSurface = require("../game/js/packet-surface.js");
  const tearFlight = require("../game/js/tear-flight.js");
  const events = [];
  const strokeStyles = [];
  const fillStyles = [];
  const fillRects = [];
  const quads = [];
  const rotates = [];
  const clipRects = [];
  const saved = [];
  const ctx = {
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    save() { saved.push(this.globalAlpha); },
    restore() { this.globalAlpha = saved.pop(); },
    translate() {},
    rotate(rad) { rotates.push(rad); },
    transform() {},
    scale() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo(...a) { quads.push(a); },
    closePath() {},
    clip() { events.push({ kind: "clip" }); },
    rect(...a) { clipRects.push(a); },
    fillRect(...a) { fillRects.push(a); },
    stroke() { strokeStyles.push(this.strokeStyle); },
    fill() { fillStyles.push(this.fillStyle); },
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  const noop = () => {};
  const packview = loadModule("game/js/packview.js", {
    "./draw.js": {
      getCtx: () => ctx,
      text: noop,
      image: () => { events.push({ kind: "card" }); return true; },
      fillGradientRect: () => events.push({ kind: "card" }),
      gradient: () => ({}),
    },
    "./theme.js": { bodyBright: "#000" },
    "./layout.js": layout,
    "./pack.js": pack,
    "./assets.js": { pack: () => null, cardBack: () => ({ width: 92, height: 138 }) },
    "./animation.js": animation,
    "./effects.js": { halo: noop, sweep: noop, burst: noop, tearLine: noop, tearFlash: noop },
    "./pag-reveal.js": { paint: () => false },
    "./pag-tear.js": { paint: () => { events.push({ kind: "pag" }); return true; } },
    "./pag-tear-template.js": tearTemplate,
    "./tear-stage-layout.js": require("../game/js/tear-stage-layout.js"),
    "./packet-surface.js": {
      WIDTH: packetSurface.WIDTH,
      HEIGHT: packetSurface.HEIGHT,
      SEAM: packetSurface.SEAM,
      DISPLAY_H: packetSurface.DISPLAY_H,
      draw: (c, img, rect, s, opts) => { if (!opts || !opts.shadowOnly) events.push({ kind: "body" }); },
      interior: (c, rect, s, op, opts) => {
        events.push({ kind: "interior", part: opts && opts.part, frontCurl: opts && opts.frontCurl });
      },
    },
    "./pack-motion.js": { reduced: () => false, sample: () => ({ rx: 0, ry: 0, mx: 0.5, my: 0.5, glow: 0 }), leave: noop, reset: noop, busy: () => false },
    "./tear-flight.js": tearFlight,
    "./role-lines.js": require("../game/js/role-lines.js"),
    "./cardface.js": { paint: noop },
  });

  const vp = { width: 375, height: 812, safeTop: 44, safeBottom: 34 };
  const offer = Array.from({ length: 9 }, (_, i) => ({ id: "r" + i, name: "R" + i, accent: "#fff" }));
  const doneAt = BASE + 500;

  for (const finishMode of ["pag", "fallback"]) {
    const state = {
      offer,
      anim: { kind: "tearFinish", series: "joy", p: 1, doneAt, finishMode, finishMs: 2200, tearDirection: 1, tilt: 0, tiltFrom: 8 },
    };

    // During mid staged slide-out (820ms, after strip exits at 780ms): soft low-contrast rounded-corner stack edges,
    // T-shaped mouth clip, bottom nav-bar clip guard for descending pouch, zero high-contrast barcode grooves, and zero grey-blue mist fillRect over the archway.
    events.length = 0; strokeStyles.length = 0; fillStyles.length = 0; fillRects.length = 0; quads.length = 0; clipRects.length = 0;
    animation.withTime(doneAt + 820, () => packview.render(vp, state));
    const backEv = events.find((e) => e.kind === "interior" && e.part === "back");
    const frontEv = events.find((e) => e.kind === "interior" && e.part === "front");
    assert.ok(backEv && backEv.frontCurl >= 0.99, `${finishMode} opens rear foil throat with frontCurl=1`);
    assert.ok(frontEv && frontEv.frontCurl >= 0.99, `${finishMode} renders torn front lip with frontCurl=1`);
    assert.equal(events.filter((e) => e.kind === "card").length, 9, `${finishMode} slides all 9 cards together as one centered deck`);
    // Descending pouch is clipped strictly above the bottom navigation bar on both PAG and Canvas paths.
    const bottomClips = clipRects.filter((r) => r[0] === 0 && r[1] === 0 && r[2] === layout.W && r[3] === layout.contentBottom(vp));
    assert.ok(bottomClips.length >= 2, `${finishMode} clips descending pouch strictly above bottom nav bar`);
    // T-shaped pouch clip runs before the 9 cards so side stripes never hang outside the pouch walls.
    const firstCardIdx = events.findIndex((e) => e.kind === "card");
    assert.ok(events.slice(0, firstCardIdx).some((e) => e.kind === "clip"), `${finishMode} clips emerging card stack cleanly inside pouch mouth`);
    // Soft yet clearly legible card stack layer lines + rounded top-right corner hull (neither harsh barcode moire nor flat eraser spine).
    assert.equal(fillStyles.filter((s) => s === "rgba(12,8,4,0.95)").length, 0, `${finishMode} avoids harsh black barcode grooves`);
    assert.ok(strokeStyles.includes("rgba(72,58,42,0.46)"), `${finishMode} draws soft yet legible card layer lines`);
    assert.ok(strokeStyles.includes("rgba(255,252,244,0.44)"), `${finishMode} draws paired single-period warm paper bevel highlights`);
    assert.ok(strokeStyles.includes("rgba(52,42,30,0.28)"), `${finishMode} separates front card from stack thickness softly`);
    assert.ok(strokeStyles.includes("rgba(58,50,40,0.42)"), `${finishMode} outlines stack with clean low-contrast edge`);
    assert.ok(quads.length >= 18, `${finishMode} wraps stack hull and layer lines smoothly around top-right corner without staircase notches`);
    // Zero translucent mist fillRect bands washing out the pouch archway below the tear seam.
    assert.equal(fillRects.length, 0, `${finishMode} paintFrontWallBendShading avoids washing out archway with grey-blue mist fillRects`);
    if (finishMode === "pag") {
      const pagIdx = events.findIndex((e) => e.kind === "pag");
      const frontIdx = events.findIndex((e) => e.kind === "interior" && e.part === "front");
      assert.ok(pagIdx > 0 && frontIdx > pagIdx, "PAG paints torn front lip over open-mouth-clipped PAG body");
      assert.ok(events.slice(0, pagIdx).some((e) => e.kind === "clip"), "PAG clips open mouth before pagTear.paint");
    }

    // Beat 2 showcase hold (1240ms): detached 9-card stack rotates together with its rounded-corner thickness hull on both paths.
    events.length = 0; strokeStyles.length = 0; rotates.length = 0;
    animation.withTime(doneAt + 1240, () => packview.render(vp, state));
    assert.equal(events.filter((e) => e.kind === "card").length, 9, `${finishMode} renders all 9 cards during Beat 2 showcase hold`);
    assert.ok(strokeStyles.includes("rgba(72,58,42,0.46)"), `${finishMode} renders soft layered side thickness during Beat 2 showcase`);
    assert.ok(rotates.filter((r) => r < -0.10 && r > -0.20).length >= 10, `${finishMode} rotates both the thickness hull and all 9 cards together during Beat 2`);

    // Once unfolded into ring (2180ms): stack thickness hull is completely gone and pouch has already exited.
    events.length = 0; strokeStyles.length = 0;
    animation.withTime(doneAt + 2180, () => packview.render(vp, state));
    assert.equal(events.filter((e) => e.kind === "card").length, 9);
    assert.equal(strokeStyles.includes("rgba(72,58,42,0.46)"), false, `${finishMode} clears stack thickness once unfolded into ring`);
  }
});

test("mid-tear lifted flap uses continuous affine-sheared slices, silver interior tucks strictly inside flap edge with tapered ends", () => {
  const layout = require("../game/js/layout.js");
  const tearTemplate = require("../game/js/pag-tear-template.js");
  const packetSurface = require("../game/js/packet-surface.js");
  const tearFlight = require("../game/js/tear-flight.js");

  function mul(m, n) {
    return [
      m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
    ];
  }
  let mStack = [];
  let cMat = [1, 0, 0, 1, 0, 0];
  function mapPt(m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
  const sliceDraws = [];
  const intFills = [];
  const intStrokes = [];
  const tearLineStrokes = [];
  const stripEdgeStrokes = [];
  const otherClips = [];
  let intTag = "";
  let inTearLine = false;
  let intClipDepth = 0;
  let curPath = [];
  let lastClip = null;
  const ctx = {
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    save() { mStack.push({ m: cMat.slice(), a: this.globalAlpha, cl: intClipDepth, clip: lastClip }); },
    restore() { const s = mStack.pop(); cMat = s.m; this.globalAlpha = s.a; intClipDepth = s.cl; lastClip = s.clip; },
    translate(x, y) { cMat = mul(cMat, [1, 0, 0, 1, x, y]); },
    rotate(r) { const co = Math.cos(r), si = Math.sin(r); cMat = mul(cMat, [co, si, -si, co, 0, 0]); },
    scale(sx, sy) { cMat = mul(cMat, [sx, 0, 0, sy, 0, 0]); },
    transform(a, b, c, d, e, f) { cMat = mul(cMat, [a, b, c, d, e, f]); },
    beginPath() { curPath = []; },
    moveTo(x, y) { curPath.push(["M", ...mapPt(cMat, x, y)]); },
    lineTo(x, y) { curPath.push(["L", ...mapPt(cMat, x, y)]); },
    quadraticCurveTo(cx, cy, x, y) { curPath.push(["Q", ...mapPt(cMat, cx, cy), ...mapPt(cMat, x, y)]); },
    arc() {},
    rect(x, y, w, h) { lastClip = [x, y, w, h, cMat.slice()]; },
    closePath() {},
    clip() {
      if (intTag) intClipDepth++;
      else if (!inTearLine && curPath.length >= 4) otherClips.push(curPath.slice());
    },
    fill() { if (intTag) intFills.push({ tag: intTag, pts: curPath.slice() }); },
    fillRect() {},
    stroke() {
      if (intTag && intClipDepth <= 1) intStrokes.push({ tag: intTag, cap: this.lineCap, style: this.strokeStyle, pts: curPath.slice() });
      else if (inTearLine && curPath.length >= 2) tearLineStrokes.push({ cap: this.lineCap, style: this.strokeStyle, pts: curPath.slice() });
      else if (!intTag && !inTearLine && otherClips.length >= 3 && curPath.length >= 2) {
        if (this.strokeStyle === "rgba(10,12,18,0.62)" || this.strokeStyle === "rgba(226,230,238,0.72)" || this.strokeStyle === "rgba(28,30,36,0.68)" || this.strokeStyle === "rgba(202,206,214,0.66)") {
          stripEdgeStrokes.push({ cap: this.lineCap, style: this.strokeStyle, pts: curPath.slice() });
        }
      }
    },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  const noop = () => {};
  const drawMock = { getCtx: () => ctx, text: noop, image: () => false, fillGradientRect: noop, gradient: () => ({}), radialGradient: () => ({}) };
  const realEffects = loadModule("game/js/effects.js", {
    "./draw.js": drawMock,
    "./animation.js": animation,
    "./theme.js": { accent: "#007AFF" },
    "./layout.js": layout,
  });
  const packview = loadModule("game/js/packview.js", {
    "./draw.js": drawMock,
    "./theme.js": { bodyBright: "#000" },
    "./layout.js": layout,
    "./pack.js": pack,
    "./assets.js": { pack: () => null, cardBack: () => null },
    "./animation.js": animation,
    "./effects.js": {
      halo: noop,
      sweep: noop,
      burst: noop,
      tearLine: (seam, prog, d, opts) => {
        inTearLine = true;
        realEffects.tearLine(seam, prog, d, opts);
        inTearLine = false;
      },
      tearFlash: noop,
    },
    "./pag-reveal.js": { paint: () => false },
    "./pag-tear.js": { paint: () => true },
    "./pag-tear-template.js": tearTemplate,
    "./tear-stage-layout.js": require("../game/js/tear-stage-layout.js"),
    "./packet-surface.js": {
      WIDTH: packetSurface.WIDTH,
      HEIGHT: packetSurface.HEIGHT,
      SEAM: packetSurface.SEAM,
      DISPLAY_H: packetSurface.DISPLAY_H,
      draw: (c, img, rect, s, opts) => {
        if (!opts || !opts.shadowOnly) sliceDraws.push({ mat: cMat.slice(), clip: lastClip });
      },
      interior: (c, rect, s, op, opts) => {
        intTag = opts && opts.part || "full";
        intClipDepth = 0;
        packetSurface.interior(c, rect, s, op, opts);
        intTag = "";
      },
    },
    "./pack-motion.js": { reduced: () => false, sample: () => ({ rx: 0, ry: 0, mx: 0.5, my: 0.5, glow: 0 }), leave: noop, reset: noop, busy: () => false },
    "./tear-flight.js": tearFlight,
    "./role-lines.js": require("../game/js/role-lines.js"),
    "./cardface.js": { paint: noop },
  });

  const vp = { width: 375, height: 812, safeTop: 44, safeBottom: 34 };
  const packet = pack.tearRect(layout.contentTop(vp), vp);
  const stageScale = packet.h / packetSurface.HEIGHT;
  const offer = Array.from({ length: 9 }, (_, i) => ({ id: "r" + i, name: "R" + i, accent: "#fff" }));
  const sealSrcY = packet.y + 21.24 * stageScale;

  for (const dir of [1, -1]) {
    for (const p of [0.45, 0.65, 0.80, 0.92]) {
      for (const tilt of [0, p * 8 * dir]) {
        sliceDraws.length = 0; intFills.length = 0; intStrokes.length = 0; tearLineStrokes.length = 0; stripEdgeStrokes.length = 0; otherClips.length = 0;
        animation.withTime(BASE + 120, () => packview.render(vp, {
          offer,
          anim: { kind: "tear", series: "joy", p, doneAt: 0, tearDirection: dir, tilt },
        }));
        if (tilt === 0) {
          // First 2 draws are body + untorn seal; lifted flap draws continuous sheared slices.
          const stripSlices = sliceDraws.slice(2);
          assert.ok(stripSlices.length >= 16, `dir=${dir} p=${p} uses fine continuous sheared slices`);
          assert.ok(stripSlices.some((s) => Math.abs(s.mat[1]) > 0.05), `dir=${dir} p=${p} applies vertical affine shear so seal stripes bend continuously without stair-steps`);
          for (let i = 0; i < stripSlices.length - 1; i++) {
            const a = stripSlices[i], b = stripSlices[i + 1];
            const boundaryScreenX = mapPt(b.clip[4], b.clip[0] + 0.25, 0)[0];
            const srcXa = (boundaryScreenX - a.mat[4]) / a.mat[0];
            const srcXb = (boundaryScreenX - b.mat[4]) / b.mat[0];
            const ya = mapPt(a.mat, srcXa, sealSrcY)[1];
            const yb = mapPt(b.mat, srcXb, sealSrcY)[1];
            assert.ok(Math.abs(ya - yb) < 0.1, `seal stripe C0 step error at slice ${i} must stay <0.1px, got ${Math.abs(ya - yb).toFixed(4)}`);
          }
        }
        // Real lifted strip full free edge (both top corner and bottom corner) in screen space (otherClips[2] is traceCurvedStripPath).
        const stripClip = otherClips[2];
        assert.ok(stripClip && stripClip.length >= 6, "captured lifted strip clip contour");
        const firstLineIdx = stripClip.findIndex((q) => q[0] === "L");
        const stripTopFreeX = dir > 0 ? stripClip[0][1] : stripClip[firstLineIdx - 1][3];
        const stripBotFreeX = dir > 0 ? stripClip[stripClip.length - 1][1] : stripClip[firstLineIdx][1];
        const stripInnerFreeX = dir > 0 ? Math.max(stripBotFreeX, stripTopFreeX) : Math.min(stripBotFreeX, stripTopFreeX);
        // Both silver inner layer (back + front) AND seam tearLine stay strictly inside the ENTIRE lifted strip free edge (both bottom & top corners) even under full swipe tilt.
        const contourXs = [...intFills, ...intStrokes].flatMap((poly) => poly.pts.filter((q) => q[0] === "M" || q[0] === "L").map((q) => q[1]));
        const tearLineXs = tearLineStrokes.flatMap((st) => st.pts.filter((q) => q[0] === "M" || q[0] === "L").map((q) => q[1]));
        assert.ok(contourXs.length > 0 && tearLineXs.length > 0);
        if (dir > 0) {
          assert.ok(Math.min(...contourXs) >= stripInnerFreeX + 2.0, `dir=1 p=${p} tilt=${tilt.toFixed(1)} silver interior left end (${Math.min(...contourXs).toFixed(1)}) must stay strictly inside lifted flap full edge (${stripInnerFreeX.toFixed(1)})`);
          assert.ok(Math.min(...tearLineXs) >= stripInnerFreeX + 1.5, `dir=1 p=${p} tilt=${tilt.toFixed(1)} tearLine left end (${Math.min(...tearLineXs).toFixed(1)}) must stay strictly inside lifted flap full edge (${stripInnerFreeX.toFixed(1)})`);
        } else {
          assert.ok(Math.max(...contourXs) <= stripInnerFreeX - 2.0, `dir=-1 p=${p} tilt=${tilt.toFixed(1)} silver interior right end (${Math.max(...contourXs).toFixed(1)}) must stay strictly inside lifted flap full edge (${stripInnerFreeX.toFixed(1)})`);
          assert.ok(Math.max(...tearLineXs) <= stripInnerFreeX - 1.5, `dir=-1 p=${p} tilt=${tilt.toFixed(1)} tearLine right end (${Math.max(...tearLineXs).toFixed(1)}) must stay strictly inside lifted flap full edge (${stripInnerFreeX.toFixed(1)})`);
        }
        // Lifted flap curled silver underside tapers to a point at its free bottom corner (zero full-height vertical blunt cut) with round-cap staggered fold/edge strokes.
        const curlClip = otherClips[3];
        assert.ok(curlClip && curlClip.length >= 4, "captured lifted strip curled silver underside clip");
        const curlFreeTop = dir > 0 ? curlClip[0] : curlClip[2];
        const curlFreeBot = dir > 0 ? [null, stripClip[stripClip.length - 1][1], stripClip[stripClip.length - 1][2]] : [null, stripClip[firstLineIdx][1], stripClip[firstLineIdx][2]];
        const curlFreePt = curlFreeTop[0] === "Q" ? [curlFreeTop[3], curlFreeTop[4]] : [curlFreeTop[1], curlFreeTop[2]];
        assert.ok(Math.hypot(curlFreePt[0] - curlFreeBot[1], curlFreePt[1] - curlFreeBot[2]) < 1.5, `dir=${dir} p=${p} lifted strip curled silver underside pinches to free bottom corner instead of a blunt vertical edge`);
        assert.ok(stripEdgeStrokes.length >= 4 && stripEdgeStrokes.every((st) => st.cap === "round"), "lifted strip fold & bottom strokes use round caps");
        assert.ok(intStrokes.length > 0 && intStrokes.every((st) => st.cap === "round"), "silver interior strokes use round caps instead of blunt stacked butt ends");
        // Verify front & rear edge strokes stagger their free ends organically rather than stacking flush at one X like book pages.
        const frontEdgeStarts = intStrokes
          .filter((st) => st.tag === "front" && st.style !== "rgba(240,243,248,0.58)")
          .map((st) => (dir > 0 ? st.pts[0][1] : st.pts[st.pts.length - 1][1]));
        assert.ok(frontEdgeStarts.length >= 3 && Math.max(...frontEdgeStarts) - Math.min(...frontEdgeStarts) >= 2.0, "front burr strokes stagger organically at free end instead of stacking flush");
        const frontFill = intFills.find((f) => f.tag === "front");
        assert.ok(frontFill && frontFill.pts.length >= 4);
        const firstPt = frontFill.pts[0];
        const lastPt = frontFill.pts[frontFill.pts.length - 1];
        assert.ok(Math.hypot(firstPt[1] - lastPt[1], firstPt[2] - lastPt[2]) > 0.1, "front burr polygon closes cleanly back to its single pinched start vertex");
      }
    }
  }
});





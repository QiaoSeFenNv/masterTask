const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const env = require("../game/js/env.js");
const draw = require("../game/js/draw.js");
const layout = require("../game/js/layout.js");
const animation = require("../game/js/animation.js");
const pack = require("../game/js/pack.js");
const holoCard = require("../game/js/holo-card.js");
const roles = require("../game/data/roles.js").roles;

const ATHENA = roles.find((r) => r.id === "athena");
const PSYCHE = roles.find((r) => r.id === "psycheeros");

function makeSpyCtx(ops, stats, opts = {}) {
  const stack = [];
  let shadowBlurWrites = 0;
  const state = {
    globalAlpha: 1,
    _blend: "source-over",
    _shadowBlur: 0,
  };
  const base = {
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(v) { state.globalAlpha = v; },
    get globalCompositeOperation() { return state._blend; },
    set globalCompositeOperation(v) {
      if (opts.noBlend && v !== "source-over") return;
      state._blend = v;
    },
    get shadowBlur() { return state._shadowBlur; },
    set shadowBlur(v) {
      shadowBlurWrites++;
      if (stats) stats.shadowBlurWrites = (stats.shadowBlurWrites || 0) + 1;
      state._shadowBlur = v;
    },
    save() {
      stack.push({ alpha: state.globalAlpha, blend: state._blend });
    },
    restore() {
      const top = stack.pop();
      assert.ok(top, "balanced canvas save/restore");
      state.globalAlpha = top.alpha;
      state._blend = top.blend;
    },
    measureText: (s) => ({ width: Array.from(String(s)).length * 7 }),
    createLinearGradient() {
      if (stats) stats.gradients = (stats.gradients || 0) + 1;
      return { addColorStop() {} };
    },
    createRadialGradient() {
      if (stats) stats.gradients = (stats.gradients || 0) + 1;
      return { addColorStop() {} };
    },
    drawImage(...args) {
      if (opts.onDrawImage) opts.onDrawImage(args);
      if (ops) ops.push({ img: args[0], args, alpha: state.globalAlpha, blend: state._blend });
    },
    getImageData() {
      throw new Error("getImageData must not be called (CORS safety)");
    },
    _shadowBlurWrites: () => shadowBlurWrites,
  };
  return new Proxy(base, {
    get(target, key) {
      return key in target ? target[key] : () => {};
    },
  });
}

function setupEnv(options = {}) {
  const requests = [];
  const mainOps = [];
  const offOps = [];
  const offStats = { allocations: 0, gradients: 0, shadowBlurWrites: 0 };
  const offCanvases = [];
  const listeners = { start: [], move: [], end: [], hide: [], show: [], tilt: [] };

  const win = () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778 } });
  const mainCtx = makeSpyCtx(mainOps, null, { onDrawImage: options.onMainDrawImage });
  const mainCanvas = { width: 750, height: 1624, getContext: () => mainCtx };

  const wx = {
    getWindowInfo: win,
    getSystemInfoSync: win,
    getStorageSync: () => "tok",
    setStorageSync() {},
    removeStorageSync() {},
    createCanvas: () => mainCanvas,
    createImage: () => {
      const img = { width: 720, height: 1280 };
      Object.defineProperty(img, "src", {
        get() { return img.source || ""; },
        set(src) {
          img.source = src;
          requests.push(img);
        },
      });
      return img;
    },
    onTouchStart: (fn) => listeners.start.push(fn),
    onTouchMove: (fn) => listeners.move.push(fn),
    onTouchEnd: (fn) => listeners.end.push(fn),
    onHide: (fn) => listeners.hide.push(fn),
    onShow: (fn) => listeners.show.push(fn),
    onDeviceTilt: (fn) => listeners.tilt.push(fn),
    request(opts) {
      queueMicrotask(() => opts.success({ statusCode: 200, data: { ok: true, data: {} } }));
    },
  };

  if (options.offscreen !== false) {
    wx.createOffscreenCanvas = ({ width, height }) => {
      offStats.allocations++;
      const c = makeSpyCtx(offOps, offStats, { noBlend: options.noBlend, onDrawImage: options.onOffDrawImage });
      const canvas = { width, height, isOffscreen: true, getContext: () => c };
      offCanvases.push(canvas);
      return canvas;
    };
  }

  env.setWx(wx);
  env.refreshMetrics();
  draw.init(mainCanvas);

  const mods = [
    "config", "assets", "parallax-card", "cardface", "cardback", "role-art",
    "today-card", "calendar-card", "render", "packview", "role-video", "store", "app",
  ];
  for (const m of mods) {
    delete require.cache[require.resolve("../game/js/" + m + ".js")];
  }

  return {
    vp: env.viewport(),
    requests,
    mainOps,
    offOps,
    offStats,
    offCanvases,
    listeners,
    mainCanvas,
    config: require("../game/js/config.js"),
    assets: require("../game/js/assets.js"),
    parallax: require("../game/js/parallax-card.js"),
    todayCard: require("../game/js/today-card.js"),
    render: require("../game/js/render.js"),
    packview: require("../game/js/packview.js"),
    store: require("../game/js/store.js"),
    app: require("../game/js/app.js"),
  };
}

function loadParallaxImages(requests, roleId = "psycheeros", which = ["bg", "fg", "frame"]) {
  const byLayer = {
    bg: "parallax/bg-window.jpg",
    fg: "parallax/fg-people.webp",
    frame: "parallax/frame.webp",
  };
  for (const layer of which) {
    const req = requests.find((r) => r.source && r.source.endsWith(byLayer[layer]));
    if (req && typeof req.onload === "function") req.onload();
  }
}

test("config and assets resolve exact hosted parallax URLs, require all 3 layers, and fall back cleanly on failure without retry storms", () => {
  const { config, assets, requests } = setupEnv();

  assert.deepEqual(config.parallaxUrls("psycheeros"), {
    bg: "https://roles-api.keyseek.online/cards/parallax/bg-window.jpg",
    fg: "https://roles-api.keyseek.online/cards/parallax/fg-people.webp",
    frame: "https://roles-api.keyseek.online/cards/parallax/frame.webp",
  });
  assert.equal(config.parallaxUrls("athena"), null);
  assert.equal(config.cardUrl("parallax/bg-window.jpg"), "https://roles-api.keyseek.online/cards/parallax/bg-window.jpg");

  // Athena never requests parallax assets
  assert.equal(assets.hasParallax("athena"), false);
  assert.equal(assets.parallax("athena"), null);
  assert.equal(assets.parallaxState("athena"), "none");
  assert.equal(requests.length, 0);

  // Psycheeros loads all 3 layers lazily and returns null until ALL 3 succeed
  assert.equal(assets.hasParallax("psycheeros"), true);
  assert.equal(assets.parallaxState("psycheeros"), "idle");
  assert.equal(assets.parallax("psycheeros"), null);
  assert.equal(assets.parallaxState("psycheeros"), "loading");
  assert.equal(requests.length, 3);
  assert.deepEqual(requests.map((r) => r.source), [
    "https://roles-api.keyseek.online/cards/parallax/bg-window.jpg",
    "https://roles-api.keyseek.online/cards/parallax/fg-people.webp",
    "https://roles-api.keyseek.online/cards/parallax/frame.webp",
  ]);

  requests[0].onload();
  assert.equal(assets.parallax("psycheeros"), null, "1/3 loaded stays fallback");
  requests[1].onload();
  assert.equal(assets.parallax("psycheeros"), null, "2/3 loaded stays fallback");
  requests[2].onload();
  const layers = assets.parallax("psycheeros");
  assert.ok(layers && layers.bg === requests[0] && layers.fg === requests[1] && layers.frame === requests[2]);
  assert.equal(assets.parallaxState("psycheeros"), "ready");
  assert.equal(assets.parallax("psycheeros"), layers, "cached object identity preserved");
  assert.equal(requests.length, 3, "no duplicate requests");

  // Failure on any layer stays null without retry storm
  const h2 = setupEnv();
  h2.assets.parallax("psycheeros");
  assert.equal(h2.requests.length, 3);
  h2.requests[0].onload();
  h2.requests[1].onerror();
  h2.requests[2].onload();
  assert.equal(h2.assets.parallax("psycheeros"), null);
  assert.equal(h2.assets.parallax("psycheeros"), null);
  assert.equal(h2.assets.parallaxState("psycheeros"), "failed");
  assert.equal(h2.requests.length, 3, "no retry storm after layer error");
});

test("computeOffsets enforces bg opposite, fg positive (<= +-14px scaled by card width), and frame small positive", () => {
  const { parallax } = setupEnv();

  const refPos = parallax.computeOffsets(1, 1, 280, 420);
  assert.ok(refPos.bgX < 0 && refPos.bgY < 0, "bg moves opposite to input");
  assert.ok(refPos.fgX > 0 && refPos.fgY > 0, "fg moves positively with input");
  assert.ok(refPos.fgX <= 14 && refPos.fgY <= 14, "fg strictly within +-14px");
  assert.equal(refPos.fgX, 14);
  assert.ok(refPos.frameX > 0 && refPos.frameX < refPos.fgX * 0.5, "frame moves positively by a small amount");
  assert.ok(refPos.frameY > 0 && refPos.frameY < refPos.fgY * 0.5);

  const refNeg = parallax.computeOffsets(-1, -1, 280, 420);
  assert.equal(refNeg.bgX, -refPos.bgX);
  assert.equal(refNeg.fgX, -refPos.fgX);
  assert.equal(refNeg.frameX, -refPos.frameX);

  // Proportional scaling with card width
  const sheet = parallax.computeOffsets(1, 0, 200, 300);
  assert.equal(sheet.fgX, 10, "200px card scales fg max to 10px");
  const reveal = parallax.computeOffsets(1, 0, 180, 270);
  assert.equal(reveal.fgX, 9, "180px card scales fg max to 9px");

  // Hard cap at +-14px even on oversized cards
  const huge = parallax.computeOffsets(2, -3, 420, 630);
  assert.equal(huge.fgX, 14, "clamped and capped at +14px");
  assert.ok(Math.abs(huge.fgY) <= 14);

  const rest = parallax.computeOffsets(0, 0, 280, 420);
  assert.equal(rest.bgX, 0);
  assert.equal(rest.fgX, 0);
  assert.equal(rest.frameX, 0);
});

test("parallax-card uses lightweight pre-generated offscreen glow cache with zero shadowBlur and zero per-frame allocations", () => {
  const source = fs.readFileSync(path.join(__dirname, "../game/js/parallax-card.js"), "utf8");
  assert.doesNotMatch(source, /shadowBlur/, "forbid shadowBlur in parallax-card.js");
  assert.doesNotMatch(source, /getImageData/, "forbid getImageData (CORS taint safety)");
  assert.doesNotMatch(source, /requestAnimationFrame\s*\(|setTimeout\s*\(|setInterval\s*\(/, "no autonomous timers");
  assert.doesNotMatch(source, /require\(['"]\.\/store|TEAR_SWIPE|FLIP_MS|\.mp4/, "no store/gameplay/tear coupling");

  const { parallax, offStats, offOps } = setupEnv();
  const layers = {
    bg: { width: 720, height: 1280, tag: "bg" },
    fg: { width: 720, height: 1280, tag: "fg" },
    frame: { width: 720, height: 1280, tag: "frame" },
  };
  const renderer = parallax.createRenderer({ width: 280, height: 420, radius: 18 });
  const firstOut = renderer.surface(PSYCHE, layers, 0, 0, { border: "#fff", borderWidth: 1 });
  assert.ok(firstOut, "offscreen composite surface produced");
  const allocsAfterInit = offStats.allocations;
  assert.equal(offStats.shadowBlurWrites, 0, "zero shadowBlur calls");
  assert.equal(offStats.gradients, 0, "zero gradient allocations");

  // Identical pose reuses cached surface with zero draw calls
  const drawCountBefore = offOps.length;
  const cachedOut = renderer.surface(PSYCHE, layers, 0, 0, { border: "#fff", borderWidth: 1 });
  assert.equal(cachedOut, firstOut);
  assert.equal(offOps.length, drawCountBefore, "unchanged pose skips redraw");

  // 30 interactive drag frames reuse output + glow cache with zero new canvas allocations or shadowBlur
  for (let i = 1; i <= 30; i++) {
    const nx = Math.sin(i * 0.3);
    const ny = Math.cos(i * 0.25) * 0.6;
    const out = renderer.surface(PSYCHE, layers, nx, ny, { border: "#fff", borderWidth: 1 });
    assert.equal(out, firstOut);
  }
  assert.equal(offStats.allocations, allocsAfterInit, "zero per-frame canvas allocations");
  assert.equal(offStats.shadowBlurWrites, 0, "zero shadowBlur across drag frames");
  assert.equal(offStats.gradients, 0, "zero per-frame gradients");
  assert.equal(firstOut.getContext("2d").globalAlpha, 1);
  assert.equal(firstOut.getContext("2d").globalCompositeOperation, "source-over");

  // Verify draw order on last composed frame: bg -> glowCanvas -> fg -> frame
  const last4 = offOps.slice(-4);
  assert.equal(last4[0].img, layers.bg, "layer 1 is bg");
  assert.equal(last4[1].img.isOffscreen, true, "layer 2 is cached offscreen rim glow");
  assert.equal(last4[2].img, layers.fg, "layer 3 is fg people");
  assert.equal(last4[3].img, layers.frame, "layer 4 is frame overlay");

  renderer.release();
});

test("Today view renders 3-layer parallax for effect-tier psycheeros on drag/tilt, stays static for plain/holo tiers, returns smoothly, and leaves athena static", () => {
  const { vp, requests, offOps, todayCard, assets } = setupEnv();
  const effectFusion = { version: 1, roles: { psycheeros: { plain: 0, holo: 0, effect: 1, seenTimes: 9 } } };
  const state = {
    status: "ready",
    tab: "today",
    draw: { date: "2026-12-21", seed: "p1", role: PSYCHE, tasks: [] },
    fusion: effectFusion,
    anim: { kind: "" },
    scroll: 0,
  };

  // Plain/holo tier psycheeros stays static and never requests parallax layers
  const plainState = { ...state, fusion: { version: 1, roles: { psycheeros: { plain: 2, holo: 1, effect: 0, seenTimes: 5 } } } };
  animation.withTime(900, () => todayCard.render(vp, plainState));
  assert.equal(todayCard.snapshot().parallax, null, "non-effect psycheeros disables parallax");
  assert.ok(requests.every((r) => !r.source.includes("/parallax/")), "non-effect psycheeros never requests parallax layers");
  todayCard.reset();

  // Effect-tier psycheeros before parallax layers load: triggers load and falls back to static greek-psyche-eros.jpg
  animation.withTime(1000, () => todayCard.render(vp, state));
  const staticReq = requests.find((r) => r.source.endsWith("greek-psyche-eros.jpg"));
  assert.ok(staticReq, "static fallback portrait requested");
  staticReq.onload();
  assert.equal(todayCard.snapshot().parallax.ready, false);

  // Load all 3 parallax layers
  loadParallaxImages(requests);
  offOps.length = 0;
  animation.withTime(1016, () => todayCard.render(vp, state));
  assert.equal(todayCard.snapshot().parallax.ready, true);
  assert.equal(todayCard.snapshot().parallax.active, true);

  // Drag right-down on card face -> bg moves left-up, fg moves right-down (<=14px), frame moves small right-down
  const r = todayCard.rect(vp);
  animation.withTime(1020, () => {
    assert.equal(todayCard.begin(r.x + r.w * 0.5, r.y + r.h * 0.5), true);
    todayCard.move(r.x + r.w * 0.92, r.y + r.h * 0.85);
  });
  for (let i = 1; i <= 30; i++) {
    animation.withTime(1020 + i * 16, () => todayCard.render(vp, state));
  }
  const dragged = todayCard.snapshot().parallax;
  assert.ok(dragged.bgX < 0 && dragged.bgY < 0, "bg shifted opposite");
  assert.ok(dragged.fgX > 0 && dragged.fgX <= 18, "fg shifted positive within effect-tier safe bounds");
  assert.ok(dragged.frameX > 0 && dragged.frameX < dragged.fgX * 0.5, "frame shifted small positive");

  // Release -> smoothly returns to center over 420ms
  const releaseAt = 1020 + 30 * 16;
  animation.withTime(releaseAt, () => todayCard.end(false, false));
  animation.withTime(releaseAt + 210, () => todayCard.render(vp, state));
  const midReturn = todayCard.snapshot().parallax;
  assert.ok(midReturn.fgX > 0 && midReturn.fgX < dragged.fgX, "smooth mid-return interpolation");
  animation.withTime(releaseAt + 420, () => todayCard.render(vp, state));
  const rested = todayCard.snapshot().parallax;
  assert.equal(rested.fgX, 0, "returned cleanly to center");
  assert.equal(rested.bgX, 0);
  assert.equal(rested.frameX, 0);

  // Tap still flips to back; back face disables parallax
  animation.withTime(2200, () => {
    todayCard.begin(r.x + r.w / 2, r.y + r.h / 2);
    todayCard.end(false, true);
  });
  animation.withTime(2200 + todayCard.TURN_MS, () => todayCard.render(vp, state));
  assert.equal(todayCard.snapshot().back, true, "tap still flips to back");
  assert.equal(todayCard.snapshot().parallax.active, false, "parallax disabled on back face");

  // Flip back to front and verify device tilt drives parallax
  animation.withTime(3000, () => {
    todayCard.begin(r.x + r.w / 2, r.y + r.h / 2);
    todayCard.end(false, true);
  });
  animation.withTime(3000 + todayCard.TURN_MS, () => todayCard.render(vp, state));
  assert.equal(todayCard.snapshot().back, false);
  animation.withTime(3500, () => assert.equal(todayCard.setTilt(-0.8, 0.5), true));
  for (let i = 1; i <= 25; i++) animation.withTime(3500 + i * 16, () => todayCard.render(vp, state));
  const tilted = todayCard.snapshot().parallax;
  assert.ok(tilted.fgX < 0 && tilted.bgX > 0, "device tilt drives parallax in matching directions");
  assert.ok(Math.abs(tilted.fgX) <= 18);

  // Athena stays completely static and requests zero parallax layers
  const reqCountBeforeAthena = requests.length;
  const athenaState = { ...state, draw: { date: "2026-12-21", seed: "a1", role: ATHENA, tasks: [] } };
  animation.withTime(4200, () => todayCard.render(vp, athenaState));
  assert.equal(todayCard.snapshot().parallax, null);
  assert.equal(todayCard.setTilt(0.8, 0.4), false, "athena ignores parallax device tilt");
  assert.ok(requests.slice(reqCountBeforeAthena).every((req) => !req.source.includes("/parallax/")));
  assert.equal(assets.peekParallax("athena"), null);
});

test("Collection detail sheet renders 3-layer parallax for effect-tier psycheeros scaled to card width, keeps lower tiers static, returns smoothly, and preserves flip", () => {
  const { vp, requests, render } = setupEnv();
  const sel = { ...PSYCHE, owned: true, times: 9, tier: 3, level: 3, taskCount: 4 };
  const effectFusion = { version: 1, roles: { psycheeros: { plain: 0, holo: 0, effect: 1, seenTimes: 9 } } };
  const cardRect = layout.sheetCardRect(vp);

  // Non-effect psycheeros stays static
  const holoSel = { ...PSYCHE, owned: true, times: 3, tier: 2, level: 2, taskCount: 4 };
  animation.withTime(900, () => render.renderSheet(vp, { selected: holoSel, fusion: { version: 1, roles: { psycheeros: { plain: 0, holo: 1, effect: 0, seenTimes: 3 } } } }));
  assert.equal(render.sheetHolo.snapshot().parallax, null, "holo-tier psycheeros detail sheet stays static");
  assert.ok(requests.every((r) => !r.source.includes("/parallax/")), "holo-tier psycheeros never requests parallax layers");
  render.renderSheet(vp, { selected: null });

  // First render before parallax layers load -> fallback
  animation.withTime(1000, () => render.renderSheet(vp, { selected: sel, fusion: effectFusion }));
  assert.equal(render.sheetHolo.snapshot().parallax.ready, false);

  // Load 3 layers -> parallax active
  loadParallaxImages(requests);
  animation.withTime(1016, () => render.renderSheet(vp, { selected: sel, fusion: effectFusion }));
  assert.equal(render.sheetHolo.snapshot().parallax.ready, true);
  assert.equal(render.sheetHolo.snapshot().parallax.active, true);

  // Drag on detail card
  animation.withTime(1020, () => {
    assert.equal(render.sheetHolo.begin(cardRect.x + cardRect.w * 0.5, cardRect.y + cardRect.h * 0.5), true);
    render.sheetHolo.move(cardRect.x + cardRect.w * 0.95, cardRect.y + cardRect.h * 0.2);
  });
  for (let i = 1; i <= 30; i++) animation.withTime(1020 + i * 16, () => render.renderSheet(vp, { selected: sel, fusion: effectFusion }));
  const dragged = render.sheetHolo.snapshot().parallax;
  const expectedMax = 14 * (cardRect.w / 280);
  assert.ok(dragged.fgX > 0 && dragged.fgX <= expectedMax + 0.01, "fg displacement scaled to sheet card width");
  assert.ok(dragged.bgX < 0, "bg opposite");
  assert.ok(dragged.frameX > 0 && dragged.frameX < dragged.fgX * 0.5, "frame small positive");

  // Smooth release return
  const relAt = 1020 + 30 * 16;
  animation.withTime(relAt, () => render.sheetHolo.end(false, false));
  animation.withTime(relAt + 420, () => render.renderSheet(vp, { selected: sel, fusion: effectFusion }));
  assert.equal(render.sheetHolo.snapshot().parallax.fgX, 0);

  // Tap opens card viewer without flipping (parallax stays active), then viewer flip turns to back and disables parallax
  animation.withTime(2200, () => {
    render.sheetHolo.begin(cardRect.x + cardRect.w / 2, cardRect.y + cardRect.h / 2);
    render.sheetHolo.end(false, true);
  });
  animation.withTime(2200, () => render.renderSheet(vp, { selected: sel, fusion: effectFusion }));
  assert.equal(render.cardViewer.isOpen(), true);
  assert.equal(render.sheetHolo.snapshot().back, false);
  assert.equal(render.sheetHolo.snapshot().parallax.active, true);
  animation.withTime(2200, () => render.cardViewer.flip());
  animation.withTime(2200 + 420, () => render.renderSheet(vp, { selected: sel, fusion: effectFusion }));
  assert.equal(render.sheetHolo.snapshot().back, true);
  assert.equal(render.sheetHolo.snapshot().parallax.active, false);

  // Switching to athena stays static
  const athenaSel = { ...ATHENA, owned: true, times: 1, tier: 1, level: 1, taskCount: 4 };
  animation.withTime(2800, () => render.renderSheet(vp, { selected: athenaSel, fusion: effectFusion }));
  assert.equal(render.sheetHolo.snapshot().parallax, null);
});

test("Draw/flip/reveal: ring card backs and reveal always stay static plain card even if player already owns effect tier", () => {
  const { vp, requests, mainOps, packview, store, app } = setupEnv({ offscreen: false });

  // 1. Ring stage: unflipped psycheeros card backs NEVER touch parallax layers
  const offer = Array.from({ length: 9 }, () => PSYCHE);
  const ringState = {
    tab: "today",
    status: "ready",
    offer,
    picked: [],
    pickedAt: {},
    ringSpin: 0,
    fusion: { version: 1, roles: { psycheeros: { plain: 0, holo: 0, effect: 1, seenTimes: 9 } } },
    anim: { kind: "ring", at: 1000, series: "joy" },
  };
  animation.withTime(1000, () => packview.render(vp, ringState));
  assert.ok(requests.every((r) => !r.source.includes("/parallax/")), "ring card backs never request parallax");

  // 2. Reveal stage: even when effect card is already owned, newly drawn reveal is always static plain card (no parallax)
  const revealAt = 2000;
  Object.assign(store.state, {
    tab: "today",
    status: "ready",
    offer: [],
    draw: { date: "2026-12-21", seed: "rev1", role: PSYCHE, tasks: [] },
    fusion: { version: 1, roles: { psycheeros: { plain: 1, holo: 0, effect: 1, seenTimes: 10 } } },
    anim: { kind: "reveal", at: revealAt, series: "joy", slotIndex: 0 },
    selected: null,
  });

  animation.withTime(revealAt, () => app.render(revealAt));
  assert.ok(requests.every((r) => !r.source.includes("/parallax/")), "reveal never requests parallax layers");
  const staticImg = requests.find((r) => r.source.endsWith("greek-psyche-eros.jpg"));
  assert.ok(staticImg, "reveal uses static greek-psyche-eros.jpg");
  staticImg.onload();
  mainOps.length = 0;
  animation.withTime(revealAt + 150, () => app.render(revealAt + 150));
  assert.ok(mainOps.some((op) => op.img === staticImg), "reveal draws static plain portrait");
  assert.equal(packview.revealParallax.snapshot().active, false);

  // Tap after REVEAL_FOCUS_MS finishes reveal cleanly
  const cx = 187.5;
  const cy = layout.contentTop(vp) + layout.contentH(vp) * 0.42;
  store.state.anim = { kind: "reveal", at: 5000, series: "joy", slotIndex: 0 };
  animation.withTime(5000 + pack.REVEAL_FOCUS_MS + 20, () => {
    app.render(5000 + pack.REVEAL_FOCUS_MS + 20);
    app.onTouchStart({ touches: [{ identifier: 2, clientX: cx, clientY: cy }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 2, clientX: cx, clientY: cy }] });
  });
  assert.equal(store.state.anim.kind, "", "tap after REVEAL_FOCUS_MS still finishes reveal");
});

test("Calendar drag-to-flip priority, redline gameplay constants, and wx-bridge deviceorientation tilt hook stay intact", async () => {
  // 1. Redline gameplay & holo constants unchanged
  assert.equal(pack.OPEN_MS, 480);
  assert.equal(pack.TEAR_SWIPE, 150);
  assert.equal(pack.TEAR_FINISH_MS, 480);
  assert.equal(pack.TOP_MS, 620);
  assert.equal(pack.FLIP_MS, 420);
  assert.equal(pack.PACK_FLIP_MS, 340);
  assert.equal(pack.REVEAL_MS, 2400);
  assert.equal(pack.REVEAL_FOCUS_MS, 380);
  assert.equal(holoCard.MAX_TILT, 12);
  assert.equal(holoCard.RETURN_MS, 420);

  // 2. Non-holo calendar viewer keeps drag-to-flip priority on psycheeros
  const { vp, requests, todayCard } = setupEnv();
  const calViewer = todayCard.create();
  const calState = { status: "ready", tab: "calendar", draw: { date: "2026-12-20", role: PSYCHE }, anim: { kind: "" } };
  animation.withTime(1000, () => calViewer.render(vp, calState));
  loadParallaxImages(requests);
  animation.withTime(1016, () => calViewer.render(vp, calState));
  const r = calViewer.rect(vp);
  calViewer.begin(r.x + 20, r.y + 40);
  calViewer.move(r.x + r.w * 0.85, r.y + 40);
  assert.ok(Math.abs(calViewer.snapshot().yaw) > 0.5, "calendar drag-to-flip rotates yaw without interference");

  // 3. Web wx-bridge passively forwards deviceorientation to wx.onDeviceTilt
  const { installWechatBridge } = await import(pathToFileURL(path.resolve(__dirname, "../web/wx-bridge.js")).href);
  const winListeners = new Map();
  const fakeWin = {
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
  };
  const fakeEl = () => ({
    style: {},
    clientWidth: 375,
    clientHeight: 812,
    width: 750,
    height: 1624,
    addEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 375, height: 812 }),
    getContext: () => makeSpyCtx(),
  });
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevWx = globalThis.wx;
  const prevLoc = globalThis.location;
  const prevDpr = globalThis.devicePixelRatio;
  globalThis.window = fakeWin;
  globalThis.document = { hidden: false, addEventListener() {}, createElement: fakeEl };
  globalThis.location = { href: "http://127.0.0.1:4173/" };
  globalThis.devicePixelRatio = 2;
  try {
    installWechatBridge({ canvas: fakeEl(), surface: fakeEl(), api: { request: () => ({ statusCode: 200, data: {} }) }, modal() {} });
    const received = [];
    globalThis.wx.onDeviceTilt((ev) => received.push(ev));
    for (const fn of winListeners.get("deviceorientation") || []) {
      fn({ gamma: 12.5, beta: 70 });
    }
    assert.equal(received.length, 1);
    assert.equal(received[0].nx, 0.5);
    assert.equal(received[0].ny, 1);
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.wx = prevWx;
    globalThis.location = prevLoc;
    globalThis.devicePixelRatio = prevDpr;
  }
});

test("Layer draw failure falls back safely to static greek-psyche-eros.jpg, and ring flip-up / top flight always stay static plain card", () => {
  let failFg = true;
  const { vp, requests, mainOps, packview, todayCard } = setupEnv({
    offscreen: false,
    onMainDrawImage(args) {
      if (failFg && args[0] && args[0].source && args[0].source.endsWith("fg-people.webp")) {
        throw new Error("corrupt webp frame");
      }
    },
  });

  // Load static portrait + all 3 parallax layers for effect-tier psycheeros
  const state = {
    status: "ready",
    tab: "today",
    draw: { date: "2026-12-21", seed: "err1", role: PSYCHE, tasks: [] },
    fusion: { version: 1, roles: { psycheeros: { plain: 0, holo: 0, effect: 1, seenTimes: 9 } } },
    anim: { kind: "" },
    scroll: 0,
  };
  animation.withTime(1000, () => todayCard.render(vp, state));
  const staticImg = requests.find((r) => r.source.endsWith("greek-psyche-eros.jpg"));
  assert.ok(staticImg);
  staticImg.onload();
  loadParallaxImages(requests);

  // When fg drawImage throws, Today card restores canvas and falls back to static greek-psyche-eros.jpg
  mainOps.length = 0;
  animation.withTime(1016, () => todayCard.render(vp, state));
  assert.ok(mainOps.some((op) => op.img === staticImg), "falls back to static greek-psyche-eros.jpg when layer draw throws");

  // Ring flip-up (p >= 0.5) and top flight ALWAYS draw static plain card (never parallax)
  failFg = false;
  const offer = Array.from({ length: 9 }, (_, i) => (i === 0 ? PSYCHE : ATHENA));
  const flipAt = 2000;
  const ringFlipState = {
    tab: "today",
    status: "ready",
    offer,
    picked: ["psycheeros"],
    pickedIndex: 0,
    pickedAt: { psycheeros: flipAt },
    ringSpin: 0,
    fusion: { version: 1, roles: { psycheeros: { plain: 0, holo: 0, effect: 1, seenTimes: 9 } } },
    anim: { kind: "top", at: flipAt + pack.FLIP_MS, series: "joy" },
  };
  // Before flip midpoint (p < 0.5): card back only, no parallax drawn
  mainOps.length = 0;
  animation.withTime(flipAt + pack.FLIP_MS * 0.2, () => packview.render(vp, ringFlipState));
  assert.ok(!mainOps.some((op) => op.img && op.img.source && op.img.source.includes("/parallax/")), "first half of flip stays card back");

  // Past flip midpoint (p >= 0.5): ring card draws static portrait, never parallax
  mainOps.length = 0;
  animation.withTime(flipAt + pack.FLIP_MS * 0.75, () => packview.render(vp, ringFlipState));
  assert.ok(mainOps.some((op) => op.img === staticImg), "flipped face-up ring card draws static plain portrait");
  assert.ok(!mainOps.some((op) => op.img && op.img.source && op.img.source.includes("/parallax/")), "ring flip never draws parallax layers");

  // Top flight stage: draws static plain portrait, never parallax
  mainOps.length = 0;
  animation.withTime(flipAt + pack.FLIP_MS + 200, () => packview.render(vp, ringFlipState));
  assert.ok(mainOps.some((op) => op.img === staticImg), "top flight draws static plain portrait");
  assert.ok(!mainOps.some((op) => op.img && op.img.source && op.img.source.includes("/parallax/")), "top flight never draws parallax layers");
});

test("Long-press on effect-tier psycheeros Today card coexists cleanly with drag parallax (moving cancels charge, holding keeps charge)", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { vp, requests, todayCard, store, app } = setupEnv();
  const roleLines = require("../game/js/role-lines.js");
  const roleVideo = require("../game/js/role-video.js");
  roleLines.VIDEO_ROLE_IDS.psycheeros = true;

  Object.assign(store.state, {
    status: "ready",
    tab: "today",
    draw: { date: "2026-12-21", seed: "lp1", role: PSYCHE, tasks: [] },
    fusion: { version: 1, roles: { psycheeros: { plain: 0, holo: 0, effect: 1, seenTimes: 9 } } },
    anim: { kind: "" },
    selected: null,
  });
  animation.withTime(1000, () => app.render(1000));
  loadParallaxImages(requests);
  animation.withTime(1016, () => app.render(1016));

  const r = todayCard.rect(vp);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;

  // Touch start arms long-press charge
  animation.withTime(1020, () => {
    app.onTouchStart({ touches: [{ identifier: 1, clientX: cx, clientY: cy }] });
  });
  assert.equal(roleVideo.chargeSnapshot().phase, "charging");

  // Dragging beyond LONG_PRESS_MOVE_PX cancels charge and smoothly drives parallax
  animation.withTime(1040, () => {
    app.onTouchMove({ touches: [{ identifier: 1, clientX: cx + 60, clientY: cy + 20 }] });
  });
  for (let i = 1; i <= 15; i++) animation.withTime(1040 + i * 16, () => app.render(1040 + i * 16));
  assert.notEqual(roleVideo.chargeSnapshot().phase, "charging", "drag cancels long-press charge");
  assert.ok(todayCard.snapshot().parallax.fgX > 0, "drag drives parallax smoothly");

  // Release does not flip and smoothly returns to center
  const endAt = 1040 + 15 * 16;
  animation.withTime(endAt, () => {
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 1, clientX: cx + 60, clientY: cy + 20 }] });
  });
  animation.withTime(endAt + 420, () => app.render(endAt + 420));
  assert.equal(todayCard.snapshot().back, false, "drag release does not trigger flip");
  assert.equal(todayCard.snapshot().parallax.fgX, 0, "parallax smoothly returns to center");
});


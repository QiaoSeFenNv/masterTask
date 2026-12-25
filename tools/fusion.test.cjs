const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const env = require("../game/js/env.js");
const draw = require("../game/js/draw.js");
const layout = require("../game/js/layout.js");
const animation = require("../game/js/animation.js");
const fusion = require("../game/js/fusion.js");
const athenaFx = require("../game/js/athena-fx.js");
const cardLevel = require("../game/js/card-level.js");
const roles = require("../game/data/roles.js").roles;

const ROOT = path.resolve(__dirname, "..");

function makeMemoryStorage() {
  const map = new Map();
  return {
    map,
    getStorageSync(k) {
      return map.has(k) ? map.get(k) : "";
    },
    setStorageSync(k, v) {
      map.set(k, String(v));
    },
    removeStorageSync(k) {
      map.delete(k);
    },
  };
}

function freshModules(names) {
  for (const name of names) {
    const resolved = require.resolve(`../game/js/${name}.js`);
    delete require.cache[resolved];
  }
}

function makeCanvasSetup(extraWx = {}) {
  const ops = [];
  const stack = [];
  let shadowBlurWrites = 0;
  let gradientAllocations = 0;
  const storage = makeMemoryStorage();
  const win = () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778 } });
  env.setWx({
    getWindowInfo: win,
    getSystemInfoSync: win,
    getStorageSync: storage.getStorageSync,
    setStorageSync: storage.setStorageSync,
    removeStorageSync: storage.removeStorageSync,
    ...extraWx,
  });
  const target = {
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    strokeStyle: "#000",
    fillStyle: "#000",
    save() {
      stack.push(this.globalAlpha);
    },
    restore() {
      this.globalAlpha = stack.pop() ?? 1;
    },
    measureText: (s) => ({ width: String(s).length * 6 }),
    createLinearGradient: () => {
      gradientAllocations++;
      return { addColorStop() {} };
    },
    createRadialGradient: () => {
      gradientAllocations++;
      return { addColorStop() {} };
    },
    fillText: (...args) => ops.push(["text", ...args]),
    drawImage: (...args) => ops.push(["image", ...args]),
    stroke: () => ops.push(["stroke"]),
    fill: () => ops.push(["fill"]),
  };
  const ctx = new Proxy(target, {
    get(o, k) {
      return k in o ? o[k] : () => {};
    },
    set(o, k, v) {
      if (k === "shadowBlur" && Number(v) > 0) shadowBlurWrites++;
      o[k] = v;
      return true;
    },
  });
  const canvas = { width: 750, height: 1624, getContext: () => ctx };
  draw.init(canvas);
  return {
    vp: env.viewport(),
    ops,
    ctx,
    canvas,
    storage,
    getShadowBlurWrites: () => shadowBlurWrites,
    getGradientAllocations: () => gradientAllocations,
    resetGradientAllocations: () => {
      gradientAllocations = 0;
    },
  };
}

test("Fusion rules: single-source COST_HOLO/COST_EFFECT=2 (2 plain -> 1 holo, 2 holo -> 1 effect), insufficient materials rejected without deduction, and owned effect blocks duplicate effect fusion", () => {
  assert.equal(fusion.COST_HOLO, 2, "test-tier COST_HOLO is 2");
  assert.equal(fusion.COST_EFFECT, 2, "test-tier COST_EFFECT is 2");
  assert.equal(fusion.recipeText(), "2 张普卡合 1 张彩光，2 张彩光合 1 张特效");

  const baseInv = {
    version: 1,
    roles: {
      athena: { plain: 3, holo: 1, effect: 0, seenTimes: 5 },
    },
  };

  // Insufficient for effect (only 1 holo, needs COST_EFFECT=2)
  const checkEffectFail = fusion.canFuse(baseInv, "athena", "effect");
  assert.equal(checkEffectFail.ok, false);
  assert.equal(checkEffectFail.code, "INSUFFICIENT");
  assert.equal(checkEffectFail.cost, fusion.COST_EFFECT);
  assert.equal(checkEffectFail.missing, 1);
  assert.equal(checkEffectFail.reason, "彩光卡不足，还差 1 张");
  const resEffectFail = fusion.fuse(baseInv, "athena", "effect");
  assert.equal(resEffectFail.ok, false);
  assert.deepEqual(fusion.getRoleCounts(resEffectFail.inventory, "athena"), {
    plain: 3,
    holo: 1,
    effect: 0,
    seenTimes: 5,
    total: 4,
  });

  // 2 plain -> 1 holo consumes COST_HOLO(2) plain, adds 1 holo, does not mutate baseInv
  const checkHoloOk = fusion.canFuse(baseInv, "athena", "holo");
  assert.equal(checkHoloOk.ok, true);
  assert.equal(checkHoloOk.cost, fusion.COST_HOLO);
  assert.equal(checkHoloOk.missing, 0);
  const resHolo = fusion.fuse(baseInv, "athena", "holo");
  assert.equal(resHolo.ok, true);
  assert.equal(resHolo.tier, fusion.TIER_HOLO);
  assert.equal(baseInv.roles.athena.plain, 3, "pure fuse does not mutate input inventory");
  assert.deepEqual(resHolo.counts, { plain: 1, holo: 2, effect: 0, seenTimes: 5, total: 3 });

  // Now plain=1 cannot fuse holo again (missing 1) and does not deduct
  const resHoloFail = fusion.fuse(resHolo.inventory, "athena", "holo");
  assert.equal(resHoloFail.ok, false);
  assert.equal(resHoloFail.code, "INSUFFICIENT");
  assert.equal(fusion.missingFor(resHolo.inventory, "athena", "holo"), 1);
  assert.equal(fusion.getRoleCounts(resHoloFail.inventory, "athena").plain, 1);

  // 2 holo -> 1 effect consumes COST_EFFECT(2) holo, sets effect = 1, raises tier to 3
  const resEffect = fusion.fuse(resHolo.inventory, "athena", "effect");
  assert.equal(resEffect.ok, true);
  assert.equal(resEffect.tier, fusion.TIER_EFFECT);
  assert.deepEqual(resEffect.counts, { plain: 1, holo: 0, effect: 1, seenTimes: 5, total: 2 });

  // Already owns effect: even with >=2 extra holo, refuses duplicate effect fusion without wasting materials
  const richEffectInv = {
    version: 1,
    roles: {
      athena: { plain: 2, holo: 3, effect: 1, seenTimes: 12 },
    },
  };
  const checkDupEffect = fusion.canFuse(richEffectInv, "athena", "effect");
  assert.equal(checkDupEffect.ok, false);
  assert.equal(checkDupEffect.code, "ALREADY_OWNED");
  assert.equal(fusion.missingFor(richEffectInv, "athena", "effect"), 0);
  const resDupEffect = fusion.fuse(richEffectInv, "athena", "effect");
  assert.equal(resDupEffect.ok, false);
  assert.equal(resDupEffect.code, "ALREADY_OWNED");
  assert.equal(fusion.getRoleCounts(resDupEffect.inventory, "athena").holo, 3, "no holo wasted on ALREADY_OWNED");
  assert.equal(fusion.getRoleCounts(resDupEffect.inventory, "athena").effect, 1);

  // Storage persistence round-trip & malformed payload resilience
  const st = makeMemoryStorage();
  assert.equal(fusion.saveInventory(resEffect.inventory, st), true);
  assert.ok(st.map.has(fusion.STORAGE_KEY), "persists under roles.fusion.v1 key");
  const loaded = fusion.loadInventory(st);
  assert.deepEqual(loaded, resEffect.inventory);
  st.setStorageSync(fusion.STORAGE_KEY, "{broken-json");
  assert.deepEqual(fusion.loadInventory(st), fusion.createEmptyInventory());
  fusion.clearInventory(st);
  assert.deepEqual(fusion.loadInventory(st), fusion.createEmptyInventory());
});

test("Watermark sync: first migration plain=times, delta increment, idempotent re-sync, and smaller times never deducts or crashes", () => {
  const empty = fusion.createEmptyInventory();

  // times = 0 on fresh role does nothing
  const zeroSync = fusion.syncRoleTimes(empty, "athena", 0);
  assert.equal(zeroSync.changed, false);
  assert.equal(fusion.tierOf(zeroSync.inventory, "athena"), fusion.TIER_NONE);

  // First migration: plain = times, seenTimes = times
  const mig = fusion.syncRoleTimes(empty, "athena", 3);
  assert.equal(mig.changed, true);
  assert.deepEqual(fusion.getRoleCounts(mig.inventory, "athena"), {
    plain: 3,
    holo: 0,
    effect: 0,
    seenTimes: 3,
    total: 3,
  });

  // Fuse 2 plain -> 1 holo (leaving plain=1, holo=1, seenTimes=3)
  const fused = fusion.fuse(mig.inventory, "athena", "holo").inventory;
  assert.deepEqual(fusion.getRoleCounts(fused, "athena"), {
    plain: 1,
    holo: 1,
    effect: 0,
    seenTimes: 3,
    total: 2,
  });

  // Repeated sync with same times=3 must NOT re-add plain
  const repeat = fusion.syncRoleTimes(fused, "athena", 3);
  assert.equal(repeat.changed, false);
  assert.deepEqual(fusion.getRoleCounts(repeat.inventory, "athena"), {
    plain: 1,
    holo: 1,
    effect: 0,
    seenTimes: 3,
    total: 2,
  });

  // Subsequent draws raise times 3 -> 5 => plain += 2 (1 -> 3), seenTimes -> 5
  const delta = fusion.syncRoleTimes(repeat.inventory, "athena", 5);
  assert.equal(delta.changed, true);
  assert.deepEqual(fusion.getRoleCounts(delta.inventory, "athena"), {
    plain: 3,
    holo: 1,
    effect: 0,
    seenTimes: 5,
    total: 4,
  });

  // Smaller times (account reset / switch: times=2 or times=0) must NOT deduct or crash
  const smaller = fusion.syncRoleTimes(delta.inventory, "athena", 2);
  assert.equal(smaller.changed, false);
  assert.deepEqual(fusion.getRoleCounts(smaller.inventory, "athena"), {
    plain: 3,
    holo: 1,
    effect: 0,
    seenTimes: 5,
    total: 4,
  });
  const resetZero = fusion.syncRoleTimes(smaller.inventory, "athena", 0);
  assert.equal(resetZero.changed, false);
  assert.equal(fusion.getRoleCounts(resetZero.inventory, "athena").seenTimes, 5);

  // Batch stats sync
  const statsSync = fusion.syncFromStats(resetZero.inventory, {
    collected: [
      { roleId: "athena", times: 6 },
      { roleId: "psycheeros", times: 2 },
    ],
  });
  assert.equal(statsSync.changed, true);
  assert.equal(fusion.getRoleCounts(statsSync.inventory, "athena").plain, 4);
  assert.equal(fusion.getRoleCounts(statsSync.inventory, "psycheeros").plain, 2);
  assert.equal(fusion.getRoleCounts(statsSync.inventory, "psycheeros").seenTimes, 2);
});

test("tierOf returns highest owned tier strictly from inventory (never auto-upgrading from duplicate plain count)", () => {
  const inv = {
    version: 1,
    roles: {
      noneRole: { plain: 0, holo: 0, effect: 0, seenTimes: 0 },
      plainMany: { plain: 9, holo: 0, effect: 0, seenTimes: 9 },
      holoOnly: { plain: 0, holo: 1, effect: 0, seenTimes: 3 },
      holoAndPlain: { plain: 5, holo: 2, effect: 0, seenTimes: 11 },
      effectOnly: { plain: 0, holo: 0, effect: 1, seenTimes: 9 },
      allThree: { plain: 4, holo: 2, effect: 1, seenTimes: 19 },
    },
  };
  assert.equal(fusion.tierOf(inv, "missing"), fusion.TIER_NONE);
  assert.equal(fusion.tierOf(inv, "noneRole"), fusion.TIER_NONE);
  assert.equal(fusion.tierOf(inv, "plainMany"), fusion.TIER_PLAIN, "9 plain cards stay tier 1 without fusion");
  assert.equal(fusion.tierOf(inv, "holoOnly"), fusion.TIER_HOLO);
  assert.equal(fusion.tierOf(inv, "holoAndPlain"), fusion.TIER_HOLO);
  assert.equal(fusion.tierOf(inv, "effectOnly"), fusion.TIER_EFFECT);
  assert.equal(fusion.tierOf(inv, "allThree"), fusion.TIER_EFFECT);
});

test("Effect cards are never in draw pool/offer (preview-api & store): draws always yield plain materials only", async () => {
  const { createPreviewAPI } = await import("../web/preview-api.js");
  const mem = new Map();
  const mockLocalStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  const api = createPreviewAPI(roles, { storage: mockLocalStorage, getToday: () => "2026-12-25" });

  const todayRes = api.request("GET", "/api/draw/today");
  assert.equal(todayRes.statusCode, 200);
  const offer = todayRes.data.data.offer;
  assert.equal(offer.length, 9);
  for (const item of offer) {
    assert.ok(item.id === "athena" || item.id === "psycheeros", "pool contains only athena/psycheeros");
    assert.equal(item.effect, undefined, "offer entry has no effect flag");
    assert.equal(item.tier, undefined, "offer entry has no effect tier");
    assert.ok(!String(item.id).includes("effect") && !String(item.id).includes("holo"));
  }

  // Verify through store.confirmPick that duplicate draws stay plain material (no auto Lv2/Lv3)
  makeCanvasSetup();
  freshModules(["api", "store"]);
  const gameApi = require("../game/js/api.js");
  const store = require("../game/js/store.js");

  const origGet = gameApi.get;
  const origPost = gameApi.post;
  try {
    let drawSeq = 0;
    gameApi.get = (url) => {
      if (url === "/api/stats") {
        return Promise.resolve({
          streak: 1,
          totalDays: 1,
          totalTasks: 0,
          doneTasks: 0,
          completionRate: 0,
          collected: [{ roleId: "athena", times: drawSeq }],
        });
      }
      return Promise.resolve({});
    };
    gameApi.post = (url, body) => {
      if (url === "/api/draw") {
        drawSeq++;
        const role = roles.find((r) => r.id === body.roleId) || roles[0];
        return Promise.resolve({
          date: "2026-12-25",
          seq: drawSeq,
          source: drawSeq === 1 ? "base" : "holiday",
          role,
          tasks: [],
          seed: `seed-${drawSeq}`,
          times: drawSeq,
          level: drawSeq >= 3 ? 3 : drawSeq, // even if server sends legacy level=2, client treats draw as plain material
          quota: { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: drawSeq, remaining: Math.max(0, 2 - drawSeq) },
        });
      }
      return Promise.resolve({});
    };

    store.state.fusion = fusion.createEmptyInventory();
    store.state.roleTimes = {};
    store.state.drawsToday = [];
    store.state.offer = offer;
    store.state.quota = { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 0, remaining: 2 };
    store.state.inPackFlow = true;
    store.state.anim = { kind: "ring", at: 100, series: "joy" };

    // Draw 1: athena
    store.flipCard("athena");
    await store.confirmPick();
    assert.equal(store.state.draw.tier, fusion.TIER_PLAIN);
    assert.equal(store.state.draw.level, fusion.TIER_PLAIN);
    assert.deepEqual(fusion.getRoleCounts(store.state.fusion, "athena"), {
      plain: 1,
      holo: 0,
      effect: 0,
      seenTimes: 1,
      total: 1,
    });

    // Draw 2: duplicate athena -> plain becomes 2, still tier 1 (NO auto Lv2/holo/effect)
    store.finishReveal();
    store.flipCard("athena");
    await store.confirmPick();
    assert.equal(store.state.draw.tier, fusion.TIER_PLAIN);
    assert.equal(store.state.draw.level, fusion.TIER_PLAIN);
    assert.equal(fusion.tierOf(store.state.fusion, "athena"), fusion.TIER_PLAIN);
    assert.deepEqual(fusion.getRoleCounts(store.state.fusion, "athena"), {
      plain: 2,
      holo: 0,
      effect: 0,
      seenTimes: 2,
      total: 2,
    });
  } finally {
    gameApi.get = origGet;
    gameApi.post = origPost;
  }
});

test("Psyche 2.5D parallax gate: tier < 3 stays static, only tier 3 enables parallax on today/sheet, never on reveal/ring/top", () => {
  // Pure predicate checks
  for (const tier of [0, 1, 2]) {
    assert.equal(fusion.shouldUseParallax("psycheeros", tier, "today"), false, `psycheeros tier ${tier} today`);
    assert.equal(fusion.shouldUseParallax("psycheeros", tier, "sheet"), false, `psycheeros tier ${tier} sheet`);
    assert.equal(fusion.shouldUseParallax("psycheeros", tier, "reveal"), false, `psycheeros tier ${tier} reveal`);
    assert.equal(fusion.shouldUseParallax("psycheeros", tier, "ring"), false, `psycheeros tier ${tier} ring`);
    assert.equal(fusion.shouldUseParallax("psycheeros", tier, "top"), false, `psycheeros tier ${tier} top`);
  }
  assert.equal(fusion.shouldUseParallax("psycheeros", 3, "today"), true, "psycheeros tier 3 today uses parallax");
  assert.equal(fusion.shouldUseParallax("psycheeros", 3, "sheet"), true, "psycheeros tier 3 sheet uses parallax");
  assert.equal(fusion.shouldUseParallax("psycheeros", 3, "reveal"), false, "psycheeros reveal stays static even when owning effect");
  assert.equal(fusion.shouldUseParallax("psycheeros", 3, "ring"), false, "psycheeros ring stays static even when owning effect");
  assert.equal(fusion.shouldUseParallax("psycheeros", 3, "top"), false, "psycheeros top flight stays static even when owning effect");

  // Athena never uses 2.5D parallax at any tier
  for (const tier of [0, 1, 2, 3]) {
    assert.equal(fusion.shouldUseParallax("athena", tier, "today"), false);
    assert.equal(fusion.shouldUseParallax("athena", tier, "sheet"), false);
  }
});

test("Athena dynamic FX gate & renderer: only tier 3 on today/sheet, zero shadowBlur, zero per-frame gradients, no base64", () => {
  for (const tier of [0, 1, 2]) {
    assert.equal(fusion.shouldUseAthenaFx("athena", tier, "today"), false, `athena tier ${tier} today`);
    assert.equal(fusion.shouldUseAthenaFx("athena", tier, "sheet"), false, `athena tier ${tier} sheet`);
  }
  assert.equal(fusion.shouldUseAthenaFx("athena", 3, "today"), true);
  assert.equal(fusion.shouldUseAthenaFx("athena", 3, "sheet"), true);
  assert.equal(fusion.shouldUseAthenaFx("athena", 3, "reveal"), false);
  assert.equal(fusion.shouldUseAthenaFx("athena", 3, "ring"), false);
  assert.equal(fusion.shouldUseAthenaFx("athena", 3, "top"), false);
  assert.equal(fusion.shouldUseAthenaFx("psycheeros", 3, "today"), false);
  assert.equal(fusion.shouldUseAthenaFx("psycheeros", 3, "sheet"), false);

  // Source hygiene: zero shadowBlur & zero base64 embedded images
  const fxSrc = fs.readFileSync(path.join(ROOT, "game/js/athena-fx.js"), "utf8");
  assert.ok(!/shadowBlur\s*=/.test(fxSrc), "athena-fx.js never assigns shadowBlur");
  assert.ok(!/data:image\//i.test(fxSrc), "athena-fx.js contains no copied base64 images");

  // Paint check: first frame caches unit radial gradients, subsequent frames allocate zero gradients and zero shadowBlur
  const { ctx, ops, getShadowBlurWrites, getGradientAllocations, resetGradientAllocations } = makeCanvasSetup();
  const rect = { x: 40, y: 80, w: 240, h: 360, r: 18 };
  assert.equal(athenaFx.paint(ctx, rect, 1000), true);
  assert.ok(ops.length > 20, "athena-fx paints multi-layer dynamic geometry");
  assert.equal(getShadowBlurWrites(), 0, "zero shadowBlur writes on frame 1");

  resetGradientAllocations();
  for (let i = 1; i <= 5; i++) {
    assert.equal(athenaFx.paint(ctx, rect, 1000 + i * 16), true);
  }
  assert.equal(getGradientAllocations(), 0, "zero per-frame gradient allocations after warm cache");
  assert.equal(getShadowBlurWrites(), 0, "zero shadowBlur writes across animated frames");

  // Today card & Collection sheet activate Athena FX ONLY at tier 3
  const { vp } = makeCanvasSetup();
  freshModules(["today-card", "render"]);
  const todayCard = require("../game/js/today-card.js");
  const render = require("../game/js/render.js");
  const athena = roles.find((r) => r.id === "athena");
  const psyche = roles.find((r) => r.id === "psycheeros");

  const holoInv = { version: 1, roles: { athena: { plain: 0, holo: 1, effect: 0, seenTimes: 3 } } };
  const effectInv = { version: 1, roles: { athena: { plain: 0, holo: 0, effect: 1, seenTimes: 9 } } };
  const todayBase = {
    tab: "today",
    status: "ready",
    date: "2026-12-25",
    anim: { kind: "" },
    draw: { date: "2026-12-25", seed: "at-fx", role: athena, tasks: [], times: 9 },
    drawsToday: [{ date: "2026-12-25", seed: "at-fx", role: athena, tasks: [], times: 9 }],
    activeDrawIndex: 0,
    scroll: 0,
  };

  todayCard.reset();
  animation.withTime(2000, () => todayCard.render(vp, { ...todayBase, fusion: holoInv }));
  assert.equal(todayCard.snapshot().tier, 2);
  assert.equal(todayCard.snapshot().athenaFx, false, "today athena tier 2 does NOT enable Athena FX");

  animation.withTime(2100, () => todayCard.render(vp, { ...todayBase, fusion: effectInv }));
  assert.equal(todayCard.snapshot().tier, 3);
  assert.equal(todayCard.snapshot().athenaFx, true, "today athena tier 3 enables Athena FX");
  // SE128: idle stops RAF (zero continuous spin at rest); dragging/tilting requests frames on demand
  assert.equal(todayCard.snapshot().busy, false, "SE128: today athena tier 3 stops idle RAF when untouched");

  // Flipping to card back disables Athena FX
  animation.withTime(2200, () => todayCard.flip());
  animation.withTime(2200 + todayCard.TURN_MS, () => todayCard.render(vp, { ...todayBase, fusion: effectInv }));
  assert.equal(todayCard.snapshot().back, true);
  assert.equal(todayCard.snapshot().athenaFx, false, "card back never renders front Athena FX");
  todayCard.reset();

  // Collection detail sheet: Athena tier 2 -> false, Athena tier 3 -> true, Psyche tier 3 -> false
  const atSel = { ...athena, owned: true, times: 9, taskCount: 4 };
  animation.withTime(3000, () => render.renderSheet(vp, { selected: atSel, fusion: holoInv }));
  assert.equal(render.sheetHolo.snapshot().athenaFx, false, "sheet athena tier 2 does NOT enable Athena FX");

  animation.withTime(3100, () => render.renderSheet(vp, { selected: atSel, fusion: effectInv }));
  assert.equal(render.sheetHolo.snapshot().athenaFx, true, "sheet athena tier 3 enables Athena FX");

  const peSel = { ...psyche, owned: true, times: 9, taskCount: 4 };
  const peEffectInv = { version: 1, roles: { psycheeros: { plain: 0, holo: 0, effect: 1, seenTimes: 9 } } };
  animation.withTime(3200, () => render.renderSheet(vp, { selected: peSel, fusion: peEffectInv }));
  assert.equal(render.sheetHolo.snapshot().athenaFx, false, "psycheeros tier 3 never enables Athena FX");
  render.renderSheet(vp, { selected: null });
});

test("Calendar tab removed: TABS is strictly today/collection, no calendar entry zone, legacy tab=calendar falls back safely while keeping store calendar data layer", () => {
  const { vp, canvas } = makeCanvasSetup();
  freshModules(["store", "today-card", "render", "app"]);
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");

  assert.deepEqual(
    render.TABS.map((t) => t.id),
    ["today", "collection"],
    "bottom tabs only contain today and collection"
  );
  const rects = render.tabbarRects(vp);
  assert.equal(rects.length, 2);
  assert.ok(!rects.some((r) => r.id === "calendar"), "tabbar has no calendar entry zone");

  // Store fallback & preserved calendar data layer
  assert.equal(store.normalizeTab("calendar"), "today");
  assert.equal(store.normalizeTab("unknown"), "today");
  assert.equal(store.normalizeTab("collection"), "collection");
  store.setTab("collection");
  assert.equal(store.state.tab, "collection");
  store.setTab("calendar");
  assert.equal(store.state.tab, "today", "setTab('calendar') falls back to today");

  // Direct legacy state mutation tab='calendar' renders safely and normalizes back to today
  app.setCanvas(canvas);
  store.state.tab = "calendar";
  store.state.status = "ready";
  store.state.draw = { date: "2026-12-25", seed: "cal-fb", role: roles[0], tasks: [] };
  store.state.drawsToday = [store.state.draw];
  store.state.anim = { kind: "" };
  assert.doesNotThrow(() => animation.withTime(1000, () => app.render(1000)));
  assert.equal(store.state.tab, "today", "render normalizes stale calendar tab back to today");

  // Calendar data layer remains intact
  assert.equal(typeof store.loadCalendar, "function");
  assert.equal(typeof store.buildCells, "function");
  const cells = store.buildCells(2026, 12, [{ date: "2026-12-25", roleId: "athena" }], "2026-12-25");
  assert.ok(cells.some((c) => c.type === "day" && c.date === "2026-12-25" && c.count === 1));
});

test("Collection sheet fusion interaction: x2 full cycle (2 plain -> 1 holo -> +2 plain -> 2nd holo -> effect), disabled labels, gesture isolation, toast above sheet, and locked sheet blocks click-through", () => {
  const { vp, ops, canvas, storage } = makeCanvasSetup();
  freshModules(["store", "today-card", "render", "app"]);
  const store = require("../game/js/store.js");
  const render = require("../game/js/render.js");
  const todayCard = require("../game/js/today-card.js");
  const app = require("../game/js/app.js");

  app.setCanvas(canvas);
  const athena = roles.find((r) => r.id === "athena");
  const psyche = roles.find((r) => r.id === "psycheeros");

  // Start with 1 plain (insufficient for both holo and effect) -> verify disabled buttons & exact missing labels
  const lowInv = {
    version: 1,
    roles: {
      athena: { plain: 1, holo: 0, effect: 0, seenTimes: 1 },
    },
  };
  const atCard = { ...athena, owned: true, times: 1, tier: 1, level: 1, taskCount: 4 };
  const peCard = { ...psyche, owned: false, times: 0, tier: 0, level: 0, taskCount: 4 };

  Object.assign(store.state, {
    tab: "collection",
    status: "ready",
    date: "2026-12-25",
    draw: { date: "2026-12-25", seed: "today-at", role: athena, tasks: [], times: 1 },
    drawsToday: [{ date: "2026-12-25", seed: "today-at", role: athena, tasks: [], times: 1 }],
    activeDrawIndex: 0,
    fusion: lowInv,
    collection: { cards: [atCard, peCard], loading: false, error: "" },
    selected: atCard,
    scroll: 0,
    sheetScroll: 0,
    sheetScrollMax: 0,
    anim: { kind: "" },
  });

  animation.withTime(900, () => app.render(900));
  assert.ok(store.state.sheetScrollMax > 0, "owned card sheet scrolls to show fusion panel");
  store.state.sheetScroll = store.state.sheetScrollMax;
  ops.length = 0;
  animation.withTime(950, () => app.render(950));
  const lowTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(lowTexts.some((t) => t.includes("2 张普卡合 1 张彩光") && t.includes("2 张彩光合 1 张特效")), "plain-language recipe text generated from COST_HOLO/COST_EFFECT=2");
  assert.ok(lowTexts.includes("合成彩光（1/2，差1张）"), "disabled holo button shows exact stock/cost and missing count (1/2, 差1张)");
  assert.ok(lowTexts.includes("合成特效（0/2，差2张）"), "disabled effect button shows exact stock/cost and missing count (0/2, 差2张)");
  const lowZones = render.renderSheet(vp, store.state);
  const lowHoloBtn = lowZones.find((z) => z.id === "fuse-holo");
  const lowEffBtn = lowZones.find((z) => z.id === "fuse-effect");
  assert.ok(lowHoloBtn && lowHoloBtn.enabled === false, "fuse-holo disabled with 1 plain");
  assert.ok(lowEffBtn && lowEffBtn.enabled === false, "fuse-effect disabled with 0 holo");
  // Tapping disabled button must not deduct and shows insufficient toast
  app.dispatch(lowHoloBtn.rect.x + lowHoloBtn.rect.w / 2, lowHoloBtn.rect.y + lowHoloBtn.rect.h / 2);
  assert.equal(fusion.getRoleCounts(store.state.fusion, "athena").plain, 1);
  assert.match(store.state.toast, /普卡不足.*还差 1 张/);

  // Now sync to 2 plain (step 1 of full x2 cycle: 2 plain -> 1 holo)
  store.syncFusionFromTimes({ athena: 2 });
  assert.deepEqual(fusion.getRoleCounts(store.state.fusion, "athena"), {
    plain: 2,
    holo: 0,
    effect: 0,
    seenTimes: 2,
    total: 2,
  });
  store.state.sheetScroll = store.state.sheetScrollMax;
  animation.withTime(1050, () => app.render(1050));

  const zones = render.renderSheet(vp, store.state);
  const fuseHoloBtn = zones.find((z) => z.id === "fuse-holo");
  const fuseEffectBtn = zones.find((z) => z.id === "fuse-effect");
  assert.ok(fuseHoloBtn && fuseHoloBtn.enabled === true, "fuse-holo button is enabled with 2 plain");
  assert.ok(fuseEffectBtn && fuseEffectBtn.enabled === false, "fuse-effect button is disabled with 0 holo");

  // Vertical drag starting on fuse-holo scrolls sheet without triggering fusion or card flip
  const hx = fuseHoloBtn.rect.x + fuseHoloBtn.rect.w / 2;
  const hy = fuseHoloBtn.rect.y + fuseHoloBtn.rect.h / 2;
  animation.withTime(1100, () => {
    app.onTouchStart({ touches: [{ identifier: 1, clientX: hx, clientY: hy }] });
    app.onTouchMove({ touches: [{ identifier: 1, clientX: hx, clientY: hy + 40 }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 1, clientX: hx, clientY: hy + 40 }] });
  });
  assert.equal(fusion.getRoleCounts(store.state.fusion, "athena").plain, 2, "drag on fusion button scrolls sheet instead of fusing");
  assert.equal(render.sheetHolo.snapshot().back, false, "drag on fusion button does not flip card");

  // Scroll back to fusion panel and tap fuse-holo via touch events: 2 plain -> 1 holo
  store.state.sheetScroll = store.state.sheetScrollMax;
  animation.withTime(1200, () => app.render(1200));
  const zones2 = render.renderSheet(vp, store.state);
  const holoTap = zones2.find((z) => z.id === "fuse-holo");
  const htx = holoTap.rect.x + holoTap.rect.w / 2;
  const hty = holoTap.rect.y + holoTap.rect.h / 2;
  animation.withTime(1250, () => {
    app.onTouchStart({ touches: [{ identifier: 2, clientX: htx, clientY: hty }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 2, clientX: htx, clientY: hty }] });
  });
  assert.deepEqual(fusion.getRoleCounts(store.state.fusion, "athena"), {
    plain: 0,
    holo: 1,
    effect: 0,
    seenTimes: 2,
    total: 1,
  });
  assert.equal(store.state.selected.tier, 2, "selected card immediately upgrades to tier 2 (holo)");
  assert.equal(store.state.collection.cards[0].tier, 2, "collection card immediately upgrades to tier 2");
  assert.ok(store.state.fusionFx && store.state.fusionFx.target === "holo");
  assert.match(store.state.toast, /合成成功.*彩光/);
  assert.equal(render.sheetHolo.snapshot().back, false, "tapping fusion button does not flip card");

  // Render frame after first holo fusion -> #44 full-screen fusion celebration screen opens with confirm button, then closes back to detail sheet
  assert.ok(store.state.fusionCelebration && store.state.fusionCelebration.target === "holo", "#44: holo fusion opens celebration screen");
  ops.length = 0;
  animation.withTime(1300, () => app.render(1300));
  const celTexts1 = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(celTexts1.includes("彩光卡合好啦！"), "#44/#60: celebration screen shows human-friendly big holo title");
  assert.ok(celTexts1.includes("收下新卡"), "#44/#60: celebration screen shows warm human confirm button");
  const celZones1 = render.renderFusionCelebration(vp, store.state);
  const celClose1 = celZones1.find((z) => z.id === "fusion-celebrate-close");
  assert.ok(celClose1, "celebration screen exposes fusion-celebrate-close hit zone");
  app.dispatch(celClose1.rect.x + celClose1.rect.w / 2, celClose1.rect.y + celClose1.rect.h / 2);
  assert.equal(store.state.fusionCelebration, null, "tapping confirm closes celebration screen cleanly");
  assert.equal(store.state.selected && store.state.selected.id, "athena", "closing celebration returns to athena detail sheet");

  ops.length = 0;
  animation.withTime(1320, () => app.render(1320));
  const textOps = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  const closeIdx = textOps.lastIndexOf("关闭");
  const toastIdx = textOps.findIndex((t) => t.includes("合成成功"));
  assert.ok(toastIdx > closeIdx && closeIdx >= 0, "fusion success toast is drawn above the detail sheet");
  assert.ok(textOps.includes("合成特效（1/2，差1张）"), "with 1 holo, effect button shows 1/2, 差1张");

  // Step 2 of full x2 cycle: draw 2 more plain (times 2 -> 4) -> fuse 2nd holo
  store.syncFusionFromTimes({ athena: 4 });
  assert.deepEqual(fusion.getRoleCounts(store.state.fusion, "athena"), {
    plain: 2,
    holo: 1,
    effect: 0,
    seenTimes: 4,
    total: 3,
  });
  animation.withTime(1350, () => app.render(1350));
  const zones2b = render.renderSheet(vp, store.state);
  const holoTap2 = zones2b.find((z) => z.id === "fuse-holo");
  assert.ok(holoTap2 && holoTap2.enabled === true, "fuse-holo enabled again after drawing 2 more plain");
  app.dispatch(holoTap2.rect.x + holoTap2.rect.w / 2, holoTap2.rect.y + holoTap2.rect.h / 2);
  assert.deepEqual(fusion.getRoleCounts(store.state.fusion, "athena"), {
    plain: 0,
    holo: 2,
    effect: 0,
    seenTimes: 4,
    total: 2,
  });
  store.closeFusionCelebration();

  // Step 3 of full x2 cycle: 2 holo -> 1 effect -> upgrades athena immediately to tier 3 across sheet, collection, storage, and today
  animation.withTime(1380, () => app.render(1380));
  const zones3 = render.renderSheet(vp, store.state);
  const effTap = zones3.find((z) => z.id === "fuse-effect");
  assert.ok(effTap && effTap.enabled === true, "fuse-effect becomes enabled once holo reaches 2");
  app.dispatch(effTap.rect.x + effTap.rect.w / 2, effTap.rect.y + effTap.rect.h / 2);
  assert.equal(fusion.tierOf(store.state.fusion, "athena"), fusion.TIER_EFFECT);
  assert.equal(store.state.selected.tier, 3, "selected card refreshes immediately to tier 3");
  assert.equal(store.state.collection.cards[0].tier, 3, "collection list card refreshes immediately to tier 3");
  assert.equal(fusion.tierOf(fusion.loadInventory(storage), "athena"), 3, "updated inventory persisted to wx storage");
  assert.ok(store.state.fusionCelebration && store.state.fusionCelebration.target === "effect", "#44: effect fusion opens celebration screen");
  ops.length = 0;
  animation.withTime(1400, () => app.render(1400));
  const celTexts3 = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(celTexts3.includes("特效卡合好啦！"), "#44/#60: effect celebration screen shows human-friendly big golden effect title");
  assert.equal(render.sheetHolo.snapshot().athenaFx, true, "sheet immediately activates Athena FX after effect fusion");
  assert.equal(render.sheetHolo.snapshot().holoMaterial, true, "sheet enables holo material at tier 3");
  store.closeFusionCelebration();
  animation.withTime(1420, () => app.render(1420));

  // Tapping fuse-effect again refuses duplicate fusion
  app.dispatch(effTap.rect.x + effTap.rect.w / 2, effTap.rect.y + effTap.rect.h / 2);
  assert.match(store.state.toast, /已拥有特效/);

  // Switching to Today tab reflects tier 3 + Athena FX + holo material immediately
  store.closeSelected();
  store.setTab("today");
  animation.withTime(1500, () => app.render(1500));
  assert.equal(todayCard.snapshot().tier, 3, "today card immediately shows fused tier 3");
  assert.equal(todayCard.snapshot().athenaFx, true, "today card immediately activates Athena FX");
  assert.equal(todayCard.snapshot().holoMaterial, true, "today card enables holo material at tier 3");

  // Locked role sheet: displays x2 fusion path, exposes no clickable fusion zones, and blocks click-through to collection cards
  store.setTab("collection");
  store.selectCard(peCard);
  animation.withTime(1600, () => app.render(1600));
  store.state.sheetScroll = 140;
  ops.length = 0;
  animation.withTime(1650, () => app.render(1650));
  const lockedTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(lockedTexts.some((t) => t.includes("2 张普卡合 1 张彩光")), "locked sheet displays plain-language x2 fusion rule from constant");
  const lockedZones = render.renderSheet(vp, store.state);
  assert.ok(!lockedZones.some((z) => z.id === "fuse-holo" || z.id === "fuse-effect"), "locked sheet exposes no fusion button zones");
  // Tap over where athena card sits behind the sheet -> must NOT switch selected card to athena
  const atListRect = layout.collectionCardRect(0);
  app.dispatch(atListRect.x + atListRect.w / 2, layout.contentTop(vp) + atListRect.y + atListRect.h / 2);
  assert.equal(store.state.selected && store.state.selected.id, "psycheeros", "open modal sheet blocks click-through to background cards");
});

test("Plain card (tier 1) disables holo rainbow material & rainbow borders on today and detail sheet while preserving tilt/flip and correcting legacy tier display", () => {
  const holoCard = require("../game/js/holo-card.js");

  // Defense-in-depth: holoCard renderer directly skips foil when explicit level < 2
  const stubImg = { width: 280, height: 420 };
  const hState = holoCard.createHoloState();
  const hRend = holoCard.createRenderer({ createCanvas: () => { throw new Error("must not allocate foil canvas for tier 1"); } });
  assert.equal(hRend.surface(stubImg, hState, 1), stubImg, "holo-card renderer returns untouched image for explicit level=1");

  // Track real calls to holoCard.createRenderer().surface across today-card & render.js
  let surfaceCalls = [];
  const origCreateRenderer = holoCard.createRenderer;
  holoCard.createRenderer = function (opts) {
    const inst = origCreateRenderer.call(this, opts);
    return {
      release: inst.release,
      surface(img, s, lv) {
        surfaceCalls.push(lv);
        return inst.surface(img, s, lv);
      },
    };
  };

  try {
    function makeOffscreenCanvas(w, h) {
      const stack = [];
      const ctx = new Proxy(
        {
          globalAlpha: 1,
          globalCompositeOperation: "source-over",
          save() { stack.push(this.globalAlpha); },
          restore() { this.globalAlpha = stack.pop() ?? 1; },
          measureText: (s) => ({ width: String(s).length * 6 }),
          createLinearGradient: () => ({ addColorStop() {} }),
          createRadialGradient: () => ({ addColorStop() {} }),
        },
        { get: (o, k) => (k in o ? o[k] : () => {}) }
      );
      return { width: w || 1, height: h || 1, getContext: () => ctx };
    }

    const { vp, canvas } = makeCanvasSetup({
      createOffscreenCanvas: (opts) => makeOffscreenCanvas(opts && opts.width, opts && opts.height),
    });
    freshModules(["store", "today-card", "render", "app"]);
    const store = require("../game/js/store.js");
    const todayCard = require("../game/js/today-card.js");
    const render = require("../game/js/render.js");
    const app = require("../game/js/app.js");

    app.setCanvas(canvas);
    const athena = roles.find((r) => r.id === "athena");

    // Legacy scenario: server/old card had level=3 from times=3, but fusion inventory has ONLY plain cards (tier 1)
    const plainInv = { version: 1, roles: { athena: { plain: 3, holo: 0, effect: 0, seenTimes: 3 } } };
    const legacyDraw = { date: "2026-12-25", seed: "plain-1", role: athena, tasks: [], times: 3, level: 3 };
    const legacyCard = { ...athena, owned: true, times: 3, level: 3, taskCount: 4 };

    Object.assign(store.state, {
      tab: "today",
      status: "ready",
      date: "2026-12-25",
      draw: legacyDraw,
      drawsToday: [legacyDraw],
      activeDrawIndex: 0,
      fusion: plainInv,
      collection: { cards: [legacyCard], loading: false, error: "" },
      selected: null,
      scroll: 0,
      anim: { kind: "" },
    });

    // Today card at tier 1: NO holo material, even when dragged/tilted
    surfaceCalls = [];
    todayCard.reset();
    animation.withTime(1000, () => app.render(1000));
    assert.equal(todayCard.snapshot().tier, 1, "legacy draw with only plain inventory displays as tier 1");
    assert.equal(todayCard.snapshot().holoMaterial, false, "today plain card disables holo material");
    assert.equal(todayCard.snapshot().holo.materialActive, false);
    assert.equal(surfaceCalls.length, 0, "today plain card never calls holo material.surface at rest");

    // Drag/tilt and tap-to-flip still work on plain card without activating rainbow foil
    const r = todayCard.rect(vp);
    animation.withTime(1010, () => {
      assert.equal(todayCard.begin(r.x + r.w * 0.5, r.y + r.h * 0.5), true);
      todayCard.move(r.x + r.w * 0.85, r.y + r.h * 0.75);
    });
    animation.withTime(1026, () => app.render(1026));
    assert.ok(todayCard.snapshot().holo.tiltY > 0, "plain card still responds to drag tilt gesture");
    assert.equal(todayCard.snapshot().holoMaterial, false, "tilted plain card still has zero holo material");
    assert.equal(surfaceCalls.length, 0, "tilted plain card never calls holo material.surface");
    animation.withTime(1030, () => todayCard.end(false, false));
    animation.withTime(1500, () => {
      todayCard.begin(r.x + r.w * 0.5, r.y + r.h * 0.5);
      todayCard.end(false, true);
    });
    animation.withTime(1500 + todayCard.TURN_MS, () => app.render(1500 + todayCard.TURN_MS));
    assert.equal(todayCard.snapshot().back, true, "plain card still flips on tap");
    todayCard.reset();

    // Detail sheet at tier 1 (even with legacy card.level=3): corrects to tier 1, preserves plain materials, NO holo material
    store.setTab("collection");
    store.selectCard(legacyCard);
    assert.equal(store.state.selected.tier, 1, "selectCard corrects legacy level=3 to tier 1 from fusion inventory");
    assert.equal(fusion.getRoleCounts(store.state.fusion, "athena").plain, 3, "old fusion materials are preserved without clearing");
    surfaceCalls = [];
    animation.withTime(2000, () => app.render(2000));
    assert.equal(render.sheetHolo.snapshot().tier, 1);
    assert.equal(render.sheetHolo.snapshot().holoMaterial, false, "sheet plain card disables holo material");
    assert.equal(surfaceCalls.length, 0, "sheet plain card never calls sheetMaterial.surface");

    // Upgrade to tier 2 (holo) -> BOTH sheet and today immediately enable holo material!
    const fuseRes = store.fuseCard("athena", "holo");
    assert.equal(fuseRes.ok, true);
    assert.equal(fuseRes.tier, 2);
    surfaceCalls = [];
    animation.withTime(2100, () => app.render(2100));
    assert.equal(render.sheetHolo.snapshot().tier, 2);
    assert.equal(render.sheetHolo.snapshot().holoMaterial, true, "sheet holo card enables holo material");
    assert.deepEqual(surfaceCalls, [2], "sheet holo card invokes sheetMaterial.surface with level 2");

    store.closeSelected();
    store.setTab("today");
    surfaceCalls = [];
    animation.withTime(2200, () => app.render(2200));
    assert.equal(todayCard.snapshot().tier, 2);
    assert.equal(todayCard.snapshot().holoMaterial, true, "today holo card enables holo material");
    assert.deepEqual(surfaceCalls, [2], "today holo card invokes material.surface with level 2");
  } finally {
    holoCard.createRenderer = origCreateRenderer;
  }
});

test("Today page fusion hint: actionable jump at plain>=COST_HOLO(2) auto-scrolls detail sheet to fusion buttons, and holo progress hint uses COST_EFFECT(2)", () => {
  // Progress hint for 1 holo uses COST_EFFECT constant dynamically (no hardcoded 3)
  const oneHoloHint = fusion.fusionHintFor(
    { version: 1, roles: { athena: { plain: 0, holo: 1, effect: 0, seenTimes: 2 } } },
    "athena"
  );
  assert.ok(oneHoloHint && oneHoloHint.actionable === false);
  assert.equal(oneHoloHint.text, "彩光 ×1 · 集齐 2 张可在图鉴合成特效");

  const { vp, ops, canvas } = makeCanvasSetup();
  freshModules(["store", "today-card", "render", "app"]);
  const store = require("../game/js/store.js");
  const todayCard = require("../game/js/today-card.js");
  const render = require("../game/js/render.js");
  const app = require("../game/js/app.js");

  app.setCanvas(canvas);
  const athena = roles.find((r) => r.id === "athena");
  const drawAt = { date: "2026-12-25", seed: "hint-1", role: athena, tasks: [], times: 2 };

  Object.assign(store.state, {
    tab: "today",
    status: "ready",
    date: "2026-12-25",
    draw: drawAt,
    drawsToday: [drawAt],
    activeDrawIndex: 0,
    fusion: { version: 1, roles: { athena: { plain: 2, holo: 0, effect: 0, seenTimes: 2 } } },
    collection: { cards: [{ ...athena, owned: true, times: 2, tier: 1, level: 1 }], loading: false, error: "" },
    selected: null,
    scroll: 0,
    anim: { kind: "" },
  });

  animation.withTime(1000, () => app.render(1000));
  ops.length = 0;
  animation.withTime(1300, () => app.render(1300));
  const appHintMatches = ops.filter((op) => op[0] === "text" && String(op[1]).includes("已可合成彩光卡"));
  assert.equal(appHintMatches.length, 1, "app.render renders actionable fusion hint exactly ONCE (no duplicate link + button)");
  ops.length = 0;
  const res = todayCard.render(vp, store.state);
  const hintTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  const actionableMatches = hintTexts.filter((t) => t.includes("已可合成彩光卡"));
  assert.equal(actionableMatches.length, 1, "todayCard.render renders actionable fusion hint exactly ONCE");
  const ctaZones = res.zones.filter((z) => z.id === "go-collection-fusion");
  assert.equal(ctaZones.length, 1, "first-screen actionable fusion hint exposes exactly ONE go-collection-fusion zone");
  const ctaZone = ctaZones[0];

  // Scrolling down to the task panel must NOT produce a second fusion button/link
  const maxTodayScroll = Math.max(0, res.contentH - layout.contentH(vp));
  assert.ok(maxTodayScroll > 0, "today page remains scrollable to task panel");
  ops.length = 0;
  const scrolledRes = todayCard.render(vp, { ...store.state, scroll: maxTodayScroll });
  const scrolledMatches = ops.filter((op) => op[0] === "text" && String(op[1]).includes("已可合成彩光卡"));
  assert.ok(scrolledMatches.length <= 1, "scrolling down never renders a second duplicate fusion CTA");
  assert.ok(scrolledRes.zones.filter((z) => z.id === "go-collection-fusion").length <= 1, "scrolled today page has at most one go-collection-fusion zone");
  assert.ok(scrolledRes.zones.some((z) => z.id === "today-task"), "scrolling still reveals today task panel cleanly");

  app.dispatch(ctaZone.rect.x + ctaZone.rect.w / 2, ctaZone.rect.y + ctaZone.rect.h / 2);
  assert.equal(store.state.tab, "collection", "tapping actionable hint jumps to collection tab");
  assert.equal(store.state.selected && store.state.selected.id, "athena", "and opens the role detail sheet directly");

  // Next render auto-scrolls the sheet so fuse-holo button is immediately clickable
  animation.withTime(1400, () => app.render(1400));
  assert.ok(store.state.sheetScroll > 0, "auto-scrolls detail sheet down to reveal fusion panel");
  const sheetZones = render.renderSheet(vp, store.state);
  const holoBtn = sheetZones.find((z) => z.id === "fuse-holo");
  assert.ok(holoBtn && holoBtn.enabled === true && holoBtn.rect.h >= 24, "fuse-holo button is immediately visible and clickable after jump");
});

test("Preview restart clears fusion inventory (roles.fusion.v1): clearInventory empties loadInventory and web/main.js invokes it on #restart", () => {
  const st = makeMemoryStorage();
  const sampleInv = {
    version: 1,
    roles: {
      athena: { plain: 2, holo: 1, effect: 1, seenTimes: 14, displayTier: 0 },
    },
  };
  assert.equal(fusion.saveInventory(sampleInv, st), true);
  assert.deepEqual(fusion.loadInventory(st), sampleInv);

  assert.equal(fusion.clearInventory(st), true);
  assert.deepEqual(fusion.loadInventory(st), fusion.createEmptyInventory(), "loadInventory returns empty inventory after clearInventory");

  const mainSrc = fs.readFileSync(path.join(ROOT, "web/main.js"), "utf8");
  assert.match(
    mainSrc,
    /#restart[\s\S]*requireGame\(['"]js\/fusion\.js['"]\)\.clearInventory\(\)[\s\S]*location\.reload\(\)/,
    "web/main.js #restart handler clears fusion inventory before reload"
  );
});

test("Display tier pure logic: defaults to highest tier, persists selection across save/load, falls back when locked, and keeps lower tiers unlocked after fusion consumes materials", () => {
  const st = makeMemoryStorage();

  // Legacy saved payload without displayTier field loads cleanly and defaults to highest tier
  st.setStorageSync(
    fusion.STORAGE_KEY,
    JSON.stringify({
      version: 1,
      roles: {
        athena: { plain: 0, holo: 0, effect: 1, seenTimes: 4 },
        psycheeros: { plain: 0, holo: 1, effect: 0, seenTimes: 2 },
      },
    })
  );
  const legacyLoaded = fusion.loadInventory(st);
  assert.equal(legacyLoaded.roles.athena.displayTier, 0, "legacy entry normalizes missing displayTier to 0");
  assert.equal(fusion.displayTierOf(legacyLoaded, "athena"), fusion.TIER_EFFECT, "unselected defaults to highest owned tier (3)");
  assert.equal(fusion.displayTierOf(legacyLoaded, "psycheeros"), fusion.TIER_HOLO, "unselected defaults to highest owned tier (2)");
  assert.equal(fusion.displayTierOf(legacyLoaded, "missing"), fusion.TIER_NONE);

  // After fusion consumes plain & holo to 0, owning effect (tier 3) keeps plain (1) and holo (2) unlocked and selectable
  assert.equal(fusion.isTierUnlocked(legacyLoaded, "athena", fusion.TIER_PLAIN), true, "plain unlocked when effect owned even if plain=0");
  assert.equal(fusion.isTierUnlocked(legacyLoaded, "athena", fusion.TIER_HOLO), true, "holo unlocked when effect owned even if holo=0");
  assert.equal(fusion.isTierUnlocked(legacyLoaded, "athena", fusion.TIER_EFFECT), true);

  // Owning holo (plain=0, holo=1, effect=0): plain & holo unlocked, effect locked
  assert.equal(fusion.isTierUnlocked(legacyLoaded, "psycheeros", fusion.TIER_PLAIN), true, "plain unlocked after 2 plain fused into 1 holo");
  assert.equal(fusion.isTierUnlocked(legacyLoaded, "psycheeros", fusion.TIER_HOLO), true);
  assert.equal(fusion.isTierUnlocked(legacyLoaded, "psycheeros", fusion.TIER_EFFECT), false, "effect locked when maxTier=2");

  // Selecting plain (1) on effect-owned athena -> displayTierOf=1, persists round-trip, tierOf still=3
  const selPlain = fusion.setDisplayTier(legacyLoaded, "athena", fusion.TIER_PLAIN);
  assert.equal(selPlain.ok, true);
  assert.equal(selPlain.displayTier, fusion.TIER_PLAIN);
  assert.equal(selPlain.maxTier, fusion.TIER_EFFECT);
  assert.equal(fusion.displayTierOf(selPlain.inventory, "athena"), fusion.TIER_PLAIN);
  assert.equal(fusion.tierOf(selPlain.inventory, "athena"), fusion.TIER_EFFECT, "tierOf (highest owned) remains 3");
  assert.equal(legacyLoaded.roles.athena.displayTier, 0, "setDisplayTier is pure and does not mutate input");

  assert.equal(fusion.saveInventory(selPlain.inventory, st), true);
  const reloaded = fusion.loadInventory(st);
  assert.equal(reloaded.roles.athena.displayTier, fusion.TIER_PLAIN, "displayTier persists across save/load");
  assert.equal(fusion.displayTierOf(reloaded, "athena"), fusion.TIER_PLAIN);

  // Selecting a locked tier (effect on holo-only psycheeros) is rejected without mutating inventory
  const selLocked = fusion.setDisplayTier(reloaded, "psycheeros", fusion.TIER_EFFECT);
  assert.equal(selLocked.ok, false);
  assert.equal(selLocked.code, "LOCKED_TIER");
  assert.match(selLocked.reason, /合成解锁/);
  assert.equal(fusion.displayTierOf(selLocked.inventory, "psycheeros"), fusion.TIER_HOLO);

  // Corrupted/manually-set displayTier higher than unlocked maxTier safely falls back to highest owned tier
  const corruptedInv = {
    version: 1,
    roles: {
      athena: { plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 3 },
      psycheeros: { plain: 0, holo: 1, effect: 0, seenTimes: 2, displayTier: 3 },
    },
  };
  assert.equal(fusion.displayTierOf(corruptedInv, "athena"), fusion.TIER_PLAIN, "falls back to plain (1) when displayTier=3 is locked");
  assert.equal(fusion.displayTierOf(corruptedInv, "psycheeros"), fusion.TIER_HOLO, "falls back to holo (2) when displayTier=3 is locked");
});

test("Collection grid, detail sheet, and fullscreen viewer follow selected displayTier (plain=zero holo/FX/parallax), support selector hit switching, and leave Today page on highest tier", () => {
  const holoCard = require("../game/js/holo-card.js");
  let surfaceCalls = [];
  const origCreateRenderer = holoCard.createRenderer;
  holoCard.createRenderer = function (opts) {
    const inst = origCreateRenderer.call(this, opts);
    return {
      release: inst.release,
      surface(img, s, lv) {
        surfaceCalls.push(lv);
        return inst.surface(img, s, lv);
      },
    };
  };

  try {
    let offscreenTexts = [];
    function makeOffscreenCanvas(w, h) {
      const stack = [];
      const ctx = new Proxy(
        {
          globalAlpha: 1,
          globalCompositeOperation: "source-over",
          save() { stack.push(this.globalAlpha); },
          restore() { this.globalAlpha = stack.pop() ?? 1; },
          measureText: (s) => ({ width: String(s).length * 6 }),
          createLinearGradient: () => ({ addColorStop() {} }),
          createRadialGradient: () => ({ addColorStop() {} }),
          fillText: (...args) => offscreenTexts.push(String(args[0])),
        },
        { get: (o, k) => (k in o ? o[k] : () => {}) }
      );
      return { width: w || 1, height: h || 1, getContext: () => ctx };
    }

    let tiltListener = null;
    const { vp, ops, canvas, storage } = makeCanvasSetup({
      createOffscreenCanvas: (opts) => makeOffscreenCanvas(opts && opts.width, opts && opts.height),
      onDeviceTilt: (cb) => { tiltListener = cb; },
      createCanvas: () => canvas,
      onTouchStart() {}, onTouchMove() {}, onTouchEnd() {}, onTouchCancel() {},
      onHide() {}, onShow() {},
    });
    freshModules(["store", "today-card", "render", "app"]);
    const store = require("../game/js/store.js");
    const todayCard = require("../game/js/today-card.js");
    const render = require("../game/js/render.js");
    const app = require("../game/js/app.js");

    app.setCanvas(canvas);
    const athena = roles.find((r) => r.id === "athena");
    const psyche = roles.find((r) => r.id === "psycheeros");

    // Athena owns effect (plain=0, holo=0, effect=1); Psyche owns holo only (plain=0, holo=1, effect=0)
    const startInv = {
      version: 1,
      roles: {
        athena: { plain: 0, holo: 0, effect: 1, seenTimes: 4, displayTier: 0 },
        psycheeros: { plain: 0, holo: 1, effect: 0, seenTimes: 2, displayTier: 0 },
      },
    };
    const atCard = { ...athena, owned: true, times: 4, tier: 3, level: 3, taskCount: 4 };
    const peCard = { ...psyche, owned: true, times: 2, tier: 2, level: 2, taskCount: 4 };
    const todayDrawAthena = { date: "2026-12-25", seed: "td-at", role: athena, tasks: [], times: 4 };

    Object.assign(store.state, {
      tab: "collection",
      status: "ready",
      date: "2026-12-25",
      draw: todayDrawAthena,
      drawsToday: [todayDrawAthena],
      activeDrawIndex: 0,
      fusion: startInv,
      collection: { cards: [atCard, peCard], loading: false, error: "" },
      selected: atCard,
      scroll: 0,
      sheetScroll: 0,
      sheetScrollMax: 0,
      anim: { kind: "" },
    });

    // 1. Athena detail sheet starts on default highest tier (effect=3): holoMaterial=true, athenaFx=true
    surfaceCalls = [];
    animation.withTime(1000, () => app.render(1000));
    assert.equal(render.sheetHolo.snapshot().tier, 3);
    assert.equal(render.sheetHolo.snapshot().holoMaterial, true);
    assert.equal(render.sheetHolo.snapshot().athenaFx, true);

    const sheetZones0 = render.renderSheet(vp, store.state);
    const tierZones0 = sheetZones0.filter((z) => z.id === "sheet-tier");
    assert.equal(tierZones0.length, 3, "detail sheet renders 3 tier selector buttons");
    assert.deepEqual(tierZones0.map((z) => z.tier), [1, 2, 3]);
    assert.equal(tierZones0[2].active, true, "effect tier highlighted by default");
    assert.equal(tierZones0[0].unlocked, true, "plain tier unlocked despite plain=0 after fusion");
    assert.equal(tierZones0[1].unlocked, true, "holo tier unlocked despite holo=0 after fusion");

    // Shared layout check: hit zone matches layout.tierSelectorRects exactly
    const expectedRects = layout.tierSelectorRects(
      layout.PAD,
      layout.sheetCardRect(vp).y + layout.sheetCardRect(vp).h + 24,
      layout.W - layout.PAD * 2,
      38
    );
    for (let i = 0; i < 3; i++) {
      assert.equal(tierZones0[i].rect.x, expectedRects[i].x);
      assert.equal(tierZones0[i].rect.y, expectedRects[i].y);
      assert.equal(tierZones0[i].rect.w, expectedRects[i].w);
      assert.equal(tierZones0[i].rect.h, expectedRects[i].h);
    }

    // 2. Tap 普卡 (tier 1) on detail sheet selector -> switches to plain: zero holoMaterial, zero athenaFx, persists!
    const plainBtn = tierZones0[0];
    app.dispatch(plainBtn.rect.x + plainBtn.rect.w / 2, plainBtn.rect.y + plainBtn.rect.h / 2);
    assert.equal(fusion.displayTierOf(store.state.fusion, "athena"), 1);
    assert.equal(fusion.displayTierOf(fusion.loadInventory(storage), "athena"), 1, "selection persisted to wx storage");
    assert.equal(store.state.selected.tier, 1);
    assert.equal(store.state.collection.cards[0].tier, 1);
    assert.equal(render.cardViewer.isOpen(), false, "tapping tier selector does not open fullscreen viewer");
    assert.equal(render.sheetHolo.snapshot().back, false, "tapping tier selector does not flip card");

    surfaceCalls = [];
    animation.withTime(1100, () => app.render(1100));
    assert.equal(render.sheetHolo.snapshot().tier, 1);
    assert.equal(render.sheetHolo.snapshot().holoMaterial, false, "plain display disables holo material even when effect is owned");
    assert.equal(render.sheetHolo.snapshot().athenaFx, false, "plain display disables Athena FX even when effect is owned");
    assert.equal(surfaceCalls.length, 0, "plain display never invokes holo material.surface");

    // Collection grid also paints Athena as 普卡 (zero rainbow border)
    ops.length = 0;
    render.renderCollection(vp, store.state);
    const colTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
    assert.ok(colTexts.includes("普卡"), "collection grid badge reflects selected 普卡 tier");

    // 3. Tap 彩光 (tier 2) -> holoMaterial=true, athenaFx=false
    const holoBtn = tierZones0[1];
    app.dispatch(holoBtn.rect.x + holoBtn.rect.w / 2, holoBtn.rect.y + holoBtn.rect.h / 2);
    surfaceCalls = [];
    animation.withTime(1200, () => app.render(1200));
    assert.equal(render.sheetHolo.snapshot().tier, 2);
    assert.equal(render.sheetHolo.snapshot().holoMaterial, true, "holo display enables holo material");
    assert.equal(render.sheetHolo.snapshot().athenaFx, false, "holo display keeps Athena FX off");

    // 4. Today page is untouched: continues to show highest owned tier (3 + Athena FX) even while collection displays tier 2/1
    store.setCardDisplayTier("athena", 1);
    store.closeSelected();
    store.setTab("today");
    todayCard.reset();
    animation.withTime(1300, () => app.render(1300));
    assert.equal(todayCard.snapshot().tier, 3, "Today page ignores collection displayTier=1 and keeps highest owned tier 3");
    assert.equal(todayCard.snapshot().athenaFx, true, "Today page keeps Athena FX active");
    assert.equal(todayCard.snapshot().holoMaterial, true);

    // 5. Psycheeros with holo (maxTier=2): effect button shows 「合成解锁」 and tapping it does NOT switch
    store.setTab("collection");
    store.selectCard(peCard);
    ops.length = 0;
    offscreenTexts = [];
    animation.withTime(1400, () => app.render(1400));
    const peZones = render.renderSheet(vp, store.state);
    const peTierZones = peZones.filter((z) => z.id === "sheet-tier");
    assert.equal(peTierZones[2].unlocked, false, "effect tier is locked when psycheeros maxTier=2");
    const peTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1])).concat(offscreenTexts);
    assert.ok(peTexts.includes("合成解锁"), "locked tier displays 合成解锁 hint copy");
    app.dispatch(peTierZones[2].rect.x + peTierZones[2].rect.w / 2, peTierZones[2].rect.y + peTierZones[2].rect.h / 2);
    assert.equal(fusion.displayTierOf(store.state.fusion, "psycheeros"), 2, "tapping locked effect tier does not switch");
    assert.match(store.state.toast, /合成解锁/);

    // 6. Psycheeros owning effect (tier 3) -> fullscreen viewer & parallax gate follow displayTier!
    store.state.fusion = {
      version: 1,
      roles: {
        athena: { plain: 0, holo: 0, effect: 1, seenTimes: 4, displayTier: 1 },
        psycheeros: { plain: 0, holo: 0, effect: 1, seenTimes: 4, displayTier: 0 },
      },
    };
    store.selectCard(peCard);
    animation.withTime(1500, () => app.render(1500));
    assert.equal(render.sheetHolo.snapshot().tier, 3);
    assert.ok(render.sheetHolo.snapshot().parallax, "psycheeros at tier 3 enables 2.5D parallax");

    // Open fullscreen card viewer -> tap viewer-tier 普卡 (tier 1) -> disables parallax & holo without flipping/swiping/closing
    assert.equal(render.cardViewer.open(store.state), true);
    const viewerZones = animation.withTime(1520, () => render.renderSheet(vp, store.state));
    animation.withTime(1520, () => app.render(1520));
    assert.equal(render.cardViewer.snapshot().tier, 3);
    assert.ok(render.cardViewer.snapshot().parallax, "viewer starts with 2.5D parallax at tier 3");
    const vPlainBtn = viewerZones.find((z) => z.id === "viewer-tier" && z.tier === 1);
    assert.ok(vPlainBtn, "fullscreen viewer exposes viewer-tier buttons");

    const tStart = (id, x, y) => ({ touches: [{ identifier: id, clientX: x, clientY: y }], changedTouches: [{ identifier: id, clientX: x, clientY: y }] });
    const tEnd = (id, x, y) => ({ touches: [], changedTouches: [{ identifier: id, clientX: x, clientY: y }] });
    const vpx = vPlainBtn.rect.x + vPlainBtn.rect.w / 2;
    const vpy = vPlainBtn.rect.y + vPlainBtn.rect.h / 2;
    animation.withTime(1550, () => {
      app.onTouchStart(tStart(91, vpx, vpy));
      app.onTouchEnd(tEnd(91, vpx, vpy));
    });
    animation.withTime(1570, () => app.render(1570));
    assert.equal(render.cardViewer.isOpen(), true, "tapping viewer-tier does not close fullscreen viewer");
    assert.equal(render.cardViewer.snapshot().back, false, "tapping viewer-tier does not flip card");
    assert.equal(render.cardViewer.snapshot().roleId, "psycheeros", "tapping viewer-tier does not switch role");
    assert.equal(render.cardViewer.snapshot().tier, 1, "fullscreen viewer switches immediately to plain tier 1");
    assert.equal(render.cardViewer.snapshot().holoMaterial, false, "fullscreen viewer plain tier disables holo");
    assert.equal(render.cardViewer.snapshot().parallax, null, "fullscreen viewer plain tier disables 2.5D parallax even when effect owned");

    // Even dragging horizontally on viewer-tier area must NOT swipe-switch cards
    animation.withTime(1600, () => {
      app.onTouchStart(tStart(92, vpx, vpy));
      app.onTouchMove(tStart(92, vpx - 80, vpy));
      app.onTouchEnd(tEnd(92, vpx - 80, vpy));
    });
    assert.equal(render.cardViewer.snapshot().roleId, "psycheeros", "dragging on viewer-tier does not swipe-switch card");
    assert.equal(render.cardViewer.snapshot().back, false);

    // Switch back to tier 3 in viewer -> restores 2.5D parallax
    const vEffBtn = viewerZones.find((z) => z.id === "viewer-tier" && z.tier === 3);
    app.dispatch(vEffBtn.rect.x + vEffBtn.rect.w / 2, vEffBtn.rect.y + vEffBtn.rect.h / 2);
    animation.withTime(1650, () => app.render(1650));
    assert.equal(render.cardViewer.snapshot().tier, 3);
    assert.ok(render.cardViewer.snapshot().parallax, "switching back to effect tier restores 2.5D parallax");
    render.cardViewer.close();

    // Suppress unused warning if tiltListener wasn't registered via boot()
    assert.equal(tiltListener, null);
  } finally {
    holoCard.createRenderer = origCreateRenderer;
  }
});

test("Feedback #13 [P0]: Fusion jump from Today and Collection renders complete unclipped card (helmet visible), visible fusion panel, and zero previous-screen ghosting", () => {
  const { vp, ops, canvas } = makeCanvasSetup();
  freshModules(["store", "today-card", "render", "app"]);
  const store = require("../game/js/store.js");
  const todayCard = require("../game/js/today-card.js");
  const render = require("../game/js/render.js");
  const app = require("../game/js/app.js");
  const cardface = require("../game/js/cardface.js");

  app.setCanvas(canvas);
  const athena = roles.find((r) => r.id === "athena");
  const drawAt = { date: "2026-12-25", seed: "p0-1", role: athena, tasks: [], times: 2 };

  // Start on Today page with empty/dirty collection (simulating right after drawing 2 cards)
  Object.assign(store.state, {
    tab: "today",
    status: "ready",
    date: "2026-12-25",
    draw: drawAt,
    drawsToday: [drawAt],
    activeDrawIndex: 0,
    roleTimes: { athena: 2 },
    roleDays: { athena: 1 },
    fusion: { version: 1, roles: { athena: { plain: 2, holo: 0, effect: 0, seenTimes: 2 } } },
    collection: { cards: [], loading: true, error: "" },
    selected: null,
    scroll: 0,
    anim: { kind: "" },
  });

  animation.withTime(1000, () => app.render(1000));
  const todayRes = todayCard.render(vp, store.state);
  const ctaZone = todayRes.zones.find((z) => z.id === "go-collection-fusion");
  assert.ok(ctaZone, "Today page exposes actionable fusion jump button");

  // 1. Tap fusion entry from Today page -> single atomic transition directly to collection detail fusion view (no loading flash)
  let emitCount = 0;
  const unsub = store.subscribe(() => { emitCount++; });
  app.dispatch(ctaZone.rect.x + ctaZone.rect.w / 2, ctaZone.rect.y + ctaZone.rect.h / 2);
  unsub();
  assert.equal(emitCount, 1, "Today -> fusion jump settles in one atomic state emit (no multi-frame flash/ghosting)");
  assert.equal(store.state.tab, "collection");
  assert.equal(store.state.collection.loading, false, "collection cards resolve immediately without loading screen flash");
  assert.equal(store.state.selected && store.state.selected.id, "athena");
  assert.equal(store.state.sheetFocus, "fusion");

  // 2. Very first frame after jump must have ZERO Today-page text remnants, settled entryFrame (not busy), and unclipped card + visible fusion buttons
  ops.length = 0;
  const busyOnJump = animation.withTime(1100, () => app.render(1100));
  const firstFrameTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(!firstFrameTexts.includes("今日角色"), "no Today header remnant after jump");
  assert.ok(!firstFrameTexts.some((t) => t.includes("往下划看今日任务")), "no Today scroll cue remnant after jump");
  assert.ok(!firstFrameTexts.some((t) => t.includes("数卡片呢")), "no collection loading screen remnant after jump");
  assert.equal(busyOnJump, false, "entry transition does not animate behind open detail sheet (no fade/scale ghosting)");

  const sheet = layout.sheetRect(vp);
  const bodyTop = sheet.y + 4;
  const bodyBottom = sheet.y + sheet.h - 46 - 8;
  const cardRect = render.sheetHolo.rect();
  assert.ok(cardRect && cardRect.w > 120 && cardRect.h > 180, "detail card renders at generous 2:3 size in fusion arrival view");
  assert.ok(Math.abs((cardRect.h / cardRect.w) - 1.5) < 0.03, "detail card preserves exact 2:3 aspect ratio");
  assert.ok(cardRect.y >= bodyTop, `card top (${cardRect.y}) must not be clipped above bodyTop (${bodyTop}) so Athena helmet is fully visible`);
  assert.ok(cardRect.y + cardRect.h <= bodyBottom, "card bottom stays completely inside body viewport");
  assert.equal(cardface.fitForRole(athena), "cover-top", "Athena portrait uses top-aligned cover-top so helmet is never cropped inside card");

  const jumpZones = render.renderSheet(vp, store.state);
  const holoBtn = jumpZones.find((z) => z.id === "fuse-holo");
  const effBtn = jumpZones.find((z) => z.id === "fuse-effect");
  const cardZone = jumpZones.find((z) => z.id === "sheet-card");
  assert.ok(holoBtn && holoBtn.enabled === true, "fuse-holo button is visible and enabled immediately on arrival");
  assert.ok(effBtn && effBtn.rect.h >= 30, "fuse-effect button is visible immediately on arrival");
  assert.ok(holoBtn.rect.y >= cardRect.y + cardRect.h, "fusion buttons never overlap card artwork");
  assert.ok(holoBtn.rect.y + holoBtn.rect.h <= bodyBottom, "fusion buttons stay completely inside body viewport");
  assert.ok(cardZone && cardZone.rect.y === cardRect.y && cardZone.rect.h === cardRect.h, "sheet-card hit zone matches full unclipped card");

  // 3. Also test jumping from Collection detail sheet via "往下划可以合成 ↓"
  store.selectCard(store.state.collection.cards[0]);
  assert.equal(store.state.sheetFocus, "");
  animation.withTime(1200, () => app.render(1200));
  const detailZones = render.renderSheet(vp, store.state);
  const fusionCue = detailZones.find((z) => z.id === "sheet-fusion-jump");
  assert.ok(fusionCue, "collection detail first screen exposes fusion jump cue");
  app.dispatch(fusionCue.rect.x + fusionCue.rect.w / 2, fusionCue.rect.y + fusionCue.rect.h / 2);
  assert.equal(store.state.sheetFocus, "fusion");
  animation.withTime(1220, () => app.render(1220));
  const cardRect2 = render.sheetHolo.rect();
  assert.ok(cardRect2 && cardRect2.y >= bodyTop && cardRect2.y + cardRect2.h <= bodyBottom, "collection fusion jump keeps full card unclipped (helmet visible)");
  const jumpZones2 = render.renderSheet(vp, store.state);
  assert.ok(jumpZones2.some((z) => z.id === "fuse-holo" && z.rect.y >= cardRect2.y + cardRect2.h), "collection fusion jump shows fusion panel cleanly below card");

  // 4. Tapping "看简介" (sheet-top) returns cleanly to full card + bio at scroll 0
  const topBtn = jumpZones2.find((z) => z.id === "sheet-top");
  assert.ok(topBtn, "fusion arrival view exposes sheet-top to return to full bio");
  app.dispatch(topBtn.rect.x + topBtn.rect.w / 2, topBtn.rect.y + topBtn.rect.h / 2);
  assert.equal(store.state.sheetFocus, "");
  assert.equal(store.state.sheetScroll, 0);
});

test("Feedback #14-#20: single 收起 control, readable disabled contrast, plain copy, non-obstructing toast, prominent ad CTA after free quota, reveal celebration, task reply, and 2/2 count", () => {
  const { vp, ops, canvas } = makeCanvasSetup();
  freshModules(["store", "today-card", "render", "packview", "app"]);
  const store = require("../game/js/store.js");
  const todayCard = require("../game/js/today-card.js");
  const render = require("../game/js/render.js");
  const packview = require("../game/js/packview.js");
  const pack = require("../game/js/pack.js");
  const theme = require("../game/js/theme.js");
  const roleLines = require("../game/js/role-lines.js");
  const app = require("../game/js/app.js");

  app.setCanvas(canvas);
  const athena = roles.find((r) => r.id === "athena");
  const psyche = roles.find((r) => r.id === "psycheeros");

  // #20 & #36 & #94 Apple light theme keeps white bright base with restrained ceremonial gold-teal palette and high-contrast small text
  assert.equal(theme.bg, "#ffffff");
  assert.equal(theme.gold, "#0e7c7b");
  assert.equal(theme.ritualGold, "#c59436");
  assert.equal(theme.muted, "#27383e");
  assert.equal(theme.disabledText, "#2e3e44");

  // #14 & #15 Web shell hides duplicate .hint-bar visually and removes internal jargon
  const webCss = fs.readFileSync(path.join(ROOT, "web/style.css"), "utf8");
  const webHtml = fs.readFileSync(path.join(ROOT, "web/index.html"), "utf8");
  assert.match(webCss, /\.hint-bar\s*\{[^}]*clip:\s*rect\(0,\s*0,\s*0,\s*0\)/, ".hint-bar is sr-only so screens never show duplicate top + canvas hints");
  assert.ok(!webHtml.includes("体验预览"), "web/index.html removes internal 体验预览 wording");
  assert.ok(webHtml.includes("扮演这个角色"), "web/index.html uses gender-neutral 扮演这个角色 slogan");
  assert.ok(!/扮演[他她]/.test(webHtml), "web/index.html contains no gendered 扮演他/她 slogan");

  // #15 & #22 Pack pick screen explains 今天先不当自己了 in gender-neutral plain words and removes internal jargon
  assert.ok(!/测试|stub|随机 9 张成环/.test(pack.SERIES[0].desc), "pack.SERIES desc has no internal/test jargon");
  assert.ok(pack.SERIES[0].desc.includes("扮演这个角色") && !/扮演[他她]/.test(pack.SERIES[0].desc), "pack.SERIES desc uses gender-neutral 扮演这个角色");
  ops.length = 0;
  animation.withTime(2000, () => packview.render(vp, {
    tab: "today", status: "ready", offer: [athena, psyche], anim: { kind: "pack", at: 2000, series: "joy" },
    quota: { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 0, remaining: 1 },
  }));
  const packTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(packTexts.includes("今天先不当自己了"), "pack screen shows single hero slogan 今天先不当自己了");
  assert.ok(!packTexts.some((t) => t.includes("抽一张角色卡")), "#42: pack screen trims redundant second slogan line so card is hero");
  assert.ok(!packTexts.some((t) => /扮演[他她]/.test(t)), "pack screen contains no gendered 扮演他/她 slogan");
  assert.ok(!packTexts.some((t) => /测试|stub|随机 9 张成环/.test(t)), "pack screen contains no internal jargon");

  // #15 Rewarded video CTA elevates visually when free quota is used up (remaining === 0) vs subtle when remaining > 0
  const drawAt = { date: "2026-12-25", seed: "ad-vis", role: athena, tasks: [], times: 1 };
  const freeLeftState = {
    tab: "today", status: "ready", date: "2026-12-25", draw: drawAt, drawsToday: [drawAt], activeDrawIndex: 0,
    quota: { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 4, used: 1, remaining: 1 },
    anim: { kind: "" }, scroll: 0,
  };
  const freeUsedState = {
    ...freeLeftState,
    quota: { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0 },
  };
  const resFreeLeft = todayCard.render(vp, freeLeftState);
  const adZoneSubtle = resFreeLeft.zones.find((z) => z.id === "watch-ad");
  const resFreeUsed = todayCard.render(vp, freeUsedState);
  const adZoneProminent = resFreeUsed.zones.find((z) => z.id === "watch-ad");
  assert.ok(adZoneSubtle && adZoneProminent, "watch-ad button present in both states");
  assert.ok(adZoneProminent.rect.h > adZoneSubtle.rect.h && adZoneProminent.rect.w > adZoneSubtle.rect.w,
    "watch-ad button elevates in size/prominence once free quota is used up");

  // #16 Reveal enlarges card centered without painting Today card underneath (zero double-card ghosting)
  Object.assign(store.state, {
    tab: "today", status: "ready", date: "2026-12-25", draw: drawAt, drawsToday: [drawAt], activeDrawIndex: 0,
    selected: null, offer: [], inPackFlow: false,
    anim: { kind: "reveal", at: 3000, series: "joy" },
  });
  ops.length = 0;
  animation.withTime(3400, () => app.render(3400));
  const revealTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(revealTexts.includes("今天你是" + athena.name), "reveal renders celebration headline");
  assert.ok(!revealTexts.includes("按住划划看反光 · 点一下翻面"), "Today card does not paint underneath reveal (zero cross-fade ghosting)");

  // #17 Today task is concise, actionable, and shows explicit completion feedback when toggled
  assert.ok(roleLines.taskOf("athena").length <= 42 && roleLines.taskOf("psycheeros").length <= 42, "today tasks are single concise actionable sentences");
  todayCard.setTaskDone("2026-12-25", "athena", true);
  ops.length = 0;
  const doneRes = todayCard.render(vp, { ...freeUsedState, scroll: 300 });
  const doneTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(doneTexts.includes("已完成 ✓"), "checked task shows clear 已完成 ✓ badge");
  assert.ok(doneTexts.some((t) => t.includes(roleLines.doneReplyOf("athena").slice(0, 6))), "checked task shows character-voiced completion reply");
  todayCard.setTaskDone("2026-12-25", "athena", false);
  ops.length = 0;
  todayCard.render(vp, { ...freeUsedState, scroll: 300 });
  const undoneTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(undoneTexts.includes("点此打勾") && !undoneTexts.includes("已完成 ✓"), "unchecking restores 点此打勾 cleanly");
  assert.ok(doneRes.zones.some((z) => z.id === "today-task"));

  // #19 Detail sheet: strictly ONE 「收起」 control (close is 关闭), readable disabled text, and toast never overlaps card or fusion buttons
  const atCard = { ...athena, intro: athena.intro + athena.intro, owned: true, times: 1, days: 1, tier: 1, level: 1 };
  Object.assign(store.state, {
    tab: "collection", status: "ready",
    fusion: { version: 1, roles: { athena: { plain: 1, holo: 0, effect: 0, seenTimes: 1 } } },
    collection: { cards: [atCard, { ...psyche, owned: true, times: 1, days: 1, tier: 1, level: 1 }], loading: false, error: "" },
    selected: atCard,
    sheetScroll: 0, sheetScrollMax: 0, sheetIntroExpanded: false, sheetFocus: "",
    toast: "普卡不足，还差 1 张", toastAt: 4000,
    anim: { kind: "" },
  });
  store.toggleSheetIntro(true);
  ops.length = 0;
  animation.withTime(4050, () => app.render(4050));
  const sheetTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(!sheetTexts.includes("收起来"), "detail close button no longer uses confusing 收起来 label");
  assert.ok(sheetTexts.includes("关闭"), "detail close button uses unambiguous 关闭 label");
  assert.equal(sheetTexts.filter((t) => t.includes("收起")).length, 1, "detail sheet has strictly ONE 收起 control");

  // Toast never overlaps card face, tier selector, fusion buttons, or close button
  store.state.sheetFocus = "fusion";
  animation.withTime(4100, () => app.render(4100));
  const focusZones = render.renderSheet(vp, store.state);
  const tRect = render.toastRect(vp, store.state);
  for (const id of ["sheet-card", "fuse-holo", "fuse-effect", "sheet-close"]) {
    const z = focusZones.find((item) => item.id === id);
    assert.ok(z, `expected zone ${id}`);
    const overlapsY = tRect.y < z.rect.y + z.rect.h && tRect.y + tRect.h > z.rect.y;
    assert.equal(overlapsY, false, `toast (${tRect.y}..${tRect.y + tRect.h}) must not overlap ${id} (${z.rect.y}..${z.rect.y + z.rect.h})`);
  }
});

test("Feedback #23, #24, #25, #27, #28: optional entries, unified multi-line task hitbox, consistent reveal celebration, plain fusion tiers, restrained backdrop/frames", () => {
  const { vp, ops, canvas } = makeCanvasSetup();
  freshModules(["theme", "backdrop", "starfield", "card-level", "fusion", "effects", "pag-reveal", "pack", "packview", "today-card", "render", "store", "app"]);
  const theme = require("../game/js/theme.js");
  const backdrop = require("../game/js/backdrop.js");
  const fusion = require("../game/js/fusion.js");
  const effects = require("../game/js/effects.js");
  const pagReveal = require("../game/js/pag-reveal.js");
  const pack = require("../game/js/pack.js");
  const packview = require("../game/js/packview.js");
  const todayCard = require("../game/js/today-card.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");

  app.setCanvas(canvas);
  const athena = roles.find((r) => r.id === "athena");
  const psyche = roles.find((r) => r.id === "psycheeros");

  // #23 & #29: Today task, remaining draws, and watch-ad entries remain optional in behavior while omitting redundant 「可选」 copy; quota-exhausted hint preserved
  const drawAt = { date: "2026-12-26", seed: "opt-1", role: athena, tasks: [], times: 1 };
  ops.length = 0;
  todayCard.render(vp, {
    tab: "today", status: "ready", date: "2026-12-26", draw: drawAt, drawsToday: [drawAt], activeDrawIndex: 0,
    quota: { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0 },
    anim: { kind: "" }, scroll: 0,
  });
  let texts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(texts.some((t) => t.includes("看视频") && !t.includes("可选")), "watch-ad CTA removes 可选 wording");
  assert.ok(texts.some((t) => t.includes("往下划看今日任务") && !t.includes("可选")), "today task scroll cue removes 可选 wording");

  ops.length = 0;
  todayCard.render(vp, {
    tab: "today", status: "ready", date: "2026-12-26", draw: drawAt, drawsToday: [drawAt], activeDrawIndex: 0,
    quota: { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0 },
    anim: { kind: "" }, scroll: 0,
  });
  texts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(texts.some((t) => t.includes("明天再来遇见新的自己") || t.includes("今日次数已用完")), "quota-exhausted tomorrow hint is preserved");

  // #24: Multi-line wrapped today task yields strictly ONE unified today-task zone covering all lines, and tapping top/middle/bottom toggles check
  todayCard.setTaskDone("2026-12-26", athena.id, false);
  const taskState = {
    tab: "today", status: "ready", date: "2026-12-26", draw: drawAt, drawsToday: [drawAt], activeDrawIndex: 0,
    quota: { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0 },
    anim: { kind: "" }, scroll: 0,
  };
  const topTaskRes = todayCard.render(vp, taskState);
  const maxTodayScroll = Math.max(0, topTaskRes.contentH - layout.contentH(vp));
  taskState.scroll = maxTodayScroll;
  ops.length = 0;
  const botTaskRes = todayCard.render(vp, taskState);
  const taskZones = botTaskRes.zones.filter((z) => z.id === "today-task");
  assert.equal(taskZones.length, 1, "wrapped multi-line today task emits strictly ONE unified hit zone");
  const tz = taskZones[0];
  const taskPanelTexts = ops.filter((op) => op[0] === "text" && op[3] >= tz.rect.y && op[3] <= tz.rect.y + tz.rect.h);
  assert.ok(taskPanelTexts.some((op) => String(op[1]) === "今日小任务"), "task panel header shows clean 今日小任务 without 可选 suffix");
  assert.ok(taskPanelTexts.length >= 4, "wrapped task text spans multiple drawn lines inside the single hit zone");
  // Every single wrapped line inside the panel falls cleanly inside the unified hitbox rect
  for (const op of taskPanelTexts) {
    assert.ok(op[3] >= tz.rect.y && op[3] <= tz.rect.y + tz.rect.h,
      `wrapped text '${op[1]}' (y=${op[3]}) stays within unified today-task hitbox (${tz.rect.y}..${tz.rect.y + tz.rect.h})`);
  }
  // Verify clicking via app.js at top (checkbox), middle (line break), and bottom (last wrapped line) all hit the single zone & toggle done
  Object.assign(store.state, taskState, { scroll: maxTodayScroll, scrollMax: maxTodayScroll });
  animation.withTime(5000, () => app.render(5000));
  const tapAt = (x, y) => {
    app.onTouchStart({ touches: [{ clientX: x, clientY: y, identifier: 1 }] });
    app.onTouchEnd({ changedTouches: [{ clientX: x, clientY: y, identifier: 1 }] });
  };
  tapAt(tz.rect.x + 24, tz.rect.y + 18); // checkbox top
  assert.equal(todayCard.isTaskDone("2026-12-26", athena.id), true, "tapping checkbox toggles done=true");
  animation.withTime(5050, () => app.render(5050));
  tapAt(tz.rect.x + tz.rect.w * 0.5, tz.rect.y + tz.rect.h * 0.65); // wrapped task body line
  assert.equal(todayCard.isTaskDone("2026-12-26", athena.id), false, "tapping wrapped task body toggles done=false");
  animation.withTime(5100, () => app.render(5100));
  tapAt(tz.rect.x + tz.rect.w * 0.35, tz.rect.y + tz.rect.h - 10); // bottom wrapped line
  assert.equal(todayCard.isTaskDone("2026-12-26", athena.id), true, "tapping bottom wrapped line toggles done=true");

  // #25: Every reveal triggers consistent celebration feedback (draw #1, #2, #3; both Canvas fallback and PAG path; frame 0 included)
  assert.equal(pack.FLIP_MS, 420, "red line: FLIP_MS unchanged");
  assert.equal(pack.TEAR_SWIPE, 150, "red line: TEAR_SWIPE unchanged");
  let celebrateCalls = 0, burstCalls = 0, sweepCalls = 0;
  const origCelebrate = effects.revealCelebrate;
  const origBurst = effects.burst;
  const origSweep = effects.sweep;
  const origPagPaint = pagReveal.paint;
  effects.revealCelebrate = function (...args) { celebrateCalls++; return origCelebrate.apply(this, args); };
  effects.burst = function (...args) { burstCalls++; return origBurst.apply(this, args); };
  effects.sweep = function (...args) { sweepCalls++; return origSweep.apply(this, args); };
  try {
    // Draw 1 (Canvas fallback), Draw 2 (PAG painted), Draw 3 (duplicate role, Canvas fallback at frame 0)
    const draws = [
      { role: athena, at: 6000, t: 6000, pag: false },
      { role: psyche, at: 8000, t: 8160, pag: true },
      { role: athena, at: 10000, t: 10160, pag: false },
    ];
    for (let i = 0; i < draws.length; i++) {
      const d = draws[i];
      pagReveal.paint = () => d.pag;
      const beforeC = celebrateCalls, beforeB = burstCalls, beforeS = sweepCalls;
      animation.withTime(d.t, () => packview.render(vp, {
        tab: "today", status: "ready",
        draw: { date: "2026-12-26", seed: "rev-" + i, role: d.role, tasks: [], times: i + 1 },
        anim: { kind: "reveal", at: d.at, series: "joy" },
        inPackFlow: true,
        quota: { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: i + 1, remaining: 2 - i },
      }));
      assert.equal(celebrateCalls - beforeC, 1, `reveal #${i + 1} (pag=${d.pag}) always invokes revealCelebrate`);
      assert.equal(burstCalls - beforeB, 0, `SE128: reveal #${i + 1} (pag=${d.pag}) omits stacked burst clutter`);
      assert.equal(sweepCalls - beforeS, 1, `reveal #${i + 1} (pag=${d.pag}) always invokes sweep`);
    }
  } finally {
    effects.revealCelebrate = origCelebrate;
    effects.burst = origBurst;
    effects.sweep = origSweep;
    pagReveal.paint = origPagPaint;
  }

  // #27: Fusion panel explains 普卡/彩光/特效 differences and upgrade path in plain Chinese without technical jargon
  assert.equal(fusion.COST_HOLO, 2, "red line: COST_HOLO remains 2");
  assert.equal(fusion.COST_EFFECT, 2, "red line: COST_EFFECT remains 2");
  assert.equal(fusion.tierExplainText(), "普卡静态原画 → 彩光晃动泛彩 → 特效专属动态");
  ops.length = 0;
  render.renderSheet(vp, {
    selected: { ...athena, owned: true, times: 2 },
    fusion: { version: 1, roles: { athena: { plain: 2, holo: 0, effect: 0, seenTimes: 2, displayTier: 1 } } },
    sheetFocus: "fusion",
  });
  const fusionTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(fusionTexts.includes("静态原画"), "fusion slot explains 普卡 in plain words");
  assert.ok(fusionTexts.includes("晃动泛彩"), "fusion slot explains 彩光 in plain words");
  assert.ok(fusionTexts.includes("专属动态"), "fusion slot explains 特效 in plain words");
  assert.ok(fusionTexts.some((t) => t.includes("2 张普卡合 1 张彩光") && t.includes("2 张彩光合 1 张特效")),
    "fusion panel preserves x2 plain recipe");
  assert.ok(!fusionTexts.some((t) => /shader|holo|2\.5D|视差|FPS/i.test(t)),
    "fusion panel avoids technical jargon");
  // Normal detail sheet (scrolled to fusion panel) renders single-line tierExplainText without duplicating 3-slot tier cards
  ops.length = 0;
  render.renderSheet(vp, {
    selected: { ...athena, owned: true, times: 2 },
    fusion: { version: 1, roles: { athena: { plain: 2, holo: 0, effect: 0, seenTimes: 2, displayTier: 1 } } },
    sheetFocus: "",
    sheetScroll: 200,
  });
  const normalFusionTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(!normalFusionTexts.some((t) => t.includes("普卡静态原画")),
    "#49 normal panel no duplicate tier explain line");
  assert.equal(normalFusionTexts.filter((t) => t.includes("材料库存")).length, 1, "#49 inventory counts exactly once");
  render.renderSheet(vp, { selected: null });

  // #28: Background & frame elements stay quiet and restrained so the card face remains the visual center
  assert.ok(backdrop.ALPHA >= 0.35 && backdrop.ALPHA <= 0.45,
    "#50 backdrop atmosphere strengthened but not washed/dark");
  assert.equal(theme.frame, "rgba(0,0,0,0.07)", "theme.frame stays subtle low-contrast hairline");
  const webCss = fs.readFileSync(path.join(ROOT, "web/style.css"), "utf8");
  assert.ok(!webCss.includes("#15303b") && !webCss.includes("radial-gradient"),
    "web/style.css removes high-contrast dark teal radial gradient so card canvas is visual center");
});

test("Feedback #29, #30, #32, #33, #36: reveal/draw button hierarchy without 可选, unified reveal scale without ghosting, single slogan, non-cropping today scroll, and gold-teal Apple-light palette", () => {
  const { vp, ops, canvas } = makeCanvasSetup();
  freshModules(["theme", "effects", "pag-reveal", "pack", "packview", "today-card", "render", "store", "app", "packet-surface"]);
  const theme = require("../game/js/theme.js");
  const effects = require("../game/js/effects.js");
  const pack = require("../game/js/pack.js");
  const packview = require("../game/js/packview.js");
  const todayCard = require("../game/js/today-card.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  const draw = require("../game/js/draw.js");

  app.setCanvas(canvas);
  const athena = roles.find((r) => r.id === "athena");
  const psyche = roles.find((r) => r.id === "psycheeros");
  const drawAt = { date: "2026-12-27", seed: "se29-1", role: athena, tasks: [], times: 1 };

  // #29: Reveal with remaining draws renders solid primary 「用剩余次数继续抽」 + ghost secondary 「先去看今日」, zero 「可选」
  const fillStyles = [];
  const origFill = draw.getCtx().fill;
  draw.getCtx().fill = function () {
    fillStyles.push(this.fillStyle);
    return typeof origFill === "function" ? origFill.call(this) : undefined;
  };
  let revRes;
  try {
    ops.length = 0;
    revRes = animation.withTime(1600, () => packview.render(vp, {
      tab: "today", status: "ready",
      draw: drawAt, drawsToday: [drawAt],
      anim: { kind: "reveal", at: 1000, series: "joy" },
      inPackFlow: true,
      quota: { base: 1, adGrants: 1, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 1 },
    }));
  } finally {
    draw.getCtx().fill = origFill;
  }
  const revTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(revTexts.includes("继续抽") && revTexts.includes("剩1"), "#29/#55: reveal shows stable primary 继续抽 button with count badge 剩1");
  assert.ok(revTexts.includes("看今日"), "#29/#55: reveal shows ghost secondary 看今日 button");
  assert.ok(!revTexts.some((t) => t.includes("可选")), "reveal omits all 可选 copy");
  assert.ok(revRes.zones.some((z) => z.id === "reveal-continue"), "reveal exposes primary reveal-continue hit zone");
  assert.ok(revRes.zones.some((z) => z.id === "finish-draw"), "reveal exposes secondary finish-draw hit zone");
  assert.ok(fillStyles.includes(theme.primaryFill), "reveal primary CTA uses solid primaryFill");
  assert.ok(fillStyles.includes("rgba(255,255,255,0.94)") || fillStyles.includes(theme.ghostFill), "SE128/#126: reveal secondary CTA uses crisp non-gray ghost fill");

  // Clicking ghost 先去看今日 during reveal goes directly to Today card, preserving remaining quota
  Object.assign(store.state, {
    tab: "today", status: "ready", date: "2026-12-27",
    draw: drawAt, drawsToday: [drawAt], activeDrawIndex: 0,
    offer: Array.from({ length: 9 }, (_, i) => roles[i % roles.length]),
    inPackFlow: true,
    quota: { base: 1, adGrants: 1, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 1 },
    anim: { kind: "reveal", at: 1000, series: "joy" },
    selected: null,
  });
  animation.withTime(1600, () => app.render(1600));
  const finZone = revRes.zones.find((z) => z.id === "finish-draw");
  animation.withTime(1600, () => app.dispatch(finZone.rect.x + finZone.rect.w / 2, finZone.rect.y + finZone.rect.h / 2));
  assert.equal(store.stage(), "", "tapping ghost 先去看今日 exits pack flow to Today card");
  assert.equal(store.state.quota.remaining, 1, "remaining draw quota is preserved");

  // Today page has zero 可选 across quota buttons, scroll cue, and task header
  ops.length = 0;
  const today0 = todayCard.render(vp, { ...store.state, scroll: 0 });
  const todayMaxScroll = Math.max(0, today0.contentH - layout.contentH(vp));
  todayCard.render(vp, { ...store.state, scroll: todayMaxScroll });
  const allTodayTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(!allTodayTexts.some((t) => t.includes("可选")), "Today page never prints 可选 label anywhere");
  assert.ok(allTodayTexts.includes("今日小任务"), "Today task panel itself is preserved");

  // #30: Reveal animation applies ONE unified center translate + monotonic scale to card AND all light effects (zero overshoot/ghosting)
  const scaleTrace = [];
  const origScale = draw.getCtx().scale;
  const origCelebrate = effects.revealCelebrate;
  const origSweep = effects.sweep;
  const origBurst = effects.burst;
  const effectRects = [];
  draw.getCtx().scale = function (sx, sy) {
    scaleTrace.push({ sx, sy });
    return typeof origScale === "function" ? origScale.call(this, sx, sy) : undefined;
  };
  effects.revealCelebrate = function (r, ...rest) { effectRects.push({ fn: "celebrate", ...r }); return origCelebrate.call(this, r, ...rest); };
  effects.sweep = function (r, ...rest) { effectRects.push({ fn: "sweep", ...r }); return origSweep.call(this, r, ...rest); };
  effects.burst = function (r, ...rest) { effectRects.push({ fn: "burst", ...r }); return origBurst.call(this, r, ...rest); };
  try {
    let prevScale = 0;
    for (const dt of [0, 80, 160, 260, pack.REVEAL_FOCUS_MS, pack.REVEAL_FOCUS_MS + 100]) {
      scaleTrace.length = 0;
      effectRects.length = 0;
      animation.withTime(2000 + dt, () => packview.render(vp, {
        tab: "today", status: "ready",
        draw: drawAt,
        anim: { kind: "reveal", at: 2000, series: "joy" },
        inPackFlow: true,
        quota: { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0 },
      }));
      assert.ok(scaleTrace.length >= 1, `reveal frame dt=${dt} applies card scale`);
      const s = scaleTrace[0].sx;
      assert.ok(s >= prevScale - 1e-6 && s <= 1 + 1e-6, `reveal scale is monotonic without overshoot (prev=${prevScale}, cur=${s})`);
      prevScale = s;
      // SE128: converged reveal executes revealCelebrate + sweep inside unified card transform (no stacked burst clutter)
      assert.equal(effectRects.length, 2, "SE128: celebrate and sweep execute inside unified reveal transform");
      for (const er of effectRects) {
        assert.ok(Math.abs(er.x + er.w / 2) < 0.01 && Math.abs(er.y + er.h / 2) < 0.01, `${er.fn} uses centered local rect inside unified transform`);
        assert.equal(er.r, 16, `${er.fn} shares exact unscaled card corner radius inside unified scale transform`);
      }
    }
  } finally {
    draw.getCtx().scale = origScale;
    effects.revealCelebrate = origCelebrate;
    effects.sweep = origSweep;
    effects.burst = origBurst;
  }

  // #32: Slogan 今天先不当自己了 appears ONLY ONCE across web/index.html, packet-surface.js, and packview.js
  const webHtml = fs.readFileSync(path.join(ROOT, "web/index.html"), "utf8");
  const packetSrc = fs.readFileSync(path.join(ROOT, "game/js/packet-surface.js"), "utf8");
  const packviewSrc = fs.readFileSync(path.join(ROOT, "game/js/packview.js"), "utf8");
  const countSlogan = (str) => (str.match(/今天先不当自己了/g) || []).length;
  assert.equal(countSlogan(webHtml), 0, "web/index.html does not repeat 今天先不当自己了");
  assert.equal(countSlogan(packetSrc), 0, "packet-surface.js does not repeat 今天先不当自己了");
  assert.equal(countSlogan(packviewSrc), 1, "packview.js renders 今天先不当自己了 in strictly ONE place");

  // #33: Scrolling down Today page keeps card head completely uncropped inside [contentTop, contentBottom] across normal & short viewports
  for (const vh of [812, 667, 568]) {
    const testVp = { width: 375, height: vh, safeTop: vh >= 800 ? 44 : 0, safeBottom: vh >= 800 ? 34 : 0 };
    const cTop = layout.contentTop(testVp);
    const cBot = layout.contentBottom(testVp);
    const stBase = {
      tab: "today", status: "ready", date: "2026-12-27",
      draw: { date: "2026-12-27", seed: "sc-" + vh, role: psyche, tasks: [], times: 1 },
      drawsToday: [{ date: "2026-12-27", seed: "sc-" + vh, role: psyche, tasks: [], times: 1 }],
      activeDrawIndex: 0,
      quota: { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0 },
      anim: { kind: "" }, scroll: 0,
    };
    const r0 = todayCard.render(testVp, stBase);
    const mScroll = Math.max(0, r0.contentH - layout.contentH(testVp));
    assert.ok(mScroll > 0, `today page scrollable at h=${vh}`);
    for (const frac of [0.25, 0.5, 0.75, 1]) {
      const rMid = todayCard.render(testVp, { ...stBase, scroll: Math.round(mScroll * frac) });
      const cZone = rMid.zones.find((z) => z.id === "today-card");
      assert.ok(cZone && cZone.rect.h >= 100, `card stays visible at h=${vh} frac=${frac}`);
      // Card top (minus 10px hit inflation) stays strictly inside contentTop (zero head crop!)
      assert.ok(cZone.rect.y >= cTop, `card head never clipped above contentTop=${cTop} at h=${vh} frac=${frac}, got y=${cZone.rect.y}`);
      if (frac === 1) {
        const tZone = rMid.zones.find((z) => z.id === "today-task");
        assert.ok(tZone && tZone.rect.y >= cTop && tZone.rect.y + tZone.rect.h <= cBot, `task panel fully visible at h=${vh}`);
      }
    }
  }

  // #36: Gold-teal Apple-light palette tokens & web CSS check + red-line invariants
  assert.equal(theme.bg, "#ffffff", "keeps Apple-style bright white background");
  assert.equal(theme.primaryFill, "#0e7c7b", "primary CTA uses ceremonial teal");
  assert.equal(theme.ritualGold, "#c59436", "ritual highlight uses restrained warm gold");
  const webCss = fs.readFileSync(path.join(ROOT, "web/style.css"), "utf8");
  assert.ok(webCss.includes("#0e7c7b") && webCss.includes("#c59436"), "web/style.css uses gold-teal accents on light base");
  assert.ok(!webCss.includes("#15303b") && !webCss.includes("radial-gradient"), "web/style.css stays Apple-light without dark gradients");
  assert.equal(pack.TEAR_SWIPE, 150, "red line: TEAR_SWIPE untouched");
  assert.equal(pack.FLIP_MS, 420, "red line: FLIP_MS untouched");
});

test("Feedback #37-#44: reveal pink/gold celebration restored, share-card CORS & fallback, stable button hierarchy, count/tier dedup, today-role next-step routing, single slogan/no footer, gold-teal atmosphere, and fusion celebration screen", async () => {
  const { vp, ops, canvas } = makeCanvasSetup();
  freshModules(["theme", "starfield", "effects", "pag-reveal", "pack", "packview", "today-card", "share-card", "render", "store", "app"]);
  const theme = require("../game/js/theme.js");
  const effects = require("../game/js/effects.js");
  const pagReveal = require("../game/js/pag-reveal.js");
  const pack = require("../game/js/pack.js");
  const packview = require("../game/js/packview.js");
  const todayCard = require("../game/js/today-card.js");
  const shareCard = require("../game/js/share-card.js");
  const roleLines = require("../game/js/role-lines.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");

  app.setCanvas(canvas);
  const athena = roles.find((r) => r.id === "athena");
  const psyche = roles.find((r) => r.id === "psycheeros");

  // #37: Every reveal (1st & 2nd, Canvas & PAG, athena & psycheeros) runs unified celebration with pink + gold rays/bloom/halo/sweep/burst
  const paintedColors = [];
  const ctx = draw.getCtx();
  const origFill = ctx.fill;
  const origStroke = ctx.stroke;
  ctx.fill = function () { paintedColors.push(this.fillStyle); return origFill.call(this); };
  ctx.stroke = function () { paintedColors.push(this.strokeStyle); return origStroke.call(this); };
  let haloCalls = 0;
  const origHalo = effects.halo;
  const origPagPaint = pagReveal.paint;
  effects.halo = function (...args) { haloCalls++; return origHalo.apply(this, args); };
  try {
    for (const [idx, cfg] of [
      { role: athena, pag: false },
      { role: psyche, pag: true },
      { role: psyche, pag: false },
    ].entries()) {
      paintedColors.length = 0;
      const beforeHalo = haloCalls;
      pagReveal.paint = () => cfg.pag;
      animation.withTime(3000 + idx * 1000 + 200, () => packview.render(vp, {
        tab: "today", status: "ready",
        draw: { date: "2026-12-24", seed: "cel-" + idx, role: cfg.role, tasks: [], times: idx + 1 },
        anim: { kind: "reveal", at: 3000 + idx * 1000, series: "joy" },
        inPackFlow: true,
        quota: { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: idx + 1, remaining: 2 - idx },
      }));
      assert.equal(haloCalls - beforeHalo, 0, `SE128: reveal #${idx + 1} (pag=${cfg.pag}) converges reveal light into revealCelebrate without stacked halo`);
      assert.ok(paintedColors.includes("#d89c2e"), `SE128: reveal #${idx + 1} (pag=${cfg.pag}) paints single golden celebration ring`);
    }
  } finally {
    ctx.fill = origFill;
    ctx.stroke = origStroke;
    effects.halo = origHalo;
    pagReveal.paint = origPagPaint;
  }

  // #38: Share card content rules (Psyche finalized motto verbatim; Athena uses today task without inventing motto)
  const peShare = shareCard.shareContentOf(psyche, "2026-12-24");
  assert.equal(peShare.hasMotto, true);
  assert.equal(peShare.bodyText, "For the one who doesn't know. 心有所向，行有所往。");
  assert.equal(peShare.dateDisplay, "2026 · 12 · 24");
  assert.equal(peShare.roleName, psyche.name);

  const atShare = shareCard.shareContentOf(athena, "2026-12-24");
  assert.equal(atShare.hasMotto, false, "#38: non-Psyche roles must not invent finalized motto");
  assert.equal(atShare.sectionLabel, "今日任务");
  assert.equal(atShare.bodyText, roleLines.taskOf("athena"));

  // #38: CORS tainted canvas automatically falls back to untainted no-image gold-teal poster without throwing
  function makePosterCanvas(shouldTaint) {
    const texts = [];
    let tainted = false;
    const pCtx = new Proxy({
      fillStyle: "#000", strokeStyle: "#000", font: "", textAlign: "left", textBaseline: "alphabetic", globalAlpha: 1,
      measureText: (s) => ({ width: String(s).length * 14 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      drawImage: () => { if (shouldTaint) tainted = true; },
      fillText: (t) => texts.push(String(t)),
    }, { get: (o, k) => (k in o ? o[k] : () => {}) });
    return {
      width: 0, height: 0, texts,
      getContext: () => pCtx,
      toDataURL: () => {
        if (tainted) throw new Error("SecurityError: Tainted canvas");
        return "data:image/png;base64,OK";
      },
    };
  }
  const origDoc = global.document;
  let downloadedName = "";
  const createdCanvases = [];
  global.document = {
    body: { appendChild() {}, removeChild() {} },
    createElement(tag) {
      if (tag === "a") {
        return { style: {}, click() { downloadedName = this.download; } };
      }
      const c = makePosterCanvas(createdCanvases.length === 0);
      createdCanvases.push(c);
      return c;
    },
  };
  let shareToast = "";
  try {
    const res = await shareCard.shareRoleCard({
      role: psyche,
      date: "2026-12-24",
      portraitLoader: () => Promise.resolve({ width: 512, height: 768 }),
      onToast: (m) => { shareToast = m; },
    });
    assert.equal(res.ok, true, "#38: tainted canvas degrades gracefully instead of throwing");
    assert.equal(res.fallbackNoImage, true, "#38: marks fallbackNoImage=true after SecurityError recovery");
    assert.ok(downloadedName.includes("2026-12-24") && downloadedName.endsWith(".png"), "#38: triggers PNG download with date");
    assert.ok(shareToast.length > 0, "#38: emits user toast feedback");
    const fallbackTexts = createdCanvases[1].texts.join(" ");
    assert.ok(fallbackTexts.includes(psyche.name) && fallbackTexts.includes("心有所向"), "#38: fallback poster preserves role name & finalized motto");
  } finally {
    if (origDoc === undefined) delete global.document;
    else global.document = origDoc;
  }

  // #38: WeChat Mini Game export degrades from album failure to preview/toast cleanly
  let wxToasts = [];
  const prevWx = env.getWx();
  env.setWx({
    ...prevWx,
    createOffscreenCanvas: () => makePosterCanvas(false),
    canvasToTempFilePath: (opts) => opts.success({ tempFilePath: "/tmp/share.png" }),
    saveImageToPhotosAlbum: (opts) => opts.fail({ errMsg: "auth deny" }),
    previewImage: (opts) => opts.success(),
  });
  try {
    const wxRes = await shareCard.shareRoleCard({
      role: athena,
      date: "2026-12-24",
      portraitLoader: () => Promise.resolve(null),
      onToast: (m) => wxToasts.push(m),
    });
    assert.equal(wxRes.ok, true);
    assert.equal(wxRes.mode, "wx-preview");
    assert.ok(wxToasts.some((m) => m.includes("长按")));
  } finally {
    env.setWx(prevWx);
  }

  // #39: Button hierarchy stays stable across states (no flip-flop of primary vs ghost)
  assert.equal(theme.buttonVariant("watch-ad"), "ghost");
  assert.equal(theme.buttonVariant("ring-finish"), "ghost");
  assert.equal(theme.buttonVariant("ring-continue"), "primary");
  assert.equal(theme.buttonVariant("reveal-continue"), "primary");
  assert.equal(theme.buttonVariant("reveal-finish"), "ghost");
  assert.equal(theme.buttonVariant("resume-draw"), "primary");
  assert.equal(theme.buttonVariant("collection-primary"), "primary");
  assert.equal(theme.buttonVariant("collection-secondary"), "ghost");

  function captureButtonFills(fn) {
    const fills = [];
    const c = draw.getCtx();
    const of = c.fill;
    c.fill = function () { fills.push(this.fillStyle); return of.call(this); };
    try { fn(); } finally { c.fill = of; }
    return fills;
  }
  const drawPe = { date: "2026-12-24", seed: "pe-39", role: psyche, tasks: [], times: 1 };
  // Today page: watch-ad stays ghost even when free quota is used up (remaining=0)
  const fillsAdOnlyToday = captureButtonFills(() => todayCard.render(vp, {
    tab: "today", status: "ready", date: "2026-12-24", draw: drawPe, drawsToday: [drawPe], activeDrawIndex: 0,
    quota: { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0 },
    anim: { kind: "" }, scroll: 0,
  }));
  assert.ok(!fillsAdOnlyToday.includes(theme.primaryFill), "#39: Today watch-ad alone must not flip-flop into solid primaryFill");
  assert.ok(fillsAdOnlyToday.includes(theme.ghostFill), "#39: Today watch-ad stays ghostFill when remaining=0");

  // #46 Ring: primary=continue path left, ghost=leave right, both remaining states (incl. after video +1)
  const offer9 = Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);
  for (const rem of [1, 0]) {
    let ringRes;
    const ringFills = captureButtonFills(() => {
      ringRes = animation.withTime(5000, () => packview.render(vp, {
        tab: "today", status: "ready", date: "2026-12-24",
        offer: offer9, draw: drawPe, drawsToday: [drawPe], inPackFlow: true,
        quota: { base: 1, adGrants: 0, adMax: 2, holiday: rem, cap: 3 + rem, used: 1, remaining: rem },
        anim: { kind: "ring", at: 4500, series: "joy" },
      }));
    });
    const priZ = ringRes.zones.find((z) => z.id === (rem > 0 ? "ring-continue" : "watch-ad"));
    const finZ = ringRes.zones.find((z) => z.id === "finish-draw");
    assert.ok(priZ && finZ && priZ.rect.x < finZ.rect.x, `#46 primary continue left of ghost leave when remaining=${rem}`);
    assert.ok(ringFills.includes(theme.primaryFill) && ringFills.includes(theme.ghostFill), `#46 primary+ghost fills when remaining=${rem}`);
  }

  // #40 & #41: Collection deduplicates 2/2 to 1 occurrence AND next-step button opens today's/recent role (psycheeros), NOT hardcoded Athena!
  const twoCardsAll = roles.map((r) => ({ ...r, owned: true, days: 1, times: 2, tier: 1, level: 1 }));
  Object.assign(store.state, {
    tab: "collection", status: "ready", date: "2026-12-24",
    draw: drawPe, drawsToday: [drawPe], lastRoleId: "psycheeros",
    collection: { cards: twoCardsAll, loading: false, error: "" },
    fusion: {
      version: 1,
      roles: {
        athena: { plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1 },
        psycheeros: { plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1 },
      },
    },
    quota: { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0 },
    selected: null, fusionCelebration: null, scroll: 0, anim: { kind: "" },
  });
  ops.length = 0;
  const colInspectRes = render.renderCollection(vp, store.state);
  const colTexts40 = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.equal(colTexts40.filter((t) => t.includes("2/2")).length, 1, "#40: 2/2 appears strictly ONCE in collection");
  const inspectBtn = colInspectRes.zones.find((z) => z.id === "collection-next-inspect");
  assert.ok(inspectBtn && inspectBtn.roleId === "psycheeros", "#41: next-step inspect routes to today/recent role (psycheeros), not hardcoded Athena");

  // Also when BOTH roles are fuseable, next-step fuse prioritizes today's/recent role (psycheeros)!
  store.state.fusion.roles.athena.plain = 2;
  store.state.fusion.roles.psycheeros.plain = 2;
  const colFusePrefRes = render.renderCollection(vp, store.state);
  const fusePrefBtn = colFusePrefRes.zones.find((z) => z.id === "collection-next-fuse");
  assert.ok(fusePrefBtn && fusePrefBtn.roleId === "psycheeros", "#41: next-step fuse prioritizes today/recent fuseable role (psycheeros) over Athena");

  // #40: Detail sheet (fusionFocus) renders strictly ONE set of 3 tier slots (no duplicate tier bar + inventory bar, no corner badge)
  store.openCollectionRole("psycheeros");
  ops.length = 0;
  const focusZones40 = render.renderSheet(vp, store.state);
  assert.equal(focusZones40.filter((z) => z.id === "sheet-tier").length, 3, "#40: fusionFocus exposes strictly ONE 3-tier selector row");
  const focusTexts40 = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.equal(focusTexts40.filter((t) => t === "普卡" || t.startsWith("普卡 ")).length, 1, "#40: 普卡 tier label appears strictly once in fusionFocus");
  assert.equal(focusTexts40.filter((t) => t === "彩光" || t.startsWith("彩光 ")).length, 1, "#40: 彩光 tier label appears strictly once in fusionFocus");
  assert.equal(focusTexts40.filter((t) => t === "特效" || t.startsWith("特效 ")).length, 1, "#40: 特效 tier label appears strictly once in fusionFocus");

  // #42: Web index.html removes redundant brand footer & CSS stays bright gold-teal linear-gradient
  const html42 = fs.readFileSync(path.join(ROOT, "web/index.html"), "utf8");
  const css43 = fs.readFileSync(path.join(ROOT, "web/style.css"), "utf8");
  assert.ok(!html42.includes('<footer class="caption">'), "#42: redundant brand footer removed from web/index.html");
  assert.ok(css43.includes("linear-gradient") && !css43.includes("#15303b"), "#43: web/style.css uses bright luminous gold-teal linear-gradient");
  assert.ok(theme.ritualGoldDeep && theme.bgTop !== theme.bgBottom, "#43: theme defines gold-teal gradient stops & ceremonial deep gold title ink");

  // #44: Fusion celebration screen displays upgraded result, blocks click-through, and closes back to detail sheet with updated tier
  store.fuseCard("psycheeros", "holo");
  assert.ok(store.state.fusionCelebration && store.state.fusionCelebration.roleId === "psycheeros");
  ops.length = 0;
  animation.withTime(6000, () => app.render(6000));
  const celTexts44 = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(celTexts44.includes("✦ 升级成功啦 ✦") && celTexts44.includes("彩光卡合好啦！"), "#44/#60: full-screen celebration shows human-friendly golden big title");
  // Tapping outside confirm button does not close or leak click to underlying sheet
  app.dispatch(20, 20);
  assert.ok(store.state.fusionCelebration, "#44: celebration backdrop blocks click-through");
  const celZones44 = render.renderFusionCelebration(vp, store.state);
  const okZ = celZones44.find((z) => z.id === "fusion-celebrate-close");
  app.dispatch(okZ.rect.x + okZ.rect.w / 2, okZ.rect.y + okZ.rect.h / 2);
  assert.equal(store.state.fusionCelebration, null, "#44: confirm button closes celebration screen");
  assert.equal(store.state.selected && store.state.selected.id, "psycheeros", "#44: returns to psycheeros detail sheet");
  assert.equal(store.state.selected.tier, 2, "#44: detail sheet reflects newly fused holo tier 2");

  // #38: Today page exposes restrained ghost share-card button via app.render
  store.closeSelected();
  store.setTab("today");
  ops.length = 0;
  animation.withTime(6200, () => app.render(6200));
  const todayAppTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(todayAppTexts.includes("分享卡图"), "#38: Today page displays restrained 分享卡图 button");

  // #45 share preview sheet: actual card + save/share + close zones, not toast-only
  store.openSharePreview(psyche, "2026-12-24");
  ops.length = 0;
  const shareZones = render.renderSharePreview(vp, store.state);
  const shareTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(shareZones.some((z) => z.id === "share-save") && shareZones.some((z) => z.id === "share-close"), "#45 sheet save/close zones");
  assert.ok(shareTexts.includes("保存并分享") && shareTexts.some((x) => x.includes("心有所向")), "#45/#80 sheet shows card content + motto + deduped button");
  store.closeSharePreview();
  assert.equal(store.state.sharePreview, null);
});

test("Feedback #53-#54: unified share-save toast (no 典藏版) & balanced large share-card typography", async () => {
  const { vp, canvas } = makeCanvasSetup();
  freshModules(["theme", "role-lines", "share-card", "render", "store"]);
  const shareCard = require("../game/js/share-card.js");
  const roleLines = require("../game/js/role-lines.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const athena = roles.find((r) => r.id === "athena");
  const psyche = roles.find((r) => r.id === "psycheeros");

  // #53: No contradictory 典藏版 copy anywhere in share-card.js
  const shareCardSrc = fs.readFileSync(path.join(ROOT, "game/js/share-card.js"), "utf8");
  assert.ok(!shareCardSrc.includes("典藏版"), "#53: share-card.js must not contain 典藏版");

  function fontPxOf(fontSpec) {
    const m = String(fontSpec || "").match(/(\d+(?:\.\d+)?)px/);
    return m ? parseFloat(m[1]) : 16;
  }
  function makeMetricCanvas(shouldTaint) {
    const drawn = [];
    let tainted = false;
    const pCtx = new Proxy({
      fillStyle: "#000", strokeStyle: "#000", font: "400 16px sans-serif",
      textAlign: "left", textBaseline: "alphabetic", globalAlpha: 1,
      measureText(s) {
        const px = fontPxOf(this.font);
        let w = 0;
        for (const ch of Array.from(String(s || ""))) w += ch.charCodeAt(0) <= 127 ? px * 0.56 : px;
        return { width: w };
      },
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      drawImage: () => { if (shouldTaint) tainted = true; },
      fillText(t, x, y) {
        drawn.push({ text: String(t), x, y, font: this.font, size: fontPxOf(this.font), fillStyle: this.fillStyle, alpha: this.globalAlpha });
      },
    }, { get: (o, k) => (k in o ? o[k] : () => {}) });
    return {
      width: 0, height: 0, drawn,
      getContext: () => pCtx,
      toDataURL: () => {
        if (tainted) throw new Error("SecurityError: Tainted canvas");
        return "data:image/png;base64,OK";
      },
    };
  }

  // #53: Web download normal & fallbackNoImage both emit strictly "分享卡图已保存"
  const origDoc = global.document;
  for (const mode of ["with-image", "tainted-fallback", "null-fallback"]) {
    let idx = 0;
    global.document = {
      body: { appendChild() {}, removeChild() {} },
      createElement(tag) {
        if (tag === "a") return { style: {}, click() {} };
        const shouldTaint = mode === "tainted-fallback" && idx === 0;
        idx++;
        return makeMetricCanvas(shouldTaint);
      },
    };
    let toastMsg = "";
    try {
      const res = await shareCard.shareRoleCard({
        role: psyche,
        date: "2026-12-24",
        portraitLoader: () => Promise.resolve(mode === "null-fallback" ? null : { width: 512, height: 768 }),
        onToast: (m) => { toastMsg = m; },
      });
      assert.equal(res.ok, true, `#53 (${mode}): save succeeds`);
      assert.equal(toastMsg, "分享卡图已保存", `#53 (${mode}): unified toast is 分享卡图已保存`);
      assert.ok(!toastMsg.includes("典藏版") && !toastMsg.includes("纯文字"), `#53 (${mode}): no 典藏版/纯文字 copy`);
    } finally {
      if (origDoc === undefined) delete global.document;
      else global.document = origDoc;
    }
  }

  // #53: WeChat album save success also emits strictly "分享卡图已保存"
  const prevWx = env.getWx();
  let wxAlbumToast = "";
  env.setWx({
    ...prevWx,
    createOffscreenCanvas: () => makeMetricCanvas(false),
    canvasToTempFilePath: (opts) => opts.success({ tempFilePath: "/tmp/share-53.png" }),
    saveImageToPhotosAlbum: (opts) => opts.success(),
  });
  try {
    const wxRes = await shareCard.shareRoleCard({
      role: athena,
      date: "2026-12-24",
      portraitLoader: () => Promise.resolve(null),
      onToast: (m) => { wxAlbumToast = m; },
    });
    assert.equal(wxRes.ok, true);
    assert.equal(wxAlbumToast, "分享卡图已保存", "#53: WeChat album save toast unified as 分享卡图已保存");
  } finally {
    env.setWx(prevWx);
  }

  // #54: Psyche poster preserves verbatim motto, enlarges Chinese motto, weakens English typography, zero orphan
  const peContent = shareCard.shareContentOf(psyche, "2026-12-24");
  assert.equal(peContent.bodyText, "For the one who doesn't know. 心有所向，行有所往。", "#54: Psyche motto text verbatim unchanged");
  const peCanvas = makeMetricCanvas(false);
  shareCard.renderSharePoster(peCanvas, peContent, null);
  const peZhItem = peCanvas.drawn.find((d) => d.text === "心有所向，行有所往。");
  const peEnItem = peCanvas.drawn.find((d) => d.text === "For the one who doesn't know.");
  assert.ok(peZhItem, "#54: Psyche Chinese motto fits cleanly on one line (no orphan)");
  assert.ok(peEnItem, "#54: Psyche English line rendered verbatim intact");
  assert.ok(peZhItem.size >= 36, `#54: Psyche Chinese motto enlarged (got ${peZhItem.size}px)`);
  assert.ok(peEnItem.size <= 24 && peEnItem.size < peZhItem.size, `#54: Psyche English weakened smaller than Chinese (${peEnItem.size}px vs ${peZhItem.size}px)`);
  assert.ok(peZhItem.y < peEnItem.y, "#54: Chinese hero motto leads, weakened English subtitle follows");

  // #54: Athena poster uses large balanced today-task typography and never invents a motto
  const atContent = shareCard.shareContentOf(athena, "2026-12-24");
  assert.equal(atContent.hasMotto, false, "#54: non-Psyche role does not invent motto");
  assert.equal(atContent.bodyText, roleLines.taskOf("athena"));
  const atCanvas = makeMetricCanvas(false);
  shareCard.renderSharePoster(atCanvas, atContent, null);
  const atTaskItems = atCanvas.drawn.filter((d) => d.text.includes("最近拖着") || d.text.includes("今晚九点"));
  assert.equal(atTaskItems.length, 2, "#54: Athena task balances into 2 clean lines");
  assert.equal(atTaskItems[0].text, "把最近拖着没办的一件事写下来，", "#54: balanced break right at comma");
  assert.equal(atTaskItems[1].text, "今晚九点前先动手做完第一步。", "#54: balanced second line with zero orphan");
  assert.ok(atTaskItems[0].size >= 32, `#54: Athena today task enlarged (${atTaskItems[0].size}px)`);
  assert.ok(atTaskItems[1].y - atTaskItems[0].y >= 44, "#54: Athena task lines have generous line height (not cramped)");

  // #54: Balanced wrap prevents orphans on narrow mottos and unpunctuated lines
  const metricCtx = makeMetricCanvas(false).getContext("2d");
  const narrowMotto = shareCard.wrapPosterText(metricCtx, "心有所向，行有所往。", 220, '600 32px serif');
  assert.deepEqual(narrowMotto, ["心有所向，", "行有所往。"], "#54: narrow motto balances evenly at comma");
  const unpunct = shareCard.wrapPosterText(metricCtx, "一二三四五六七八九十一二三四五六七八九十", 520, '500 32px sans-serif');
  assert.equal(unpunct.length, 2, "#54: 20-char line wraps into 2 lines");
  assert.ok(Math.abs(unpunct[0].length - unpunct[1].length) <= 2 && unpunct[1].length >= 8, `#54: balanced lengths without orphan (${unpunct[0].length}/${unpunct[1].length})`);

  // #54: In-app #45 share preview sheet also applies balanced large typography for both Psyche and Athena
  const previewCtx = draw.getCtx();
  const origMeasure = previewCtx.measureText;
  const origFillText = previewCtx.fillText;
  const previewDrawn = [];
  previewCtx.measureText = function (s) {
    const px = fontPxOf(this.font);
    let w = 0;
    for (const ch of Array.from(String(s || ""))) w += ch.charCodeAt(0) <= 127 ? px * 0.56 : px;
    return { width: w };
  };
  previewCtx.fillText = function (t, x, y) {
    previewDrawn.push({ text: String(t), x, y, font: this.font, size: fontPxOf(this.font), alpha: this.globalAlpha });
    return origFillText.call(this, t, x, y);
  };
  try {
    store.openSharePreview(psyche, "2026-12-24");
    previewDrawn.length = 0;
    render.renderSharePreview(vp, store.state);
    const pvZh = previewDrawn.find((d) => d.text === "心有所向，行有所往。");
    const pvEn = previewDrawn.find((d) => d.text === "For the one who doesn't know.");
    assert.ok(pvZh && pvZh.size >= 18, `#54 preview: Psyche Chinese motto enlarged (${pvZh && pvZh.size}px)`);
    assert.ok(pvEn && pvEn.size <= 12 && pvEn.size < pvZh.size, `#54 preview: Psyche English weakened verbatim (${pvEn && pvEn.size}px)`);

    store.openSharePreview(athena, "2026-12-24");
    previewDrawn.length = 0;
    render.renderSharePreview(vp, store.state);
    const pvTask = previewDrawn.filter((d) => d.text.includes("最近拖着") || d.text.includes("今晚九点"));
    assert.ok(previewDrawn.some((d) => d.text === "今日任务"), "#54 preview: Athena shows 今日任务 label");
    assert.equal(pvTask.length, 2, "#54 preview: Athena task wraps into 2 balanced lines");
    assert.equal(pvTask[0].text, "把最近拖着没办的一件事写下来，");
    assert.equal(pvTask[1].text, "今晚九点前先动手做完第一步。");
    assert.ok(pvTask[0].size >= 15, `#54 preview: Athena task enlarged (${pvTask[0].size}px)`);
  } finally {
    previewCtx.measureText = origMeasure;
    previewCtx.fillText = origFillText;
    store.closeSharePreview();
  }
});

test("Feedback #55-#60: stable button labels + count badges, localized deep reveal stage, detail tier dedup, crisp gold-teal motif, golden dynamic collection panel, and human fusion celebration copy", () => {
  const { vp, ops, canvas, getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["theme", "backdrop", "starfield", "effects", "pag-reveal", "pack", "packview", "today-card", "render", "store", "app"]);
  const theme = require("../game/js/theme.js");
  const backdrop = require("../game/js/backdrop.js");
  const starfield = require("../game/js/starfield.js");
  const effects = require("../game/js/effects.js");
  const pagReveal = require("../game/js/pag-reveal.js");
  const packview = require("../game/js/packview.js");
  const todayCard = require("../game/js/today-card.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  app.setCanvas(canvas);

  const athena = roles.find((r) => r.id === "athena");
  const psyche = roles.find((r) => r.id === "psycheeros");
  const drawAt = { date: "2026-12-24", seed: "s55-at", role: athena, tasks: [], times: 1 };
  const offer9 = Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);

  // #55: Stable button labels + separate count badge across ring / reveal / today / picker / collection
  // 1) Ring: remaining=2 -> remaining=1 -> remaining=0 (ad) -> remaining=0 (no ad): finish-draw ALWAYS "看今日"; ring-continue ALWAYS "继续翻" + badge "剩N"
  for (const cfg of [
    { remaining: 2, adGrants: 0, expectMain: "继续翻", expectBadge: "剩2" },
    { remaining: 1, adGrants: 1, expectMain: "继续翻", expectBadge: "剩1" },
    { remaining: 0, adGrants: 1, expectMain: "看视频再翻", expectBadge: null },
    { remaining: 0, adGrants: 2, expectMain: null, expectBadge: null },
  ]) {
    ops.length = 0;
    animation.withTime(4000, () => packview.render(vp, {
      tab: "today", status: "ready", date: "2026-12-24",
      offer: offer9, draw: drawAt, drawsToday: [drawAt], inPackFlow: true,
      quota: { base: 1, adGrants: cfg.adGrants, adMax: 2, holiday: cfg.remaining > 1 ? 1 : 0, cap: 4, used: 1, remaining: cfg.remaining },
      anim: { kind: "ring", at: 3500, series: "joy" },
    }));
    const texts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
    assert.ok(texts.includes("看今日"), `#55 ring remaining=${cfg.remaining}: finish-draw label is strictly 看今日`);
    assert.ok(!texts.some((t) => t === "先去看今日" || t === "去看今日" || t === "完成，去看今日卡"), `#55 ring remaining=${cfg.remaining}: no state-mutating leave labels`);
    if (cfg.expectMain) assert.ok(texts.includes(cfg.expectMain), `#55 ring remaining=${cfg.remaining}: main label is ${cfg.expectMain}`);
    if (cfg.expectBadge) {
      assert.ok(texts.includes(cfg.expectBadge), `#55 ring remaining=${cfg.remaining}: renders count badge ${cfg.expectBadge}`);
      assert.ok(!texts.some((t) => t.startsWith("继续翻（")), `#55 ring remaining=${cfg.remaining}: count not embedded inside 继续翻`);
    }
  }

  // 2) Reveal: primary strictly "继续抽" + badge "剩2", secondary strictly "看今日"
  ops.length = 0;
  animation.withTime(4200, () => packview.render(vp, {
    tab: "today", status: "ready", date: "2026-12-24",
    draw: drawAt, drawsToday: [drawAt], inPackFlow: true,
    quota: { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 2 },
    anim: { kind: "reveal", at: 4000, series: "joy" },
  }));
  const rev55 = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(rev55.includes("继续抽") && rev55.includes("剩2") && rev55.includes("看今日"), "#55 reveal: 继续抽 + 剩2 badge + 看今日");
  assert.ok(!rev55.some((t) => t.includes("用剩余次数") || t === "先去看今日"), "#55 reveal: no legacy mutating labels");

  // 3) Today: dual (resume+ad), solo (resume), solo (ad): resume-draw ALWAYS "继续抽" + badge "剩N", watch-ad ALWAYS "看视频再翻"
  for (const cfg of [
    { remaining: 2, adGrants: 0, expectResume: true, expectAd: true },
    { remaining: 1, adGrants: 2, expectResume: true, expectAd: false },
    { remaining: 0, adGrants: 0, expectResume: false, expectAd: true },
  ]) {
    ops.length = 0;
    todayCard.render(vp, {
      tab: "today", status: "ready", date: "2026-12-24",
      draw: drawAt, drawsToday: [drawAt], activeDrawIndex: 0,
      quota: { base: 1, adGrants: cfg.adGrants, adMax: 2, holiday: cfg.remaining > 1 ? 1 : 0, cap: 4, used: 1, remaining: cfg.remaining },
      anim: { kind: "" }, scroll: 0,
    });
    const tTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
    if (cfg.expectResume) {
      assert.ok(tTexts.includes("继续抽") && tTexts.includes("剩" + cfg.remaining), `#55 today rem=${cfg.remaining}: 继续抽 + 剩${cfg.remaining} badge`);
      assert.ok(!tTexts.some((t) => t.includes("用剩余次数")), `#55 today rem=${cfg.remaining}: no inline-count label`);
    }
    if (cfg.expectAd) {
      assert.ok(tTexts.includes("看视频再翻") && !tTexts.includes("看视频再翻一张"), `#55 today ad: stable 看视频再翻 label`);
    }
  }

  // 4) Pack picker watch-ad stays strictly "看视频再翻" regardless of free quota
  ops.length = 0;
  packview.render(vp, {
    tab: "today", status: "ready", date: "2026-12-24",
    offer: offer9,
    quota: { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0 },
    anim: { kind: "pack", at: 1000 },
  });
  const pick55 = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(pick55.includes("看视频再翻") && !pick55.includes("看视频再翻一张"), "#55 picker: stable 看视频再翻 label");

  // #56: Reveal localized deep velvet-teal stage + spotlight beams + card-pop rim while keeping bright light theme & consistent celebration
  const ctx = draw.getCtx();
  const stageColors = [];
  const radialStops = [];
  const origFill = ctx.fill;
  const origStroke = ctx.stroke;
  const origRadialGrad = draw.radialGradient;
  ctx.fill = function () { stageColors.push(this.fillStyle); return origFill.call(this); };
  ctx.stroke = function () { stageColors.push(this.strokeStyle); return origStroke.call(this); };
  draw.radialGradient = function (x0, y0, r0, x1, y1, r1, stops) {
    if (Array.isArray(stops)) stops.forEach((st) => radialStops.push(st[1]));
    return origRadialGrad.call(this, x0, y0, r0, x1, y1, r1, stops);
  };
  const origPag = pagReveal.paint;
  try {
    for (const [idx, cfg] of [{ role: athena, pag: false }, { role: psyche, pag: true }].entries()) {
      stageColors.length = 0;
      radialStops.length = 0;
      pagReveal.paint = () => cfg.pag;
      animation.withTime(5200 + idx * 500, () => packview.render(vp, {
        tab: "today", status: "ready", date: "2026-12-24",
        draw: { date: "2026-12-24", seed: "s56-" + idx, role: cfg.role, tasks: [], times: 1 },
        inPackFlow: true,
        quota: { base: 1, adGrants: 1, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 1 },
        anim: { kind: "reveal", at: 5000 + idx * 500, series: "joy" },
      }));
      assert.equal(theme.phase, "light", "#56: overall theme stays bright light");
      assert.ok(radialStops.some((s) => String(s).includes("255,244,210") || String(s).includes("236,192,92")), `SE128 reveal #${idx + 1}: converged warm-gold radial celebration rendered`);
      assert.ok(stageColors.includes("#06141b"), `#56 reveal #${idx + 1}: card-pop elevation shadow rendered without shadowBlur`);
      assert.ok(stageColors.includes("#d89c2e"), `SE128 reveal #${idx + 1}: single gold celebration ring consistent across Canvas/PAG`);
    }
  } finally {
    ctx.fill = origFill;
    ctx.stroke = origStroke;
    draw.radialGradient = origRadialGrad;
    pagReveal.paint = origPag;
  }

  // #57: Detail sheet tier name deduplication across normal detail sheet, fusionFocus, and fullscreen viewer
  const inv57 = { version: 1, roles: { athena: { plain: 2, holo: 1, effect: 0, seenTimes: 4, displayTier: 2 } } };
  ops.length = 0;
  render.renderSheet(vp, {
    selected: { ...athena, owned: true, times: 4 },
    fusion: inv57,
    sheetFocus: "",
    sheetScroll: 120,
  });
  const norm57 = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(norm57.includes("普卡 ×2") && norm57.includes("彩光 ×1") && norm57.includes("特效 0/1"), "#57: normal detail tier selector carries counts once");
  const invLine57 = norm57.find((t) => t.startsWith("材料库存"));
  assert.ok(invLine57 && !invLine57.includes("普卡") && !invLine57.includes("彩光") && !invLine57.includes("特效"), "#57: 材料库存 summary does not duplicate 普卡/彩光/特效 tier names");
  assert.equal(norm57.filter((t) => t === "普卡" || t.startsWith("普卡 ")).length, 1, "#57: 普卡 tier label appears strictly once");
  assert.equal(norm57.filter((t) => t === "彩光" || t.startsWith("彩光 ")).length, 1, "#57: 彩光 tier label appears strictly once");
  assert.equal(norm57.filter((t) => t === "特效" || t.startsWith("特效 ")).length, 1, "#57: 特效 tier label appears strictly once");

  // #58: Crisp gold-teal motif strengthened without muddying bright backdrop
  assert.equal(theme.phase, "light", "#58: theme stays bright light");
  assert.ok(theme.goldMotifLine && theme.goldMotifAccent && theme.tealMotifLine, "#58: crisp gold-teal motif tokens defined");
  assert.ok(backdrop.ALPHA >= 0.35 && backdrop.ALPHA <= 0.45, "#58: backdrop ALPHA stays crisp inside [0.35, 0.45]");
  const motifStrokes = [];
  const origStroke2 = ctx.stroke;
  ctx.stroke = function () { motifStrokes.push(this.strokeStyle); return origStroke2.call(this); };
  try {
    starfield.forcePhase();
    starfield.compose(vp, { image: null, alpha: 0, key: "light" });
  } finally {
    ctx.stroke = origStroke2;
  }
  assert.equal(motifStrokes.length, 0, "SE128: starfield omits repetitive gold-teal corner motif arcs/brackets");

  // #59: Collection goal panel golden completion state uses dynamic non-hardcoded count (2 vs 18)
  for (const totalN of [2, 18]) {
    const mockCards = Array.from({ length: totalN }, (_, i) => ({
      ...(roles[i % roles.length]),
      id: i < roles.length ? roles[i].id : ("role_" + i),
      owned: true, days: 1, times: 1, tier: 1, level: 1,
    }));
    const layout = require("../game/js/layout.js");
    const colState59 = {
      tab: "collection", status: "ready", date: "2026-12-24",
      draw: drawAt, drawsToday: [drawAt], lastRoleId: "athena",
      collection: { cards: mockCards, loading: false, error: "" },
      fusion: { version: 1, roles: { athena: { plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1 } } },
      quota: { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0 },
      selected: null, fusionCelebration: null, scroll: 0, anim: { kind: "" },
    };
    const firstPass59 = render.renderCollection(vp, colState59);
    colState59.scroll = Math.max(0, firstPass59.contentH - layout.contentH(vp));
    ops.length = 0;
    render.renderCollection(vp, colState59);
    const col59 = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
    assert.ok(col59.includes("已收集 " + totalN + "/" + totalN), `#59 (${totalN}): top progress shows dynamic ${totalN}/${totalN}`);
    assert.equal(col59.filter((t) => t.includes(totalN + "/" + totalN)).length, 1, `#59/#65/#90 (${totalN}): x/N not duplicated`);
    assert.ok(!col59.includes("已集齐"), `#90 (${totalN}): removes redundant 已集齐 badge so collection count/completion is not duplicated`);
    assert.ok(!col59.some((t) => t.includes("已集齐 " + totalN)), `#65/#90 (${totalN}): never repeats count alongside 已收集 ${totalN}/${totalN}`);
    assert.ok(col59.some((t) => t.includes("本批角色全部集齐")), `#59/SE128 (${totalN}): completion headline shown cleanly without extra star clutter`);
    assert.ok(!col59.some((t) => t.includes("当前收录")), `#59 (${totalN}): no legacy 当前收录 text`);
  }

  // #60: Fusion celebration screen speaks warm natural human Chinese (holo & effect)
  for (const target of ["holo", "effect"]) {
    ops.length = 0;
    render.renderFusionCelebration(vp, {
      fusionCelebration: { roleId: "psycheeros", target, tier: target === "effect" ? 3 : 2, at: 7000 },
      collection: { cards: [{ ...psyche, owned: true, times: 4 }] },
    });
    const cel60 = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
    const joined = cel60.join(" | ");
    assert.ok(!/觉醒成功|合成达成|已自动切换为|关闭后返回图鉴详情|确认收下/.test(joined), `#60 (${target}): removes stiff/system jargon`);
    assert.ok(cel60.includes(target === "effect" ? "特效卡合好啦！" : "彩光卡合好啦！"), `#60 (${target}): warm human celebration title`);
    assert.ok(cel60.includes("收下新卡"), `#60 (${target}): warm human confirm CTA`);
  }

  assert.equal(getShadowBlurWrites(), 0, "#55-#60: zero shadowBlur writes across all new UI/effects");
});

test("Feedback #61/#69 (P0): Asia/Shanghai natural day 00:00 reset across store/preview/server + 12-25 simulated timestamps & auto-refresh", async () => {
  const preview = await import("../web/preview-api.js");
  const serverDay = await import("../server/src/lib/day.ts");
  const serverConfig = await import("../server/src/config.ts");
  const { vp, canvas } = makeCanvasSetup();
  freshModules(["config", "api", "fusion", "store", "packview", "today-card", "render", "app"]);
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");

  // 1. Exact Asia/Shanghai 00:00 natural-day boundary consistent across store.js, web/preview-api.js, and server/src/lib/day.ts
  assert.equal(serverConfig.config.dayRolloverHour, 0, "#69: server config default dayRolloverHour is 0 (natural day)");
  const t24_2359 = Date.parse("2026-12-24T23:59:00+08:00");
  const t25_0001 = Date.parse("2026-12-25T00:01:00+08:00");
  const t25_0243 = Date.parse("2026-12-25T02:43:00+08:00");
  assert.equal(preview.defaultToday(t24_2359), "2026-12-24", "#69: 2026-12-24T23:59+08 stays 2026-12-24");
  assert.equal(preview.defaultToday(t25_0001), "2026-12-25", "#69: 2026-12-25T00:01+08 rolls to 2026-12-25");
  assert.equal(preview.defaultToday(t25_0243), "2026-12-25", "#69: 2026-12-25T02:43+08 is 2026-12-25");
  assert.equal(store.logicalDate(t24_2359), "2026-12-24", "#69: store.logicalDate matches 23:59+08");
  assert.equal(store.logicalDate(t25_0001), "2026-12-25", "#69: store.logicalDate matches 00:01+08");
  assert.equal(store.logicalDate(t25_0243), "2026-12-25", "#69: store.logicalDate matches 02:43+08");
  assert.equal(serverDay.logicalDate(new Date(t24_2359)), "2026-12-24", "#69: server logicalDate matches 23:59+08");
  assert.equal(serverDay.logicalDate(new Date(t25_0001)), "2026-12-25", "#69: server logicalDate matches 00:01+08");
  assert.equal(serverDay.logicalDate(new Date(t25_0243)), "2026-12-25", "#69: server logicalDate matches 02:43+08");
  assert.equal(preview.isHoliday("2026-12-24"), false);
  assert.equal(preview.isHoliday("2026-12-25"), true, "#69: 2026-12-25 Christmas is holiday");
  assert.deepEqual(preview.computeQuota(preview.defaultToday(t25_0001), 0, 0), {
    base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 0, remaining: 2,
  }, "#69: 2026-12-25T00:01+08 grants holiday=1, remaining=2");
  assert.deepEqual(preview.computeQuota(preview.defaultToday(t25_0243), 0, 0), {
    base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 0, remaining: 2,
  }, "#69: 2026-12-25T02:43+08 grants holiday=1, remaining=2");

  // 2. Wire mock wx runtime backed by real preview API with movable clock starting at 2026-12-24T23:59+08
  let currentNowMs = t24_2359;
  const memStore = new Map();
  const mockStorage = {
    getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
    setItem: (k, v) => memStore.set(k, String(v)),
    removeItem: (k) => memStore.delete(k),
  };
  const previewApi = preview.createPreviewAPI(roles, {
    storage: mockStorage,
    getToday: () => preview.defaultToday(currentNowMs),
  });
  let onShowCb = null;
  let onHideCb = null;
  const win = () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778 } });
  const wxMem = new Map();
  env.setWx({
    getWindowInfo: win,
    getSystemInfoSync: win,
    getStorageSync: (k) => wxMem.get(k) || "",
    setStorageSync: (k, v) => wxMem.set(k, String(v)),
    removeStorageSync: (k) => wxMem.delete(k),
    login: ({ success }) => queueMicrotask(() => success({ code: "test-code" })),
    request: (opts) => queueMicrotask(() => opts.success(previewApi.request(opts.method || "GET", opts.url, opts.data))),
    createCanvas: () => canvas,
    onShow: (cb) => { onShowCb = cb; },
    onHide: (cb) => { onHideCb = cb; },
  });

  // Boot at 2026-12-24 23:59+08 and exhaust all 3 draws (1 base + 2 ad)
  app.start();
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(store.state.date, "2026-12-24", "#69: 23:59+08 initial load lands on 2026-12-24");
  assert.equal(store.state.quota.remaining, 1);
  previewApi.request("POST", "/api/draw", { roleId: "athena" });
  previewApi.request("POST", "/api/draw/ad-grant", {});
  previewApi.request("POST", "/api/draw", { roleId: "psycheeros" });
  previewApi.request("POST", "/api/draw/ad-grant", {});
  previewApi.request("POST", "/api/draw", { roleId: "athena" });
  await store.loadToday({ nowMs: currentNowMs });
  assert.equal(store.state.date, "2026-12-24");
  assert.equal(store.state.quota.remaining, 0, "#69: 2026-12-24 quota exhausted at 23:59+08");
  assert.equal(store.state.drawsToday.length, 3);

  // Same-day onShow must NOT wipe active state or reload unnecessarily
  store.openSharePreview(roles[0], "2026-12-24");
  const sameDayChanged = await store.refreshIfDayRolled({ forceFetch: true, nowMs: currentNowMs });
  assert.equal(sameDayChanged, false, "#61/#69: same-day sync keeps state intact");
  assert.ok(store.state.sharePreview, "#61/#69: same-day sync does not close active sheet");

  // 3. Roll clock past midnight to 2026-12-25T00:01+08 -> preview API & open page both reset to 2026-12-25 with Christmas +1
  currentNowMs = t25_0001;
  const apiRes0001 = previewApi.request("GET", "/api/draw/today");
  assert.equal(apiRes0001.data.data.date, "2026-12-25", "#69 preview API: 00:01+08 rolls to 2026-12-25");
  assert.equal(apiRes0001.data.data.quota.remaining, 2, "#69 preview API: 00:01+08 resets quota remaining=2");
  assert.equal(apiRes0001.data.data.quota.holiday, 1, "#69 preview API: 00:01+08 grants holiday=1");
  assert.equal(apiRes0001.data.data.drawsToday.length, 0, "#69 preview API: 00:01+08 clears yesterday draws");

  // Also test exact repro timestamp 2026-12-25T02:43+08 on open page rollover
  currentNowMs = t25_0243;
  const rolledOpen = await store.refreshIfDayRolled({ nowMs: currentNowMs });
  assert.equal(rolledOpen, true, "#69: open page detects 00:00 rollover at 02:43+08 and reloads");
  assert.equal(store.state.date, "2026-12-25", "#69: date rolled to 2026-12-25 at 02:43+08");
  assert.equal(store.state.drawsToday.length, 0, "#69: yesterday draws cleared from today list");
  assert.equal(store.state.draw, null, "#69: active draw reset for new day");
  assert.equal(store.state.quota.holiday, 1, "#69: Christmas holiday +1 active at 02:43+08");
  assert.equal(store.state.quota.remaining, 2, "#69: Christmas starts with 2 free draws (1 base + 1 holiday)");
  assert.equal(store.state.offer.length, 9, "#69: fresh 9-card offer ready");
  assert.equal(store.state.inPackFlow, true, "#69: enters fresh pack flow on new day");
  assert.equal(store.state.sharePreview, null, "#69: stale overlay from yesterday closed");

  // 4. Exhaust 2026-12-25, then background & foreground (onShow) on 2026-12-26T00:05+08 -> onShow auto-refreshes to 2026-12-26
  previewApi.request("POST", "/api/draw", { roleId: "athena" });
  previewApi.request("POST", "/api/draw", { roleId: "psycheeros" });
  await store.loadToday({ nowMs: currentNowMs });
  assert.equal(store.state.date, "2026-12-25");
  assert.equal(store.state.quota.remaining, 0);
  if (onHideCb) onHideCb();
  currentNowMs = Date.parse("2026-12-26T00:05:00+08:00");
  assert.equal(typeof onShowCb, "function", "#61: app registers wx.onShow listener");
  onShowCb();
  await new Promise((r) => setTimeout(r, 35));
  assert.equal(store.state.date, "2026-12-26", "#69: onShow auto-refreshes to 2026-12-26 at 00:05+08");
  assert.equal(store.state.quota.holiday, 0, "#69: 2026-12-26 is non-holiday");
  assert.equal(store.state.quota.remaining, 1, "#69: 2026-12-26 resets to base 1 draw");
  if (onHideCb) onHideCb();

  // Verify web/wx-bridge.js hooks focus & pageshow in addition to visibilitychange
  const wxBridgeSrc = fs.readFileSync(path.join(ROOT, "web/wx-bridge.js"), "utf8");
  assert.match(wxBridgeSrc, /addEventListener\(['"]focus['"]/, "#61: wx-bridge listens to window focus");
  assert.match(wxBridgeSrc, /addEventListener\(['"]pageshow['"]/, "#61: wx-bridge listens to pageshow");
});

test("Feedback #62-#68: deep teal reveal/celebration stage, zero white flash on final flip, start-today button never flips card, collection badge dedup, crisp motif across screens, dark readable gold panel & share card footer", () => {
  const { vp, ops, canvas, getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["theme", "starfield", "effects", "pag-reveal", "pack", "packview", "today-card", "share-card", "render", "store", "app"]);
  const theme = require("../game/js/theme.js");
  const starfield = require("../game/js/starfield.js");
  const effects = require("../game/js/effects.js");
  const pack = require("../game/js/pack.js");
  const packview = require("../game/js/packview.js");
  const todayCard = require("../game/js/today-card.js");
  const shareCard = require("../game/js/share-card.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  app.setCanvas(canvas);

  const athena = roles.find((r) => r.id === "athena");
  const psyche = roles.find((r) => r.id === "psycheeros");
  const drawAt = { date: "2026-12-25", seed: "s62-at", role: athena, tasks: [], times: 1 };

  // #62: Reveal & Fusion Celebration truly render deep velvet-teal stage (NOT pale cream), while overall theme stays bright light
  assert.equal(theme.phase, "light", "#62: overall theme stays bright light");
  assert.equal(theme.bg, "#ffffff", "#62: bright theme bg untouched");
  const gradCalls = [];
  const origFillGrad = draw.fillGradientRect;
  draw.fillGradientRect = function (x, y, w, h, colors, angle, radius) {
    gradCalls.push({ x, y, w, h, colors: Array.isArray(colors) ? colors.slice() : [], alpha: draw.getCtx().globalAlpha });
    return origFillGrad.call(this, x, y, w, h, colors, angle, radius);
  };
  const strokeColors = [];
  const origStroke = draw.getCtx().stroke;
  draw.getCtx().stroke = function () {
    strokeColors.push(this.strokeStyle);
    return origStroke.call(this);
  };
  try {
    gradCalls.length = 0;
    strokeColors.length = 0;
    animation.withTime(10000, () => packview.render(vp, {
      tab: "today", status: "ready", date: "2026-12-25",
      draw: drawAt, drawsToday: [drawAt], inPackFlow: false,
      quota: { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0 },
      anim: { kind: "reveal", at: 9500, series: "joy", moreLeft: false },
    }));
    const stageGrad = gradCalls.find((g) => g.colors.includes(theme.stageDeepMid));
    assert.ok(stageGrad, "#62: reveal renders focused deep velvet-teal climax stage gradient");
    assert.ok(!gradCalls.some((g) => g.colors.includes("#fffdf8") || g.colors.includes("#fdf5ee")), "#62: reveal keeps focused stage");
    assert.ok(!strokeColors.includes(theme.stageMotifGold) && !strokeColors.includes(theme.stageMotifTeal), "SE128: reveal omits busy corner motif clutter");

    // Fusion celebration keeps focused climax stage without corner motif clutter
    gradCalls.length = 0;
    strokeColors.length = 0;
    animation.withTime(10200, () => render.renderFusionCelebration(vp, {
      fusionCelebration: { roleId: "psycheeros", target: "effect", tier: 3, at: 10000 },
      collection: { cards: [{ ...psyche, owned: true, times: 4 }] },
    }));
    assert.ok(gradCalls.some((g) => g.colors.includes(theme.stageDeepTop)), "#62: fusion celebration renders deep teal climax stage");
    assert.ok(!gradCalls.some((g) => g.colors.includes("#fffef6")), "#62: fusion celebration keeps focused climax stage");

    // #63: Last 180ms of final reveal fades the stage background WITH the card while Today card is already painted underneath -> zero near-white flash frame
    Object.assign(store.state, {
      tab: "today", status: "ready", date: "2026-12-25",
      draw: drawAt, drawsToday: [drawAt], activeDrawIndex: 0, inPackFlow: false,
      quota: { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0 },
      anim: { kind: "reveal", at: 20000, series: "joy", moreLeft: false },
      selected: null, fusionCelebration: null, sharePreview: null, confirmModal: null,
    });
    // Mid-reveal frame (t = 20500)
    animation.withTime(20500, () => app.render(20500));
    // Leaving frame inside final 180ms: reveal stage cross-fades smoothly to clean light Today page WITHOUT painting flip hint
    gradCalls.length = 0;
    ops.length = 0;
    animation.withTime(20000 + pack.REVEAL_MS - 60, () => app.render(20000 + pack.REVEAL_MS - 60));
    const deepStages = gradCalls.filter((g) => g.colors.includes(theme.stageDeepMid));
    const leavingStage = deepStages.find((g) => g.alpha > 0 && g.alpha < 0.95);
    assert.ok(leavingStage, `#63: leaving reveal cross-fades stage backdrop (alphas=${deepStages.map((g) => g.alpha).join(",")})`);
    assert.ok(!ops.some((op) => op[0] === "text" && String(op[1]).includes("点一下翻面")), "#75: flip hint NEVER coexists with 开始今天 during reveal cross-fade");

    // First frame right after reveal auto-finishes (t = 20000 + REVEAL_MS + 10): Today card enters at full opacity=1 (no fade-from-0 white flash)
    const todayTextAlphas = [];
    const origFillText = draw.getCtx().fillText;
    draw.getCtx().fillText = function (t, x, y) {
      if (String(t).includes("点一下翻面")) todayTextAlphas.push(this.globalAlpha);
      return origFillText.call(this, t, x, y);
    };
    try {
      animation.withTime(20000 + pack.REVEAL_MS + 10, () => app.render(20000 + pack.REVEAL_MS + 10));
    } finally {
      draw.getCtx().fillText = origFillText;
    }
    assert.equal(store.stage(), "", "#63: reveal finishes into today page");
    assert.ok(todayTextAlphas.length > 0 && todayTextAlphas[0] >= 0.99, `#63: first frame on today renders at full opacity (got ${todayTextAlphas[0]})`);
  } finally {
    draw.fillGradientRect = origFillGrad;
    draw.getCtx().stroke = origStroke;
  }

  // #64: Tapping "点一下，开始今天" starts today and NEVER flips card to back (both direct tap AND mid-tap auto-reveal race!)
  todayCard.reset();
  Object.assign(store.state, {
    tab: "today", status: "ready", date: "2026-12-25",
    draw: drawAt, drawsToday: [drawAt], activeDrawIndex: 0, inPackFlow: false,
    quota: { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0 },
    anim: { kind: "reveal", at: 30000, series: "joy", moreLeft: false },
  });
  const revRes64 = animation.withTime(30600, () => packview.render(vp, store.state));
  const startTodayZone = revRes64.zones.find((z) => z.id === "reveal-continue");
  assert.ok(startTodayZone, "#64: final reveal exposes dedicated reveal-continue button zone for 点一下，开始今天");
  animation.withTime(30600, () => app.render(30600));
  const sx = startTodayZone.rect.x + startTodayZone.rect.w / 2;
  const sy = startTodayZone.rect.y + startTodayZone.rect.h / 2;
  animation.withTime(30620, () => {
    app.onTouchStart({ touches: [{ identifier: 1, clientX: sx, clientY: sy }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 1, clientX: sx, clientY: sy }] });
  });
  animation.withTime(30640, () => app.render(30640));
  assert.equal(store.stage(), "", "#64: tapping 点一下，开始今天 enters today page");
  assert.equal(todayCard.snapshot().back, false, "#64: tapping 点一下，开始今天 does NOT flip card to back");

  // #64 Race condition: touchstart during reveal right before REVEAL_MS -> reveal auto-finishes -> touchend lands on card rect -> MUST NOT flip!
  todayCard.reset();
  store.state.anim = { kind: "reveal", at: 40000, series: "joy", moreLeft: false };
  animation.withTime(40000 + pack.REVEAL_MS - 30, () => app.render(40000 + pack.REVEAL_MS - 30));
  const cardCenter = todayCard.rect(vp);
  const cx = cardCenter.x + cardCenter.w / 2;
  const cy = cardCenter.y + cardCenter.h / 2;
  animation.withTime(40000 + pack.REVEAL_MS - 20, () => {
    app.onTouchStart({ touches: [{ identifier: 2, clientX: cx, clientY: cy }] });
  });
  animation.withTime(40000 + pack.REVEAL_MS + 10, () => app.render(40000 + pack.REVEAL_MS + 10));
  assert.equal(store.stage(), "", "#64 race: reveal auto-finished mid-tap");
  animation.withTime(40000 + pack.REVEAL_MS + 20, () => {
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 2, clientX: cx, clientY: cy }] });
  });
  animation.withTime(40000 + pack.REVEAL_MS + 500, () => app.render(40000 + pack.REVEAL_MS + 500));
  assert.equal(todayCard.snapshot().back, false, "#64 race: mid-tap reveal finish NEVER leaks click into today-card flip");

  // #64 Post-guard: intentional tap 600ms after auto-finish DOES still flip today card normally
  animation.withTime(40000 + pack.REVEAL_MS + 600, () => {
    app.onTouchStart({ touches: [{ identifier: 3, clientX: cx, clientY: cy }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 3, clientX: cx, clientY: cy }] });
  });
  animation.withTime(40000 + pack.REVEAL_MS + 1100, () => app.render(40000 + pack.REVEAL_MS + 1100));
  assert.equal(todayCard.snapshot().back, true, "#64: intentional card tap after reveal settles still flips normally");

  // #65 & #67: Golden collection completion panel deduplicates count AND darkens/enlarges small text
  const allTwo = roles.map((r) => ({ ...r, owned: true, days: 1, times: 2, tier: 1, level: 1 }));
  const colTextDraws = [];
  const origFillText67 = draw.getCtx().fillText;
  draw.getCtx().fillText = function (t, x, y) {
    const m = String(this.font || "").match(/(\d+(?:\.\d+)?)px/);
    colTextDraws.push({ text: String(t), size: m ? parseFloat(m[1]) : 14, color: this.fillStyle });
    return origFillText67.call(this, t, x, y);
  };
  try {
    render.renderCollection(vp, {
      tab: "collection", status: "ready", date: "2026-12-25",
      draw: drawAt, drawsToday: [drawAt], lastRoleId: "athena",
      collection: { cards: allTwo, loading: false, error: "" },
      fusion: { version: 1, roles: { athena: { plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1 } } },
      quota: { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 2, remaining: 0 },
      selected: null, scroll: 0, anim: { kind: "" },
    });
  } finally {
    draw.getCtx().fillText = origFillText67;
  }
  const colTitleDraw = colTextDraws.find((d) => d.text === "集齐目标");
  const colDoneHeadline = colTextDraws.find((d) => d.text.includes("本批角色全部集齐"));
  const colTomorrowDraw = colTextDraws.find((d) => d.text.includes("明天再来遇见新的自己"));
  assert.equal(colTextDraws.filter((d) => d.text.includes("2/2")).length, 1, "#65/#90: 2/2 count appears strictly once");
  assert.ok(!colTextDraws.some((d) => d.text === "已集齐" || /已集齐\s*\d/.test(d.text)), "#65/#90: no duplicate 已集齐 badge");
  assert.ok(colTitleDraw && colTitleDraw.size >= 13 && colTitleDraw.color === theme.text, `SE128: clean collection goal title (${colTitleDraw && colTitleDraw.size}px ${colTitleDraw && colTitleDraw.color})`);
  assert.ok(colDoneHeadline && colDoneHeadline.size >= 15 && colDoneHeadline.color === theme.ritualGoldInk, `SE128: completion headline readable (${colDoneHeadline && colDoneHeadline.size}px)`);
  assert.ok(colTomorrowDraw && colTomorrowDraw.size >= 12.5 && colTomorrowDraw.color === "#3f2602", `#67/#96: tomorrow text readable (${colTomorrowDraw && colTomorrowDraw.size}px ${colTomorrowDraw && colTomorrowDraw.color})`);

  // #68: Share card poster & in-app preview bottom texts (date, task/motto, brand colophon) enlarged & darkened
  function makePosterProbe() {
    const drawn = [];
    const ctx = new Proxy({
      fillStyle: "#000", strokeStyle: "#000", font: "400 16px sans-serif",
      textAlign: "left", textBaseline: "alphabetic", globalAlpha: 1,
      measureText(s) {
        const m = String(this.font || "").match(/(\d+(?:\.\d+)?)px/);
        const px = m ? parseFloat(m[1]) : 16;
        let w = 0;
        for (const ch of Array.from(String(s || ""))) w += ch.charCodeAt(0) <= 127 ? px * 0.56 : px;
        return { width: w };
      },
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      fillText(t, x, y) {
        const m = String(this.font || "").match(/(\d+(?:\.\d+)?)px/);
        drawn.push({ text: String(t), x, y, size: m ? parseFloat(m[1]) : 16, color: this.fillStyle });
      },
    }, { get: (o, k) => (k in o ? o[k] : () => {}) });
    return { width: 0, height: 0, drawn, getContext: () => ctx };
  }
  const atPoster = makePosterProbe();
  shareCard.renderSharePoster(atPoster, shareCard.shareContentOf(athena, "2026-12-25"), null);
  const posterDate = atPoster.drawn.find((d) => d.text === "2026 · 12 · 25");
  const posterTask = atPoster.drawn.find((d) => d.text.includes("最近拖着"));
  const posterFooter = atPoster.drawn.find((d) => d.text.includes(shareCard.BRAND_FOOTER));
  assert.ok(posterDate && posterDate.size >= 24 && posterDate.color === "#4a2d02", `#68 poster date enlarged & darkened (${posterDate && posterDate.size}px ${posterDate && posterDate.color})`);
  assert.ok(posterTask && posterTask.size >= 34 && posterTask.color === "#10191c", `#68 poster task enlarged & darkened (${posterTask && posterTask.size}px ${posterTask && posterTask.color})`);
  assert.ok(posterFooter && posterFooter.size >= 28 && (posterFooter.color === "#0b2429" || posterFooter.color === "#102328" || posterFooter.color === "#1f3035") && !posterFooter.text.includes("2026 · 12 · 25"), `#68/#72/#99/#103 poster bottom brand headline enlarged & darkened without duplicating date (${posterFooter && posterFooter.size}px ${posterFooter && posterFooter.color})`);

  const pePoster = makePosterProbe();
  shareCard.renderSharePoster(pePoster, shareCard.shareContentOf(psyche, "2026-12-25"), null);
  const peEn = pePoster.drawn.find((d) => d.text === "For the one who doesn't know.");
  const peZh = pePoster.drawn.find((d) => d.text === "心有所向，行有所往。");
  assert.ok(peEn && peZh && peEn.size < peZh.size * 0.6, `#68/#103 poster Psyche English weakened below Chinese (${peEn && peEn.size}px vs ${peZh && peZh.size}px)`);

  // In-app share preview sheet also shows enlarged dark date, task, and bottom colophon
  const previewDraws = [];
  const origFillText68 = draw.getCtx().fillText;
  draw.getCtx().fillText = function (t, x, y) {
    const m = String(this.font || "").match(/(\d+(?:\.\d+)?)px/);
    previewDraws.push({ text: String(t), size: m ? parseFloat(m[1]) : 14, color: this.fillStyle });
    return origFillText68.call(this, t, x, y);
  };
  try {
    store.openSharePreview(athena, "2026-12-25");
    render.renderSharePreview(vp, store.state);
  } finally {
    draw.getCtx().fillText = origFillText68;
    store.closeSharePreview();
  }
  const pvDate = previewDraws.find((d) => d.text === "2026 · 12 · 25");
  const pvFooter = previewDraws.find((d) => d.text.includes("每日角色 · 希腊神话"));
  assert.ok(pvDate && pvDate.size >= 13 && (pvDate.color === theme.text || pvDate.color === theme.ritualGoldInk), `#68/SE128 preview date enlarged & high-contrast`);
  assert.ok(pvFooter && pvFooter.size >= 14 && (pvFooter.color === "#0b2429" || pvFooter.color === "#102328" || pvFooter.color === "#1f3035"), `#68/#94/#99/#103 preview footer enlarged & darkened`);

  assert.equal(getShadowBlurWrites(), 0, "#62-#68: zero shadowBlur writes");
});

test("Feedback #70-#75: Christmas +1 badge across screens, strict reveal button rect & no-flip tap, share card date dedup & task restore, dark today stage & crisp border, consistent detail/share motif, and zero start/flip copy conflict", () => {
  const { vp, ops, canvas, getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["theme", "layout", "starfield", "effects", "pag-reveal", "pack", "packview", "today-card", "share-card", "render", "store", "app"]);
  const theme = require("../game/js/theme.js");
  const layout = require("../game/js/layout.js");
  const pack = require("../game/js/pack.js");
  const packview = require("../game/js/packview.js");
  const todayCard = require("../game/js/today-card.js");
  const shareCard = require("../game/js/share-card.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  const roleLines = require("../game/js/role-lines.js");
  app.setCanvas(canvas);

  const athena = roles.find((r) => r.id === "athena");
  const psyche = roles.find((r) => r.id === "psycheeros");
  const offer9 = Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);
  const drawAt25 = { date: "2026-12-25", seed: "s70-at", role: athena, tasks: [], times: 1 };
  const drawAt24 = { date: "2026-12-24", seed: "s70-at24", role: athena, tasks: [], times: 1 };

  // === #70: Christmas +1 / Holiday +1 badge shown on pack, ring, and today on 12-25, absent on non-holiday 12-24 ===
  assert.equal(layout.holidayBonusLabel("2026-12-25", { holiday: 1 }), "圣诞 +1");
  assert.equal(layout.holidayBonusLabel("2027-05-01", { holiday: 1 }), "节日 +1");
  assert.equal(layout.holidayBonusLabel("2026-12-24", { holiday: 0 }), "");

  const xmasQuota = { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 0, remaining: 2 };
  const xmasUsedQuota = { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 1, remaining: 1 };
  const normalQuota = { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 0, remaining: 1 };

  // Pack select on 12-25 vs 12-24
  ops.length = 0;
  animation.withTime(1000, () => packview.render(vp, {
    tab: "today", status: "ready", date: "2026-12-25", offer: offer9, inPackFlow: true,
    quota: xmasQuota, anim: { kind: "pack", at: 900, series: "joy" },
  }));
  const packXmasTexts = ops.filter((o) => o[0] === "text").map((o) => String(o[1]));
  assert.ok(packXmasTexts.some((t) => t.includes("圣诞 +1")), "#70: pack select displays 圣诞 +1 on 2026-12-25");

  ops.length = 0;
  animation.withTime(1000, () => packview.render(vp, {
    tab: "today", status: "ready", date: "2026-12-24", offer: offer9, inPackFlow: true,
    quota: normalQuota, anim: { kind: "pack", at: 900, series: "joy" },
  }));
  const packNormTexts = ops.filter((o) => o[0] === "text").map((o) => String(o[1]));
  assert.ok(!packNormTexts.some((t) => t.includes("圣诞 +1") || t.includes("节日 +1")), "#70: pack select hides holiday badge on non-holiday 12-24");

  // Ring screen on 12-25 vs 12-24
  ops.length = 0;
  animation.withTime(2000, () => packview.render(vp, {
    tab: "today", status: "ready", date: "2026-12-25", offer: offer9, inPackFlow: true,
    quota: xmasQuota, anim: { kind: "ring", at: 1800, series: "joy" },
  }));
  const ringXmasTexts = ops.filter((o) => o[0] === "text").map((o) => String(o[1]));
  assert.ok(ringXmasTexts.some((t) => t.includes("圣诞 +1")), "#70: ring screen displays 圣诞 +1 on 2026-12-25");

  ops.length = 0;
  animation.withTime(2000, () => packview.render(vp, {
    tab: "today", status: "ready", date: "2026-12-24", offer: offer9, inPackFlow: true,
    quota: normalQuota, anim: { kind: "ring", at: 1800, series: "joy" },
  }));
  const ringNormTexts = ops.filter((o) => o[0] === "text").map((o) => String(o[1]));
  assert.ok(!ringNormTexts.some((t) => t.includes("圣诞 +1") || t.includes("节日 +1")), "#70: ring screen hides holiday badge on non-holiday 12-24");

  // Today screen on 12-25 vs 12-24
  ops.length = 0;
  animation.withTime(3000, () => todayCard.render(vp, {
    tab: "today", status: "ready", date: "2026-12-25", draw: drawAt25, drawsToday: [drawAt25], activeDrawIndex: 0,
    quota: xmasUsedQuota, anim: { kind: "" }, scroll: 0,
  }));
  const todayXmasTexts = ops.filter((o) => o[0] === "text").map((o) => String(o[1]));
  assert.ok(todayXmasTexts.some((t) => t.includes("圣诞 +1")), "#70: today quota area displays 圣诞 +1 on 2026-12-25");

  ops.length = 0;
  animation.withTime(3100, () => todayCard.render(vp, {
    tab: "today", status: "ready", date: "2026-12-24", draw: drawAt24, drawsToday: [drawAt24], activeDrawIndex: 0,
    quota: { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0 }, anim: { kind: "" }, scroll: 0,
  }));
  const todayNormTexts = ops.filter((o) => o[0] === "text").map((o) => String(o[1]));
  assert.ok(!todayNormTexts.some((t) => t.includes("圣诞 +1") || t.includes("节日 +1")), "#70: today quota area hides holiday badge on non-holiday 12-24");

  // === #71: Reveal start button painted rect strictly equals hit zone rect; tapping center (even early) enters Today without flipping ===
  const roundRectCalls = [];
  const origRoundRect = draw.roundRect;
  draw.roundRect = function (x, y, w, h, r) {
    roundRectCalls.push({ x, y, w, h, r });
    return origRoundRect.call(this, x, y, w, h, r);
  };
  let rev71;
  try {
    Object.assign(store.state, {
      tab: "today", status: "ready", date: "2026-12-25",
      draw: drawAt25, drawsToday: [drawAt25], activeDrawIndex: 0, inPackFlow: false,
      quota: { base: 1, adGrants: 2, adMax: 2, holiday: 1, cap: 3, used: 4, remaining: 0 },
      anim: { kind: "reveal", at: 50000, series: "joy", moreLeft: false },
      selected: null, fusionCelebration: null, sharePreview: null, confirmModal: null,
    });
    rev71 = animation.withTime(50120, () => packview.render(vp, store.state));
  } finally {
    draw.roundRect = origRoundRect;
  }
  const startZone71 = rev71.zones.find((z) => z.id === "reveal-continue");
  assert.ok(startZone71, "#71: reveal exposes reveal-continue zone");
  const matchedPaintRect = roundRectCalls.find((r) =>
    r.x === startZone71.rect.x && r.y === startZone71.rect.y && r.w === startZone71.rect.w && r.h === startZone71.rect.h
  );
  assert.ok(matchedPaintRect, `#71: reveal-continue hit rect (${JSON.stringify(startZone71.rect)}) strictly equals painted pill rect`);

  // Flip todayCard to back beforehand to prove reveal->today transition forces front face
  todayCard.flip();
  animation.withTime(50120, () => app.render(50120));
  const sx71 = startZone71.rect.x + startZone71.rect.w / 2;
  const sy71 = startZone71.rect.y + startZone71.rect.h / 2;
  // Early tap at +130ms (< REVEAL_FOCUS_MS) on the explicit Start button MUST NOT be swallowed and MUST NOT flip card
  animation.withTime(50130, () => {
    app.onTouchStart({ touches: [{ identifier: 11, clientX: sx71, clientY: sy71 }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 11, clientX: sx71, clientY: sy71 }] });
  });
  animation.withTime(50150, () => app.render(50150));
  assert.equal(store.stage(), "", "#71: tapping center of 开始今天 immediately enters today (not swallowed by focus guard)");
  assert.equal(todayCard.snapshot().back, false, "#71: tapping 开始今天 lands on front face and NEVER flips card to back");

  // === #72: Share card date appears strictly ONCE; today task restored for BOTH Athena & Psyche; Psyche motto unchanged ===
  function makePosterProbe72() {
    const drawn = [];
    const strokes = [];
    const ctx = new Proxy({
      fillStyle: "#000", strokeStyle: "#000", font: "400 16px sans-serif",
      textAlign: "left", textBaseline: "alphabetic", globalAlpha: 1,
      measureText(s) {
        const m = String(this.font || "").match(/(\d+(?:\.\d+)?)px/);
        const px = m ? parseFloat(m[1]) : 16;
        let w = 0;
        for (const ch of Array.from(String(s || ""))) w += ch.charCodeAt(0) <= 127 ? px * 0.56 : px;
        return { width: w };
      },
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      stroke() { strokes.push(this.strokeStyle); },
      fillText(t, x, y) {
        const m = String(this.font || "").match(/(\d+(?:\.\d+)?)px/);
        drawn.push({ text: String(t), x, y, size: m ? parseFloat(m[1]) : 16, color: this.fillStyle });
      },
    }, { get: (o, k) => (k in o ? o[k] : () => {}) });
    return { width: 0, height: 0, drawn, strokes, getContext: () => ctx };
  }

  for (const roleObj of [athena, psyche]) {
    // Poster without portrait image (fallback artwork path)
    const pNoImg = makePosterProbe72();
    shareCard.renderSharePoster(pNoImg, shareCard.shareContentOf(roleObj, "2026-12-25"), null);
    const dateHitsNoImg = pNoImg.drawn.filter((d) => d.text.includes("2026 · 12 · 25"));
    assert.equal(dateHitsNoImg.length, 1, `#72 poster (${roleObj.id}, no-img): date appears strictly ONCE (got ${dateHitsNoImg.length})`);
    const joinedNoImg = pNoImg.drawn.map((d) => d.text).join("");
    assert.ok(joinedNoImg.includes(roleLines.taskOf(roleObj.id)), `#72 poster (${roleObj.id}): today task copy restored & visible`);
    if (roleObj.id === "psycheeros") {
      assert.ok(pNoImg.drawn.some((d) => d.text === "心有所向，行有所往。"), "#72 poster (psycheeros): Chinese motto verbatim intact");
      assert.ok(pNoImg.drawn.some((d) => d.text === "For the one who doesn't know."), "#72 poster (psycheeros): English motto verbatim intact");
    }
    // SE128/#124: Share poster omits overlapping motif clutter
    assert.ok(
      !pNoImg.strokes.includes(theme.goldMotifLine) && !pNoImg.strokes.includes(theme.tealMotifLine),
      `SE128/#124 poster (${roleObj.id}): zero overlapping motif strokes`
    );

    // In-app share preview sheet
    const pvTexts = [];
    const pvStrokes = [];
    const origFillText72 = draw.getCtx().fillText;
    const origStroke72 = draw.getCtx().stroke;
    draw.getCtx().fillText = function (t, x, y) { pvTexts.push(String(t)); return origFillText72.call(this, t, x, y); };
    draw.getCtx().stroke = function () { pvStrokes.push(this.strokeStyle); return origStroke72.call(this); };
    try {
      store.openSharePreview(roleObj, "2026-12-25");
      render.renderSharePreview(vp, store.state);
    } finally {
      draw.getCtx().fillText = origFillText72;
      draw.getCtx().stroke = origStroke72;
      store.closeSharePreview();
    }
    const pvDateHits = pvTexts.filter((t) => t.includes("2026 · 12 · 25"));
    assert.equal(pvDateHits.length, 1, `#72 preview (${roleObj.id}): date appears strictly ONCE (got ${pvDateHits.length})`);
    assert.ok(pvTexts.join("").includes(roleLines.taskOf(roleObj.id)), `#72 preview (${roleObj.id}): today task copy visible`);
    if (roleObj.id === "psycheeros") {
      assert.ok(pvTexts.includes("心有所向，行有所往。"), "#72 preview (psycheeros): Chinese motto verbatim intact");
      assert.ok(pvTexts.includes("For the one who doesn't know."), "#72 preview (psycheeros): English motto verbatim intact");
    }
    assert.ok(
      !pvStrokes.includes(theme.goldMotifLine) && !pvStrokes.includes(theme.tealMotifLine),
      `SE128/#124 preview (${roleObj.id}): zero overlapping motif strokes`
    );
  }

  // === SE128: Today page stays on quiet light gallery surface (no dark teal stage or motif clutter) ===
  assert.equal(theme.phase, "light", "#73: overall theme stays bright light");
  assert.equal(theme.bg, "#ffffff", "#73: overall bright theme bg unchanged");
  const todayGrads = [];
  const todayStrokes = [];
  const origFillGrad73 = draw.fillGradientRect;
  const origStroke73 = draw.getCtx().stroke;
  draw.fillGradientRect = function (x, y, w, h, colors, angle, radius) {
    todayGrads.push({ x, y, w, h, colors: Array.isArray(colors) ? colors.slice() : [] });
    return origFillGrad73.call(this, x, y, w, h, colors, angle, radius);
  };
  draw.getCtx().stroke = function () {
    todayStrokes.push({ style: this.strokeStyle, width: this.lineWidth });
    return origStroke73.call(this);
  };
  try {
    animation.withTime(60000, () => render.renderToday(vp, {
      tab: "today", status: "ready", date: "2026-12-25",
      draw: drawAt25, drawsToday: [drawAt25], activeDrawIndex: 0, inPackFlow: false,
      quota: xmasUsedQuota, anim: { kind: "" }, scroll: 0, selected: null,
    }));
  } finally {
    draw.fillGradientRect = origFillGrad73;
    draw.getCtx().stroke = origStroke73;
  }
  assert.ok(
    !todayGrads.some((g) => g.colors.includes(theme.stageDeepTop) && g.colors.includes(theme.stageDeepMid)),
    "SE128: today page uses quiet light gallery background instead of heavy dark stage"
  );
  assert.ok(
    !todayStrokes.some((s) => s.style === theme.stageMotifGold) && !todayStrokes.some((s) => s.style === theme.stageMotifTeal),
    "SE128: today page omits repetitive gold-teal corner motif"
  );

  // === SE128/#125: Detail sheet AND fullscreen card viewer omit repetitive motif ===
  const sheetStrokes = [];
  const viewerStrokes = [];
  const origStroke74 = draw.getCtx().stroke;
  const detailState = {
    tab: "collection", status: "ready", date: "2026-12-25",
    collection: { cards: [{ ...psyche, owned: true, days: 1, times: 2, tier: 1, level: 1 }], loading: false, error: "" },
    selected: { ...psyche, owned: true, days: 1, times: 2, tier: 1, level: 1 },
    fusion: { version: 1, roles: { psycheeros: { plain: 2, holo: 0, effect: 0, seenTimes: 2, displayTier: 1 } } },
    sheetScroll: 0, sheetScrollMax: 0, anim: { kind: "" },
  };
  draw.getCtx().stroke = function () { sheetStrokes.push(this.strokeStyle); return origStroke74.call(this); };
  try {
    render.renderSheet(vp, detailState);
  } finally {
    draw.getCtx().stroke = origStroke74;
  }
  assert.ok(
    !sheetStrokes.includes(theme.stageMotifGold) && !sheetStrokes.includes(theme.stageMotifTeal),
    "SE128/#125: detail sheet omits repetitive corner motif"
  );

  render.cardViewer.open(detailState);
  draw.getCtx().stroke = function () { viewerStrokes.push(this.strokeStyle); return origStroke74.call(this); };
  try {
    render.renderSheet(vp, detailState);
  } finally {
    draw.getCtx().stroke = origStroke74;
    render.cardViewer.close();
    render.renderSheet(vp, { ...detailState, selected: null });
  }
  assert.ok(
    !viewerStrokes.includes(theme.stageMotifGold) && !viewerStrokes.includes(theme.stageMotifTeal),
    "SE128/#125: fullscreen detail card viewer omits repetitive corner motif"
  );

  // === #75: Zero screen ever shows both 开始今天 and 点一下翻面 (canvas + web/main.js outer hint aligned) ===
  Object.assign(store.state, {
    tab: "today", status: "ready", date: "2026-12-25",
    draw: drawAt25, drawsToday: [drawAt25], activeDrawIndex: 0, inPackFlow: false,
    quota: { base: 1, adGrants: 2, adMax: 2, holiday: 1, cap: 3, used: 4, remaining: 0 },
    anim: { kind: "reveal", at: 70000, series: "joy", moreLeft: false },
    selected: null, fusionCelebration: null, sharePreview: null, confirmModal: null,
  });
  for (const t of [70500, 70000 + pack.REVEAL_MS - 60]) {
    ops.length = 0;
    animation.withTime(t, () => app.render(t));
    const frameTexts = ops.filter((o) => o[0] === "text").map((o) => String(o[1]));
    assert.ok(frameTexts.some((s) => s.includes("开始今天")), `#75 reveal (t=${t}): shows 开始今天`);
    assert.ok(!frameTexts.some((s) => s.includes("翻面")), `#75 reveal (t=${t}): NEVER shows 翻面 on same screen`);
  }
  const revealOuterHint = render.stageHintText(store.state, { stage: store.stage() });
  assert.ok(revealOuterHint.includes("开始今天") && !revealOuterHint.includes("翻面"), `#75 outer hint on reveal: "${revealOuterHint}"`);

  // Transition to Today screen -> only flip hint, NEVER 开始今天
  store.finishReveal();
  ops.length = 0;
  animation.withTime(75000, () => app.render(75000));
  const todayFrameTexts = ops.filter((o) => o[0] === "text").map((o) => String(o[1]));
  assert.ok(todayFrameTexts.some((s) => s.includes("点一下翻面")), "#75 today: shows 点一下翻面");
  assert.ok(!todayFrameTexts.some((s) => s.includes("开始今天")), "#75 today: NEVER shows 开始今天");
  const todayOuterHint = render.stageHintText(store.state, { stage: store.stage() });
  assert.ok(todayOuterHint.includes("点一下翻面") && !todayOuterHint.includes("开始今天"), `#75 outer hint on today: "${todayOuterHint}"`);

  // Verify web/main.js routes outer status hint via store.stage() + stageHintText and gates flip aria-label on !stage
  const webMainSrc = fs.readFileSync(path.join(ROOT, "web/main.js"), "utf8");
  assert.match(webMainSrc, /game\.store\.stage\(\)/, "#75: web/main.js reads store.stage() so outer hint matches canvas");
  assert.match(webMainSrc, /stageHintText/, "#75: web/main.js delegates status text to render.stageHintText");
  assert.match(webMainSrc, /state\.draw && state\.tab === 'today' && !stage/, "#75: web/main.js gates flip aria-label on !stage");

  assert.equal(getShadowBlurWrites(), 0, "#70-#75: zero shadowBlur writes");
});

test("Feedback #76-#82: holiday +1 hides once used, disabled watch-ad explains limit, fused today seams, single collection 2/2 count, deduped readable share preview, safe reveal share button, and premium bright outer chrome", () => {
  const { vp, ops, canvas, getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["theme", "layout", "starfield", "effects", "pag-reveal", "pack", "packview", "today-card", "share-card", "render", "store", "app"]);
  const theme = require("../game/js/theme.js");
  const layout = require("../game/js/layout.js");
  const starfield = require("../game/js/starfield.js");
  const packview = require("../game/js/packview.js");
  const todayCard = require("../game/js/today-card.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  const roleLines = require("../game/js/role-lines.js");
  app.setCanvas(canvas);

  const athena = roles.find((r) => r.id === "athena");
  const psyche = roles.find((r) => r.id === "psycheeros");
  const offer9 = Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);
  const drawBase = { date: "2026-12-25", seed: "s76-1", role: athena, tasks: [], times: 1, seq: 1, source: "base" };
  const drawHol = { date: "2026-12-25", seed: "s76-2", role: psyche, tasks: [], times: 1, seq: 2, source: "holiday" };

  // === #76 [P1]: Holiday +1 disappears once used (both remaining=0 and after holiday draw + later ad grant) ===
  const holAvail = { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 1, remaining: 1 };
  const holSpentZero = { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 2, remaining: 0 };
  const holSpentThenAd = { base: 1, adGrants: 1, adMax: 2, holiday: 1, cap: 3, used: 2, remaining: 1 };
  assert.equal(layout.isHolidayBonusUsed(holAvail, [drawBase]), false, "#76: holiday still available after base draw");
  assert.equal(layout.holidayBonusLabel("2026-12-25", holAvail, [drawBase]), "圣诞 +1", "#76: shows 圣诞 +1 while unused");
  assert.equal(layout.isHolidayBonusUsed(holSpentZero, [drawBase, drawHol]), true, "#76: holiday marked used when remaining=0");
  assert.equal(layout.holidayBonusLabel("2026-12-25", holSpentZero, [drawBase, drawHol]), "", "#76: hides 圣诞 +1 when used up");
  assert.equal(layout.isHolidayBonusUsed(holSpentThenAd, [drawBase, drawHol]), true, "#76: holiday stays used even after watching ad for +1");
  assert.equal(layout.holidayBonusLabel("2026-12-25", holSpentThenAd, [drawBase, drawHol]), "", "#76: hides 圣诞 +1 after holiday draw + ad grant");

  // Pack / Ring / Today / stageHintText all hide 圣诞 +1 once used
  ops.length = 0;
  animation.withTime(1000, () => packview.render(vp, {
    tab: "today", status: "ready", date: "2026-12-25", offer: offer9, inPackFlow: true,
    drawsToday: [drawBase, drawHol], quota: holSpentZero, anim: { kind: "pack", at: 900, series: "joy" },
  }));
  assert.ok(!ops.filter((o) => o[0] === "text").some((o) => String(o[1]).includes("圣诞 +1") || String(o[1]).includes("节日 +1")),
    "#76 pack: hides holiday badge once used");

  ops.length = 0;
  animation.withTime(2000, () => packview.render(vp, {
    tab: "today", status: "ready", date: "2026-12-25", offer: offer9, inPackFlow: true,
    drawsToday: [drawBase, drawHol], quota: holSpentThenAd, anim: { kind: "ring", at: 1800, series: "joy" },
  }));
  assert.ok(!ops.filter((o) => o[0] === "text").some((o) => String(o[1]).includes("圣诞 +1") || String(o[1]).includes("节日 +1")),
    "#76 ring: hides holiday badge once holiday source draw is spent");

  ops.length = 0;
  animation.withTime(3000, () => todayCard.render(vp, {
    tab: "today", status: "ready", date: "2026-12-25", draw: drawHol, drawsToday: [drawBase, drawHol], activeDrawIndex: 1,
    quota: holSpentZero, anim: { kind: "" }, scroll: 0,
  }));
  assert.ok(!ops.filter((o) => o[0] === "text").some((o) => String(o[1]).includes("圣诞 +1") || String(o[1]).includes("节日 +1")),
    "#76 today: hides holiday badge once used");

  const spentOuterHint = render.stageHintText({
    tab: "today", status: "ready", date: "2026-12-25", drawsToday: [drawBase, drawHol], quota: holSpentThenAd,
  }, { stage: "ring" });
  assert.ok(!spentOuterHint.includes("圣诞 +1") && !spentOuterHint.includes("节日 +1"),
    `#76 outer hint hides holiday tag once used: "${spentOuterHint}"`);

  // === #77/#101 [P1]: Exhausted video quota labels button directly 「今日视频已用完」 (grayed, no watch-ad zone, no redundant second line) ===
  const adExhaustedWithRem = { base: 1, adGrants: 2, adMax: 2, holiday: 1, cap: 3, used: 3, remaining: 1 };
  const adExhaustedZeroRem = { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0 };

  // 1) Today page: remaining > 0 + adGrants === 2
  ops.length = 0;
  const todayAdDisRem = animation.withTime(4000, () => todayCard.render(vp, {
    tab: "today", status: "ready", date: "2026-12-25", draw: drawBase, drawsToday: [drawBase], activeDrawIndex: 0,
    quota: adExhaustedWithRem, anim: { kind: "" }, scroll: 0,
  }));
  const todayAdDisRemTexts = ops.filter((o) => o[0] === "text").map((o) => String(o[1]));
  assert.ok(todayAdDisRemTexts.includes("今日视频已用完"), "#77/#101 today (rem>0): button directly shows 今日视频已用完");
  assert.ok(!todayAdDisRemTexts.includes("看视频再翻") && !todayAdDisRemTexts.includes("今日视频次数已用完"), "#101 today (rem>0): no indirect 看视频再翻 or duplicate note");
  assert.ok(!todayAdDisRem.zones.some((z) => z.id === "watch-ad"), "#77 today (rem>0): grayed watch-ad emits no clickable zone");
  assert.ok(todayAdDisRem.zones.some((z) => z.id === "resume-draw"), "#77 today (rem>0): resume-draw stays clickable");

  // 2) Today page: remaining === 0 + adGrants === 2
  ops.length = 0;
  const todayAdDisZero = animation.withTime(4100, () => todayCard.render(vp, {
    tab: "today", status: "ready", date: "2026-12-24", draw: drawBase, drawsToday: [drawBase], activeDrawIndex: 0,
    quota: adExhaustedZeroRem, anim: { kind: "" }, scroll: 0,
  }));
  const todayAdDisZeroTexts = ops.filter((o) => o[0] === "text").map((o) => String(o[1]));
  assert.ok(todayAdDisZeroTexts.includes("今日视频已用完"), "#77/#101 today (rem=0): button directly shows 今日视频已用完");
  assert.ok(!todayAdDisZeroTexts.includes("看视频再翻") && !todayAdDisZeroTexts.includes("今日视频次数已用完"), "#101 today (rem=0): no indirect 看视频再翻 or duplicate note");
  assert.ok(todayAdDisZeroTexts.some((t) => t.includes("明天再来遇见新的自己") || t.includes("今日次数已用完")), "#77/#96 today (rem=0): preserves quota-exhausted tomorrow hint");
  assert.ok(!todayAdDisZero.zones.some((z) => z.id === "watch-ad"), "#77 today (rem=0): emits no clickable watch-ad zone");

  // 3) Pack select: adGrants === 2
  ops.length = 0;
  const packAdDis = animation.withTime(4200, () => packview.render(vp, {
    tab: "today", status: "ready", date: "2026-12-24", offer: offer9, inPackFlow: true,
    quota: adExhaustedZeroRem, anim: { kind: "pack", at: 4000, series: "joy" },
  }));
  const packAdDisTexts = ops.filter((o) => o[0] === "text").map((o) => String(o[1]));
  assert.ok(packAdDisTexts.includes("今日视频已用完") && !packAdDisTexts.includes("看视频再翻") && !packAdDisTexts.includes("今日视频次数已用完"),
    "#77/#101 pack: direct 今日视频已用完 without duplicate note");
  assert.ok(!packAdDis.zones.some((z) => z.id === "watch-ad"), "#77 pack: no clickable watch-ad zone when exhausted");

  // 4) Ring screen: adGrants === 2 (remaining=0 & remaining>0)
  ops.length = 0;
  const ringAdDis = animation.withTime(4300, () => packview.render(vp, {
    tab: "today", status: "ready", date: "2026-12-24", offer: offer9, inPackFlow: true,
    drawsToday: [drawBase], quota: adExhaustedZeroRem, anim: { kind: "ring", at: 4100, series: "joy" },
  }));
  const ringAdDisTexts = ops.filter((o) => o[0] === "text").map((o) => String(o[1]));
  assert.ok(ringAdDisTexts.includes("今日视频已用完") && !ringAdDisTexts.includes("看视频再翻") && !ringAdDisTexts.includes("今日视频次数已用完"),
    "#77/#101 ring: direct 今日视频已用完 without duplicate note");
  assert.ok(!ringAdDisTexts.some((t) => t.includes("看视频可再翻")),
    "#77 ring: does not falsely promise 看视频可再翻 once video quota is exhausted");
  assert.ok(!ringAdDis.zones.some((z) => z.id === "watch-ad"), "#77 ring: no clickable watch-ad zone when exhausted");

  // === #78: Today page three-band seam fusion (top bridge + bottom bridge + top/bottom stage feather gradients) ===
  const seamGrads = [];
  const origGrad78 = draw.gradient;
  draw.gradient = function (x0, y0, x1, y1, stops) {
    seamGrads.push({ x0, y0, x1, y1, stops });
    return origGrad78.call(this, x0, y0, x1, y1, stops);
  };
  try {
    animation.withTime(5000, () => todayCard.render(vp, {
      tab: "today", status: "ready", date: "2026-12-25", draw: drawBase, drawsToday: [drawBase], activeDrawIndex: 0,
      quota: holAvail, anim: { kind: "" }, scroll: 0,
    }));
  } finally {
    draw.gradient = origGrad78;
  }
  const cTop = layout.contentTop(vp);
  const cBot = layout.contentBottom(vp);
  // SE128: Today page uses unified quiet light background, so zero dark-stage bridge/feather seam gradients are needed
  assert.ok(!seamGrads.some((g) => g.y0 < cTop && g.y1 === cTop), "SE128: no dark-stage top bridge seam needed on clean light today page");
  assert.ok(!seamGrads.some((g) => g.y0 === cBot && g.y1 > cBot), "SE128: no dark-stage bottom bridge seam needed on clean light today page");

  // === #79: Collection 2/2 count appears strictly ONCE across ALL draw paths (list + fullscreen viewer + dead countOwned removed) ===
  const allOwned79 = roles.map((r) => ({ ...r, owned: true, days: 1, times: 2, tier: 1, level: 1 }));
  Object.assign(store.state, {
    tab: "collection", status: "ready", date: "2026-12-25",
    collection: { cards: allOwned79, loading: false, error: "" },
    fusion: { version: 1, roles: { athena: { plain: 2, holo: 0, effect: 0, seenTimes: 2 }, psycheeros: { plain: 2, holo: 0, effect: 0, seenTimes: 2 } } },
    selected: null, anim: { kind: "" }, scroll: 0,
  });
  ops.length = 0;
  animation.withTime(6000, () => app.render(6000));
  const colFullFrameTexts = ops.filter((o) => o[0] === "text").map((o) => String(o[1]));
  const ratioHits = colFullFrameTexts.filter((t) => /\d+\s*\/\s*\d+/.test(t));
  assert.equal(ratioHits.length, 1, `#79: collection full frame has strictly ONE X/Y count (got ${JSON.stringify(ratioHits)})`);
  assert.equal(ratioHits[0], "已收集 2/2", "#79: single collection count is 已收集 2/2");

  // Fullscreen card viewer skips occluded background renderCollection so 已收集 2/2 is not redundantly emitted underneath
  store.state.selected = allOwned79[1];
  render.cardViewer.open(store.state);
  ops.length = 0;
  try {
    animation.withTime(6100, () => app.render(6100));
  } finally {
    render.cardViewer.close();
    store.state.selected = null;
  }
  const viewerFrameTexts = ops.filter((o) => o[0] === "text").map((o) => String(o[1]));
  assert.ok(!viewerFrameTexts.some((t) => t.includes("已收集 2/2")), "#79: fullscreen viewer does not redundantly emit background 已收集 2/2");

  const appSrc79 = fs.readFileSync(path.join(ROOT, "game/js/app.js"), "utf8");
  assert.ok(!/function countOwned/.test(appSrc79), "#79: dead countOwned helper removed from app.js");

  // === #80: Share preview sheet title & buttons are deduplicated and task text is readable (>=14px, zero truncation) ===
  for (const roleObj of [athena, psyche]) {
    const pvDraws = [];
    const origFillText80 = draw.getCtx().fillText;
    draw.getCtx().fillText = function (t, x, y) {
      const m = String(this.font || "").match(/(\d+(?:\.\d+)?)px/);
      pvDraws.push({ text: String(t), size: m ? parseFloat(m[1]) : 14, y });
      return origFillText80.call(this, t, x, y);
    };
    try {
      store.openSharePreview(roleObj, "2026-12-25");
      render.renderSharePreview(vp, store.state);
    } finally {
      draw.getCtx().fillText = origFillText80;
      store.closeSharePreview();
    }
    const titleDraw = pvDraws.find((d) => d.text === "卡图预览");
    const saveBtnDraw = pvDraws.find((d) => d.text === "保存并分享");
    const closeBtnDraw = pvDraws.find((d) => d.text === "关闭");
    assert.ok(titleDraw && saveBtnDraw && closeBtnDraw, `#80 (${roleObj.id}): deduped title 卡图预览 + buttons 保存并分享 / 关闭`);
    assert.ok(!pvDraws.some((d) => d.text === "分享今日卡" || d.text === "保存 / 分享卡图"),
      `#80 (${roleObj.id}): old duplicated title/button copy removed`);
    const expectedTask = roleLines.taskOf(roleObj.id);
    const joined = pvDraws.map((d) => d.text).join("");
    assert.ok(joined.includes(expectedTask), `#80 (${roleObj.id}): complete today task rendered with zero truncation`);
    const taskSample = expectedTask.slice(0, 8);
    const taskLine = pvDraws.find((d) => d.text.includes(taskSample));
    assert.ok(taskLine && taskLine.size >= 14, `#80 (${roleObj.id}): task font size readable (${taskLine && taskLine.size}px >= 14px)`);
  }

  // === #81: Reveal share button stays strictly inside safe right & top margins (never clipped) ===
  for (const testVp of [
    { width: 375, height: 812, safeTop: 44, safeBottom: 34, safeRight: 0 },
    { width: 375, height: 667, safeTop: 20, safeBottom: 0, safeRight: 16 },
  ]) {
    Object.assign(store.state, {
      tab: "today", status: "ready", date: "2026-12-25",
      draw: drawBase, drawsToday: [drawBase], activeDrawIndex: 0, inPackFlow: false,
      quota: holSpentZero, anim: { kind: "reveal", at: 80000, series: "joy", moreLeft: false },
      selected: null, fusionCelebration: null, sharePreview: null, confirmModal: null,
    });
    const rev81 = animation.withTime(80200, () => packview.render(testVp, store.state));
    const shareZ = rev81.zones.find((z) => z.id === "share-card");
    assert.ok(shareZ, "#81: reveal exposes share-card zone");
    const rightEdge = shareZ.rect.x + shareZ.rect.w;
    const minRightInset = Math.max(32, (testVp.safeRight || 0) + 24);
    assert.ok(rightEdge <= layout.W - minRightInset,
      `#81: reveal share button right edge (${rightEdge}) tucked inside safe margin (<= ${layout.W - minRightInset})`);
    assert.ok(shareZ.rect.y >= layout.contentTop(testVp) + 14,
      `#81: reveal share button top (${shareZ.rect.y}) stays inside safe top margin`);
  }

  // === #82: Outer light background & chrome strengthened for premium look while keeping bright light theme ===
  assert.equal(theme.phase, "light", "#82: theme stays bright light (never dark)");
  assert.equal(theme.bg, "#ffffff", "#82: white base preserved");
  assert.ok(theme.headerGlazeTop && theme.chromePillFill && theme.tabActiveFill && theme.tabActiveBorder,
    "#82: chrome elevation tokens defined");
  const radialCalls = [];
  const origRadial82 = draw.radialGradient;
  draw.radialGradient = function (...args) {
    radialCalls.push(args);
    return origRadial82.apply(this, args);
  };
  try {
    starfield.forcePhase();
    starfield.compose(vp, { image: null, alpha: 0, key: "" });
  } finally {
    draw.radialGradient = origRadial82;
  }
  assert.equal(radialCalls.length, 0, `SE128: quiet light backdrop omits heavy multi-cloud radial layers (got ${radialCalls.length})`);
  const styleCss82 = fs.readFileSync(path.join(ROOT, "web/style.css"), "utf8");
  assert.match(styleCss82, /linear-gradient/, "#82: web outer background uses gentle Apple-light gradient wash");
  assert.ok(!styleCss82.includes("#15303b") && !styleCss82.includes("radial-gradient"), "#82: web outer chrome stays Apple-light without dark radial gradients");

  assert.equal(getShadowBlurWrites(), 0, "#76-#82: zero shadowBlur writes");
});

test("Feedback #84-#88: consistent exhausted video CTA across pack/ring/reveal/today, non-fusion collection next-step, fused today/tabbar seam, card-dominant share preview, and premium bright tabbar contrast", () => {
  const { vp, ops, canvas, getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["theme", "layout", "starfield", "effects", "pag-reveal", "pack", "packview", "today-card", "share-card", "cardface", "render", "store", "app"]);
  const theme = require("../game/js/theme.js");
  const layout = require("../game/js/layout.js");
  const packview = require("../game/js/packview.js");
  const todayCard = require("../game/js/today-card.js");
  const cardface = require("../game/js/cardface.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  const roleLines = require("../game/js/role-lines.js");
  app.setCanvas(canvas);

  const athena = roles.find((r) => r.id === "athena");
  const psyche = roles.find((r) => r.id === "psycheeros");
  const offer9 = Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);
  const drawAt = { date: "2026-12-24", seed: "s84-1", role: athena, tasks: [], times: 1, seq: 1, source: "base" };
  const drawPe = { date: "2026-12-24", seed: "s84-2", role: psyche, tasks: [], times: 1, seq: 2, source: "ad" };

  const vpTall = { width: 375, height: 812, safeTop: 44, safeBottom: 34, safeRight: 0 };
  const vpShort = { width: 375, height: 667, safeTop: 20, safeBottom: 0, safeRight: 0 };
  const vpTiny = { width: 375, height: 568, safeTop: 20, safeBottom: 0, safeRight: 0 };

  const qExZero = { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0 };
  const qExRem = { base: 1, adGrants: 2, adMax: 2, holiday: 1, cap: 3, used: 3, remaining: 1 };
  const qAvailZero = { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0 };
  const qAvailPartial = { base: 1, adGrants: 1, holiday: 0, cap: 3, used: 2, remaining: 0 }; // omits adMax -> must NOT falsely gray out

  function captureTextDraws(fn) {
    const draws = [];
    const orig = draw.text;
    draw.text = function (text, x, y, opts) {
      draws.push({ text: String(text), x, y, opts: opts || {} });
      return orig.call(this, text, x, y, opts);
    };
    let res;
    try { res = fn(); } finally { draw.text = orig; }
    return { res, draws };
  }

  // === #84/#101 [Priority]: Direct grayed 「今日视频已用完」 across pack / ring / reveal / today, no watch-ad zone, zero clipping/overlap; clickable 看视频再翻 when quota remains ===
  for (const testVp of [vpTall, vpShort]) {
    const cTop = layout.contentTop(testVp);
    const cBot = layout.contentBottom(testVp);
    const tag = `${testVp.width}x${testVp.height}`;

    // 1) Pack screen (exhausted vs available)
    const pkEx = captureTextDraws(() => animation.withTime(1000, () => packview.render(testVp, {
      tab: "today", status: "ready", date: "2026-12-24", offer: offer9, inPackFlow: true,
      quota: qExZero, anim: { kind: "pack", at: 900, series: "joy" },
    })));
    const pkBtn = pkEx.draws.find((d) => d.text === "今日视频已用完");
    const pkSeriesZone = pkEx.res.zones.find((z) => z.id === "series");
    assert.ok(pkBtn, `#84/#101 pack (${tag}): renders direct grayed 今日视频已用完 button`);
    assert.ok(!pkEx.draws.some((d) => d.text === "看视频再翻" || d.text === "今日视频次数已用完"), `#101 pack (${tag}): no indirect 看视频再翻 or duplicate note`);
    assert.ok(!pkEx.res.zones.some((z) => z.id === "watch-ad"), `#84 pack (${tag}): no clickable watch-ad zone when exhausted`);
    assert.ok(pkBtn.y >= cTop && pkBtn.y <= cBot - 2, `#84/#101 pack (${tag}): button stays inside contentBottom (${pkBtn.y} <= ${cBot - 2})`);
    assert.ok(pkSeriesZone && pkSeriesZone.rect.y + pkSeriesZone.rect.h <= pkBtn.y - 14,
      `#84 pack (${tag}): packet caption zone does not overlap disabled video button`);

    const pkAv = captureTextDraws(() => animation.withTime(1050, () => packview.render(testVp, {
      tab: "today", status: "ready", date: "2026-12-24", offer: offer9, inPackFlow: true,
      quota: qAvailZero, anim: { kind: "pack", at: 900, series: "joy" },
    })));
    assert.ok(pkAv.res.zones.some((z) => z.id === "watch-ad"), `#84 pack (${tag}): keeps clickable watch-ad zone when ad quota remains`);
    assert.ok(!pkAv.draws.some((d) => d.text === "今日视频已用完" || d.text === "今日视频次数已用完"), `#84/#101 pack (${tag}): never shows exhausted copy when ad quota remains`);

    // 2) Ring screen (exhausted rem=0 & rem>0 vs available)
    for (const qRing of [qExZero, qExRem]) {
      const rgEx = captureTextDraws(() => animation.withTime(2000, () => packview.render(testVp, {
        tab: "today", status: "ready", date: "2026-12-24", offer: offer9, inPackFlow: true,
        drawsToday: [drawAt], quota: qRing, anim: { kind: "ring", at: 1800, series: "joy" },
      })));
      const rgBtn = rgEx.draws.find((d) => d.text === "今日视频已用完");
      assert.ok(rgBtn, `#84/#101 ring rem=${qRing.remaining} (${tag}): direct grayed 今日视频已用完 button`);
      assert.ok(!rgEx.draws.some((d) => d.text === "看视频再翻" || d.text === "今日视频次数已用完"), `#101 ring rem=${qRing.remaining} (${tag}): no indirect or duplicate copy`);
      assert.ok(!rgEx.res.zones.some((z) => z.id === "watch-ad"), `#84 ring rem=${qRing.remaining} (${tag}): no clickable watch-ad zone`);
      assert.ok(rgBtn.y >= cTop && rgBtn.y <= cBot - 2, `#84/#101 ring rem=${qRing.remaining} (${tag}): button inside viewport`);
    }
    const rgAv = captureTextDraws(() => animation.withTime(2050, () => packview.render(testVp, {
      tab: "today", status: "ready", date: "2026-12-24", offer: offer9, inPackFlow: true,
      drawsToday: [drawAt], quota: qAvailZero, anim: { kind: "ring", at: 1800, series: "joy" },
    })));
    assert.ok(rgAv.res.zones.some((z) => z.id === "watch-ad"), `#84 ring (${tag}): clickable watch-ad preserved when quota remains`);

    // 3) Reveal screen (exhausted rem=0 & rem>0 vs available rem=0)
    for (const cfg of [
      { quota: qExZero, inPackFlow: false, mainLabel: "点一下，开始今天" },
      { quota: qExRem, inPackFlow: true, mainLabel: "继续抽" },
    ]) {
      const revEx = captureTextDraws(() => animation.withTime(3500, () => packview.render(testVp, {
        tab: "today", status: "ready", date: "2026-12-24",
        draw: drawAt, drawsToday: [drawAt], inPackFlow: cfg.inPackFlow,
        quota: cfg.quota, anim: { kind: "reveal", at: 3000, series: "joy", moreLeft: cfg.inPackFlow },
      })));
      const revBtn = revEx.draws.find((d) => d.text === "今日视频已用完");
      const revMain = revEx.res.zones.find((z) => z.id === "reveal-continue");
      assert.ok(revBtn, `#84/#101 reveal rem=${cfg.quota.remaining} (${tag}): renders direct grayed 今日视频已用完 button`);
      assert.ok(!revEx.draws.some((d) => d.text === "看视频再翻" || d.text === "今日视频次数已用完"), `#101 reveal rem=${cfg.quota.remaining} (${tag}): no indirect or duplicate copy`);
      assert.ok(revMain && revEx.draws.some((d) => d.text === cfg.mainLabel), `#84 reveal rem=${cfg.quota.remaining} (${tag}): main CTA stays clickable`);
      assert.ok(!revEx.res.zones.some((z) => z.id === "watch-ad"), `#84 reveal rem=${cfg.quota.remaining} (${tag}): no clickable watch-ad zone when exhausted`);
      assert.ok(revBtn.y >= cTop && revBtn.y <= cBot - 2, `#84/#101 reveal rem=${cfg.quota.remaining} (${tag}): button strictly inside contentBottom (${revBtn.y} <= ${cBot - 2})`);
      assert.ok(revBtn.x > revMain.rect.x + revMain.rect.w, `#84 reveal rem=${cfg.quota.remaining} (${tag}): grayed video button does not overlap primary button`);
    }
    const revAv = captureTextDraws(() => animation.withTime(3550, () => packview.render(testVp, {
      tab: "today", status: "ready", date: "2026-12-24",
      draw: drawAt, drawsToday: [drawAt], inPackFlow: false,
      quota: qAvailZero, anim: { kind: "reveal", at: 3000, series: "joy", moreLeft: false },
    })));
    assert.ok(revAv.res.zones.some((z) => z.id === "watch-ad"), `#84 reveal (${tag}): clickable watch-ad preserved when ad quota remains`);
    assert.ok(!revAv.draws.some((d) => d.text === "今日视频已用完" || d.text === "今日视频次数已用完"), `#84/#101 reveal (${tag}): never falsely shows exhausted copy`);

    // 4) Today screen (exhausted rem=0 & rem>0 vs available incl. partial quota object)
    for (const qTod of [qExZero, qExRem]) {
      const tdEx = captureTextDraws(() => animation.withTime(4000, () => todayCard.render(testVp, {
        tab: "today", status: "ready", date: "2026-12-24",
        draw: drawAt, drawsToday: [drawAt], activeDrawIndex: 0,
        quota: qTod, anim: { kind: "" }, scroll: 0,
      })));
      const tdBtn = tdEx.draws.find((d) => d.text === "今日视频已用完");
      assert.ok(tdBtn, `#84/#101 today rem=${qTod.remaining} (${tag}): direct grayed 今日视频已用完 button`);
      assert.ok(!tdEx.draws.some((d) => d.text === "看视频再翻" || d.text === "今日视频次数已用完"), `#101 today rem=${qTod.remaining} (${tag}): no indirect or duplicate copy`);
      assert.ok(!tdEx.res.zones.some((z) => z.id === "watch-ad"), `#84 today rem=${qTod.remaining} (${tag}): no watch-ad zone`);
      assert.ok(tdBtn.y >= cTop && tdBtn.y <= cBot - 2, `#84/#101 today rem=${qTod.remaining} (${tag}): button strictly inside viewport`);
    }
    const tdAv = captureTextDraws(() => animation.withTime(4050, () => todayCard.render(testVp, {
      tab: "today", status: "ready", date: "2026-12-24",
      draw: drawAt, drawsToday: [drawAt], activeDrawIndex: 0,
      quota: qAvailPartial, anim: { kind: "" }, scroll: 0,
    })));
    assert.ok(tdAv.res.zones.some((z) => z.id === "watch-ad"), `#84 today (${tag}): partial quota with adGrants<2 stays clickable (never falsely grayed)`);
    assert.ok(!tdAv.draws.some((d) => d.text === "今日视频已用完" || d.text === "今日视频次数已用完"), `#84/#101 today (${tag}): no exhausted copy when ad quota remains`);
  }

  // === #85: Collection next-step never pushes fusion when no fuseable target; picks draw when quota remains, today/tomorrow when exhausted; keeps fusion when available ===
  const allOwned85 = roles.map((r) => ({ ...r, owned: true, days: 1, times: 1, tier: 1, level: 1 }));
  const partialOwned85 = [
    { ...athena, owned: true, days: 1, times: 1, tier: 1, level: 1 },
    { ...psyche, owned: false, days: 0, times: 0, tier: 0, level: 0 },
  ];
  const invNotFuseable = {
    version: 1,
    roles: {
      athena: { plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1 },
      psycheeros: { plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1 },
    },
  };
  const invFuseable = {
    version: 1,
    roles: {
      athena: { plain: 2, holo: 0, effect: 0, seenTimes: 2, displayTier: 1 },
      psycheeros: { plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1 },
    },
  };

  // 1) All collected, NOT fuseable, quota remaining > 0 -> pushes draw ("下一步：去抽卡"), NEVER "去抽卡攒合成" or "合成"
  const col85Draw = captureTextDraws(() => render.renderCollection(vpTall, {
    tab: "collection", status: "ready", date: "2026-12-24", draw: drawPe, lastRoleId: "psycheeros",
    collection: { cards: allOwned85, loading: false, error: "" },
    fusion: invNotFuseable, quota: { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 1, remaining: 1 }, scroll: 0,
  }));
  const col85DrawTexts = col85Draw.draws.map((d) => d.text);
  assert.ok(col85DrawTexts.includes("下一步：去抽卡"), "#85 (no fuse, rem>0): pushes 下一步：去抽卡");
  assert.ok(!col85DrawTexts.some((t) => t.includes("攒合成") || t.includes("去合成") || t.includes("合成特效")),
    `#85 (no fuse, rem>0): never pushes synthesis (got ${JSON.stringify(col85DrawTexts.filter((t) => t.includes("合成")))})`);
  assert.ok(col85Draw.res.zones.some((z) => z.id === "collection-next-draw"), "#85 (no fuse, rem>0): exposes collection-next-draw");

  // 2) All collected, NOT fuseable, quota remaining === 0, has today draw -> pushes "下一步：去看今日卡" (no synthesis), keeps inspect secondary routed to psycheeros
  const col85Today = captureTextDraws(() => render.renderCollection(vpTall, {
    tab: "collection", status: "ready", date: "2026-12-24", draw: drawPe, lastRoleId: "psycheeros",
    collection: { cards: allOwned85, loading: false, error: "" },
    fusion: invNotFuseable, quota: qExZero, scroll: 0,
  }));
  const col85TodayTexts = col85Today.draws.map((d) => d.text);
  assert.ok(col85TodayTexts.includes("下一步：去看今日卡"), "#85 (no fuse, rem=0, has draw): pushes 下一步：去看今日卡");
  assert.ok(!col85TodayTexts.some((t) => t.includes("攒合成") || t.includes("去合成") || t.includes("合成特效")),
    "#85 (no fuse, rem=0): never pushes synthesis");
  assert.ok(col85Today.res.zones.some((z) => z.id === "collection-next-today"), "#85 (no fuse, rem=0): exposes collection-next-today");
  assert.ok(col85Today.res.zones.some((z) => z.id === "collection-next-inspect" && z.roleId === "psycheeros"),
    "#85/#41 (no fuse, rem=0): keeps secondary inspect routed to today/recent role");

  // 3) Partial collection, NOT fuseable, quota remaining === 0, no draw -> pushes "明天再来遇见新的自己" (not draw/fusion)
  const col85Tomorrow = captureTextDraws(() => render.renderCollection(vpTall, {
    tab: "collection", status: "ready", date: "2026-12-24", draw: null,
    collection: { cards: partialOwned85, loading: false, error: "" },
    fusion: invNotFuseable, quota: qExZero, scroll: 0,
  }));
  const col85TomTexts = col85Tomorrow.draws.map((d) => d.text);
  assert.ok(col85TomTexts.includes("明天再来遇见新的自己"), "#85/#96 (partial, no fuse, rem=0, no draw): pushes 明天再来遇见新的自己");
  assert.ok(!col85TomTexts.some((t) => t.includes("去合成") || t.includes("攒合成")), "#85 (partial, rem=0): never pushes synthesis");

  // 4) Fuseable target exists -> keeps "下一步：去合成…" with explicit card ownership (#133)
  const col85Fuse = captureTextDraws(() => render.renderCollection(vpTall, {
    tab: "collection", status: "ready", date: "2026-12-24", draw: drawAt, lastRoleId: "athena",
    collection: { cards: allOwned85, loading: false, error: "" },
    fusion: invFuseable, quota: qExZero, scroll: 0,
  }));
  assert.ok(col85Fuse.draws.some((d) => d.text.startsWith("下一步：去合成") && d.text.includes("雅典娜")), "#85/#133 (fuseable): preserves 下一步：去合成 with card ownership");
  assert.ok(col85Fuse.res.zones.some((z) => z.id === "collection-next-fuse" && z.roleId === "athena"), "#85 (fuseable): preserves collection-next-fuse zone");

  // === #86 & #88: Today dark-stage bottom mist fuses smoothly into tabbar (no stark white stripe), while bright outer tabbar has premium shadow, porcelain gradient, gold-teal hairline, and crisp contrast ===
  const gradCalls86 = [];
  const fillRectCalls86 = [];
  const origGrad86 = draw.gradient;
  const origFillRect86 = draw.fillRect;
  draw.gradient = function (x0, y0, x1, y1, stops) {
    gradCalls86.push({ x0, y0, x1, y1, stops });
    return origGrad86.call(this, x0, y0, x1, y1, stops);
  };
  draw.fillRect = function (x, y, w, h, color) {
    fillRectCalls86.push({ x, y, w, h, color });
    return origFillRect86.call(this, x, y, w, h, color);
  };
  try {
    animation.withTime(5000, () => todayCard.render(vpTall, {
      tab: "today", status: "ready", date: "2026-12-24", draw: drawAt, drawsToday: [drawAt], activeDrawIndex: 0,
      quota: qAvailZero, anim: { kind: "" }, scroll: 0,
    }));
    render.renderTabbar(vpTall, "today", { onDarkStage: true });
  } finally {
    draw.gradient = origGrad86;
    draw.fillRect = origFillRect86;
  }
  const tabTop = layout.contentBottom(vpTall);
  assert.ok(!fillRectCalls86.some((r) => r.y === tabTop + 1 && r.color === "rgba(255,255,255,0.78)"),
    "#86: no stark opaque white stripe at tabbar top+1");
  assert.ok(fillRectCalls86.some((r) => r.y === tabTop && r.h === 1),
    "SE128: clean subtle 1px hairline separates content from tabbar");

  // SE128: Clean Apple-light tabbar without redundant shadow/rim/divider clutter
  const tabFillRectLight = [];
  draw.fillRect = function (x, y, w, h, color) {
    tabFillRectLight.push({ x, y, w, h, color });
    return origFillRect86.call(this, x, y, w, h, color);
  };
  try {
    render.renderTabbar(vpTall, "collection", { onDarkStage: false });
  } finally {
    draw.fillRect = origFillRect86;
  }
  assert.equal(theme.phase, "light", "#88: stays Apple-style bright light theme");
  assert.ok(tabFillRectLight.some((r) => r.y === tabTop && r.h === 1), "SE128: bright tabbar paints clean 1px top hairline");

  // === #87: Share preview sheet makes the card dominant & much larger across tall/short/tiny viewports without overflow, keeping Psyche motto unchanged and buttons clickable ===
  for (const testVp of [vpTall, vpShort, vpTiny]) {
    const tag = `${testVp.width}x${testVp.height}`;
    for (const roleObj of [athena, psyche]) {
      const cardPaints = [];
      const origCardPaint = cardface.paint;
      cardface.paint = function (x, y, w, h, r, role, opts) {
        cardPaints.push({ x, y, w, h, r });
        return origCardPaint.call(this, x, y, w, h, r, role, opts);
      };
      let pv;
      try {
        store.openSharePreview(roleObj, "2026-12-25");
        pv = captureTextDraws(() => render.renderSharePreview(testVp, store.state));
      } finally {
        cardface.paint = origCardPaint;
        store.closeSharePreview();
      }
      assert.equal(cardPaints.length, 1, `#87 (${roleObj.id}, ${tag}): renders main preview card`);
      const card = cardPaints[0];
      const sheetZ = pv.res.find((z) => z.id === "share-sheet");
      const saveZ = pv.res.find((z) => z.id === "share-save");
      const closeZ = pv.res.find((z) => z.id === "share-close");
      assert.ok(sheetZ && saveZ && closeZ, `#87 (${roleObj.id}, ${tag}): sheet + save + close zones exposed`);
      const minExpectedCardH = testVp.height >= 667 ? 310 : 230;
      assert.ok(card.h >= minExpectedCardH,
        `#87 (${roleObj.id}, ${tag}): card is visually dominant & enlarged (cardH=${card.h} >= ${minExpectedCardH}, cardW=${card.w})`);
      assert.ok(card.h / sheetZ.rect.h >= 0.43,
        `#87 (${roleObj.id}, ${tag}): card occupies >= 43% of sheet height (${(card.h / sheetZ.rect.h * 100).toFixed(1)}%)`);
      assert.ok(card.x >= 0 && card.x + card.w <= layout.W && card.y >= sheetZ.rect.y,
        `#87 (${roleObj.id}, ${tag}): card stays inside sheet bounds`);
      assert.ok(saveZ.rect.y + saveZ.rect.h <= testVp.height && closeZ.rect.y + closeZ.rect.h <= testVp.height,
        `#87 (${roleObj.id}, ${tag}): save/close buttons never overflow viewport bottom`);
      assert.ok(saveZ.rect.y > card.y + card.h + 40,
        `#87 (${roleObj.id}, ${tag}): text + footer fit cleanly between card and buttons without overlap`);
      // Verify complete task & verbatim Psyche motto untouched
      const joined = pv.draws.map((d) => d.text).join("");
      assert.ok(joined.includes(roleLines.taskOf(roleObj.id)), `#87 (${roleObj.id}, ${tag}): today task stays intact`);
      if (roleObj.id === "psycheeros") {
        assert.ok(pv.draws.some((d) => d.text === "心有所向，行有所往。"), `#87 (psyche, ${tag}): Psyche Chinese motto verbatim untouched`);
        assert.ok(pv.draws.some((d) => d.text === "For the one who doesn't know."), `#87 (psyche, ${tag}): Psyche English motto verbatim untouched`);
      }
    }
  }

  assert.equal(getShadowBlurWrites(), 0, "#84-#88: zero shadowBlur writes");
});

test("Feedback #89-#94: mock-canvas fillText proof for exhausted video note across all screens, single collection count, compact share sheet, premium tabbar seam, dark detail stage, and small-text contrast", () => {
  const { vp: defaultVp, getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["theme", "layout", "starfield", "effects", "pag-reveal", "pack", "packview", "today-card", "share-card", "cardface", "render", "store", "app"]);
  const theme = require("../game/js/theme.js");
  const layout = require("../game/js/layout.js");
  const packview = require("../game/js/packview.js");
  const todayCard = require("../game/js/today-card.js");
  const cardface = require("../game/js/cardface.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  const roleLines = require("../game/js/role-lines.js");

  const athena = roles.find((r) => r.id === "athena");
  const psyche = roles.find((r) => r.id === "psycheeros");
  const offer9 = Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);
  const drawAt = { date: "2026-12-24", seed: "s89-1", role: athena, tasks: [], times: 2, seq: 1, source: "base" };
  const drawPe = { date: "2026-12-24", seed: "s89-2", role: psyche, tasks: [], times: 1, seq: 2, source: "ad" };

  const qExhaustedZero = { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0 };
  const qExhaustedRem = { base: 1, adGrants: 2, adMax: 2, holiday: 1, cap: 3, used: 3, remaining: 1 };
  const qAvailable = { base: 1, adGrants: 1, adMax: 2, holiday: 0, cap: 3, used: 2, remaining: 0 };

  function makeProbeCanvas(vpSpec) {
    let seq = 0;
    const events = [];
    const stack = [];
    const ctx = {
      fillStyle: "#000000",
      strokeStyle: "#000000",
      font: "400 14px sans-serif",
      textAlign: "left",
      textBaseline: "alphabetic",
      globalAlpha: 1,
      lineWidth: 1,
      globalCompositeOperation: "source-over",
      _clip: null,
      _lastRect: null,
      save() {
        stack.push({
          fillStyle: this.fillStyle,
          strokeStyle: this.strokeStyle,
          font: this.font,
          textAlign: this.textAlign,
          textBaseline: this.textBaseline,
          globalAlpha: this.globalAlpha,
          lineWidth: this.lineWidth,
          clip: this._clip,
        });
      },
      restore() {
        const s = stack.pop();
        if (s) {
          this.fillStyle = s.fillStyle;
          this.strokeStyle = s.strokeStyle;
          this.font = s.font;
          this.textAlign = s.textAlign;
          this.textBaseline = s.textBaseline;
          this.globalAlpha = s.globalAlpha;
          this.lineWidth = s.lineWidth;
          this._clip = s.clip;
        }
      },
      setTransform() {},
      translate() {},
      scale() {},
      rotate() {},
      transform() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      quadraticCurveTo() {},
      arc() {},
      rect(x, y, w, h) { this._lastRect = { x, y, w, h }; },
      clip() { if (this._lastRect) this._clip = this._lastRect; },
      clearRect() {},
      fillRect(x, y, w, h) {
        events.push({ seq: ++seq, op: "fillRect", x, y, w, h, fillStyle: this.fillStyle, alpha: this.globalAlpha });
      },
      fill() {
        events.push({ seq: ++seq, op: "fill", fillStyle: this.fillStyle, alpha: this.globalAlpha });
      },
      stroke() {
        events.push({ seq: ++seq, op: "stroke", strokeStyle: this.strokeStyle, lineWidth: this.lineWidth, alpha: this.globalAlpha });
      },
      drawImage() {},
      createLinearGradient(x0, y0, x1, y1) {
        const g = { kind: "linear", x0, y0, x1, y1, stops: [], addColorStop(p, col) { this.stops.push([p, col]); } };
        return g;
      },
      createRadialGradient(x0, y0, r0, x1, y1, r1) {
        const g = { kind: "radial", x0, y0, r0, x1, y1, r1, stops: [], addColorStop(p, col) { this.stops.push([p, col]); } };
        return g;
      },
      measureText(str) {
        const m = String(this.font || "").match(/(\d+(?:\.\d+)?)px/);
        const px = m ? parseFloat(m[1]) : 14;
        let width = 0;
        for (const ch of Array.from(String(str || ""))) width += ch.charCodeAt(0) <= 127 ? px * 0.56 : px;
        return { width };
      },
      fillText(text, x, y) {
        const m = String(this.font || "").match(/(\d+(?:\.\d+)?)px/);
        events.push({
          seq: ++seq,
          op: "fillText",
          text: String(text),
          x,
          y,
          size: m ? parseFloat(m[1]) : 14,
          color: this.fillStyle,
          alpha: this.globalAlpha,
          clip: this._clip ? { ...this._clip } : null,
        });
      },
    };
    return {
      width: vpSpec.width * 2,
      height: vpSpec.height * 2,
      events,
      reset() { seq = 0; events.length = 0; stack.length = 0; ctx.globalAlpha = 1; ctx._clip = null; },
      getContext: () => ctx,
    };
  }

  function installViewport(vpSpec) {
    env.setWx({
      getWindowInfo: () => ({
        windowWidth: vpSpec.width,
        windowHeight: vpSpec.height,
        screenWidth: vpSpec.width,
        screenHeight: vpSpec.height,
        pixelRatio: 2,
        safeArea: {
          top: vpSpec.safeTop,
          bottom: vpSpec.height - vpSpec.safeBottom,
          right: vpSpec.width - (vpSpec.safeRight || 0),
        },
      }),
      getStorageSync: () => "",
      setStorageSync: () => {},
      removeStorageSync: () => {},
      createCanvas: () => null,
    });
    env.refreshMetrics();
  }

  // === #89 [Priority, Round 3]: Real full-frame app.render + mock canvas fillText evidence across Today / Reveal / Pack / Ring ===
  const testViewports = [
    { name: "375x812", width: 375, height: 812, safeTop: 44, safeBottom: 34, safeRight: 0 },
    { name: "375x667", width: 375, height: 667, safeTop: 20, safeBottom: 0, safeRight: 0 },
    { name: "375x568", width: 375, height: 568, safeTop: 20, safeBottom: 0, safeRight: 0 },
  ];
  let clock = 100000;
  for (const tvp of testViewports) {
    installViewport(tvp);
    const probe = makeProbeCanvas(tvp);
    app.setCanvas(probe);
    const cTop = layout.contentTop(tvp);
    const cBot = layout.contentBottom(tvp);

    // Track tabbar draw seq & top Y
    let tabbarRange = { startSeq: 0, endSeq: 0, minFillY: Infinity };
    const origTabbar = render.renderTabbar;
    render.renderTabbar = function (vpArg, activeArg, optsArg) {
      tabbarRange = { startSeq: probe.events.length, endSeq: 0, minFillY: Infinity };
      const ret = origTabbar.call(this, vpArg, activeArg, optsArg);
      tabbarRange.endSeq = probe.events.length;
      for (let i = tabbarRange.startSeq; i < tabbarRange.endSeq; i++) {
        const ev = probe.events[i];
        if (ev.op === "fillRect" && ev.y < tabbarRange.minFillY) tabbarRange.minFillY = ev.y;
      }
      return ret;
    };

    try {
      // 1) Today page — 翻完状态 (remaining=0, adGrants=2), multi-draw + fusionable + holiday edge
      Object.assign(store.state, {
        tab: "today", status: "ready", date: "2026-12-24",
        draw: drawAt, drawsToday: [drawAt, drawPe], activeDrawIndex: 0, inPackFlow: false,
        fusion: { version: 1, roles: { athena: { plain: 2, holo: 0, effect: 0, seenTimes: 2 }, psycheeros: { plain: 1, holo: 0, effect: 0, seenTimes: 1 } } },
        quota: qExhaustedZero, anim: { kind: "" }, scroll: 0, selected: null, sharePreview: null, confirmModal: null, fusionCelebration: null,
      });
      // Advance past 220ms entry transition so steady-state alpha === 1
      clock += 1000;
      animation.withTime(clock, () => app.render(clock));
      probe.reset();
      clock += 400;
      animation.withTime(clock, () => app.render(clock));
      const tdFills = probe.events.filter((e) => e.op === "fillText");
      const tdBtn = tdFills.find((e) => e.text === "今日视频已用完");
      const tdCue = tdFills.find((e) => e.text.includes("往下划"));
      assert.ok(tdBtn, `#89/#101 today (${tvp.name}): fillText draws direct gray 今日视频已用完 button`);
      assert.ok(!tdFills.some((e) => e.text === "看视频再翻" || e.text === "今日视频次数已用完"), `#101 today (${tvp.name}): no indirect or duplicate copy`);
      assert.ok(tdBtn.size >= 11.5, `#89/#101 today (${tvp.name}): button fontSize ${tdBtn.size} >= 11.5`);
      assert.ok(tdBtn.alpha >= 0.9, `#89/#101 today (${tvp.name}): button steady-state alpha ${tdBtn.alpha} >= 0.9`);
      assert.ok(tdBtn.y >= cTop && tdBtn.y <= cBot - 2,
        `#89/#101 today (${tvp.name}): button y=${tdBtn.y} strictly inside [${cTop}, ${cBot - 2}]`);
      assert.ok(tabbarRange.minFillY >= cBot,
        `#89 today (${tvp.name}): dark-stage tabbar starts at y=${tabbarRange.minFillY} >= contentBottom (${cBot}), never overlaps button`);
      if (tdCue) {
        const cuePillTop = Math.round(tdCue.y - 13);
        assert.ok(cuePillTop >= tdBtn.y + 8, `#89/#101 today (${tvp.name}): scroll cue top (${cuePillTop}) does not cover button (${tdBtn.y})`);
      }
      const tdZonesRes = animation.withTime(clock, () => todayCard.render(tvp, store.state));
      assert.ok(!tdZonesRes.zones.some((z) => z.id === "watch-ad"), `#89 today (${tvp.name}): no watch-ad zone when exhausted`);

      // 2) Reveal screen — 翻完状态 (remaining=0, adGrants=2) AND remaining=1, adGrants=2
      for (const revCfg of [
        { quota: qExhaustedZero, inPackFlow: false, tag: "rem=0" },
        { quota: qExhaustedRem, inPackFlow: true, tag: "rem=1" },
      ]) {
        clock += 2000;
        Object.assign(store.state, {
          tab: "today", status: "ready", date: "2026-12-24",
          draw: drawAt, drawsToday: [drawAt], activeDrawIndex: 0, inPackFlow: revCfg.inPackFlow,
          quota: revCfg.quota, anim: { kind: "reveal", at: clock, series: "joy", moreLeft: revCfg.inPackFlow },
          selected: null, sharePreview: null, confirmModal: null, fusionCelebration: null,
        });
        probe.reset();
        const revT = clock + 460; // past focus/fade-in
        animation.withTime(revT, () => app.render(revT));
        const rvFills = probe.events.filter((e) => e.op === "fillText");
        const rvBtn = rvFills.find((e) => e.text === "今日视频已用完");
        const tabbarEndEv = probe.events[tabbarRange.endSeq - 1];
        assert.ok(rvBtn, `#89/#101 reveal ${revCfg.tag} (${tvp.name}): fillText draws direct gray 今日视频已用完 button`);
        assert.ok(!rvFills.some((e) => e.text === "看视频再翻" || e.text === "今日视频次数已用完"), `#101 reveal ${revCfg.tag} (${tvp.name}): no indirect or duplicate copy`);
        assert.ok(rvBtn.size >= 11.5 && rvBtn.alpha >= 0.9, `#89/#101 reveal ${revCfg.tag} (${tvp.name}): legible size=${rvBtn.size} alpha=${rvBtn.alpha}`);
        assert.ok(rvBtn.y >= cTop && rvBtn.y <= cBot - 2,
          `#89/#101 reveal ${revCfg.tag} (${tvp.name}): button y=${rvBtn.y} strictly inside contentBottom=${cBot}`);
        assert.ok(tabbarEndEv && rvBtn.seq > tabbarEndEv.seq,
          `#89/#101 reveal ${revCfg.tag} (${tvp.name}): button seq (${rvBtn.seq}) painted AFTER tabbar (${tabbarEndEv && tabbarEndEv.seq})`);
        // Quote text must stay strictly above action buttons on all viewports including 667 & 568
        const revQuoteSample = roleLines.revealOf(athena).slice(0, 6);
        const rvQuoteDraw = rvFills.find((e) => e.text.includes(revQuoteSample));
        if (rvQuoteDraw) {
          assert.ok(rvQuoteDraw.y < rvBtn.y - 18,
            `#89 reveal ${revCfg.tag} (${tvp.name}): quote line (${rvQuoteDraw.y}) stays clear above buttons (${rvBtn.y})`);
        }
        const rvZones = animation.withTime(revT, () => packview.render(tvp, store.state)).zones;
        assert.ok(!rvZones.some((z) => z.id === "watch-ad"), `#89 reveal ${revCfg.tag} (${tvp.name}): no watch-ad zone`);
      }

      // 3) Pack select screen — 翻完状态 (remaining=0, adGrants=2)
      clock += 2000;
      Object.assign(store.state, {
        tab: "today", status: "ready", date: "2026-12-24",
        draw: null, drawsToday: [], offer: offer9, inPackFlow: true,
        quota: qExhaustedZero, anim: { kind: "pack", at: clock, series: "joy" },
        selected: null, sharePreview: null, confirmModal: null, fusionCelebration: null,
      });
      animation.withTime(clock, () => app.render(clock));
      probe.reset();
      clock += 400;
      animation.withTime(clock, () => app.render(clock));
      const pkFills = probe.events.filter((e) => e.op === "fillText");
      const pkBtn = pkFills.find((e) => e.text === "今日视频已用完");
      const pkTabEnd = probe.events[tabbarRange.endSeq - 1];
      assert.ok(pkBtn, `#89/#101 pack (${tvp.name}): fillText draws direct gray 今日视频已用完 button`);
      assert.ok(!pkFills.some((e) => e.text === "看视频再翻" || e.text === "今日视频次数已用完"), `#101 pack (${tvp.name}): no indirect or duplicate copy`);
      assert.ok(pkBtn.size >= 11.5 && pkBtn.alpha >= 0.9, `#89/#101 pack (${tvp.name}): legible size=${pkBtn.size} alpha=${pkBtn.alpha}`);
      assert.ok(pkBtn.y >= cTop && pkBtn.y <= cBot - 2, `#89/#101 pack (${tvp.name}): button y=${pkBtn.y} strictly inside contentBottom=${cBot}`);
      assert.ok(pkTabEnd && pkBtn.seq > pkTabEnd.seq, `#89/#101 pack (${tvp.name}): button painted AFTER tabbar`);
      assert.ok(!animation.withTime(clock, () => packview.render(tvp, store.state)).zones.some((z) => z.id === "watch-ad"),
        `#89 pack (${tvp.name}): no watch-ad zone`);

      // 4) Ring screen — 翻完状态 (remaining=0, adGrants=2) AND remaining=1, adGrants=2
      for (const qRg of [qExhaustedZero, qExhaustedRem]) {
        clock += 2000;
        Object.assign(store.state, {
          tab: "today", status: "ready", date: "2026-12-24",
          draw: drawAt, drawsToday: [drawAt], offer: offer9, inPackFlow: true,
          quota: qRg, anim: { kind: "ring", at: clock, series: "joy" },
          selected: null, sharePreview: null, confirmModal: null, fusionCelebration: null,
        });
        animation.withTime(clock, () => app.render(clock));
        probe.reset();
        clock += 400;
        animation.withTime(clock, () => app.render(clock));
        const rgFills = probe.events.filter((e) => e.op === "fillText");
        const rgBtn = rgFills.find((e) => e.text === "今日视频已用完");
        const rgTabEnd = probe.events[tabbarRange.endSeq - 1];
        assert.ok(rgBtn, `#89/#101 ring rem=${qRg.remaining} (${tvp.name}): fillText draws direct gray 今日视频已用完 button`);
        assert.ok(!rgFills.some((e) => e.text === "看视频再翻" || e.text === "今日视频次数已用完"), `#101 ring rem=${qRg.remaining} (${tvp.name}): no indirect or duplicate copy`);
        assert.ok(rgBtn.size >= 11.5 && rgBtn.alpha >= 0.9, `#89/#101 ring rem=${qRg.remaining} (${tvp.name}): legible size=${rgBtn.size} alpha=${rgBtn.alpha}`);
        assert.ok(rgBtn.y >= cTop && rgBtn.y <= cBot - 2, `#89/#101 ring rem=${qRg.remaining} (${tvp.name}): button y=${rgBtn.y} inside contentBottom=${cBot}`);
        assert.ok(rgTabEnd && rgBtn.seq > rgTabEnd.seq, `#89/#101 ring rem=${qRg.remaining} (${tvp.name}): button painted AFTER tabbar`);
        assert.ok(!animation.withTime(clock, () => packview.render(tvp, store.state)).zones.some((z) => z.id === "watch-ad"),
          `#89 ring rem=${qRg.remaining} (${tvp.name}): no watch-ad zone`);
      }

      // 5) Non-exhausted (adGrants=1 < adMax=2): stays clickable everywhere, never falsely grayed
      clock += 2000;
      Object.assign(store.state, {
        tab: "today", status: "ready", date: "2026-12-24",
        draw: drawAt, drawsToday: [drawAt], activeDrawIndex: 0, inPackFlow: false,
        quota: qAvailable, anim: { kind: "" }, scroll: 0,
      });
      probe.reset();
      const avRes = animation.withTime(clock, () => todayCard.render(tvp, store.state));
      assert.ok(avRes.zones.some((z) => z.id === "watch-ad"), `#89 today (${tvp.name}): clickable watch-ad preserved when adGrants<2`);
      assert.ok(!probe.events.some((e) => e.op === "fillText" && (e.text === "今日视频已用完" || e.text === "今日视频次数已用完")),
        `#89/#101 today (${tvp.name}): no exhausted text when ad quota remains`);
    } finally {
      render.renderTabbar = origTabbar;
    }
  }

  // Restore standard 375x812 viewport for #90-#94 checks
  const vpStd = { width: 375, height: 812, safeTop: 44, safeBottom: 34, safeRight: 0 };
  installViewport(vpStd);
  const stdProbe = makeProbeCanvas(vpStd);
  app.setCanvas(stdProbe);

  // === #90: Collection count drawn strictly ONCE across 2/2, 1/2, 18/18, 5/18 (zero 已集齐 badge / zero duplicate 还差 / zero 收录) ===
  const all18 = Array.from({ length: 18 }, (_, i) => ({
    ...roles[i % roles.length], id: i < 2 ? roles[i].id : `r${i}`, name: `角色${i + 1}`, owned: true, days: 1, times: 1, tier: 1, level: 1,
  }));
  const colCases = [
    { name: "2/2", cards: roles.map((r) => ({ ...r, owned: true, days: 1, times: 1, tier: 1, level: 1 })), expected: "已收集 2/2", missing: 0 },
    { name: "1/2", cards: [{ ...athena, owned: true, days: 1, times: 1, tier: 1, level: 1 }, { ...psyche, owned: false, days: 0, times: 0, tier: 0, level: 0 }], expected: "已收集 1/2", missing: 1 },
    { name: "18/18", cards: all18, expected: "已收集 18/18", missing: 0 },
    { name: "5/18", cards: all18.map((c, idx) => ({ ...c, owned: idx < 5 })), expected: "已收集 5/18", missing: 13 },
  ];
  for (const cc of colCases) {
    clock += 1000;
    Object.assign(store.state, {
      tab: "collection", status: "ready", date: "2026-12-24",
      draw: drawAt, lastRoleId: "athena",
      collection: { cards: cc.cards, loading: false, error: "" },
      fusion: { version: 1, roles: {} },
      quota: qExhaustedZero, selected: null, anim: { kind: "" }, scroll: 0,
    });
    stdProbe.reset();
    animation.withTime(clock, () => app.render(clock));
    const texts = stdProbe.events.filter((e) => e.op === "fillText").map((e) => e.text);
    const ratioTexts = texts.filter((t) => /\d+\s*\/\s*\d+/.test(t));
    assert.deepEqual(ratioTexts, [cc.expected], `#90 collection (${cc.name}): x/N count rendered strictly once (${JSON.stringify(ratioTexts)})`);
    assert.ok(!texts.some((t) => t === "已集齐" || /已集齐\s*\d/.test(t)), `#90 collection (${cc.name}): no duplicate 已集齐 badge`);
    assert.ok(!texts.some((t) => t.includes("收录")), `#90 collection (${cc.name}): no duplicate 收录 count`);
    const missingHits = texts.filter((t) => t.includes("还差"));
    assert.ok(missingHits.length <= (cc.missing > 0 ? 1 : 0), `#90 collection (${cc.name}): 还差 count appears at most once (${JSON.stringify(missingHits)})`);
  }

  // === #91: Share preview sheet eliminates large empty white void while keeping card dominant (#87 intact) ===
  for (const roleObj of [athena, psyche]) {
    let paintedCard = null;
    const origCardPaint91 = cardface.paint;
    cardface.paint = function (x, y, w, h, r, role, opts) {
      paintedCard = { x, y, w, h };
      return origCardPaint91.call(this, x, y, w, h, r, role, opts);
    };
    stdProbe.reset();
    let zones91;
    try {
      store.openSharePreview(roleObj, "2026-12-25");
      zones91 = render.renderSharePreview(vpStd, store.state);
    } finally {
      cardface.paint = origCardPaint91;
      store.closeSharePreview();
    }
    const shZ = zones91.find((z) => z.id === "share-sheet").rect;
    const svZ = zones91.find((z) => z.id === "share-save").rect;
    const pvTexts = stdProbe.events.filter((e) => e.op === "fillText");
    const pvFooter = pvTexts.find((e) => e.text.includes("希腊神话"));
    const bodyTexts = pvTexts.filter((e) => e.y > paintedCard.y + paintedCard.h && e.y < pvFooter.y);
    const maxBodyY = Math.max(...bodyTexts.map((e) => e.y));
    assert.ok(paintedCard.h / shZ.h >= 0.55, `#91 (${roleObj.id}): card dominates compact sheet (${(paintedCard.h / shZ.h * 100).toFixed(1)}% >= 55%)`);
    assert.ok(shZ.y >= 150, `#91 (${roleObj.id}): sheet height fits content tightly on 812px (sheetY=${shZ.y} >= 150, no giant blank void)`);
    assert.ok(pvFooter.y - maxBodyY <= 34, `#91 (${roleObj.id}): compact gap between body and footer (${pvFooter.y - maxBodyY}px <= 34px)`);
    assert.ok(svZ.y - pvFooter.y <= 16, `#91 (${roleObj.id}): compact gap between footer and buttons (${svZ.y - pvFooter.y}px <= 16px)`);
  }

  // === SE128: Minimal bright tabbar + clean pure light detail sheet (#125) ===
  assert.equal(theme.phase, "light", "#92: keeps Apple bright light theme");
  stdProbe.reset();
  render.renderTabbar(vpStd, "collection", { onDarkStage: false });
  const tabTopStd = layout.contentBottom(vpStd);
  const tabLightFillRects = stdProbe.events.filter((e) => e.op === "fillRect");
  assert.ok(tabLightFillRects.some((r) => r.y === tabTopStd && r.h === 1),
    "SE128: light tabbar renders clean 1px top hairline");

  const sheetState93 = {
    tab: "collection", status: "ready", date: "2026-12-25",
    collection: { cards: [{ ...psyche, owned: true, days: 1, times: 2, tier: 1, level: 1 }], loading: false, error: "" },
    selected: { ...psyche, owned: true, days: 1, times: 2, tier: 1, level: 1 },
    fusion: { version: 1, roles: { psycheeros: { plain: 2, holo: 0, effect: 0, seenTimes: 2, displayTier: 1 } } },
    sheetScroll: 0, sheetScrollMax: 0, anim: { kind: "" },
  };
  const sheetGrads93 = [];
  const origGradRect93 = draw.fillGradientRect;
  draw.fillGradientRect = function (x, y, w, h, colors, angle, radius) {
    sheetGrads93.push({ x, y, w, h, colors: Array.isArray(colors) ? colors.slice() : [] });
    return origGradRect93.call(this, x, y, w, h, colors, angle, radius);
  };
  stdProbe.reset();
  try {
    render.renderSheet(vpStd, sheetState93);
  } finally {
    draw.fillGradientRect = origGradRect93;
  }
  assert.ok(
    !sheetGrads93.some((g) => g.colors.includes(theme.stageDeepTop)),
    "SE128/#125: detail sheet uses pure light gallery surface without dark stage"
  );
  const sheetTexts93 = stdProbe.events.filter((e) => e.op === "fillText");
  const closeTxt93 = sheetTexts93.find((e) => e.text === "关闭");
  assert.ok(closeTxt93 && closeTxt93.color === theme.text, "SE128/#125: detail sheet close control uses readable dark ink on light surface");
  assert.ok(
    !stdProbe.events.some((e) => e.op === "stroke" && e.strokeStyle === theme.stageMotifGold),
    "SE128/#125: detail sheet omits repetitive gold motif clutter"
  );
  render.renderSheet(vpStd, { ...sheetState93, selected: null });

  // === #94: Surface consistency & small-text contrast ratio audit (no faded low-contrast gray) ===
  function hexLuminance(hex) {
    const m = String(hex || "").match(/^#([0-9a-f]{6})$/i);
    if (!m) return null;
    const vals = [0, 2, 4].map((o) => {
      const s = parseInt(m[1].slice(o, o + 2), 16) / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * vals[0] + 0.7152 * vals[1] + 0.0722 * vals[2];
  }
  function contrastRatio(fg, bg) {
    const l1 = hexLuminance(fg), l2 = hexLuminance(bg);
    if (l1 == null || l2 == null) return 0;
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  for (const [name, fg] of [
    ["muted", theme.muted],
    ["faint", theme.faint],
    ["disabledText", theme.disabledText],
    ["disabledNote", theme.disabledNote],
    ["tabInactiveText", theme.tabInactiveText],
    ["ghostText", theme.ghostText],
  ]) {
    const ratio = contrastRatio(fg, "#e6f2ef");
    assert.ok(ratio >= 4.5, `#94 light small text ${name} (${fg}) contrast ${ratio.toFixed(2)} >= 4.5`);
  }
  for (const [name, fg] of [
    ["stageGoldText", theme.stageGoldText],
    ["stageKickerText", theme.stageKickerText],
    ["stageBodyText", theme.stageBodyText],
    ["stageMutedText", theme.stageMutedText],
    ["disabledDarkNote", theme.disabledDarkNote],
  ]) {
    const ratio = contrastRatio(fg, theme.stageDeepMid);
    assert.ok(ratio >= 7.0, `#94 dark stage text ${name} (${fg}) contrast ${ratio.toFixed(2)} >= 7.0`);
  }

  // Restore default wx mock & verify zero shadowBlur writes
  installViewport(defaultVp);
  assert.equal(getShadowBlurWrites(), 0, "#89-#94: zero shadowBlur writes");
});

test("Feedback #95-#100: real 2026-12-25 playthrough exhausted note in initial viewport, warm tomorrow copy, detail-sheet background count dedup, tabbar seam fusion, share bottom hierarchy, and premium bright outer chrome", async () => {
  const { getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["env", "api", "theme", "layout", "starfield", "effects", "pag-reveal", "pack", "packview", "today-card", "share-card", "role-art", "cardface", "render", "store", "app"]);
  const env = require("../game/js/env.js");
  const theme = require("../game/js/theme.js");
  const layout = require("../game/js/layout.js");
  const animation = require("../game/js/animation.js");
  const draw = require("../game/js/draw.js");
  const todayCard = require("../game/js/today-card.js");
  const packview = require("../game/js/packview.js");
  const shareCard = require("../game/js/share-card.js");
  const roleLines = require("../game/js/role-lines.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  const fs = require("node:fs");
  const path = require("node:path");
  const roles = require("../shared/roles.json").roles;
  const { createPreviewAPI } = await import("../web/preview-api.js");

  // === #95 [Priority, Round 4]: REAL preview-api + store 2026-12-25 holiday playthrough ===
  const mem = new Map();
  const previewStorage = { getItem: (k) => mem.get(k) || null, setItem: (k, v) => mem.set(k, v) };
  const previewApi = createPreviewAPI(roles, { storage: previewStorage, getToday: () => "2026-12-25" });

  let curVp = { width: 390, height: 844, safeTop: 16, safeBottom: 12 };
  const wxStorage = {};
  const realWx = {
    getStorageSync: (k) => wxStorage[k] || "",
    setStorageSync: (k, v) => { wxStorage[k] = String(v); },
    removeStorageSync: (k) => { delete wxStorage[k]; },
    login: (o) => o.success({ code: "se95-real" }),
    request: (o) => o.success(previewApi.request(o.method || "GET", o.url, o.data)),
    getWindowInfo: () => ({
      windowWidth: curVp.width, windowHeight: curVp.height,
      screenWidth: curVp.width, screenHeight: curVp.height,
      pixelRatio: 2,
      safeArea: { top: curVp.safeTop, bottom: curVp.height - curVp.safeBottom, right: curVp.width },
    }),
    getSystemInfoSync: () => realWx.getWindowInfo(),
    createCanvas: () => null,
    showToast: () => {},
    vibrateShort: () => {},
    onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {},
  };
  env.setWx(realWx);
  env.refreshMetrics();

  function makeSpyCanvas(vpObj) {
    const events = [];
    let seq = 0;
    const stateStack = [];
    const ctx = {
      font: "12px sans-serif", fillStyle: "#000", strokeStyle: "#000", lineWidth: 1,
      globalAlpha: 1, textAlign: "left", textBaseline: "alphabetic", globalCompositeOperation: "source-over",
      save() { stateStack.push({ globalAlpha: this.globalAlpha, fillStyle: this.fillStyle, font: this.font }); },
      restore() { const s = stateStack.pop(); if (s) Object.assign(this, s); },
      setTransform() {}, transform() {}, translate() {}, scale() {}, rotate() {},
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, bezierCurveTo() {}, arc() {}, rect() {},
      clip() {}, stroke() {}, fill() {}, clearRect() {}, drawImage() {},
      createLinearGradient(x0, y0, x1, y1) {
        const stops = [];
        return { kind: "linear", x0, y0, x1, y1, stops, addColorStop(o, c) { stops.push([o, c]); } };
      },
      createRadialGradient(x0, y0, r0, x1, y1, r1) {
        const stops = [];
        return { kind: "radial", x0, y0, r0, x1, y1, r1, stops, addColorStop(o, c) { stops.push([o, c]); } };
      },
      measureText(t) {
        const m = String(this.font).match(/(\d+(?:\.\d+)?)px/);
        const px = m ? parseFloat(m[1]) : 12;
        return { width: String(t).length * px };
      },
      fillRect(x, y, w, h) {
        events.push({ seq: ++seq, op: "fillRect", x, y, w, h, fillStyle: this.fillStyle, alpha: this.globalAlpha });
      },
      fillText(t, x, y) {
        const m = String(this.font).match(/(\d+(?:\.\d+)?)px/);
        events.push({
          seq: ++seq, op: "fillText", text: String(t), x, y,
          size: m ? parseFloat(m[1]) : 12, color: String(this.fillStyle), alpha: this.globalAlpha,
        });
      },
    };
    return {
      width: Math.round(vpObj.width * 2),
      height: Math.round(vpObj.height * 2),
      events,
      reset() { events.length = 0; seq = 0; },
      getContext: () => ctx,
    };
  }

  let probe = makeSpyCanvas(curVp);
  app.setCanvas(probe);

  // Execute the REAL 2026-12-25 playthrough (base 1 + holiday 1 + ad 1 + ad 1 = 4 draws -> remaining=0, adGrants=2)
  await store.loadToday({ nowDate: "2026-12-25" });
  assert.deepEqual(store.state.quota, { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 0, remaining: 2 },
    "#95 real initial 2026-12-25 quota");
  store.chooseSeries("joy");
  store.enterTear();
  store.openPack();
  store.enterRing();
  // Draw 1 (base)
  store.flipCard(store.state.offer[0].id, 0);
  await store.confirmPick();
  store.finishReveal();
  // Draw 2 (holiday)
  store.flipCard(store.state.offer[1].id, 1);
  await store.confirmPick();
  store.finishReveal();
  assert.equal(store.state.quota.remaining, 0);
  assert.equal(store.state.quota.adGrants, 0);
  assert.equal(store.canWatchAd(store.state.quota), true, "#95 before ads: watch-ad remains clickable");
  // Watch ad 1 & Draw 3
  const ad1 = await store.watchAdForQuota({ mockDelayMs: 0 });
  assert.equal(ad1.ok, true);
  store.flipCard(store.state.offer[2].id, 2);
  await store.confirmPick();
  store.finishReveal();
  // Watch ad 2 & Draw 4
  const ad2 = await store.watchAdForQuota({ mockDelayMs: 0 });
  assert.equal(ad2.ok, true);
  store.flipCard(store.state.offer[3].id, 3);
  await store.confirmPick();
  store.finishReveal();

  // Verify real exhausted store state after all 4 draws on 2026-12-25
  assert.deepEqual(store.state.quota, { base: 1, adGrants: 2, adMax: 2, holiday: 1, cap: 3, used: 4, remaining: 0 },
    "#95 real exhausted 2026-12-25 quota");
  assert.equal(store.stage(), "", "#95 landed on Today page");
  assert.equal(store.state.scroll, 0, "#95 initial Today scroll === 0");
  assert.equal(store.state.drawsToday.length, 4, "#95 drawsToday has 4 real draws");

  // Verify across real desktop / mobile / extreme-short browser viewports at scroll=0
  const realViewports = [
    { name: "web-390x844", width: 390, height: 844, safeTop: 16, safeBottom: 12 },
    { name: "web-390x620", width: 390, height: 620, safeTop: 16, safeBottom: 12 },
    { name: "wx-375x812", width: 375, height: 812, safeTop: 44, safeBottom: 34 },
    { name: "wx-375x667", width: 375, height: 667, safeTop: 20, safeBottom: 0 },
    { name: "short-390x440", width: 390, height: 440, safeTop: 16, safeBottom: 12 },
  ];
  let clock = 20000;
  for (const rvp of realViewports) {
    curVp = rvp;
    env.refreshMetrics();
    probe = makeSpyCanvas(rvp);
    app.setCanvas(probe);
    const vp = env.viewport();
    const tabbarTop = layout.contentBottom(vp);
    store.state.scroll = 0;

    clock += 1000;
    animation.withTime(clock, () => app.render(clock));
    probe.reset();
    clock += 400;
    animation.withTime(clock, () => app.render(clock));

    const fills = probe.events.filter((e) => e.op === "fillText");
    const disBtn = fills.find((e) => e.text === "今日视频已用完");
    assert.ok(disBtn, `#95/#101 (${rvp.name}): scroll=0 draws direct gray 今日视频已用完 button`);
    assert.ok(!fills.some((e) => e.text === "看视频再翻" || e.text === "今日视频次数已用完"),
      `#101 (${rvp.name}): no indirect 看视频再翻 or duplicate 今日视频次数已用完`);
    assert.ok(disBtn.size >= 11.5, `#95/#101 (${rvp.name}): button fontSize ${disBtn.size} >= 11.5`);
    assert.ok(disBtn.alpha >= 0.9, `#95/#101 (${rvp.name}): button alpha ${disBtn.alpha} >= 0.9`);
    assert.ok(disBtn.y >= 0 && disBtn.y < tabbarTop,
      `#95/#101 (${rvp.name}): button baseline y=${disBtn.y.toFixed(1)} strictly inside initial viewport [0, ${tabbarTop.toFixed(1)})`);
    const zones95 = animation.withTime(clock, () => todayCard.render(vp, store.state)).zones;
    assert.ok(!zones95.some((z) => z.id === "watch-ad"), `#95 (${rvp.name}): gray watch-ad has no clickable zone`);
  }

  // Reload from preview local storage (simulating refresh on 4173) -> still exhausted and visible at scroll=0
  curVp = { width: 390, height: 844, safeTop: 16, safeBottom: 12 };
  env.refreshMetrics();
  probe = makeSpyCanvas(curVp);
  app.setCanvas(probe);
  await store.loadToday({ nowDate: "2026-12-25" });
  const vp844 = env.viewport();
  clock += 1000;
  animation.withTime(clock, () => app.render(clock));
  probe.reset();
  clock += 400;
  animation.withTime(clock, () => app.render(clock));
  const refreshedBtn = probe.events.find((e) => e.op === "fillText" && e.text === "今日视频已用完");
  const refreshedTomorrow = probe.events.find((e) => e.op === "fillText" && e.text === "明天再来遇见新的自己");
  assert.ok(refreshedBtn && refreshedBtn.y >= 0 && refreshedBtn.y < layout.contentBottom(vp844),
    "#95/#101 after refresh: 今日视频已用完 visible in initial viewport");
  assert.ok(refreshedTomorrow, "#96 today exhausted pill uses warm copy 明天再来遇见新的自己");

  // === #96: Collection tomorrow copy uses 「明天再来遇见新的自己」 without system phrasing 「明日目标：」 ===
  await store.loadCollection();
  store.setTab("collection");
  clock += 1000;
  animation.withTime(clock, () => app.render(clock));
  probe.reset();
  clock += 400;
  animation.withTime(clock, () => app.render(clock));
  const col96Texts = probe.events.filter((e) => e.op === "fillText").map((e) => e.text);
  assert.ok(col96Texts.some((t) => t.includes("明天再来遇见新的自己")), "#96 collection panel uses 明天再来遇见新的自己");
  assert.ok(!col96Texts.some((t) => t.includes("明日目标：")), "#96 collection panel drops system copy 明日目标：");

  // === #97: Detail sheet background count dedup (background layer omits x/N, tier×N, and encounter counts while sheet is open) ===
  store.selectCard(store.state.collection.cards[0]);
  clock += 1000;
  animation.withTime(clock, () => app.render(clock));
  probe.reset();
  clock += 400;
  animation.withTime(clock, () => app.render(clock));
  const sheetRect97 = layout.sheetRect(vp844);
  const allSheetOpenTexts = probe.events.filter((e) => e.op === "fillText");
  const aboveSheetTexts = allSheetOpenTexts.filter((e) => e.y < sheetRect97.y).map((e) => e.text);
  assert.ok(!aboveSheetTexts.some((t) => /已收集\s*\d+\/\d+/.test(t)),
    `#97: background layer omits 已收集 x/N while detail sheet is open (got ${JSON.stringify(aboveSheetTexts)})`);
  assert.ok(!aboveSheetTexts.some((t) => /×\d+/.test(t)),
    `#97: background cards omit tier ×N count while detail sheet is open (got ${JSON.stringify(aboveSheetTexts)})`);
  const encounterCount = allSheetOpenTexts.filter((e) => e.text.includes("当过") && e.text.includes("抽到")).length;
  assert.equal(encounterCount, 1, `#97: encounter count rendered strictly once inside detail sheet (got ${encounterCount})`);
  store.closeSelected();

  // === SE128: Clean minimal tabbar rim (single subtle 1px hairline) ===
  probe.reset();
  render.renderTabbar(vp844, "today", { onDarkStage: true });
  const darkTabTop = layout.contentBottom(vp844);
  const darkRimRects = probe.events.filter((e) => e.op === "fillRect" && e.y === darkTabTop && e.h === 1);
  assert.equal(darkRimRects.length, 1, "SE128: tabbar paints clean single 1px hairline without stacked double lines");

  // === #99: Share card poster & preview sheet bottom task + prominent brand/role headline (Psyche motto intact!) ===
  assert.equal(roleLines.mottoOf("psycheeros"), "For the one who doesn't know. 心有所向，行有所往。",
    "#99 red line: Psyche fixed motto untouched");
  for (const roleObj of roles) {
    const posterCanvas = makeSpyCanvas({ width: 375, height: 590 });
    shareCard.renderSharePoster(posterCanvas, shareCard.shareContentOf(roleObj, "2026-12-25"), null);
    const pTexts = posterCanvas.events.filter((e) => e.op === "fillText");
    const roleHead = pTexts.find((e) => e.text === roleObj.name && e.y > 600);
    const brandHead = pTexts.find((e) => e.text.includes(shareCard.BRAND_FOOTER));
    const taskLabel = pTexts.find((e) => e.text === "今日任务");
    assert.ok(roleHead && roleHead.size >= 46, `#99 poster (${roleObj.id}): large role headline (${roleHead && roleHead.size}px >= 46px)`);
    assert.ok(brandHead && brandHead.size >= 30, `#99 poster (${roleObj.id}): prominent brand headline (${brandHead && brandHead.size}px >= 30px)`);
    assert.ok(taskLabel, `#99 poster (${roleObj.id}): clear 今日任务 section visible`);

    probe.reset();
    store.openSharePreview(roleObj, "2026-12-25");
    render.renderSharePreview(vp844, store.state);
    store.closeSharePreview();
    const pvTexts = probe.events.filter((e) => e.op === "fillText");
    const pvRole = pvTexts.find((e) => e.text === roleObj.name);
    const pvBrand = pvTexts.find((e) => e.text.includes(shareCard.BRAND_FOOTER));
    assert.ok(pvRole && pvRole.size >= 19, `#99 preview (${roleObj.id}): prominent role headline (${pvRole && pvRole.size}px >= 19px)`);
    assert.ok(pvBrand && pvBrand.size >= 14, `#99 preview (${roleObj.id}): prominent brand headline (${pvBrand && pvBrand.size}px >= 14px)`);
  }

  // === SE128: Outer bright chrome without heavy backdrop-filter blur over live canvas ===
  assert.equal(theme.phase, "light", "#100: Apple bright light theme preserved");
  const cssSrc = fs.readFileSync(path.join(__dirname, "../web/style.css"), "utf8");
  assert.ok(!/\.phone-frame[\s\S]*backdrop-filter:\s*blur\(/.test(cssSrc), "SE128: web .phone-frame avoids expensive backdrop-filter blur over live canvas");
  assert.match(cssSrc, /\.phone-frame::after[\s\S]*linear-gradient\(90deg/, "#100: web .phone-frame bottom edge has subtle accent hairline");
  probe.reset();
  render.renderTabbar(vp844, "collection", { onDarkStage: false });
  const tabTop844Check = layout.contentBottom(vp844);
  assert.ok(
    probe.events.some((e) => e.op === "fillRect" && e.y === tabTop844Check && e.h === 1),
    "SE128: canvas white tabbar renders clean subtle 1px top hairline"
  );
  assert.equal(getShadowBlurWrites(), 0, "#95-#100: zero shadowBlur writes");
});

test("Feedback #101-#105: direct 今日视频已用完 button across all screens on real exhausted store state, stronger gold-teal tabbar with icons, share bottom large typography & weakened Psyche English, unclipped detail-sheet background cards, and premium white bottom bars", async () => {
  const { getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["env", "api", "theme", "layout", "starfield", "effects", "pag-reveal", "pack", "packview", "today-card", "share-card", "role-art", "cardface", "render", "store", "app"]);
  const env = require("../game/js/env.js");
  const theme = require("../game/js/theme.js");
  const layout = require("../game/js/layout.js");
  const animation = require("../game/js/animation.js");
  const todayCard = require("../game/js/today-card.js");
  const packview = require("../game/js/packview.js");
  const shareCard = require("../game/js/share-card.js");
  const roleLines = require("../game/js/role-lines.js");
  const roleArt = require("../game/js/role-art.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  const roles = require("../shared/roles.json").roles;
  const { createPreviewAPI } = await import("../web/preview-api.js");

  // === #101 [Priority]: REAL store + preview-api 2026-12-25 holiday playthrough ===
  const mem = new Map();
  const previewStorage = { getItem: (k) => mem.get(k) || null, setItem: (k, v) => mem.set(k, v) };
  const previewApi = createPreviewAPI(roles, { storage: previewStorage, getToday: () => "2026-12-25" });

  let curVp = { width: 390, height: 844, safeTop: 16, safeBottom: 12 };
  const wxStorage = {};
  const realWx = {
    getStorageSync: (k) => wxStorage[k] || "",
    setStorageSync: (k, v) => { wxStorage[k] = String(v); },
    removeStorageSync: (k) => { delete wxStorage[k]; },
    login: (o) => o.success({ code: "se101-real" }),
    request: (o) => o.success(previewApi.request(o.method || "GET", o.url, o.data)),
    getWindowInfo: () => ({
      windowWidth: curVp.width, windowHeight: curVp.height,
      screenWidth: curVp.width, screenHeight: curVp.height,
      pixelRatio: 2,
      safeArea: { top: curVp.safeTop, bottom: curVp.height - curVp.safeBottom, right: curVp.width },
    }),
    getSystemInfoSync: () => realWx.getWindowInfo(),
    createCanvas: () => null,
    showToast: () => {},
    vibrateShort: () => {},
    onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {},
  };
  env.setWx(realWx);
  env.refreshMetrics();

  function makeSpyCanvas(vpObj) {
    const events = [];
    let seq = 0;
    const stateStack = [];
    const ctx = {
      font: "12px sans-serif", fillStyle: "#000", strokeStyle: "#000", lineWidth: 1,
      globalAlpha: 1, textAlign: "left", textBaseline: "alphabetic", globalCompositeOperation: "source-over",
      save() { stateStack.push({ globalAlpha: this.globalAlpha, fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, font: this.font }); },
      restore() { const s = stateStack.pop(); if (s) Object.assign(this, s); },
      setTransform() {}, transform() {}, translate() {}, scale() {}, rotate() {},
      beginPath() {}, closePath() {},
      moveTo(x, y) { events.push({ seq: ++seq, op: "moveTo", x, y }); },
      lineTo(x, y) { events.push({ seq: ++seq, op: "lineTo", x, y }); },
      quadraticCurveTo() {}, bezierCurveTo() {}, arc() {}, rect() {},
      clip() {}, stroke() { events.push({ seq: ++seq, op: "stroke", strokeStyle: this.strokeStyle, lineWidth: this.lineWidth }); },
      fill() { events.push({ seq: ++seq, op: "fill", fillStyle: this.fillStyle, alpha: this.globalAlpha }); },
      clearRect() {}, drawImage() {},
      createLinearGradient(x0, y0, x1, y1) {
        const stops = [];
        return { kind: "linear", x0, y0, x1, y1, stops, addColorStop(o, c) { stops.push([o, c]); } };
      },
      createRadialGradient(x0, y0, r0, x1, y1, r1) {
        const stops = [];
        return { kind: "radial", x0, y0, r0, x1, y1, r1, stops, addColorStop(o, c) { stops.push([o, c]); } };
      },
      measureText(t) {
        const m = String(this.font).match(/(\d+(?:\.\d+)?)px/);
        const px = m ? parseFloat(m[1]) : 12;
        return { width: String(t).length * px };
      },
      fillRect(x, y, w, h) {
        events.push({ seq: ++seq, op: "fillRect", x, y, w, h, fillStyle: this.fillStyle, alpha: this.globalAlpha });
      },
      fillText(t, x, y) {
        const m = String(this.font).match(/(\d+(?:\.\d+)?)px/);
        events.push({
          seq: ++seq, op: "fillText", text: String(t), x, y,
          size: m ? parseFloat(m[1]) : 12, color: String(this.fillStyle), alpha: this.globalAlpha,
        });
      },
    };
    return {
      width: Math.round(vpObj.width * 2),
      height: Math.round(vpObj.height * 2),
      events,
      reset() { events.length = 0; seq = 0; },
      getContext: () => ctx,
    };
  }

  let probe = makeSpyCanvas(curVp);
  app.setCanvas(probe);

  // Drive real 2026-12-25 holiday session: base(1) + holiday(1) + 2x adGrant(2) = 4 draws
  await store.loadToday({ nowDate: "2026-12-25" });
  store.chooseSeries("joy");
  store.enterTear();
  store.openPack();
  store.enterRing();
  // Draw 1 (base) & Draw 2 (holiday) -> non-exhausted state (remaining=0, adGrants=0 < adMax=2)
  store.flipCard(store.state.offer[0].id, 0);
  await store.confirmPick();
  store.finishReveal();
  store.flipCard(store.state.offer[1].id, 1);
  await store.confirmPick();
  store.finishReveal();
  assert.deepEqual(store.state.quota, { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 2, remaining: 0 },
    "#101 real non-exhausted state after 2 free draws (base+holiday)");

  // Verify non-exhausted real state keeps clickable 「看视频再翻」 without showing 「今日视频已用完」
  const vpAvail = env.viewport();
  const offerAvail = (Array.isArray(store.state.offer) && store.state.offer.length)
    ? store.state.offer
    : Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);
  let clock = 30000;
  for (const screen of [
    { name: "today", run: () => todayCard.render(vpAvail, { ...store.state, anim: { kind: "" }, scroll: 0 }) },
    { name: "reveal", run: () => packview.render(vpAvail, { ...store.state, anim: { kind: "reveal", at: clock - 500, series: "joy", moreLeft: false } }) },
    { name: "ring", run: () => packview.render(vpAvail, { ...store.state, offer: offerAvail, inPackFlow: true, anim: { kind: "ring", at: clock - 500, series: "joy" } }) },
    { name: "pack", run: () => packview.render(vpAvail, { ...store.state, offer: offerAvail, inPackFlow: true, anim: { kind: "pack", at: clock - 500, series: "joy" } }) },
  ]) {
    probe.reset();
    const res = animation.withTime(clock, screen.run);
    const fills = probe.events.filter((e) => e.op === "fillText");
    assert.ok(fills.some((e) => e.text === "看视频再翻"), `#101 non-exhausted (${screen.name}): keeps 看视频再翻`);
    assert.ok(!fills.some((e) => e.text === "今日视频已用完"), `#101 non-exhausted (${screen.name}): never shows 今日视频已用完`);
    assert.ok(res.zones.some((z) => z.id === "watch-ad"), `#101 non-exhausted (${screen.name}): keeps clickable watch-ad zone`);
  }

  // Complete both rewarded ads & remaining 2 draws -> REAL exhausted state
  const ad1 = await store.watchAdForQuota({ mockDelayMs: 0 });
  assert.equal(ad1.ok, true);
  store.flipCard(store.state.offer[2].id, 2);
  await store.confirmPick();
  store.finishReveal();
  const ad2 = await store.watchAdForQuota({ mockDelayMs: 0 });
  assert.equal(ad2.ok, true);
  store.flipCard(store.state.offer[3].id, 3);
  await store.confirmPick();
  store.finishReveal();

  assert.deepEqual(store.state.quota, { base: 1, adGrants: 2, adMax: 2, holiday: 1, cap: 3, used: 4, remaining: 0 },
    "#101 real exhausted 2026-12-25 quota (holiday=1, adGrants=2/2, used=4, remaining=0)");
  assert.equal(store.state.drawsToday.length, 4, "#101 real drawsToday length === 4");
  assert.equal(store.state.scroll, 0, "#101 Today starts at scroll === 0");

  // Verify ALL 4 screens on real exhausted state across web/wx/short viewports
  const viewports101 = [
    { name: "web-390x844", width: 390, height: 844, safeTop: 16, safeBottom: 12 },
    { name: "wx-375x812", width: 375, height: 812, safeTop: 44, safeBottom: 34 },
    { name: "wx-375x667", width: 375, height: 667, safeTop: 20, safeBottom: 0 },
    { name: "short-390x440", width: 390, height: 440, safeTop: 16, safeBottom: 12 },
  ];
  for (const rvp of viewports101) {
    curVp = rvp;
    env.refreshMetrics();
    probe = makeSpyCanvas(rvp);
    app.setCanvas(probe);
    const vp = env.viewport();
    const tabbarTop = layout.contentBottom(vp);

    // 1) Today page (real store.state via app.render at scroll=0)
    store.state.scroll = 0;
    clock += 1000;
    animation.withTime(clock, () => app.render(clock));
    probe.reset();
    clock += 400;
    animation.withTime(clock, () => app.render(clock));
    const tdFills = probe.events.filter((e) => e.op === "fillText");
    const tdDis = tdFills.find((e) => e.text === "今日视频已用完");
    const tdTom = tdFills.find((e) => e.text === "明天再来遇见新的自己");
    assert.ok(tdDis, `#101 today (${rvp.name}): button fillText === 今日视频已用完`);
    assert.ok(tdTom, `#101/#96 today (${rvp.name}): preserves 明天再来遇见新的自己`);
    assert.ok(!tdFills.some((e) => e.text === "看视频再翻" || e.text === "今日视频次数已用完"),
      `#101 today (${rvp.name}): zero 看视频再翻 or duplicate 今日视频次数已用完`);
    assert.ok(tdDis.size >= 11.5 && tdDis.alpha >= 0.9 && tdDis.y >= 0 && tdDis.y < tabbarTop && tdDis.x > 0 && tdDis.x < layout.W,
      `#101 today (${rvp.name}): fillText (${tdDis.x.toFixed(1)}, ${tdDis.y.toFixed(1)}) inside initial viewport [0, ${tabbarTop.toFixed(1)})`);
    assert.ok(!animation.withTime(clock, () => todayCard.render(vp, store.state)).zones.some((z) => z.id === "watch-ad"),
      `#101 today (${rvp.name}): zero watch-ad zone`);

    // 2) Reveal, 3) Ring, 4) Pack using the REAL exhausted store.state fields
    const savedAnim = store.state.anim;
    const savedOffer = store.state.offer;
    const savedInPack = store.state.inPackFlow;
    const offerReal = Array.isArray(savedOffer) && savedOffer.length ? savedOffer : Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);
    try {
      for (const sc of [
        { name: "reveal", anim: { kind: "reveal", at: clock, series: "joy", moreLeft: false } },
        { name: "ring", anim: { kind: "ring", at: clock, series: "joy" } },
        { name: "pack", anim: { kind: "pack", at: clock, series: "joy" } },
      ]) {
        store.state.offer = offerReal;
        store.state.inPackFlow = true;
        store.state.anim = sc.anim;
        const renderT = clock + 500;
        probe.reset();
        const res = animation.withTime(renderT, () => packview.render(vp, store.state));
        const scFills = probe.events.filter((e) => e.op === "fillText");
        const scDis = scFills.find((e) => e.text === "今日视频已用完");
        assert.ok(scDis, `#101 ${sc.name} (${rvp.name}): button fillText === 今日视频已用完`);
        assert.ok(!scFills.some((e) => e.text === "看视频再翻" || e.text === "今日视频次数已用完"),
          `#101 ${sc.name} (${rvp.name}): zero 看视频再翻 or duplicate 今日视频次数已用完`);
        assert.ok(scDis.size >= 11.5 && scDis.alpha >= 0.9 && scDis.y >= 0 && scDis.y < tabbarTop && scDis.x > 0 && scDis.x < layout.W,
          `#101 ${sc.name} (${rvp.name}): fillText (${scDis.x.toFixed(1)}, ${scDis.y.toFixed(1)}) inside [0, ${tabbarTop.toFixed(1)})`);
        assert.ok(!res.zones.some((z) => z.id === "watch-ad"), `#101 ${sc.name} (${rvp.name}): zero watch-ad zone`);
      }
    } finally {
      store.state.anim = savedAnim;
      store.state.offer = savedOffer;
      store.state.inPackFlow = savedInPack;
    }
  }

  // === #102 & #105: Stronger gold-teal tabbar with icons & active indicator + premium white bottom bars (collection & share) ===
  curVp = { width: 390, height: 844, safeTop: 16, safeBottom: 12 };
  env.refreshMetrics();
  probe = makeSpyCanvas(curVp);
  app.setCanvas(probe);
  const vp844 = env.viewport();
  const tabTop844 = layout.contentBottom(vp844);
  assert.equal(theme.phase, "light", "#102/#105: Apple bright light theme preserved");

  probe.reset();
  render.renderTabbar(vp844, "collection", { onDarkStage: false });
  const tabFills102 = probe.events.filter((e) => e.op === "fillText");
  const tabTodayLbl = tabFills102.find((e) => e.text === "今日");
  const tabColLbl = tabFills102.find((e) => e.text === "图鉴");
  assert.ok(tabTodayLbl && tabColLbl, "#102: both tab labels painted");
  assert.equal(tabColLbl.color, theme.tabActiveText, "#102: active tab uses deep teal contrast text");
  assert.equal(tabTodayLbl.color, theme.tabInactiveText, "#102: inactive tab uses readable dark slate text");
  assert.ok(probe.events.some((e) => e.op === "moveTo" && e.y > tabTop844 && e.y < tabColLbl.y),
    "#102: tabbar paints custom vector icons above labels");
  assert.ok(probe.events.some((e) => e.op === "fillRect" && e.y === tabTop844 && e.h === 1),
    "SE128: collection white tabbar has clean 1px top hairline");
  probe.reset();
  render.renderTabbar(vp844, "today", { onDarkStage: true });
  const darkRim102 = probe.events.filter((e) => e.op === "fillRect" && e.y === tabTop844 && e.h === 1);
  assert.equal(darkRim102.length, 1, "SE128: tabbar keeps single clean 1px hairline");

  // === #103 & #124: Share poster & preview sheet large bottom typography, readable Psyche English (motto verbatim untouched) ===
  assert.equal(roleLines.mottoOf("psycheeros"), "For the one who doesn't know. 心有所向，行有所往。",
    "#103 red line: Psyche fixed motto untouched");
  const psycheRole = roles.find((r) => r.id === "psycheeros");
  const athenaRole = roles.find((r) => r.id === "athena");

  const pePosterCanvas = makeSpyCanvas({ width: 375, height: 590 });
  shareCard.renderSharePoster(pePosterCanvas, shareCard.shareContentOf(psycheRole, "2026-12-25"), null);
  const pePosterTexts = pePosterCanvas.events.filter((e) => e.op === "fillText");
  const pePosterZh = pePosterTexts.find((e) => e.text === "心有所向，行有所往。");
  const pePosterEn = pePosterTexts.find((e) => e.text === "For the one who doesn't know.");
  const pePosterBrand = pePosterTexts.find((e) => e.text.includes(shareCard.BRAND_FOOTER));
  assert.ok(pePosterZh && pePosterZh.size >= 40, `#103 poster Psyche Chinese motto primary & large (${pePosterZh && pePosterZh.size}px)`);
  assert.ok(pePosterEn && pePosterEn.size >= 19 && pePosterEn.size <= 22 && pePosterEn.size < pePosterZh.size * 0.55,
    `#124 poster Psyche English clearly readable yet subordinate (${pePosterEn && pePosterEn.size}px vs ${pePosterZh && pePosterZh.size}px)`);
  assert.ok(pePosterBrand && pePosterBrand.size >= 34, `#103 poster brand large (${pePosterBrand && pePosterBrand.size}px)`);

  const atPosterCanvas = makeSpyCanvas({ width: 375, height: 590 });
  shareCard.renderSharePoster(atPosterCanvas, shareCard.shareContentOf(athenaRole, "2026-12-25"), null);
  const atPosterTask = atPosterCanvas.events.filter((e) => e.op === "fillText").find((e) => e.text.includes("最近拖着"));
  assert.ok(atPosterTask && atPosterTask.size >= 34, `#103 poster Athena task large & uncramped (${atPosterTask && atPosterTask.size}px)`);

  // Preview sheet: Psyche English readable + Athena task large + clean light bottom dock bar
  for (const rObj of [psycheRole, athenaRole]) {
    probe.reset();
    store.openSharePreview(rObj, "2026-12-25");
    render.renderSharePreview(vp844, store.state);
    store.closeSharePreview();
    const pvTexts = probe.events.filter((e) => e.op === "fillText");
    const pvBrand = pvTexts.find((e) => e.text.includes(shareCard.BRAND_FOOTER));
    assert.ok(pvBrand && pvBrand.size >= 15, `#103 preview (${rObj.id}): large brand headline (${pvBrand && pvBrand.size}px >= 15px)`);
    if (rObj.id === "psycheeros") {
      const pvZh = pvTexts.find((e) => e.text === "心有所向，行有所往。");
      const pvEn = pvTexts.find((e) => e.text === "For the one who doesn't know.");
      assert.ok(pvZh && pvZh.size >= 18, `#103 preview Psyche Chinese primary (${pvZh && pvZh.size}px)`);
      assert.ok(pvEn && pvEn.size >= 11 && pvEn.size <= 13 && pvEn.size < pvZh.size * 0.70, `#124 preview Psyche English clearly readable yet subordinate (${pvEn && pvEn.size}px vs ${pvZh && pvZh.size}px)`);
    } else {
      const pvAtTask = pvTexts.find((e) => e.text.includes("最近拖着"));
      assert.ok(pvAtTask && pvAtTask.size >= 15.5, `#103 preview Athena task large (${pvAtTask && pvAtTask.size}px)`);
    }
    const dockTopY = pvBrand.y - 19;
    const dockRects = probe.events.filter((e) => e.op === "fillRect");
    assert.ok(dockRects.some((r) => r.y === dockTopY && r.h === 1),
      `SE128 share sheet (${rObj.id}): bottom dock has clean 1px top hairline`);
  }

  // === #104: Detail sheet top background cards rendered complete & unclipped (2:3 ratio) while keeping #97 dedup ===
  await store.loadCollection();
  store.setTab("collection");
  store.selectCard(store.state.collection.cards[0]);
  for (const dvp of [
    { name: "web-390x844", width: 390, height: 844, safeTop: 16, safeBottom: 12, expectCards: true },
    { name: "wx-375x812", width: 375, height: 812, safeTop: 44, safeBottom: 34, expectCards: true },
    { name: "wx-375x667", width: 375, height: 667, safeTop: 20, safeBottom: 0, expectCards: false },
  ]) {
    curVp = dvp;
    env.refreshMetrics();
    probe = makeSpyCanvas(dvp);
    app.setCanvas(probe);
    const vp = env.viewport();
    const sheetR = layout.sheetRect(vp);
    const paintedBgRects = [];
    const origRoleArtPaint = roleArt.paint;
    roleArt.paint = function (rect, card, opts) {
      paintedBgRects.push({ rect: { ...rect }, id: card && card.id, opts: { ...(opts || {}) } });
      return origRoleArtPaint.call(this, rect, card, opts);
    };
    try {
      clock += 1000;
      animation.withTime(clock, () => app.render(clock));
      probe.reset();
      paintedBgRects.length = 0;
      clock += 400;
      animation.withTime(clock, () => app.render(clock));
    } finally {
      roleArt.paint = origRoleArtPaint;
    }
    if (dvp.expectCards) {
      assert.ok(paintedBgRects.length >= 2, `#104 (${dvp.name}): renders complete background cards above detail sheet (got ${paintedBgRects.length})`);
      for (const item of paintedBgRects) {
        const r = item.rect;
        assert.ok(r.y >= vp.safeTop + 60, `#104 (${dvp.name}): background card top (${r.y}) clears header (${vp.safeTop + 60})`);
        assert.ok(r.y + r.h <= sheetR.y - 8, `#104 (${dvp.name}): background card bottom (${r.y + r.h}) stays completely above sheet top (${sheetR.y}) — zero half-crop`);
        const ratio = r.w / r.h;
        assert.ok(Math.abs(ratio - 2 / 3) < 0.025, `#104 (${dvp.name}): background card keeps 2:3 aspect ratio (${ratio.toFixed(3)})`);
        assert.equal(item.opts.showBadgeCount, false, `#104/#97 (${dvp.name}): background card omits ×N badge count`);
        assert.equal(item.opts.caption, false, `#104/#97 (${dvp.name}): background card omits caption`);
      }
    } else {
      assert.equal(paintedBgRects.length, 0, `#104 (${dvp.name}): ultra-tight header-to-sheet gap omits background cards rather than half-cropping them`);
    }
    // #97 count dedup regression check
    const aboveTexts104 = probe.events.filter((e) => e.op === "fillText" && e.y < sheetR.y).map((e) => e.text);
    assert.ok(!aboveTexts104.some((t) => /已收集\s*\d+\/\d+/.test(t)), `#104/#97 (${dvp.name}): no 已收集 x/N above detail sheet`);
    assert.ok(!aboveTexts104.some((t) => /×\d+/.test(t)), `#104/#97 (${dvp.name}): no ×N count above detail sheet`);
  }
  store.closeSelected();
  assert.equal(getShadowBlurWrites(), 0, "#101-#105: zero shadowBlur writes");
});



test("Feedback #106-#110: real-path ad exhaustion sync (AD_LIMIT / migrated profile / multi-tab / partial & string quota), enlarged detail sheet card, larger share preview bottom dock, and unified premium light surfaces", async () => {
  const { getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["env", "api", "theme", "layout", "starfield", "effects", "pag-reveal", "pack", "packview", "today-card", "share-card", "role-art", "cardface", "render", "store", "app"]);
  const env = require("../game/js/env.js");
  const draw = require("../game/js/draw.js");
  const theme = require("../game/js/theme.js");
  const layout = require("../game/js/layout.js");
  const animation = require("../game/js/animation.js");
  const todayCard = require("../game/js/today-card.js");
  const packview = require("../game/js/packview.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  const roles = require("../shared/roles.json").roles;
  const { createPreviewAPI } = await import("../web/preview-api.js");

  let curVp = { width: 390, height: 844, safeTop: 16, safeBottom: 12 };
  const mem = new Map();
  const sharedStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  let activePreviewApi = createPreviewAPI(roles, { storage: sharedStorage, getToday: () => "2026-12-25" });

  const wxStorage = {};
  const fakeWx = {
    getStorageSync: (k) => wxStorage[k] || "",
    setStorageSync: (k, v) => { wxStorage[k] = String(v); },
    removeStorageSync: (k) => { delete wxStorage[k]; },
    login: (o) => o.success({ code: "se106-real" }),
    request: (o) => o.success(activePreviewApi.request(o.method || "GET", o.url, o.data)),
    getWindowInfo: () => ({
      windowWidth: curVp.width, windowHeight: curVp.height,
      screenWidth: curVp.width, screenHeight: curVp.height,
      pixelRatio: 2,
      safeArea: { top: curVp.safeTop, bottom: curVp.height - curVp.safeBottom, right: curVp.width },
    }),
    getSystemInfoSync: () => fakeWx.getWindowInfo(),
    createCanvas: () => null,
    showToast: () => {},
    vibrateShort: () => {},
    onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {},
  };
  env.setWx(fakeWx);
  env.refreshMetrics();

  function makeProbe(vpObj) {
    const events = [];
    const stack = [];
    const ctx = {
      font: "12px sans-serif", fillStyle: "#000", strokeStyle: "#000", lineWidth: 1,
      globalAlpha: 1, textAlign: "left", textBaseline: "alphabetic", globalCompositeOperation: "source-over",
      save() { stack.push({ globalAlpha: this.globalAlpha, fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, font: this.font }); },
      restore() { const s = stack.pop(); if (s) Object.assign(this, s); },
      setTransform() {}, transform() {}, translate() {}, scale() {}, rotate() {},
      beginPath() {}, closePath() {},
      moveTo(x, y) { events.push({ op: "moveTo", x, y }); },
      lineTo(x, y) { events.push({ op: "lineTo", x, y }); },
      quadraticCurveTo() {}, bezierCurveTo() {}, arc() {}, rect() {},
      clip() {},
      stroke() { events.push({ op: "stroke", strokeStyle: this.strokeStyle, lineWidth: this.lineWidth }); },
      fill() { events.push({ op: "fill", fillStyle: this.fillStyle, alpha: this.globalAlpha }); },
      clearRect() {}, drawImage() {},
      createLinearGradient(x0, y0, x1, y1) {
        const stops = [];
        return { kind: "linear", x0, y0, x1, y1, stops, addColorStop(o, c) { stops.push([o, c]); } };
      },
      createRadialGradient(x0, y0, r0, x1, y1, r1) {
        const stops = [];
        return { kind: "radial", x0, y0, r0, x1, y1, r1, stops, addColorStop(o, c) { stops.push([o, c]); } };
      },
      measureText(t) {
        const m = String(this.font).match(/(\d+(?:\.\d+)?)px/);
        const px = m ? parseFloat(m[1]) : 12;
        return { width: String(t).length * px };
      },
      fillRect(x, y, w, h) {
        events.push({ op: "fillRect", x, y, w, h, fillStyle: this.fillStyle, alpha: this.globalAlpha });
      },
      fillText(t, x, y) {
        const m = String(this.font).match(/(\d+(?:\.\d+)?)px/);
        events.push({ op: "fillText", text: String(t), x, y, size: m ? parseFloat(m[1]) : 12, color: String(this.fillStyle), alpha: this.globalAlpha });
      },
    };
    return { width: vpObj.width * 2, height: vpObj.height * 2, events, reset() { events.length = 0; }, getContext: () => ctx };
  }

  let probe = makeProbe(curVp);
  app.setCanvas(probe);
  const vp = env.viewport();
  const offer9 = Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);
  const sampleDraw = { date: "2026-12-25", seed: "s106", role: roles[0], tasks: [], times: 1, level: 1, seq: 1, source: "base" };

  function assertAllFourSurfaces(quotaObj, expectCanWatch, label, drawsList) {
    const drawsToday = (drawsList && drawsList.length) ? drawsList : [sampleDraw];
    const isHol = Number(quotaObj.holiday) > 0;
    const dateStr = isHol ? "2026-12-25" : "2026-12-24";
    const surfaces = [
      {
        name: "pack",
        run: () => animation.withTime(2000, () => packview.render(vp, {
          tab: "today", status: "ready", date: dateStr, offer: offer9, inPackFlow: true,
          drawsToday, draw: drawsToday[drawsToday.length - 1], quota: quotaObj, anim: { kind: "pack", at: 1800, series: "joy" },
        })),
      },
      {
        name: "ring",
        run: () => animation.withTime(2000, () => packview.render(vp, {
          tab: "today", status: "ready", date: dateStr, offer: offer9, inPackFlow: true,
          drawsToday, draw: drawsToday[drawsToday.length - 1], quota: quotaObj, ringSpin: 0, anim: { kind: "ring", at: 1800, series: "joy" },
        })),
      },
      {
        name: "reveal",
        run: () => animation.withTime(2600, () => packview.render(vp, {
          tab: "today", status: "ready", date: dateStr, offer: Number(quotaObj.remaining) > 0 ? offer9 : [],
          inPackFlow: Number(quotaObj.remaining) > 0, drawsToday, draw: drawsToday[drawsToday.length - 1],
          quota: quotaObj, anim: { kind: "reveal", at: 2000, series: "joy", moreLeft: Number(quotaObj.remaining) > 0 },
        })),
      },
      {
        name: "today",
        run: () => {
          todayCard.reset();
          return animation.withTime(3000, () => todayCard.render(vp, {
            tab: "today", status: "ready", date: dateStr, drawsToday, draw: drawsToday[drawsToday.length - 1],
            activeDrawIndex: drawsToday.length - 1, quota: quotaObj, anim: { kind: "" }, scroll: 0,
          }));
        },
      },
    ];
    for (const s of surfaces) {
      probe.reset();
      const res = s.run();
      const texts = probe.events.filter((e) => e.op === "fillText").map((e) => e.text);
      const hasWatchZone = res.zones.some((z) => z.id === "watch-ad");
      if (expectCanWatch) {
        assert.ok(!texts.includes("今日视频已用完"), `#106 ${label} (${s.name}): must not falsely show exhausted`);
        if (s.name !== "reveal" || Number(quotaObj.remaining) <= 0) {
          assert.ok(texts.includes("看视频再翻"), `#106 ${label} (${s.name}): shows clickable 看视频再翻`);
          assert.ok(hasWatchZone, `#106 ${label} (${s.name}): exposes watch-ad zone`);
        }
      } else {
        assert.ok(texts.includes("今日视频已用完"), `#106 ${label} (${s.name}): shows direct grayed 今日视频已用完`);
        assert.ok(!texts.includes("看视频再翻"), `#106 ${label} (${s.name}): never shows 看视频再翻 when cannot grant`);
        assert.ok(!hasWatchZone, `#106 ${label} (${s.name}): removes watch-ad zone when cannot grant`);
      }
    }
  }

  // === #106-A: Real preview-api Christmas sequence (base+holiday -> ad1 -> 3rd draw [rem=0, adGrants=1 still grantable!] -> ad2 -> 4th draw [exhausted]) ===
  await store.loadToday({ nowDate: "2026-12-25" });
  store.chooseSeries("joy"); store.enterTear(); store.openPack(); store.enterRing();
  store.flipCard(store.state.offer[0].id, 0); await store.confirmPick(); store.finishReveal();
  store.flipCard(store.state.offer[1].id, 1); await store.confirmPick(); store.finishReveal();
  await store.watchAdForQuota({ mockDelayMs: 0 });
  store.flipCard(store.state.offer[2].id, 2); await store.confirmPick(); store.finishReveal();
  assert.deepEqual(store.state.quota, { base: 1, adGrants: 1, adMax: 2, holiday: 1, cap: 3, used: 3, remaining: 0 });
  assertAllFourSurfaces(store.state.quota, true, "christmas rem=0 adGrants=1 used=3 (1 ad left)", store.state.drawsToday);

  await store.watchAdForQuota({ mockDelayMs: 0 });
  assert.equal(store.state.quota.adGrants, 2);
  assertAllFourSurfaces(store.state.quota, false, "christmas after 2nd ad grant (rem=1 adGrants=2)", store.state.drawsToday);
  store.flipCard(store.state.offer[3].id, 3); await store.confirmPick(); store.finishReveal();
  assertAllFourSurfaces(store.state.quota, false, "christmas after 4th draw (rem=0 adGrants=2)", store.state.drawsToday);

  // === #106-B: Real AD_LIMIT recovery path (stale client quota hits backend AD_LIMIT -> MUST flip immediately to 今日视频已用完 without watch-ad zone) ===
  store.state.quota = { base: 1, adGrants: 1, adMax: 2, holiday: 1, cap: 3, used: 3, remaining: 0 };
  const limitRes = await store.watchAdForQuota({ mockDelayMs: 0 });
  assert.equal(limitRes.ok, false, "#106-B: backend AD_LIMIT fails gracefully");
  assert.equal(store.canWatchAd(store.state.quota), false, "#106-B: AD_LIMIT immediately syncs store.state.quota to exhausted");
  assertAllFourSurfaces(store.state.quota, false, "after AD_LIMIT recovery", store.state.drawsToday);

  // === #106-C: Migrated / legacy preview-api localStorage profile missing adGrants while 4 holiday draws already exist ===
  const rawStored = JSON.parse(sharedStorage.getItem("roles.web-preview.v1"));
  rawStored.adGrants = {}; // simulate old/corrupted profile missing adGrants
  sharedStorage.setItem("roles.web-preview.v1", JSON.stringify(rawStored));
  activePreviewApi = createPreviewAPI(roles, { storage: sharedStorage, getToday: () => "2026-12-25" });
  await store.loadToday({ nowDate: "2026-12-25" });
  assert.equal(store.state.quota.adGrants, 2, "#106-C: preview-api reconciles missing adGrants from drawsToday");
  assertAllFourSurfaces(store.state.quota, false, "migrated profile missing adGrants", store.state.drawsToday);

  // === #106-D: Multi-tab localStorage sync + redraw reset ===
  const secondTabApi = createPreviewAPI(roles, { storage: sharedStorage, getToday: () => "2026-12-25" });
  assert.equal(secondTabApi.request("POST", "/api/draw/redraw", {}).statusCode, 200);
  // First tab's activePreviewApi MUST see the storage update from secondTabApi!
  await store.loadToday({ nowDate: "2026-12-25" });
  assert.equal(store.state.quota.adGrants, 0, "#106-D: redraw resets adGrants across tabs");
  assert.equal(store.state.quota.remaining, 2, "#106-D: holiday base+holiday restored");
  assertAllFourSurfaces(store.state.quota, true, "after redraw reset", []);

  // Watch 2 ads in secondTabApi -> first tab refreshes on foreground show (same day) -> sees exhausted!
  assert.equal(secondTabApi.request("POST", "/api/draw/ad-grant", {}).statusCode, 200);
  assert.equal(secondTabApi.request("POST", "/api/draw/ad-grant", {}).statusCode, 200);
  await store.refreshIfDayRolled({ forceFetch: true, nowDate: "2026-12-25" });
  assert.equal(store.state.quota.adGrants, 2, "#106-D: foreground refresh syncs same-day ad exhaustion");
  assertAllFourSurfaces(store.state.quota, false, "after foreground same-day quota sync", []);

  // === #106-E: Non-canonical / partial / string-typed / snake_case quota shapes ===
  assertAllFourSurfaces({ base: "1", adGrants: "1", adMax: "1", holiday: "0", cap: "2", used: "2", remaining: "0" }, false, "string-typed exhausted (adMax=1 cap=2)");
  assertAllFourSurfaces({ base: 1, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0 }, false, "missing adGrants normal day used=3 rem=0");
  assertAllFourSurfaces({ base: 1, adMax: 2, holiday: 1, cap: 3, used: 4, remaining: 0 }, false, "missing adGrants holiday used=4 rem=0");
  assertAllFourSurfaces({ base: 1, adMax: 2, holiday: 1, cap: 3, used: 2, remaining: 2 }, false, "missing adGrants holiday used=2 rem=2");
  assertAllFourSurfaces({ base: 1, ad_grants: 2, ad_max: 2, holiday: 0, cap: 3, used: 3, remaining: 0 }, false, "snake_case ad_grants=2");

  // === #108: Enlarged detail sheet card without clipping or overlapping tier row / close button (and #104 sheetRect intact) ===
  for (const vp108 of [
    { name: "375x812", width: 375, height: 812, safeTop: 44, safeBottom: 34 },
    { name: "390x844", width: 390, height: 844, safeTop: 16, safeBottom: 12 },
    { name: "375x667", width: 375, height: 667, safeTop: 20, safeBottom: 0 },
  ]) {
    const sh = layout.sheetRect(vp108);
    const cr = layout.sheetCardRect(vp108);
    const closeY = sh.y + sh.h - 46;
    const bodyBottom = closeY - 8;
    const tierTop = cr.y + cr.h + 24;
    const tierBottom = tierTop + 38;
    assert.equal(sh.h, 520, `#108/#104 (${vp108.name}): sheetRect height preserved`);
    assert.ok(cr.w >= 220 && cr.h >= 330, `#108 (${vp108.name}): sheet card enlarged (${cr.w}x${cr.h} >= 220x330 vs legacy 200x300)`);
    assert.ok(Math.abs(cr.w / cr.h - 2 / 3) < 0.015, `#108 (${vp108.name}): exact 2:3 ratio`);
    assert.ok(cr.y >= sh.y + 8, `#108 (${vp108.name}): card top stays inside sheet`);
    assert.ok(tierBottom <= bodyBottom - 4, `#108 (${vp108.name}): tier selector (${tierBottom}) clears bodyBottom (${bodyBottom}) without overlapping close button`);
  }

  // === #109: Larger, steadier share preview bottom dock & primary button ===
  const vpStd109 = { width: 375, height: 812, safeTop: 44, safeBottom: 34 };
  for (const roleObj of [roles[0], roles[1]]) {
    probe.reset();
    store.openSharePreview(roleObj, "2026-12-25");
    const sZones = render.renderSharePreview(vpStd109, store.state);
    store.closeSharePreview();
    const saveZ = sZones.find((z) => z.id === "share-save");
    const closeZ = sZones.find((z) => z.id === "share-close");
    const saveTxt = probe.events.find((e) => e.op === "fillText" && e.text === "保存并分享");
    assert.ok(saveZ && saveZ.rect.h >= 46, `#109 (${roleObj.id}): primary share button enlarged (h=${saveZ && saveZ.rect.h} >= 46)`);
    assert.ok(saveZ && saveZ.rect.w >= 200, `#109 (${roleObj.id}): primary share button wider & steadier (w=${saveZ && saveZ.rect.w} >= 200)`);
    assert.ok(closeZ && closeZ.rect.h >= 46, `#109 (${roleObj.id}): close button height matches primary`);
    assert.ok(saveTxt && saveTxt.size >= 14.5, `#109 (${roleObj.id}): larger share CTA font (${saveTxt && saveTxt.size}px >= 14.5px)`);
    const bottomPad = vpStd109.height - (saveZ.rect.y + saveZ.rect.h);
    assert.ok(bottomPad >= 18 && bottomPad <= 30, `#109 (${roleObj.id}): balanced safe-area bottom margin (${bottomPad}px)`);
  }

  // === #107 & #110: Unified premium light surface tokens & helper (zero shadowBlur, consistent across surfaces) ===
  assert.equal(theme.phase, "light", "#107/#110: bright light theme preserved");
  assert.equal(typeof draw.paintLightSurface, "function", "#110: shared draw.paintLightSurface helper exists");
  assert.ok(theme.surfaceTop && theme.surfaceMid && theme.surfaceBot && theme.surfaceBorder && theme.surfaceInnerGlow,
    "#110: theme exports unified light surface tokens");
  assert.equal(getShadowBlurWrites(), 0, "#106-#110: zero shadowBlur writes");
});


test("Feedback #111-#115: legacy localStorage quota exhausted:false reconciliation across all 4 surfaces, non-overlapping expanded detail intro & fusion, premium outer tabbar tray, readable weakened Psyche English, and light-surface small-text contrast", async () => {
  const { getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["env", "api", "theme", "layout", "starfield", "effects", "pag-reveal", "pack", "packview", "today-card", "share-card", "role-art", "cardface", "render", "store", "app"]);
  const env = require("../game/js/env.js");
  const draw = require("../game/js/draw.js");
  const theme = require("../game/js/theme.js");
  const layout = require("../game/js/layout.js");
  const animation = require("../game/js/animation.js");
  const todayCard = require("../game/js/today-card.js");
  const packview = require("../game/js/packview.js");
  const shareCard = require("../game/js/share-card.js");
  const roleLines = require("../game/js/role-lines.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  const roles = require("../shared/roles.json").roles;
  const { createPreviewAPI } = await import("../web/preview-api.js");

  let curVp = { width: 390, height: 844, safeTop: 16, safeBottom: 12 };
  const wxStorage = {};
  let activeApi = null;
  const fakeWx = {
    getStorageSync: (k) => wxStorage[k] || "",
    setStorageSync: (k, v) => { wxStorage[k] = String(v); },
    removeStorageSync: (k) => { delete wxStorage[k]; },
    login: (o) => o.success({ code: "se111-real" }),
    request: (o) => o.success(activeApi.request(o.method || "GET", o.url, o.data)),
    getWindowInfo: () => ({
      windowWidth: curVp.width, windowHeight: curVp.height,
      screenWidth: curVp.width, screenHeight: curVp.height,
      pixelRatio: 2,
      safeArea: { top: curVp.safeTop, bottom: curVp.height - curVp.safeBottom, right: curVp.width },
    }),
    getSystemInfoSync: () => fakeWx.getWindowInfo(),
    createCanvas: () => null,
    showToast: () => {},
    vibrateShort: () => {},
    onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {},
  };
  env.setWx(fakeWx);
  env.refreshMetrics();

  function makeSpy(vpObj, charW = 8) {
    const events = [];
    const stack = [];
    const ctx = {
      font: "12px sans-serif", fillStyle: "#000", strokeStyle: "#000", lineWidth: 1,
      globalAlpha: 1, textAlign: "left", textBaseline: "alphabetic", globalCompositeOperation: "source-over",
      save() { stack.push({ globalAlpha: this.globalAlpha, fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, font: this.font }); },
      restore() { const s = stack.pop(); if (s) Object.assign(this, s); },
      setTransform() {}, transform() {}, translate() {}, scale() {}, rotate() {},
      beginPath() {}, closePath() {},
      moveTo(x, y) { events.push({ op: "moveTo", x, y }); },
      lineTo(x, y) { events.push({ op: "lineTo", x, y }); },
      quadraticCurveTo() {}, bezierCurveTo() {}, arc() {}, rect() {},
      clip() {},
      stroke() { events.push({ op: "stroke", strokeStyle: this.strokeStyle, lineWidth: this.lineWidth }); },
      fill() { events.push({ op: "fill", fillStyle: this.fillStyle, alpha: this.globalAlpha }); },
      clearRect() {}, drawImage() {},
      createLinearGradient(x0, y0, x1, y1) {
        const stops = [];
        return { kind: "linear", x0, y0, x1, y1, stops, addColorStop(o, c) { stops.push([o, c]); } };
      },
      createRadialGradient(x0, y0, r0, x1, y1, r1) {
        const stops = [];
        return { kind: "radial", x0, y0, r0, x1, y1, r1, stops, addColorStop(o, c) { stops.push([o, c]); } };
      },
      measureText(t) {
        const m = String(this.font).match(/(\d+(?:\.\d+)?)px/);
        const px = m ? parseFloat(m[1]) : 12;
        return { width: String(t).length * (charW === "font" ? px : charW) };
      },
      fillRect(x, y, w, h) {
        events.push({ op: "fillRect", x, y, w, h, fillStyle: this.fillStyle, alpha: this.globalAlpha });
      },
      fillText(t, x, y) {
        const m = String(this.font).match(/(\d+(?:\.\d+)?)px/);
        const wm = String(this.font).match(/\b([4-9]00)\b/);
        events.push({
          op: "fillText", text: String(t), x, y,
          size: m ? parseFloat(m[1]) : 12,
          weight: wm ? wm[1] : "400",
          font: String(this.font),
          color: String(this.fillStyle),
          alpha: this.globalAlpha,
        });
      },
    };
    return { width: vpObj.width * 2, height: vpObj.height * 2, events, reset() { events.length = 0; }, getContext: () => ctx };
  }

  let spy = makeSpy(curVp);
  app.setCanvas(spy);
  const vp844 = env.viewport();
  const offer9 = Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);
  const d1 = { date: "2026-12-24", seed: "l1", role: roles[0], tasks: [], checkins: [], seq: 1 };
  const d2 = { date: "2026-12-24", seed: "l2", role: roles[1], tasks: [], checkins: [], seq: 2 };
  const d3 = { date: "2026-12-24", seed: "l3", role: roles[0], tasks: [], checkins: [], seq: 3 };

  function assertAllFourSurfaces111(quotaObj, expectCanWatch, label, drawsList, dateStr) {
    const drawsToday = (drawsList && drawsList.length) ? drawsList : [d1];
    const dStr = dateStr || (Number(quotaObj.holiday) > 0 ? "2026-12-25" : "2026-12-24");
    const normQ = layout.normalizeQuota(quotaObj, drawsToday) || quotaObj;
    const surfaces = [
      {
        name: "pack",
        run: () => animation.withTime(2000, () => packview.render(vp844, {
          tab: "today", status: "ready", date: dStr, offer: offer9, inPackFlow: true,
          drawsToday, draw: drawsToday[drawsToday.length - 1], quota: quotaObj, anim: { kind: "pack", at: 1800, series: "joy" },
        })),
      },
      {
        name: "ring",
        run: () => animation.withTime(2000, () => packview.render(vp844, {
          tab: "today", status: "ready", date: dStr, offer: offer9, inPackFlow: true,
          drawsToday, draw: drawsToday[drawsToday.length - 1], quota: quotaObj, ringSpin: 0, anim: { kind: "ring", at: 1800, series: "joy" },
        })),
      },
      {
        name: "reveal",
        run: () => animation.withTime(2600, () => packview.render(vp844, {
          tab: "today", status: "ready", date: dStr, offer: Number(normQ.remaining) > 0 ? offer9 : [],
          inPackFlow: Number(normQ.remaining) > 0, drawsToday, draw: drawsToday[drawsToday.length - 1],
          quota: quotaObj, anim: { kind: "reveal", at: 2000, series: "joy", moreLeft: Number(normQ.remaining) > 0 },
        })),
      },
      {
        name: "today",
        run: () => {
          todayCard.reset();
          return animation.withTime(3000, () => todayCard.render(vp844, {
            tab: "today", status: "ready", date: dStr, drawsToday, draw: drawsToday[drawsToday.length - 1],
            activeDrawIndex: drawsToday.length - 1, quota: quotaObj, anim: { kind: "" }, scroll: 0,
          }));
        },
      },
    ];
    for (const s of surfaces) {
      spy.reset();
      const res = s.run();
      const texts = spy.events.filter((e) => e.op === "fillText").map((e) => e.text);
      const hasWatchZone = res.zones.some((z) => z.id === "watch-ad");
      if (expectCanWatch) {
        assert.ok(!texts.includes("今日视频已用完"), `#111 ${label} (${s.name}): legal state must not falsely gray out`);
        if (s.name !== "reveal" || Number(normQ.remaining) <= 0) {
          assert.ok(texts.includes("看视频再翻"), `#111 ${label} (${s.name}): legal state keeps 看视频再翻`);
          assert.ok(hasWatchZone, `#111 ${label} (${s.name}): legal state keeps watch-ad zone`);
        }
      } else {
        assert.ok(texts.includes("今日视频已用完"), `#111 ${label} (${s.name}): exhausted state shows 今日视频已用完`);
        assert.ok(!texts.includes("看视频再翻"), `#111 ${label} (${s.name}): exhausted state hides 看视频再翻`);
        assert.ok(!hasWatchZone, `#111 ${label} (${s.name}): exhausted state removes watch-ad zone`);
      }
    }
  }

  // === #111-A: Legacy localStorage profiles with exhausted:false / adExhausted:false / canWatchAd:true ===
  const legacyProfiles = [
    {
      name: "legacy v1 single-draw + embedded flat quota (exhausted:false, adGrants:2, used:3, rem:0)",
      date: "2026-12-24",
      raw: {
        version: 1, visitor: "legacy-111-a", rounds: {},
        draws: { "2026-12-24": d1 },
        quota: { date: "2026-12-24", base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0, exhausted: false },
      },
      expectAdGrants: 2, expectRemaining: 0, expectCanWatch: false,
    },
    {
      name: "legacy v2 per-date quota map (strings, snake_case, exhausted:false, adExhausted:false, canWatchAd:true)",
      date: "2026-12-25",
      raw: {
        version: 2, visitor: "legacy-111-b", rounds: {},
        draws: { "2026-12-25": [{ ...d1, date: "2026-12-25" }] },
        quota: {
          "2026-12-25": { base: "1", ad_grants: "2", ad_max: "2", holiday: "1", cap: "3", used: "4", remaining: "0", exhausted: false, adExhausted: false, canWatchAd: true },
        },
      },
      expectAdGrants: 2, expectRemaining: 0, expectCanWatch: false,
    },
    {
      name: "legacy profile missing rounds (3 draws + adGrants:2 + quota.exhausted:false)",
      date: "2026-12-24",
      raw: {
        version: 2, visitor: "legacy-111-c",
        draws: { "2026-12-24": [d1, d2, d3] },
        adGrants: { "2026-12-24": 2 },
        quota: { exhausted: false, remaining: 0 },
      },
      expectAdGrants: 2, expectRemaining: 0, expectCanWatch: false,
    },
    {
      name: "legacy profile with top-level ad_grants snake_case string + exhausted:false",
      date: "2026-12-24",
      raw: {
        version: 2, visitor: "legacy-111-d", rounds: {},
        draws: { "2026-12-24": [d1] },
        ad_grants: { "2026-12-24": "2" },
        quota: { date: "2026-12-24", used: "3", remaining: "0", exhausted: false },
      },
      expectAdGrants: 2, expectRemaining: 0, expectCanWatch: false,
    },
    {
      name: "legal Christmas state (rem=0, adGrants=1, used=3, holiday=1, exhausted:false) MUST stay watchable",
      date: "2026-12-25",
      raw: {
        version: 2, visitor: "legacy-111-legal", rounds: {},
        draws: { "2026-12-25": [{ ...d1, date: "2026-12-25", source: "base" }, { ...d2, date: "2026-12-25", source: "holiday" }, { ...d3, date: "2026-12-25", source: "ad" }] },
        adGrants: { "2026-12-25": 1 },
        quota: { "2026-12-25": { base: 1, adGrants: 1, adMax: 2, holiday: 1, cap: 3, used: 3, remaining: 0, exhausted: false } },
      },
      expectAdGrants: 1, expectRemaining: 0, expectCanWatch: true,
    },
  ];

  for (const lp of legacyProfiles) {
    const mem = new Map([["roles.web-preview.v1", JSON.stringify(lp.raw)]]);
    const storage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k),
    };
    activeApi = createPreviewAPI(roles, { storage, getToday: () => lp.date });
    await store.loadToday({ nowDate: lp.date });
    assert.equal(store.state.quota.adGrants, lp.expectAdGrants, `#111 ${lp.name}: adGrants reconciled`);
    assert.equal(store.state.quota.remaining, lp.expectRemaining, `#111 ${lp.name}: remaining reconciled`);
    assert.equal(store.canWatchAd(store.state.quota, store.state.drawsToday), lp.expectCanWatch, `#111 ${lp.name}: store.canWatchAd matches`);
    // Verify stale exhausted:false is purged from persisted profile
    const savedProfile = JSON.parse(storage.getItem("roles.web-preview.v1"));
    assert.equal(savedProfile.quota, undefined, `#111 ${lp.name}: legacy quota field purged on migration`);
    assertAllFourSurfaces111(store.state.quota, lp.expectCanWatch, lp.name, store.state.drawsToday, lp.date);
    // Verify real ad-grant endpoint matches canWatchAd decision
    const grantAttempt = activeApi.request("POST", "/api/draw/ad-grant", {});
    if (lp.expectCanWatch) {
      assert.equal(grantAttempt.statusCode, 200, `#111 ${lp.name}: legal state really grants ad`);
    } else {
      assert.equal(grantAttempt.statusCode, 400, `#111 ${lp.name}: exhausted state rejected by ad-grant`);
      assert.equal(grantAttempt.data.error.code, "AD_LIMIT", `#111 ${lp.name}: returns AD_LIMIT`);
    }
  }

  // === #111-B: Direct layout.canWatchAd & render checks on un-normalized legacy quota variants ===
  const directVariants = [
    { name: "stale used=1 + exhausted:false with 3 drawsToday (no source)", quota: { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0, exhausted: false }, draws: [d1, d2, d3], expect: false },
    { name: "adUsed string + videoMax + exhausted:false", quota: { base: "1", adUsed: "2", videoMax: "2", cap: "3", holiday: "0", used: "1", remaining: "0", exhausted: false }, draws: [d1], expect: false },
    { name: "adRemaining=0 + canWatchAd:true + exhausted:false", quota: { base: 1, adRemaining: 0, adMax: 2, cap: 3, holiday: 0, used: 1, remaining: 0, exhausted: false, canWatchAd: true }, draws: [d1], expect: false },
    { name: "drawsUsed=3 + remaining=0 + exhausted:false", quota: { base: 1, adGrants: 0, adMax: 2, cap: 3, holiday: 0, drawsUsed: 3, remaining: 0, exhausted: false }, draws: [d1], expect: false },
    { name: "legal Christmas direct rem=0, adGrants=1, used=3, holiday=1", quota: { base: 1, adGrants: 1, adMax: 2, holiday: 1, cap: 3, used: 3, remaining: 0, exhausted: false }, draws: [d1, d2, { ...d3, source: "ad" }], expect: true },
  ];
  for (const dv of directVariants) {
    assert.equal(layout.canWatchAd(dv.quota, dv.draws), dv.expect, `#111 direct (${dv.name}): layout.canWatchAd === ${dv.expect}`);
    assertAllFourSurfaces111(dv.quota, dv.expect, dv.name, dv.draws);
  }

  // === #112: Detail sheet expanded intro layout (zero clipping, zero overlap with tier/fusion, scrollability, collapse restore, #104/#108 preserved) ===
  for (const vpCfg of [
    { name: "375x812", width: 375, height: 812, safeTop: 44, safeBottom: 34 },
    { name: "390x844", width: 390, height: 844, safeTop: 16, safeBottom: 12 },
  ]) {
    curVp = vpCfg;
    env.refreshMetrics();
    const detailSpy = makeSpy(vpCfg, 12.5);
    app.setCanvas(detailSpy);
    const dvp = env.viewport();
    const sh = layout.sheetRect(dvp);
    const cr = layout.sheetCardRect(dvp);
    const bodyTop = sh.y + 4;
    const bodyBottom = sh.y + sh.h - 46 - 8;

    // #104/#108 card size untouched
    assert.equal(sh.h, 520, `#112/#104 (${vpCfg.name}): sheetRect height stays 520`);
    assert.ok(cr.w >= 220 && cr.h >= 330, `#112/#108 (${vpCfg.name}): detail card size preserved (${cr.w}x${cr.h})`);

    for (const roleCfg of [
      { id: "athena", extra: "", label: "athena" },
      { id: "athena", extra: roles[0].intro, label: "athena-long-2x" },
      { id: "psycheeros", extra: "", label: "psycheeros" },
    ]) {
      const baseRole = roles.find((r) => r.id === roleCfg.id);
      const cardObj = { ...baseRole, intro: baseRole.intro + roleCfg.extra, owned: true, days: 2, times: 3, tier: 1, level: 1 };
      Object.assign(store.state, {
        tab: "collection", status: "ready",
        fusion: { version: 1, roles: { [cardObj.id]: { plain: 2, holo: 0, effect: 0, seenTimes: 2 } } },
        collection: { cards: [cardObj], loading: false, error: "" },
        selected: cardObj,
        sheetScroll: 0, sheetScrollMax: 0, sheetScrollBeforeExpand: 0, sheetScrollAfterExpand: 0,
        sheetIntroExpanded: false, sheetAutoScrollTo: "", sheetFocus: "", anim: { kind: "" },
      });

      // 1) Collapsed state: 展开全文 ▾ strictly inside bodyBottom (no clip!)
      detailSpy.reset();
      const collapsedZones = render.renderSheet(dvp, store.state);
      const expandText = detailSpy.events.find((e) => e.op === "fillText" && e.text === "展开全文 ▾");
      assert.ok(expandText, `#112 ${vpCfg.name}/${roleCfg.label}: collapsed renders 展开全文 ▾`);
      assert.ok(expandText.y >= bodyTop + 8 && expandText.y <= bodyBottom - 1,
        `#112 ${vpCfg.name}/${roleCfg.label}: collapsed 展开全文 ▾ y=${expandText.y} strictly inside [${bodyTop + 8}, ${bodyBottom - 1}]`);
      assert.ok(collapsedZones.some((z) => z.id === "sheet-intro-toggle"), `#112 ${vpCfg.name}/${roleCfg.label}: collapsed has clickable toggle zone`);

      // 2) Expanded state: full text readable, zero overlap between tier / text / 收起 pill / fusion panel
      store.toggleSheetIntro(true);
      detailSpy.reset();
      const expandedZones = render.renderSheet(dvp, store.state);
      const expTexts = detailSpy.events.filter((e) => e.op === "fillText");
      const tierZones = expandedZones.filter((z) => z.id === "sheet-tier");
      const introToggleZones = expandedZones.filter((z) => z.id === "sheet-intro-toggle");
      const textToggleZ = introToggleZones[0];
      const pillToggleZ = introToggleZones[introToggleZones.length - 1];
      const collapseTxt = expTexts.find((e) => e.text === "收起 ▴");
      assert.ok(collapseTxt, `#112 ${vpCfg.name}/${roleCfg.label}: expanded shows 收起 ▴`);
      assert.ok(collapseTxt.y >= bodyTop + 8 && collapseTxt.y <= bodyBottom - 2,
        `#112 ${vpCfg.name}/${roleCfg.label}: expanded 收起 ▴ y=${collapseTxt.y} inside viewport`);
      assert.ok(textToggleZ && pillToggleZ && introToggleZones.length >= 2,
        `#112 ${vpCfg.name}/${roleCfg.label}: expanded has distinct text & pill toggle zones`);
      assert.ok(textToggleZ.rect.y + textToggleZ.rect.h <= pillToggleZ.rect.y - 4,
        `#112 ${vpCfg.name}/${roleCfg.label}: intro text bottom (${textToggleZ.rect.y + textToggleZ.rect.h}) clears collapse pill top (${pillToggleZ.rect.y}) — ZERO overlap`);
      if (tierZones.length) {
        const tierBot = tierZones[0].rect.y + tierZones[0].rect.h;
        assert.ok(tierBot < textToggleZ.rect.y,
          `#112 ${vpCfg.name}/${roleCfg.label}: tier row bottom (${tierBot}) strictly above intro text top (${textToggleZ.rect.y})`);
      }
      // Verify fusion panel reachable on scroll and strictly below collapse pill with zero overlap
      store.state.sheetScroll = Math.min(store.state.sheetScrollMax, store.state.sheetScroll + 160);
      detailSpy.reset();
      const scrolledZones = render.renderSheet(dvp, store.state);
      const fuseBtn = scrolledZones.find((z) => z.id === "fuse-holo");
      const scrolledToggles = scrolledZones.filter((z) => z.id === "sheet-intro-toggle");
      assert.ok(fuseBtn, `#112 ${vpCfg.name}/${roleCfg.label}: fusion entry (fuse-holo) unobstructed & clickable when expanded`);
      if (scrolledToggles.length) {
        const lastToggleBot = Math.max(...scrolledToggles.map((z) => z.rect.y + z.rect.h));
        assert.ok(lastToggleBot < fuseBtn.rect.y,
          `#112 ${vpCfg.name}/${roleCfg.label}: collapse control bottom (${lastToggleBot}) strictly above fusion button top (${fuseBtn.rect.y})`);
      }

      // 3) Collapse restores cleanly
      store.state.sheetScroll = store.state.sheetScrollAfterExpand || 0;
      store.toggleSheetIntro(false);
      assert.equal(store.state.sheetIntroExpanded, false, `#112 ${vpCfg.name}/${roleCfg.label}: collapsed flag restored`);
      assert.equal(store.state.sheetScroll, 0, `#112 ${vpCfg.name}/${roleCfg.label}: scroll restored to 0 on collapse`);
      detailSpy.reset();
      render.renderSheet(dvp, store.state);
      assert.ok(detailSpy.events.some((e) => e.op === "fillText" && e.text === "展开全文 ▾"),
        `#112 ${vpCfg.name}/${roleCfg.label}: collapse restores 展开全文 ▾`);
    }
    store.closeSelected();
  }

  // === #113: Premium outer white bottom bar (light-surface tray + gold border + soft shadow + intact hit zones) ===
  curVp = { width: 390, height: 844, safeTop: 16, safeBottom: 12 };
  env.refreshMetrics();
  spy = makeSpy(curVp);
  app.setCanvas(spy);
  const vp113 = env.viewport();
  const tabTop113 = layout.contentBottom(vp113);
  const tabH113 = layout.tabbarH();

  let surfaceCalls = [];
  const origPaintSurface = draw.paintLightSurface;
  draw.paintLightSurface = function (x, y, w, h, r, opts) {
    surfaceCalls.push({ x, y, w, h, r, opts: opts || {} });
    return origPaintSurface.call(this, x, y, w, h, r, opts);
  };
  try {
    for (const onDark of [false, true]) {
      surfaceCalls = [];
      spy.reset();
      const tabRects = render.renderTabbar(vp113, onDark ? "today" : "collection", { onDarkStage: onDark });
      assert.deepEqual(tabRects.map((t) => t.id), ["today", "collection"], `#113 (onDark=${onDark}): tab hit zones preserved`);
      assert.equal(tabRects[0].y, tabTop113, `#113 (onDark=${onDark}): tabbar y unchanged`);
      assert.equal(tabRects[0].h, tabH113, `#113 (onDark=${onDark}): tabbar height unchanged`);
      assert.equal(tabRects[0].w, layout.W / 2, `#113 (onDark=${onDark}): tabbar half-width hit zones unchanged`);
      assert.ok(surfaceCalls.length >= 1, `#113 (onDark=${onDark}): tabbar outer tray painted with unified paintLightSurface`);
      const tray = surfaceCalls[0];
      assert.ok(tray.y >= tabTop113 && tray.y + tray.h <= tabTop113 + tabH113,
        `#113 (onDark=${onDark}): outer tray (${tray.y}..${tray.y + tray.h}) stays inside tabbar [${tabTop113}, ${tabTop113 + tabH113}] and never blocks content`);
      assert.ok(tray.opts.borderColor && tray.opts.borderWidth >= 1,
        `SE128 (onDark=${onDark}): outer tray uses clean minimal border without heavy gold clutter`);
    }
  } finally {
    draw.paintLightSurface = origPaintSurface;
  }

  // === #114 & #115: WCAG contrast verification for Psyche English & all light-surface small texts ===
  function relLum(r, g, b) {
    const ch = [r, g, b].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }
  function parseColorOnBg(colorStr, bgRgb) {
    const hex = String(colorStr).match(/^#([0-9a-f]{6})$/i);
    if (hex) {
      const n = parseInt(hex[1], 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    const rgba = String(colorStr).match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (rgba) {
      const a = rgba[4] !== undefined ? parseFloat(rgba[4]) : 1;
      return [
        parseFloat(rgba[1]) * a + bgRgb[0] * (1 - a),
        parseFloat(rgba[2]) * a + bgRgb[1] * (1 - a),
        parseFloat(rgba[3]) * a + bgRgb[2] * (1 - a),
      ];
    }
    throw new Error(`Unsupported color format: ${colorStr}`);
  }
  function contrastRatio(fgStr, bgHex) {
    const bgRgb = parseColorOnBg(bgHex, [255, 255, 255]);
    const fgRgb = parseColorOnBg(fgStr, bgRgb);
    const l1 = relLum(...fgRgb);
    const l2 = relLum(...bgRgb);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  // #114 Psyche English weakened yet readable (WCAG AA >= 4.5:1) while Chinese stays bold primary; motto verbatim; Athena has no motto
  const psycheRole = roles.find((r) => r.id === "psycheeros");
  const athenaRole = roles.find((r) => r.id === "athena");
  assert.equal(roleLines.mottoOf("psycheeros"), "For the one who doesn't know. 心有所向，行有所往。", "#114 redline: Psyche motto verbatim");
  assert.equal(shareCard.shareContentOf(athenaRole, "2026-12-25").hasMotto, false, "#114 redline: non-Psyche role never fabricates motto");

  const posterSpy = makeSpy({ width: 375, height: 590 }, "font");
  shareCard.renderSharePoster(posterSpy, shareCard.shareContentOf(psycheRole, "2026-12-25"), null);
  const pEn = posterSpy.events.find((e) => e.op === "fillText" && e.text === "For the one who doesn't know.");
  const pZh = posterSpy.events.find((e) => e.op === "fillText" && e.text === "心有所向，行有所往。");
  assert.ok(pEn && pZh, "#114 poster renders both Chinese & English Psyche motto");
  const pEnCr = contrastRatio(pEn.color, "#f5faf9");
  const pZhCr = contrastRatio(pZh.color, "#f5faf9");
  assert.ok(pEnCr >= 4.5 && pEnCr < pZhCr, `#114/#124 poster English contrast ${pEnCr.toFixed(2)}:1 is WCAG AA+ readable yet subordinate to Chinese ${pZhCr.toFixed(2)}:1`);
  assert.ok(pEn.size >= 19 && pEn.size < pZh.size * 0.55, `#114/#124 poster English size ${pEn.size}px legible yet subordinate vs ${pZh.size}px`);

  const pvSpy = makeSpy(curVp, "font");
  app.setCanvas(pvSpy);
  store.openSharePreview(psycheRole, "2026-12-25");
  const pvZones = render.renderSharePreview(vp113, store.state);
  store.closeSharePreview();
  const pvEn = pvSpy.events.find((e) => e.op === "fillText" && e.text === "For the one who doesn't know.");
  const pvZh = pvSpy.events.find((e) => e.op === "fillText" && e.text === "心有所向，行有所往。");
  const pvSaveZ = pvZones.find((z) => z.id === "share-save");
  assert.ok(pvEn && pvZh, "#114/#124 preview renders both Chinese & English Psyche motto");
  const pvEnCr = contrastRatio(pvEn.color, "#f5faf9");
  const pvZhCr = contrastRatio(pvZh.color, "#f5faf9");
  assert.ok(pvEnCr >= 4.5 && pvEnCr < pvZhCr, `#114/#124 preview English contrast ${pvEnCr.toFixed(2)}:1 is WCAG AA+ readable yet subordinate to Chinese ${pvZhCr.toFixed(2)}:1`);
  assert.ok(pvEn.size >= 11 && pvEn.size <= 13 && pvEn.size < pvZh.size * 0.70 && Number(pvEn.weight) < Number(pvZh.weight),
    `#114/#124 preview English (${pvEn.size}px/${pvEn.weight}) readable yet subordinate vs Chinese (${pvZh.size}px/${pvZh.weight})`);
  assert.ok(pvSaveZ && pvSaveZ.rect.h >= 46 && pvSaveZ.rect.w >= 200, "#114/#109 share bottom dock preserved");

  // #115 Light-surface small-text contrast tokens >= 7.0:1 while bright theme remains untouched
  assert.equal(theme.phase, "light", "#115 bright light theme preserved");
  assert.equal(theme.bg, "#ffffff", "#115 white base preserved");
  assert.equal(theme.surfaceTop, "#fffdf7", "#115 bright surfaceTop preserved");
  assert.equal(theme.surfaceBot, "#ebf4f2", "#115 bright surfaceBot preserved");
  for (const [tokenName, colorVal] of [
    ["theme.muted", theme.muted],
    ["theme.faint", theme.faint],
    ["theme.ghostText", theme.ghostText],
    ["theme.disabledText", theme.disabledText],
    ["theme.tabInactiveText", theme.tabInactiveText],
  ]) {
    const cr = contrastRatio(colorVal, theme.surfaceBot);
    assert.ok(cr >= 7.0, `#115 ${tokenName} (${colorVal}) contrast on light surface ${theme.surfaceBot} is ${cr.toFixed(2)}:1 (>= 7.0:1)`);
  }
  const webCss115 = fs.readFileSync(path.join(ROOT, "web/style.css"), "utf8");
  const cssMutedMatch = webCss115.match(/--muted:\s*(#[0-9a-f]{6})/i);
  assert.ok(cssMutedMatch, "#115 web/style.css defines --muted hex");
  assert.ok(contrastRatio(cssMutedMatch[1], "#ebf4f2") >= 7.0, `#115 web CSS --muted (${cssMutedMatch[1]}) >= 7.0:1 on light surface`);

  assert.equal(getShadowBlurWrites(), 0, "#111-#115: zero shadowBlur writes");
});

test("Feedback #116-#120: hard-gated exhausted video copy + build tag & cache-busting, further weakened Psyche English, enlarged 232x348 detail card, premium bright outer web chrome, and unified light surfaces", async () => {
  const { getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["env", "api", "config", "theme", "layout", "starfield", "effects", "pag-reveal", "pack", "packview", "today-card", "share-card", "role-art", "cardface", "render", "store", "app"]);
  const env = require("../game/js/env.js");
  const config = require("../game/js/config.js");
  const draw = require("../game/js/draw.js");
  const theme = require("../game/js/theme.js");
  const layout = require("../game/js/layout.js");
  const animation = require("../game/js/animation.js");
  const todayCard = require("../game/js/today-card.js");
  const packview = require("../game/js/packview.js");
  const shareCard = require("../game/js/share-card.js");
  const roleLines = require("../game/js/role-lines.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  const roles = require("../shared/roles.json").roles;

  const vpCfg = { width: 390, height: 844, safeTop: 16, safeBottom: 12 };
  const fakeWx = {
    getStorageSync: () => "",
    setStorageSync: () => {},
    removeStorageSync: () => {},
    login: (o) => o.success({ code: "se116" }),
    request: () => {},
    getWindowInfo: () => ({
      windowWidth: vpCfg.width, windowHeight: vpCfg.height,
      screenWidth: vpCfg.width, screenHeight: vpCfg.height,
      pixelRatio: 2,
      safeArea: { top: vpCfg.safeTop, bottom: vpCfg.height - vpCfg.safeBottom, right: vpCfg.width },
    }),
    getSystemInfoSync: () => fakeWx.getWindowInfo(),
    createCanvas: () => null,
    showToast: () => {},
    vibrateShort: () => {},
    onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {},
  };
  env.setWx(fakeWx);
  env.refreshMetrics();
  const vp = env.viewport();

  function makeSpy116(vpObj, charW = 8) {
    const events = [];
    const stack = [];
    const ctx = {
      font: "12px sans-serif", fillStyle: "#000", strokeStyle: "#000", lineWidth: 1,
      globalAlpha: 1, textAlign: "left", textBaseline: "alphabetic", globalCompositeOperation: "source-over",
      save() { stack.push({ globalAlpha: this.globalAlpha, fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, font: this.font }); },
      restore() { const s = stack.pop(); if (s) Object.assign(this, s); },
      setTransform() {}, transform() {}, translate() {}, scale() {}, rotate() {},
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
      quadraticCurveTo() {}, bezierCurveTo() {}, arc() {}, rect() {}, clip() {},
      stroke() { events.push({ op: "stroke", strokeStyle: this.strokeStyle, lineWidth: this.lineWidth }); },
      fill() { events.push({ op: "fill", fillStyle: this.fillStyle, alpha: this.globalAlpha }); },
      clearRect() {}, drawImage() {},
      createLinearGradient() { return { addColorStop() {} }; },
      createRadialGradient() { return { addColorStop() {} }; },
      measureText(t) {
        const m = String(this.font).match(/(\d+(?:\.\d+)?)px/);
        const px = m ? parseFloat(m[1]) : 12;
        return { width: String(t).length * (charW === "font" ? px : charW) };
      },
      fillRect(x, y, w, h) { events.push({ op: "fillRect", x, y, w, h, fillStyle: this.fillStyle }); },
      fillText(t, x, y) {
        const m = String(this.font).match(/(\d+(?:\.\d+)?)px/);
        const wm = String(this.font).match(/\b([4-9]00)\b/);
        events.push({
          op: "fillText", text: String(t), x, y,
          size: m ? parseFloat(m[1]) : 12,
          weight: wm ? wm[1] : "400",
          color: String(this.fillStyle),
        });
      },
    };
    return { width: vpObj.width * 2, height: vpObj.height * 2, events, reset() { events.length = 0; }, getContext: () => ctx };
  }

  const spy = makeSpy116(vp);
  app.setCanvas(spy);
  const offer9 = Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);
  const d1 = { date: "2026-12-24", seed: "s116-1", role: roles[0], tasks: [], checkins: [], seq: 1 };
  const d2 = { date: "2026-12-24", seed: "s116-2", role: roles[1], tasks: [], checkins: [], seq: 2 };
  const d3 = { date: "2026-12-24", seed: "s116-3", role: roles[0], tasks: [], checkins: [], seq: 3 };
  const d4 = { date: "2026-12-25", seed: "s116-4", role: roles[1], tasks: [], checkins: [], seq: 4 };

  function checkAllFour116(quotaObj, expectExhausted, label, drawsList) {
    const drawsToday = (drawsList && drawsList.length) ? drawsList : [d1];
    const dStr = Number(quotaObj.holiday) > 0 ? "2026-12-25" : "2026-12-24";
    assert.equal(layout.isAdExhausted(quotaObj, drawsToday), expectExhausted, `#116 ${label}: layout.isAdExhausted === ${expectExhausted}`);
    assert.equal(layout.canWatchAd(quotaObj, drawsToday), !expectExhausted, `#116 ${label}: layout.canWatchAd === ${!expectExhausted}`);
    const normQ = layout.normalizeQuota(quotaObj, drawsToday) || quotaObj;
    const paths = [
      {
        name: "pack",
        run: () => animation.withTime(2000, () => packview.render(vp, {
          tab: "today", status: "ready", date: dStr, offer: offer9, inPackFlow: true,
          drawsToday, draw: drawsToday[drawsToday.length - 1], quota: quotaObj, anim: { kind: "pack", at: 1800, series: "joy" },
        })),
      },
      {
        name: "ring",
        run: () => animation.withTime(2000, () => packview.render(vp, {
          tab: "today", status: "ready", date: dStr, offer: offer9, inPackFlow: true,
          drawsToday, draw: drawsToday[drawsToday.length - 1], quota: quotaObj, ringSpin: 0, anim: { kind: "ring", at: 1800, series: "joy" },
        })),
      },
      {
        name: "reveal",
        run: () => animation.withTime(2600, () => packview.render(vp, {
          tab: "today", status: "ready", date: dStr, offer: Number(normQ.remaining) > 0 ? offer9 : [],
          inPackFlow: Number(normQ.remaining) > 0, drawsToday, draw: drawsToday[drawsToday.length - 1],
          quota: quotaObj, anim: { kind: "reveal", at: 2000, series: "joy", moreLeft: Number(normQ.remaining) > 0 },
        })),
      },
      {
        name: "today",
        run: () => {
          todayCard.reset();
          return animation.withTime(3000, () => todayCard.render(vp, {
            tab: "today", status: "ready", date: dStr, drawsToday, draw: drawsToday[drawsToday.length - 1],
            activeDrawIndex: drawsToday.length - 1, quota: quotaObj, anim: { kind: "" }, scroll: 0,
          }));
        },
      },
    ];
    for (const p of paths) {
      spy.reset();
      const res = p.run();
      const texts = spy.events.filter((e) => e.op === "fillText").map((e) => e.text);
      const hasWatchZone = res.zones.some((z) => z.id === "watch-ad");
      if (expectExhausted) {
        assert.ok(texts.includes("今日视频已用完"), `#116 ${label} (${p.name}): exhausted hard-renders 今日视频已用完`);
        assert.ok(!texts.includes("看视频再翻"), `#116 ${label} (${p.name}): exhausted NEVER renders 看视频再翻`);
        assert.ok(!hasWatchZone, `#116 ${label} (${p.name}): exhausted NEVER attaches watch-ad zone`);
      } else {
        assert.ok(!texts.includes("今日视频已用完"), `#116 ${label} (${p.name}): legal state never shows exhausted copy`);
        if (p.name !== "reveal" || Number(normQ.remaining) <= 0) {
          assert.ok(texts.includes("看视频再翻"), `#116 ${label} (${p.name}): legal state preserves 看视频再翻`);
          assert.ok(hasWatchZone, `#116 ${label} (${p.name}): legal state preserves watch-ad zone`);
        }
      }
    }
  }

  // === #116-A: All exhausted variants hard-blocked across all 4 canvas paths ===
  checkAllFour116({ base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0, exhausted: false, canWatchAd: true }, true, "normal exhausted + optimistic flags", [d1, d2, d3]);
  checkAllFour116({ base: 1, adGrants: 2, adMax: 2, holiday: 1, cap: 3, used: 4, remaining: 0, exhausted: false, canWatchAd: true }, true, "Christmas 4/4 exhausted + optimistic flags", [d1, d2, d3, d4]);
  checkAllFour116({ base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0, exhausted: false }, true, "used>=cap+holiday with stale adGrants=0", [d1, d2, d3]);
  checkAllFour116({ base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 1, exhausted: false, canWatchAd: true }, true, "used>=cap+holiday with stale remaining=1", [d1, d2, d3]);
  checkAllFour116({ base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0, adLeft: 0, canWatchAd: true }, true, "adLeft=0 alias + canWatchAd:true", [d1]);
  checkAllFour116({ base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0, adLimitReached: true, exhausted: false }, true, "explicit adLimitReached:true", [d1]);

  // === #116-B: Legal states preserved (1+2+holiday product rule intact) ===
  checkAllFour116({ base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0 }, false, "normal legal 1/3 (2 ads left)", [d1]);
  checkAllFour116({ base: 1, adGrants: 1, adMax: 2, holiday: 1, cap: 3, used: 3, remaining: 0, exhausted: false }, false, "Christmas legal 3/4 (1 ad left)", [d1, d2, { ...d3, source: "ad" }]);

  // === #116-C: DOM paths clean, visible build version tag present, cache-busting & no-store headers ===
  const indexHtml116 = fs.readFileSync(path.join(ROOT, "web/index.html"), "utf8");
  const mainJs116 = fs.readFileSync(path.join(ROOT, "web/main.js"), "utf8");
  const buildWeb116 = fs.readFileSync(path.join(ROOT, "tools/build-web.cjs"), "utf8");
  const serveWeb116 = fs.readFileSync(path.join(ROOT, "tools/serve-web.cjs"), "utf8");
  assert.ok(!indexHtml116.includes("看视频再翻"), "#116 web/index.html has zero stale video CTA copy");
  assert.ok(!mainJs116.includes("看视频再翻"), "#116 web/main.js has zero stale video CTA copy");
  assert.equal(config.BUILD_TAG, "v132", "#116/SE132 config.js exports BUILD_TAG=v132 (bundled into game.bundle.js)");
  assert.match(indexHtml116, /id="build-tag"[^>]*>v132</, "#116/SE132 web/index.html displays restrained visible v132 build tag");
  assert.ok(mainJs116.includes("BUILD_TAG") && mainJs116.includes("#build-tag"), "#116 web/main.js syncs visible #build-tag from bundle config.BUILD_TAG");
  assert.ok(buildWeb116.includes("./main.js?v=") && buildWeb116.includes("./game.bundle.js?v="), "#116 build-web stamps version query on dist/index.html and dist/main.js");
  assert.ok(serveWeb116.includes("no-store, no-cache, must-revalidate"), "#116 serve-web sends no-store cache-control for app shell");

  // === #117/#124: Psyche English cleanly readable (20px poster / 11.5-12px preview, weight 400) yet subordinate to bold Chinese; motto verbatim ===
  assert.equal(roleLines.mottoOf("psycheeros"), "For the one who doesn't know. 心有所向，行有所往。", "#117 redline: Psyche motto verbatim");
  const psycheRole = roles.find((r) => r.id === "psycheeros");
  const pSpy117 = makeSpy116({ width: 375, height: 590 }, "font");
  shareCard.renderSharePoster(pSpy117, shareCard.shareContentOf(psycheRole, "2026-12-25"), null);
  const pEn117 = pSpy117.events.find((e) => e.op === "fillText" && e.text === "For the one who doesn't know.");
  const pZh117 = pSpy117.events.find((e) => e.op === "fillText" && e.text === "心有所向，行有所往。");
  assert.ok(pEn117 && pEn117.size === 20 && pEn117.weight === "400" && pEn117.size < pZh117.size * 0.55,
    `#117/#124 poster English readable yet subordinate (${pEn117 && pEn117.size}px/${pEn117 && pEn117.weight}) vs Chinese (${pZh117 && pZh117.size}px)`);
  const pvSpy117 = makeSpy116(vpCfg, "font");
  app.setCanvas(pvSpy117);
  store.openSharePreview(psycheRole, "2026-12-25");
  render.renderSharePreview(vp, store.state);
  store.closeSharePreview();
  const pvEn117 = pvSpy117.events.find((e) => e.op === "fillText" && e.text === "For the one who doesn't know.");
  const pvZh117 = pvSpy117.events.find((e) => e.op === "fillText" && e.text === "心有所向，行有所往。");
  assert.ok(pvEn117 && pvEn117.size >= 11 && pvEn117.size <= 13 && pvEn117.weight === "400" && pvEn117.size < pvZh117.size * 0.70,
    `#117/#124 preview English readable yet subordinate (${pvEn117 && pvEn117.size}px/${pvEn117 && pvEn117.weight}) vs Chinese (${pvZh117 && pvZh117.size}px)`);

  // === #118: Enlarged detail card (232x348 > legacy 220x330) with zero clip/overlap ===
  const sh118 = layout.sheetRect(vp);
  const cr118 = layout.sheetCardRect(vp);
  assert.equal(sh118.h, 520, "#118/#104 sheetRect height preserved at 520");
  assert.ok(cr118.w >= 232 && cr118.h >= 348, `#118 detail sheet card enlarged beyond 220x330 (${cr118.w}x${cr118.h})`);
  assert.ok(Math.abs(cr118.w / cr118.h - 2 / 3) < 0.01, "#118 detail sheet card preserves exact 2:3 ratio");
  assert.ok(cr118.y + cr118.h + 24 + 38 <= sh118.y + sh118.h - 46 - 8 - 4, "#118 tier row clears close bar cleanly");

  // === #119: Premium bright outer web chrome aligned with gold-teal light surfaces ===
  const webCss119 = fs.readFileSync(path.join(ROOT, "web/style.css"), "utf8");
  assert.ok(webCss119.includes("--surface-top: #fffdf7") && webCss119.includes("--surface-bot: #ebf4f2"), "#119 web CSS shares unified light-surface tokens");
  assert.ok(webCss119.includes(".phone-frame::before") && webCss119.includes(".phone-frame::after"), "#119 phone-frame has symmetric top & bottom gold-teal hairlines");
  assert.ok(webCss119.includes(".brand .build-tag"), "#119 restrained build-tag style defined");

  // === #120: Unified light surfaces (packview pills, collection header/panel/buttons, confirm modal, #113 tabbar tray) via draw.paintLightSurface ===
  let surfaceHits = 0;
  const origLightSurface = draw.paintLightSurface;
  draw.paintLightSurface = function (...args) {
    surfaceHits++;
    return origLightSurface.apply(this, args);
  };
  try {
    app.setCanvas(spy);
    surfaceHits = 0;
    const colCards120 = roles.map((r) => ({ ...r, owned: true, days: 1, times: 1, tier: 1, level: 1 }));
    render.renderCollection(vp, {
      tab: "collection", status: "ready", date: "2026-12-24",
      collection: { cards: colCards120, loading: false, error: "" },
      fusion: { version: 1, roles: { athena: { plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1 } } },
      quota: { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0 },
      selected: null, scroll: 0, anim: { kind: "" },
    });
    assert.ok(surfaceHits >= 2, `#120 collection header chip/goal panel/buttons use unified paintLightSurface (hits=${surfaceHits})`);

    surfaceHits = 0;
    animation.withTime(2000, () => packview.render(vp, {
      tab: "today", status: "ready", date: "2026-12-24", offer: offer9, inPackFlow: true,
      drawsToday: [d1], draw: d1, quota: { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0 },
      anim: { kind: "pack", at: 1800, series: "joy" },
    }));
    assert.ok(surfaceHits >= 1, "#120 packview light action pill uses unified paintLightSurface");

    surfaceHits = 0;
    render.renderConfirmModal(vp, {
      confirmModal: { title: "确认", message: "测试统一样式", confirmText: "确认", cancelText: "取消" },
    });
    assert.ok(surfaceHits >= 2, `#120 confirm modal box & cancel button use unified paintLightSurface (hits=${surfaceHits})`);

    surfaceHits = 0;
    render.renderTabbar(vp, "today", { onDarkStage: false });
    assert.ok(surfaceHits >= 1, "#120/#113 tabbar outer tray preserves unified paintLightSurface");
  } finally {
    draw.paintLightSurface = origLightSurface;
  }

  assert.equal(getShadowBlurWrites(), 0, "#116-#120: zero shadowBlur writes");
});

test("SE128: performance (idle RAF=0, 0 ring gradients, 0 glass.capture, DPR cap<=2, pointer coalescing) & visual subtraction (#124/#125/#126/#127, single count/slogan, button hierarchy, v128)", () => {
  const { getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["env", "api", "config", "theme", "layout", "starfield", "effects", "cardback", "glass", "pag-reveal", "pack", "packview", "today-card", "share-card", "role-art", "cardface", "render", "store", "app"]);
  const env = require("../game/js/env.js");
  const config = require("../game/js/config.js");
  const draw = require("../game/js/draw.js");
  const theme = require("../game/js/theme.js");
  const layout = require("../game/js/layout.js");
  const animation = require("../game/js/animation.js");
  const pack = require("../game/js/pack.js");
  const packview = require("../game/js/packview.js");
  const todayCard = require("../game/js/today-card.js");
  const shareCard = require("../game/js/share-card.js");
  const roleLines = require("../game/js/role-lines.js");
  const glass = require("../game/js/glass.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  const roles = require("../shared/roles.json").roles;

  // 1. Version tag synced to v132
  assert.equal(config.BUILD_TAG, "v132", "SE128/SE132: config.BUILD_TAG === v132");
  const html128 = fs.readFileSync(path.join(ROOT, "web/index.html"), "utf8");
  assert.match(html128, /id="build-tag"[^>]*>v132</, "SE128/SE132: web/index.html build-tag === v132");

  // 2. Redlines untouched
  assert.equal(pack.TEAR_SWIPE, 150, "SE128 redline: TEAR_SWIPE=150");
  assert.equal(pack.FLIP_MS, 420, "SE128 redline: FLIP_MS=420");
  assert.equal(roleLines.mottoOf("psycheeros"), "For the one who doesn't know. 心有所向，行有所往。", "SE128 redline: Psyche motto verbatim");

  // 3. DPR cap <= 2 on 3x devices & zero glass.capture per frame
  let gradAllocs = 0;
  let glassCaptures = 0;
  const origGlassCap = glass.capture;
  glass.capture = function () { glassCaptures++; return origGlassCap.apply(this, arguments); };
  const makeCtxSpy = (events) => {
    const stack = [];
    return {
      font: "12px sans-serif", fillStyle: "#000", strokeStyle: "#000", lineWidth: 1,
      globalAlpha: 1, textAlign: "left", textBaseline: "alphabetic", globalCompositeOperation: "source-over",
      save() { stack.push({ globalAlpha: this.globalAlpha, fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, font: this.font }); },
      restore() { const s = stack.pop(); if (s) Object.assign(this, s); },
      setTransform() {}, transform() {}, translate() {}, scale() {}, rotate() {}, setLineDash() {},
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, bezierCurveTo() {}, arc() {}, ellipse() {}, rect() {}, clip() {},
      stroke() { events.push({ op: "stroke", strokeStyle: this.strokeStyle, lineWidth: this.lineWidth }); },
      fill() { events.push({ op: "fill", fillStyle: this.fillStyle, alpha: this.globalAlpha }); },
      clearRect() {}, drawImage() {},
      createLinearGradient() { gradAllocs++; return { addColorStop() {} }; },
      createRadialGradient() { gradAllocs++; return { addColorStop() {} }; },
      measureText(t) { return { width: String(t || "").length * 8 }; },
      fillRect(x, y, w, h) { events.push({ op: "fillRect", x, y, w, h, fillStyle: this.fillStyle, alpha: this.globalAlpha }); },
      fillText(t, x, y) { events.push({ op: "fillText", text: String(t), x, y, color: String(this.fillStyle), font: String(this.font) }); },
    };
  };

  const events = [];
  const mainCv = { width: 750, height: 1624, getContext: () => makeCtxSpy(events) };
  const fakeWx = {
    getStorageSync: () => "", setStorageSync: () => {}, removeStorageSync: () => {},
    login: (o) => o.success({ code: "se128" }), request: () => {},
    getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, screenWidth: 375, screenHeight: 812, pixelRatio: 3, safeArea: { top: 44, bottom: 778, right: 375 } }),
    getSystemInfoSync: () => ({ ...fakeWx.getWindowInfo(), platform: "web" }),
    createCanvas: () => mainCv,
    createOffscreenCanvas: (o) => ({ width: o.width, height: o.height, getContext: () => makeCtxSpy([]) }),
    showToast: () => {}, vibrateShort: () => {}, onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {},
  };
  env.setWx(fakeWx);
  env.refreshMetrics();
  app.setCanvas(mainCv);
  assert.equal(mainCv.width, 750, "SE128: DPR=3 capped to 2x (375*2=750px wide)");
  assert.equal(mainCv.height, 1624, "SE128: DPR=3 capped to 2x (812*2=1624px tall)");

  const offer9 = Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);
  const d1 = { date: "2026-12-25", seed: "s128-1", role: roles[0], tasks: [], checkins: [], seq: 1 };
  const qAvail = { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 1 };

  try {
    // 4. Idle RAF === false across pack, ring, today Lv3 Athena, collection, sheet Lv3 Athena + zero glass.capture
    // (a) Pack idle + single slogan + single count + non-gray clickable video CTA (#126)
    Object.assign(store.state, {
      tab: "today", status: "ready", date: "2026-12-24", offer: offer9, inPackFlow: true,
      draw: null, drawsToday: [], quota: qAvail, anim: { kind: "pack", at: 1000, series: "joy" }, selected: null,
    });
    app.render(2000);
    events.length = 0;
    glassCaptures = 0;
    const packBusy = app.render(2400);
    assert.equal(packBusy, false, "SE128: pack screen stops RAF when idle");
    assert.equal(glassCaptures, 0, "SE128: pack screen performs zero glass.capture readbacks");
    const packTexts = events.filter((e) => e.op === "fillText");
    assert.equal(packTexts.filter((e) => e.text === "今天先不当自己了").length, 1, "SE128: slogan appears strictly once on pack screen");
    assert.equal(packTexts.filter((e) => /剩\s*\d+/.test(e.text)).length, 1, "SE128: remaining count appears strictly once on pack screen");
    const packAdText = packTexts.find((e) => e.text === "看视频再翻");
    assert.ok(packAdText && packAdText.color === theme.ghostText && packAdText.color !== theme.disabledText,
      `SE128/#126: clickable video CTA uses crisp teal ghostText (${packAdText && packAdText.color}), not disabled gray (${theme.disabledText})`);

    // (b) Ring idle + 0 steady-state gradient allocations + single remaining count
    Object.assign(store.state, {
      anim: { kind: "ring", at: 3000, series: "joy" },
      picked: [], pickedAt: {}, flippedSlots: {}, ringSpin: 0, ringMotion: { sliding: false, velocity: 0 },
    });
    app.render(3500);
    events.length = 0;
    gradAllocs = 0;
    const ringBusy = app.render(3900);
    assert.equal(ringBusy, false, "SE128: ring screen stops RAF when idle");
    assert.equal(gradAllocs, 0, "SE128: ring steady-state frame allocates zero gradients (cached cardback)");
    const ringTexts = events.filter((e) => e.op === "fillText");
    assert.equal(ringTexts.filter((e) => /剩\s*\d+/.test(e.text)).length, 1, "SE128: remaining count appears strictly once on ring screen");

    // (c) Today Lv3 Athena idle stops RAF + no dark stage + wheel scroll on card area (#127)
    Object.assign(store.state, {
      offer: [], inPackFlow: false, draw: d1, drawsToday: [d1], activeDrawIndex: 0,
      quota: qAvail, anim: { kind: "" }, scroll: 0, selected: null,
      fusion: { version: 1, roles: { athena: { plain: 0, holo: 0, effect: 1, seenTimes: 4, displayTier: 3 } } },
    });
    todayCard.reset();
    app.render(5000);
    events.length = 0;
    const todayBusy = app.render(5400);
    assert.equal(todayBusy, false, "SE128: today Lv3 Athena stops RAF when idle");
    const todayTexts = events.filter((e) => e.op === "fillText");
    assert.equal(todayTexts.filter((e) => e.text === "今天先不当自己了").length, 0, "SE128: slogan does not repeat on today screen");
    assert.equal(todayTexts.filter((e) => /剩\s*\d+/.test(e.text)).length, 1, "SE128: remaining count appears strictly once on today screen");
    assert.ok(todayTexts.some((e) => e.text.includes("滚轮")), "SE128/#127: today scroll cue mentions desktop wheel support");
    // Desktop wheel over Today card area scrolls Today page without flipping card
    const vp = env.viewport();
    const cardR = todayCard.rect(vp);
    const sx = env.size().width / env.DESIGN_WIDTH;
    const cxClient = (cardR.x + cardR.w / 2) * sx;
    const cyClient = (cardR.y + cardR.h / 2) * sx;
    const wTouch = { identifier: 0, clientX: cxClient, clientY: cyClient };
    const wMove = { identifier: 0, clientX: cxClient, clientY: cyClient - 120 };
    app.onTouchStart({ touches: [wTouch], changedTouches: [wTouch], scrollOnly: true });
    app.onTouchMove({ touches: [wMove], changedTouches: [wMove], scrollOnly: true });
    app.onTouchEnd({ touches: [], changedTouches: [wMove], scrollOnly: true });
    assert.ok(store.state.scroll > 0, `SE128/#127: wheel over Today card area scrolls page (scroll=${store.state.scroll})`);
    assert.equal(todayCard.snapshot().back, false, "SE128/#127: wheel scroll over Today card never accidentally flips card");

    // (d) Sheet Lv3 Athena idle stops RAF + pure light background without gray scrim seam (#125)
    const cards = roles.map((r) => ({ ...r, owned: true, days: 1, times: 4, tier: 3, level: 3 }));
    Object.assign(store.state, {
      tab: "collection", collection: { cards, loading: false, error: "" },
      selected: cards[0], sheetScroll: 0, scroll: 0,
    });
    app.render(6000);
    events.length = 0;
    const sheetBusy = app.render(6400);
    assert.equal(sheetBusy, false, "SE128: detail sheet Lv3 Athena stops RAF when idle");
    assert.ok(!events.some((e) => e.op === "fillRect" && e.fillStyle === theme.scrim && e.alpha >= 0.3),
      "SE128/#125: detail sheet omits harsh gray scrim mask seam");
    assert.equal(glassCaptures, 0, "SE128: zero glass.capture readbacks across all screens");
  } finally {
    glass.capture = origGlassCap;
  }

  assert.equal(getShadowBlurWrites(), 0, "SE128: zero shadowBlur writes");
});

test("SE131 (#121-#123, #128-#131, v131): simulated ad countdown/cancel/no-double-grant, unified stock count, display vs stock badges, raised swipe threshold/glare/damping, secondary fusion link, single consistent hints, and disabled arrow contrast/position", async () => {
  const { getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["env", "api", "ad", "config", "theme", "layout", "starfield", "backdrop", "effects", "glass", "pack", "fusion", "card-level", "role-art", "today-card", "packview", "render", "store", "app"]);
  const env = require("../game/js/env.js");
  const api = require("../game/js/api.js");
  const ad = require("../game/js/ad.js");
  const config = require("../game/js/config.js");
  const theme = require("../game/js/theme.js");
  const layout = require("../game/js/layout.js");
  const animMod = require("../game/js/animation.js");
  const fusionMod = require("../game/js/fusion.js");
  const cardLevel = require("../game/js/card-level.js");
  const todayCard = require("../game/js/today-card.js");
  const packview = require("../game/js/packview.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  const roles = require("../shared/roles.json").roles;

  // 0. Version v132 synced everywhere
  assert.equal(config.BUILD_TAG, "v132", "SE131/SE132: config.BUILD_TAG === v132");
  const html131 = fs.readFileSync(path.join(ROOT, "web/index.html"), "utf8");
  const main131 = fs.readFileSync(path.join(ROOT, "web/main.js"), "utf8");
  const build131 = fs.readFileSync(path.join(ROOT, "tools/build-web.cjs"), "utf8");
  assert.match(html131, /id="build-tag"[^>]*>v132</, "SE131/SE132: web/index.html build-tag === v132");
  assert.ok(main131.includes("'v132'"), "SE131/SE132: web/main.js fallback buildTag === v132");
  assert.ok(build131.includes("'v132'"), "SE131/SE132: tools/build-web.cjs fallback buildTag === v132");

  const makeCtxSpy = (events) => {
    const stack = [];
    return {
      font: "12px sans-serif", fillStyle: "#000", strokeStyle: "#000", lineWidth: 1,
      globalAlpha: 1, textAlign: "left", textBaseline: "alphabetic", globalCompositeOperation: "source-over",
      save() { stack.push({ globalAlpha: this.globalAlpha, fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, font: this.font }); },
      restore() { const s = stack.pop(); if (s) Object.assign(this, s); },
      setTransform() {}, transform() {}, translate() {}, scale() {}, rotate() {}, setLineDash() {},
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, bezierCurveTo() {}, arc() {}, ellipse() {}, rect() {}, clip() {},
      stroke() { events.push({ op: "stroke", strokeStyle: String(this.strokeStyle), lineWidth: this.lineWidth, alpha: this.globalAlpha }); },
      fill() { events.push({ op: "fill", fillStyle: String(this.fillStyle), alpha: this.globalAlpha }); },
      clearRect() {}, drawImage() {},
      createLinearGradient() { return { addColorStop() {} }; },
      createRadialGradient() { return { addColorStop() {} }; },
      measureText(t) { return { width: String(t || "").length * 8 }; },
      fillRect(x, y, w, h) { events.push({ op: "fillRect", x, y, w, h, fillStyle: String(this.fillStyle), alpha: this.globalAlpha }); },
      fillText(t, x, y) { events.push({ op: "fillText", text: String(t), x, y, color: String(this.fillStyle), font: String(this.font), alpha: this.globalAlpha }); },
    };
  };

  const events = [];
  const offEvents = [];
  const mainCv = { width: 750, height: 1624, getContext: () => makeCtxSpy(events) };
  const storageMap = Object.create(null);
  const fakeWx = {
    getStorageSync: (k) => storageMap[k] || "",
    setStorageSync: (k, v) => { storageMap[k] = v; },
    removeStorageSync: (k) => { delete storageMap[k]; },
    login: (o) => o.success({ code: "se131" }),
    request: () => {},
    getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, screenWidth: 375, screenHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778, right: 375 } }),
    getSystemInfoSync: () => fakeWx.getWindowInfo(),
    createCanvas: () => mainCv,
    createOffscreenCanvas: (o) => ({ width: o.width, height: o.height, getContext: () => makeCtxSpy(offEvents) }),
    showToast: () => {}, vibrateShort: () => {}, onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {},
  };
  env.setWx(fakeWx);
  env.refreshMetrics();
  app.setCanvas(mainCv);
  const vp = env.viewport();

  // === #121: Preview simulated rewarded video (countdown, no instant grant, cancel=no grant, no double grant, exhausted copy unchanged) ===
  assert.ok(ad.MOCK_DURATION_MS >= 2500, "#121: preview mock duration defaults to multi-second countdown (3000ms)");
  assert.ok(ad.MOCK_NOTICE.includes("预览模拟") && ad.MOCK_NOTICE.includes("微信激励视频"), "#121: clear disclosure notice");
  let adGrantCalls = 0;
  const origPost = api.post;
  const origGet = api.get;
  api.post = async (url) => {
    if (url === "/api/draw/ad-grant") {
      adGrantCalls++;
      return { quota: { base: 1, adGrants: adGrantCalls, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: adGrantCalls } };
    }
    return {};
  };
  api.get = async () => ({ offer: roles, quota: { base: 1, adGrants: adGrantCalls, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: adGrantCalls } });
  try {
    const athena = roles.find((r) => r.id === "athena");
    const psyche = roles.find((r) => r.id === "psycheeros");
    const dAth1 = { date: "2026-12-25", seed: "s131-1", role: athena, tasks: [], seq: 1 };
    Object.assign(store.state, {
      tab: "today", status: "ready", date: "2026-12-25",
      draw: dAth1, drawsToday: [dAth1], activeDrawIndex: 0, inPackFlow: false, offer: [],
      quota: { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0 },
      adBusy: false, adMock: null, selected: null, anim: { kind: "" },
    });

    // (a) Start simulated playback (90ms for fast deterministic test): must NOT grant immediately
    const pWatch = store.watchAdForQuota({ mockDelayMs: 90, stayOnPage: true });
    assert.equal(adGrantCalls, 0, "#121: clicking watch-ad does NOT grant +1 immediately");
    assert.equal(store.state.adBusy, true, "#121: adBusy is true during countdown");
    assert.ok(store.state.adMock && store.state.adMock.active, "#121: adMock active state exposed for UI countdown");

    // Duplicate click while countdown runs -> rejected as busy, never double-grants
    const dupRes = await store.watchAdForQuota({ mockDelayMs: 90, stayOnPage: true });
    assert.equal(dupRes.ok, false);
    assert.equal(dupRes.reason, "busy", "#121: duplicate tap during countdown blocked");
    assert.equal(adGrantCalls, 0, "#121: still zero grants before countdown ends");

    // Overlay renders honest preview disclosure & cancel button; no watch-ad zone while playing
    events.length = 0;
    const mockZones = render.renderAdMockOverlay(vp, store.state);
    const mockTexts = events.filter((e) => e.op === "fillText").map((e) => e.text);
    assert.ok(mockTexts.some((t) => t.includes("预览模拟，正式版为微信激励视频")), "#121: overlay clearly states preview mock vs real WeChat video");
    assert.ok(mockTexts.some((t) => t.includes("剩余")), "#121: overlay displays countdown seconds");
    assert.ok(mockZones.some((z) => z.id === "ad-mock-cancel"), "#121: overlay provides cancel button");

    // Wait for completion -> grants strictly ONCE
    const doneRes = await pWatch;
    assert.equal(doneRes.ok, true, "#121: completes after countdown");
    assert.equal(adGrantCalls, 1, "#121: grants strictly ONCE on countdown completion");
    assert.equal(store.state.adMock, null, "#121: clears adMock after completion");
    assert.equal(store.state.adBusy, false, "#121: clears adBusy after completion");

    // (b) Cancel mid-countdown -> NO grant even after original duration elapses
    const pCancel = store.watchAdForQuota({ mockDelayMs: 120, stayOnPage: true });
    assert.equal(store.state.adMock && store.state.adMock.active, true);
    assert.equal(store.cancelAdMock(), true, "#121: cancelAdMock cancels active mock session");
    const cancelRes = await pCancel;
    assert.equal(cancelRes.ok, false);
    assert.equal(cancelRes.reason, "cancelled", "#121: cancel resolves as cancelled");
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(adGrantCalls, 1, "#121: cancelled simulation NEVER fires delayed grant");
    assert.equal(store.state.adMock, null);
    assert.equal(store.state.adBusy, false);

    // (c) Exhausted video state copy stays unchanged ("今日视频已用完")
    store.state.quota = { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0 };
    events.length = 0;
    const exToday = todayCard.render(vp, store.state);
    const exTexts = events.filter((e) => e.op === "fillText").map((e) => e.text);
    assert.ok(exTexts.includes("今日视频已用完"), "#121: exhausted copy unchanged");
    assert.ok(!exToday.zones.some((z) => z.id === "watch-ad"), "#121: exhausted state omits watch-ad zone");
  } finally {
    api.post = origPost;
    api.get = origGet;
    ad.resetCache();
  }

  // === #122 & #123: Unified stock count across Today & Collection, and Display Tier vs Stock separation ===
  const athena = roles.find((r) => r.id === "athena");
  const psyche = roles.find((r) => r.id === "psycheeros");
  const dA1 = { date: "2026-12-25", seed: "u-1", role: athena, tasks: [], seq: 1 };
  const dP1 = { date: "2026-12-25", seed: "u-2", role: psyche, tasks: [], seq: 2 };
  const dA2 = { date: "2026-12-25", seed: "u-3", role: athena, tasks: [], seq: 3 };

  // Case 1: 2 plain athena + 1 plain psyche -> Today thumb ×2, Today badge 库存×2, Collection 库存：2
  const inv2 = { version: 1, roles: { athena: { plain: 2, holo: 0, effect: 0, seenTimes: 2, displayTier: 1 }, psycheeros: { plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1 } } };
  const colCards2 = [
    { ...athena, owned: true, times: 2, days: 1, tier: 1, displayTier: 1, fusionCounts: fusionMod.getRoleCounts(inv2, "athena") },
    { ...psyche, owned: true, times: 1, days: 1, tier: 1, displayTier: 1, fusionCounts: fusionMod.getRoleCounts(inv2, "psycheeros") },
  ];
  Object.assign(store.state, {
    tab: "today", status: "ready", date: "2026-12-25",
    draw: dA2, drawsToday: [dA1, dP1, dA2], activeDrawIndex: 2, inPackFlow: false,
    fusion: inv2, collection: { cards: colCards2, loading: false, error: "" },
    quota: { base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 3, remaining: 0 },
    selected: null, scroll: 0, anim: { kind: "" },
  });
  events.length = 0;
  todayCard.render(vp, store.state);
  const todayTexts2 = events.filter((e) => e.op === "fillText").map((e) => e.text);
  assert.ok(todayTexts2.includes("×2") && todayTexts2.some((t) => t.includes("库存×2")), "#122: Today thumb & badge show unified stock 2");

  events.length = 0;
  render.renderCollection(vp, store.state);
  const colTexts2 = events.filter((e) => e.op === "fillText").map((e) => e.text);
  assert.ok(colTexts2.includes("库存：2") && colTexts2.includes("库存：1"), "#122: Collection shows matching stock totals 库存：2 and 库存：1");
  assert.equal(cardLevel.stockCountOf(store.state, "athena", 2), 2, "#122: stockCountOf unified source === 2");

  // Case 2: Fuse 2 plain -> 1 holo (drawsToday still has 2 athena draws, but stock total is now 1!) -> BOTH Today & Collection reflect stock=1
  const fused = fusionMod.fuse(inv2, "athena", "holo");
  assert.equal(fused.ok, true);
  store.state.fusion = fused.inventory;
  events.length = 0;
  todayCard.render(vp, store.state);
  const todayAfterFuse = events.filter((e) => e.op === "fillText").map((e) => e.text);
  assert.ok(!todayAfterFuse.includes("×2") && !todayAfterFuse.some((t) => t.includes("库存×2")), "#122: After fusing 2 plain->1 holo, Today no longer falsely displays ×2");
  events.length = 0;
  render.renderCollection(vp, store.state);
  const colAfterFuse = events.filter((e) => e.op === "fillText").map((e) => e.text);
  assert.ok(!colAfterFuse.includes("库存：2") && colAfterFuse.filter((t) => t === "库存：1").length === 2, "#122: Collection also shows 库存：1 matching Today");

  // Case 3 (#123): Athena has plain:1, holo:1, effect:1 (stock total=3). Switching displayTier 3->2->1 changes ONLY 展示 badge, NEVER 库存：3!
  const inv3 = { version: 1, roles: { athena: { plain: 1, holo: 1, effect: 1, seenTimes: 7, displayTier: 3 }, psycheeros: { plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1 } } };
  store.state.fusion = inv3;
  store.state.collection.cards = [
    { ...athena, owned: true, times: 7, days: 2, tier: 3, displayTier: 3, fusionCounts: fusionMod.getRoleCounts(inv3, "athena") },
    { ...psyche, owned: true, times: 1, days: 1, tier: 1, displayTier: 1, fusionCounts: fusionMod.getRoleCounts(inv3, "psycheeros") },
  ];
  for (const [tierNum, expectedLabel] of [[3, "展示：特效"], [2, "展示：彩光"], [1, "展示：普卡"]]) {
    const sw = store.setCardDisplayTier("athena", tierNum);
    assert.equal(sw.ok, true);
    const countsAfter = fusionMod.getRoleCounts(store.state.fusion, "athena");
    assert.equal(countsAfter.total, 3, `#123 tier=${tierNum}: total inventory count strictly unchanged (3)`);
    assert.equal(countsAfter.plain, 1);
    assert.equal(countsAfter.holo, 1);
    assert.equal(countsAfter.effect, 1);
    events.length = 0;
    render.renderCollection(vp, store.state);
    const cTexts = events.filter((e) => e.op === "fillText").map((e) => e.text);
    assert.ok(cTexts.includes(expectedLabel), `#123 tier=${tierNum}: collection badge updates to ${expectedLabel}`);
    assert.ok(cTexts.includes("库存：3"), `#123 tier=${tierNum}: collection stock badge stays 库存：3`);
  }

  // === #128/#134: Responsive swipe engage deadzone (12-14px < 60px), commit threshold kept >= 70px, pointer-following damping, press-and-drag glare ===
  assert.ok(app.TODAY_SWIPE_ENGAGE_PX >= 8 && app.TODAY_SWIPE_ENGAGE_PX <= 16, `#134: engage deadzone tightened to 8-16px (${app.TODAY_SWIPE_ENGAGE_PX})`);
  assert.ok(app.TODAY_SWIPE_CARD_ENGAGE_PX >= 8 && app.TODAY_SWIPE_CARD_ENGAGE_PX <= 16, `#134: on-card engage deadzone tightened to 8-16px (${app.TODAY_SWIPE_CARD_ENGAGE_PX})`);
  assert.ok(app.TODAY_SWIPE_COMMIT_PX >= 70, `#128/#134: commit threshold preserved (${app.TODAY_SWIPE_COMMIT_PX} >= 70)`);
  assert.ok(app.SWIPE_FOLLOW_RATIO >= 0.75 && app.SWIPE_FOLLOW_RATIO <= 0.95, `#128: follow ratio close to pointer (${app.SWIPE_FOLLOW_RATIO})`);
  assert.equal(app.shouldEngageSwipe(8, 0, false), false, "#134: 8px tap jitter does not engage swipe");
  assert.equal(app.shouldEngageSwipe(10, 0, true), false, "#134: 10px tap jitter on card does not engage swipe");
  assert.equal(app.shouldEngageSwipe(16, 0, true), true, "#134: 16px horizontal drag on card follows finger immediately (no 60px deadzone)");
  assert.equal(app.shouldEngageSwipe(28, 22, true), false, "#134: diagonal drag stays in glare/parallax without engaging swipe");
  assert.equal(app.shouldCommitSwipe(65, 0), false, "#128: 65px does not commit card switch");
  assert.equal(app.shouldCommitSwipe(82, 5), true, "#128: 82px horizontal swipe commits switch");
  assert.equal(app.shouldCommitSwipe(82, 75), false, "#128: steep diagonal drag does not switch");
  assert.ok(Math.abs(app.computeSwipeOffset(100, false) - 85) < 0.01, "#128: 100px drag maps smoothly to 85px");
  assert.ok(app.computeSwipeOffset(100, true) > 0 && app.computeSwipeOffset(100, true) <= 28, "#128: edge drag has soft bounded damping");

  // Plain tier 1 card on Today page: pressing produces restrained glare, releasing returns glareAlpha to 0 & stops RAF
  todayCard.reset();
  Object.assign(store.state, {
    tab: "today", status: "ready", draw: dA1, drawsToday: [dA1], activeDrawIndex: 0, inPackFlow: false,
    fusion: { version: 1, roles: { athena: { plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1 } } },
    selected: null, scroll: 0, anim: { kind: "" }, toast: "", toastAt: 0,
  });
  const T0 = Date.now() + 5000;
  animMod.withTime(T0, () => app.render(T0));
  assert.equal(todayCard.snapshot().glareAlpha, 0, "#128: idle plain card has zero glare");
  assert.equal(app.render(T0 + 1500), false, "#128: idle plain card stops RAF");
  const rPlain = todayCard.rect(vp);
  const px0 = rPlain.x + rPlain.w / 2, py0 = rPlain.y + rPlain.h / 2;
  animMod.withTime(T0 + 1600, () => {
    app.onTouchStart({ touches: [{ identifier: 9, clientX: px0, clientY: py0 }] });
    app.onTouchMove({ touches: [{ identifier: 9, clientX: px0 + 26, clientY: py0 - 12 }] });
    app.render(T0 + 1616);
  });
  const pressedSnap = todayCard.snapshot();
  assert.ok(pressedSnap.glareAlpha > 0 && pressedSnap.glareAlpha <= 0.25, `#128: pressing plain card renders restrained glare (${pressedSnap.glareAlpha})`);
  assert.equal(pressedSnap.holoMaterial, false, "#128: plain card glare never activates rainbow holo foil");
  animMod.withTime(T0 + 1650, () => app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 9, clientX: px0 + 26, clientY: py0 - 12 }] }));
  animMod.withTime(T0 + 2200, () => app.render(T0 + 2200));
  assert.equal(todayCard.snapshot().glareAlpha, 0, "#128: glare disappears completely after release");
  assert.equal(app.render(T0 + 2300), false, "#128: RAF stops after release settles");

  // === #129: Secondary fusion entry on Today page (compact slim ghost when actionable, absent when non-actionable) ===
  store.state.fusion = { version: 1, roles: { athena: { plain: 2, holo: 0, effect: 0, seenTimes: 2, displayTier: 1 } } };
  const fuseRes = todayCard.render(vp, store.state);
  const fuseZone = fuseRes.zones.find((z) => z.id === "go-collection-fusion");
  assert.ok(fuseZone, "#129: actionable fusion entry stays reachable");
  assert.ok(fuseZone.rect.h <= 26, `#129: secondary fusion chip is compact slim height (${fuseZone.rect.h} <= 26)`);
  assert.ok(fuseZone.rect.w < layout.innerW(), `#129: secondary fusion chip is not a full-width banner (${fuseZone.rect.w} < ${layout.innerW()})`);

  // Non-actionable (1 holo, 0 plain, 0 effect): no nagging fusion hint on Today page
  store.state.fusion = { version: 1, roles: { athena: { plain: 0, holo: 1, effect: 0, seenTimes: 2, displayTier: 2 } } };
  events.length = 0;
  const noFuseRes = todayCard.render(vp, store.state);
  const noFuseTexts = events.filter((e) => e.op === "fillText").map((e) => e.text);
  assert.ok(!noFuseRes.zones.some((z) => z.id === "go-collection-fusion"), "#129: no fusion CTA when not fuseable");
  assert.ok(!noFuseTexts.some((t) => t.includes("集齐") && t.includes("合成")), "#129: no nagging fusion progress text on Today page");

  // === #130: Hint copy consistency & at most ONE hint per screen ===
  const forbiddenHints = ["按住划划看反光", "划着看反光", "划着转转", "拖动倾斜翻面", "向上滑", "向下滑"];
  // Today first screen (scroll=0)
  events.length = 0;
  todayCard.render(vp, store.state);
  const tdHintTexts0 = events.filter((e) => e.op === "fillText").map((e) => e.text);
  const tdHintMatches0 = tdHintTexts0.filter((t) => /翻面|往下划|看反光/.test(t));
  assert.equal(tdHintMatches0.length, 1, `#130: Today scroll=0 renders strictly 1 hint (got ${JSON.stringify(tdHintMatches0)})`);
  for (const bad of forbiddenHints) assert.ok(!tdHintTexts0.some((t) => t.includes(bad)), `#130: Today omits inconsistent hint "${bad}"`);

  // Detail sheet first screen (scroll=0)
  store.state.tab = "collection";
  store.state.selected = store.state.collection.cards[0];
  store.state.sheetScroll = 0;
  events.length = 0;
  offEvents.length = 0;
  render.renderSheet(vp, store.state);
  const shTexts0 = events.concat(offEvents).filter((e) => e.op === "fillText").map((e) => e.text);
  const shHintMatches0 = shTexts0.filter((t) => /翻面|往下划|看大图|看立体/.test(t));
  assert.equal(shHintMatches0.length, 1, `#130: Detail sheet scroll=0 renders strictly 1 hint (got ${JSON.stringify(shHintMatches0)})`);
  for (const bad of forbiddenHints) assert.ok(!shTexts0.some((t) => t.includes(bad)), `#130: Detail sheet omits inconsistent hint "${bad}"`);

  // === #131: Disabled arrow contrast & safe-area non-overlapping position (Today & Viewer) ===
  const stArrow = todayCard.SIDE_ARROW_STYLE;
  assert.ok(stArrow && stArrow.disabled && stArrow.enabled, "#131: SIDE_ARROW_STYLE exported");
  assert.notEqual(stArrow.disabled.fill, stArrow.enabled.fill, "#131: disabled arrow fill distinct from enabled");
  assert.notEqual(stArrow.disabled.symbolColor, stArrow.enabled.symbolColor, "#131: disabled symbol color distinct from enabled");

  store.state.tab = "today";
  store.state.selected = null;
  store.state.draw = dA2;
  store.state.drawsToday = [dA1, dP1, dA2];
  store.state.activeDrawIndex = 2; // unique index 0 -> prev disabled, next enabled
  events.length = 0;
  const multiRes131 = todayCard.render(vp, store.state);
  const prevSymEv = events.find((e) => e.op === "fillText" && e.text === "‹");
  const nextSymEv = events.find((e) => e.op === "fillText" && e.text === "›");
  assert.ok(prevSymEv && nextSymEv, "#131: both prev and next arrows drawn on Today multi-card");
  assert.equal(prevSymEv.alpha, 1, "#131: disabled arrow drawn at full alpha (not faded to 0.28 invisibility)");
  assert.equal(prevSymEv.color, stArrow.disabled.symbolColor, "#131: disabled left arrow uses distinct readable muted color");
  assert.equal(nextSymEv.color, stArrow.enabled.symbolColor, "#131: enabled right arrow uses active ink color");
  const cardZone131 = multiRes131.zones.find((z) => z.id === "today-card").rect;
  const actualCardR = { x: cardZone131.x + 10, y: cardZone131.y + 10, w: cardZone131.w - 20, h: cardZone131.h - 20 };
  const arrowLayout = todayCard.computeSideArrowRects(vp, actualCardR);
  assert.ok(arrowLayout.prev.x >= 10, `#131: Today prev arrow inside left safe area (${arrowLayout.prev.x} >= 10)`);
  assert.ok(arrowLayout.prev.x + arrowLayout.prev.w <= actualCardR.x - 8, `#131: Today prev arrow (${arrowLayout.prev.x + arrowLayout.prev.w}) never overlaps card (${actualCardR.x})`);
  assert.ok(arrowLayout.next.x >= actualCardR.x + actualCardR.w + 8, `#131: Today next arrow (${arrowLayout.next.x}) never overlaps card (${actualCardR.x + actualCardR.w})`);
  assert.ok(arrowLayout.next.x + arrowLayout.next.w <= layout.W - 10, "#131: Today next arrow inside right safe area");

  const vl131 = render.cardViewer.layout(vp);
  assert.ok(vl131.prev.x >= 10, `#131: Viewer prev arrow inside left safe area (${vl131.prev.x} >= 10)`);
  assert.ok(vl131.prev.x + vl131.prev.w <= vl131.card.x - 8, "#131: Viewer prev arrow never overlaps card");
  assert.ok(vl131.next.x >= vl131.card.x + vl131.card.w + 8, "#131: Viewer next arrow never overlaps card");
  assert.ok(vl131.next.x + vl131.next.w <= layout.W - 10, "#131: Viewer next arrow inside right safe area");

  assert.equal(getShadowBlurWrites(), 0, "SE131: zero shadowBlur writes");
});

test("SE132 (#121 P1, #132, #133, #134, v132): real-path preview-api+store+app ad cancel/no-deduct/re-watch/single-grant, unified desktop/touch hint copy, card-owned fusion progress, and tightened swipe deadzone", async () => {
  const { getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["env", "api", "ad", "config", "theme", "layout", "starfield", "backdrop", "effects", "glass", "pack", "fusion", "card-level", "role-art", "today-card", "packview", "render", "store", "app"]);
  const env = require("../game/js/env.js");
  const ad = require("../game/js/ad.js");
  const config = require("../game/js/config.js");
  const layout = require("../game/js/layout.js");
  const pack = require("../game/js/pack.js");
  const roleLines = require("../game/js/role-lines.js");
  const animMod = require("../game/js/animation.js");
  const fusionMod = require("../game/js/fusion.js");
  const todayCard = require("../game/js/today-card.js");
  const render = require("../game/js/render.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  const roles = require("../shared/roles.json").roles;
  const { pathToFileURL } = require("node:url");
  const previewApiMod = await import(pathToFileURL(path.join(ROOT, "web/preview-api.js")).href);

  // 0. Version v132 & redlines preserved
  assert.equal(config.BUILD_TAG, "v132", "SE132: config.BUILD_TAG === v132");
  assert.equal(pack.TEAR_SWIPE, 150, "SE132 redline: TEAR_SWIPE=150");
  assert.equal(pack.FLIP_MS, 420, "SE132 redline: FLIP_MS=420");
  assert.equal(roleLines.mottoOf("psycheeros"), "For the one who doesn't know. 心有所向，行有所往。", "SE132 redline: Psyche motto verbatim");

  const makeCtxSpy = (events) => {
    const stack = [];
    return {
      font: "12px sans-serif", fillStyle: "#000", strokeStyle: "#000", lineWidth: 1,
      globalAlpha: 1, textAlign: "left", textBaseline: "alphabetic", globalCompositeOperation: "source-over",
      save() { stack.push({ globalAlpha: this.globalAlpha, fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, font: this.font }); },
      restore() { const s = stack.pop(); if (s) Object.assign(this, s); },
      setTransform() {}, transform() {}, translate() {}, scale() {}, rotate() {}, setLineDash() {},
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, bezierCurveTo() {}, arc() {}, ellipse() {}, rect() {}, clip() {},
      stroke() { events.push({ op: "stroke", strokeStyle: String(this.strokeStyle), lineWidth: this.lineWidth, alpha: this.globalAlpha }); },
      fill() { events.push({ op: "fill", fillStyle: String(this.fillStyle), alpha: this.globalAlpha }); },
      clearRect() {}, drawImage() {},
      createLinearGradient() { return { addColorStop() {} }; },
      createRadialGradient() { return { addColorStop() {} }; },
      measureText(t) { return { width: String(t || "").length * 8 }; },
      fillRect(x, y, w, h) { events.push({ op: "fillRect", x, y, w, h, fillStyle: String(this.fillStyle), alpha: this.globalAlpha }); },
      fillText(t, x, y) { events.push({ op: "fillText", text: String(t), x, y, color: String(this.fillStyle), font: String(this.font), alpha: this.globalAlpha }); },
    };
  };

  // Real browser-like localStorage + preview-api backend (no mocked api.post)
  const localMap = new Map();
  const fakeLocalStorage = {
    getItem: (k) => (localMap.has(k) ? localMap.get(k) : null),
    setItem: (k, v) => { localMap.set(k, String(v)); },
    removeItem: (k) => { localMap.delete(k); },
  };
  const previewApi = previewApiMod.createPreviewAPI(roles, {
    storage: fakeLocalStorage,
    getToday: () => "2026-12-24", // non-holiday: base=1, adMax=2, cap=3
  });

  const events = [];
  const offEvents = [];
  const mainCv = { width: 750, height: 1624, getContext: () => makeCtxSpy(events) };
  let simPlatform = "ios";
  const wxStorage = Object.create(null);
  const realWx = {
    getStorageSync: (k) => wxStorage[k] || "",
    setStorageSync: (k, v) => { wxStorage[k] = v; },
    removeStorageSync: (k) => { delete wxStorage[k]; },
    login: (o) => o.success({ code: "se132" }),
    request: (o) => {
      queueMicrotask(() => {
        const res = previewApi.request(o.method || "GET", o.url, o.data);
        o.success(res);
      });
    },
    getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, screenWidth: 375, screenHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778, right: 375 } }),
    getSystemInfoSync: () => ({ ...realWx.getWindowInfo(), platform: simPlatform }),
    createCanvas: () => mainCv,
    createOffscreenCanvas: (o) => ({ width: o.width, height: o.height, getContext: () => makeCtxSpy(offEvents) }),
    showToast: () => {}, vibrateShort: () => {}, onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {},
  };
  env.setWx(realWx);
  env.refreshMetrics();
  app.setCanvas(mainCv);
  const vp = env.viewport();

  try {
    // === #121 P1: Real-path start -> cancel -> re-watch -> complete (including localStorage persistence & UI cancel tap) ===
    await store.loadToday({ nowDate: "2026-12-24" });
    assert.deepEqual(store.state.quota, { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 0, remaining: 1 });
    // Consume base draw so remaining === 0, adGrants === 0
    store.chooseSeries("joy");
    store.enterTear();
    store.openPack();
    store.enterRing();
    store.flipCard(store.state.offer[0].id, 0);
    await store.confirmPick();
    store.finishReveal();
    assert.deepEqual(store.state.quota, { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0 }, "#121 baseline before ad");
    const storageBeforeCancel = fakeLocalStorage.getItem("roles.web-preview.v1");

    // (a) Start simulated video -> cancel via real canvas tap on ad-mock-cancel -> quota & localStorage UNCHANGED
    const pCancel1 = store.watchAdForQuota({ mockDelayMs: 120, stayOnPage: true });
    assert.equal(store.state.adBusy, true);
    assert.ok(store.state.adMock && store.state.adMock.active);
    assert.equal(store.state.quota.adGrants, 0, "#121: starting mock video does NOT pre-deduct adGrants");
    assert.equal(store.state.quota.remaining, 0, "#121: starting mock video does NOT pre-grant remaining");
    // Render real frame so app zones include ad-mock-cancel, then tap cancel button with slight 5px finger tremor
    app.render(10000);
    const mockZones121 = render.renderAdMockOverlay(vp, store.state);
    const cancelZ = mockZones121.find((z) => z.id === "ad-mock-cancel");
    assert.ok(cancelZ, "#121: cancel button zone present");
    const sx = env.size().width / env.DESIGN_WIDTH;
    const cx = (cancelZ.rect.x + cancelZ.rect.w / 2) * sx;
    const cy = (cancelZ.rect.y + cancelZ.rect.h / 2) * sx;
    app.onTouchStart({ touches: [{ identifier: 1, clientX: cx, clientY: cy }] });
    app.onTouchMove({ touches: [{ identifier: 1, clientX: cx + 6, clientY: cy + 4 }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 1, clientX: cx + 6, clientY: cy + 4 }] });
    const cancelRes1 = await pCancel1;
    assert.equal(cancelRes1.ok, false, "#121: cancelled playback returns ok:false");
    assert.equal(cancelRes1.reason, "cancelled", "#121: cancel reason === cancelled");
    await new Promise((r) => setTimeout(r, 160));
    assert.equal(store.state.adBusy, false, "#121: adBusy cleared after cancel");
    assert.equal(store.state.adMock, null, "#121: adMock cleared after cancel");
    assert.deepEqual(store.state.quota, { base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 0 }, "#121: quota completely unchanged after cancel");
    assert.equal(fakeLocalStorage.getItem("roles.web-preview.v1"), storageBeforeCancel, "#121: persisted localStorage unchanged after cancel");
    // Verify backend /api/draw/today also agrees adGrants=0, remaining=0
    const afterCancelToday = previewApi.request("GET", "/api/draw/today").data.data;
    assert.equal(afterCancelToday.quota.adGrants, 0, "#121: backend adGrants === 0 after cancel");
    assert.equal(afterCancelToday.quota.remaining, 0, "#121: backend remaining === 0 after cancel");

    // (b) Immediate re-watch after cancel (before old microtask could race) -> double-click during countdown -> completes ONCE (+1)
    const pCancelRace = store.watchAdForQuota({ mockDelayMs: 120, stayOnPage: true });
    assert.equal(store.cancelAdMock(), true);
    // Start a brand-new playback synchronously in the same tick right after cancelAdMock!
    const pRewatch = store.watchAdForQuota({ mockDelayMs: 90, stayOnPage: true });
    assert.equal(store.state.adBusy, true, "#121: immediate re-watch after cancel stays busy");
    assert.ok(store.state.adMock && store.state.adMock.active, "#121: immediate re-watch after cancel shows active mock overlay");
    // Duplicate click while re-watch runs -> blocked as busy, never double-grants
    const pDup = await store.watchAdForQuota({ mockDelayMs: 90, stayOnPage: true });
    assert.equal(pDup.ok, false);
    assert.equal(pDup.reason, "busy", "#121: rapid double-click during playback rejected");
    const [raceCancelOut, rewatchOut] = await Promise.all([pCancelRace, pRewatch]);
    assert.equal(raceCancelOut.ok, false, "#121: cancelled prior session never grants");
    assert.equal(rewatchOut.ok, true, "#121: re-watch after cancel succeeds once full countdown finishes");
    assert.deepEqual(store.state.quota, { base: 1, adGrants: 1, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 1 }, "#121: full countdown grants strictly +1 once");
    const persistedAfterGrant = JSON.parse(fakeLocalStorage.getItem("roles.web-preview.v1"));
    assert.equal(persistedAfterGrant.adGrants["2026-12-24"], 1, "#121: localStorage persists adGrants=1 strictly once");

    // === #132: Consistent gesture copy across Today / Detail / Viewer, with accurate Desktop (滚轮) vs Touch (往下划) ===
    const athena = roles.find((r) => r.id === "athena");
    const psyche = roles.find((r) => r.id === "psycheeros");
    const dAth = { date: "2026-12-24", seed: "s132-a", role: athena, tasks: [], seq: 1 };
    const dPsy = { date: "2026-12-24", seed: "s132-p", role: psyche, tasks: [], seq: 2 };
    const inv132 = {
      version: 1,
      roles: {
        athena: { plain: 2, holo: 0, effect: 0, seenTimes: 2, displayTier: 1 },
        psycheeros: { plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1 },
      },
    };
    const cards132 = [
      { ...athena, owned: true, times: 2, days: 1, tier: 1, displayTier: 1, fusionCounts: fusionMod.getRoleCounts(inv132, "athena") },
      { ...psyche, owned: true, times: 1, days: 1, tier: 1, displayTier: 1, fusionCounts: fusionMod.getRoleCounts(inv132, "psycheeros") },
    ];
    Object.assign(store.state, {
      tab: "today", status: "ready", date: "2026-12-24",
      draw: dAth, drawsToday: [dAth, dPsy], activeDrawIndex: 0, inPackFlow: false,
      fusion: inv132, collection: { cards: cards132, loading: false, error: "" },
      selected: null, scroll: 0, scrollMax: 120, sheetScroll: 0, sheetScrollMax: 120, anim: { kind: "" },
    });

    // Desktop mode (platform: web): uses 滚轮, never contradicts with 往下划（滚轮）, uses 按住看反光 everywhere (never 拖动看立体)
    simPlatform = "web";
    assert.equal(env.inputMode(), "desktop", "#132: web platform resolves to desktop inputMode");
    events.length = 0;
    todayCard.render(vp, store.state);
    const deskTodayTexts = events.filter((e) => e.op === "fillText").map((e) => e.text);
    const deskTodayCue = deskTodayTexts.find((t) => t.includes("看今日任务"));
    assert.ok(deskTodayCue && deskTodayCue.includes("按住看反光") && deskTodayCue.includes("滚轮看今日任务") && !deskTodayCue.includes("往下划"),
      `#132 desktop Today cue unified (got "${deskTodayCue}")`);
    const deskOuterToday = render.stageHintText(store.state, { stage: "", multiToday: true, todayVideo: false });
    assert.ok(deskOuterToday.includes("按住看反光") && deskOuterToday.includes("滚轮看今日任务") && !deskOuterToday.includes("往下划"),
      `#132 desktop outer Today hint unified (got "${deskOuterToday}")`);

    // Desktop detail sheet: uses 滚轮可以合成 & 按住看反光 · 点一下看大图 (never 拖动看立体)
    store.state.tab = "collection";
    store.state.selected = cards132[0];
    events.length = 0;
    offEvents.length = 0;
    render.renderSheet(vp, store.state);
    const deskSheetTexts = events.concat(offEvents).filter((e) => e.op === "fillText").map((e) => e.text);
    assert.ok(deskSheetTexts.includes("滚轮可以合成 ↓"), `#132 desktop detail sheet uses 滚轮可以合成 ↓`);
    assert.ok(!deskSheetTexts.some((t) => t.includes("拖动看立体")), "#132 desktop detail sheet drops 拖动看立体");
    const deskOuterSheet = render.stageHintText(store.state, { sheetVideo: false });
    assert.ok(deskOuterSheet.includes("按住看反光") && deskOuterSheet.includes("滚轮可以合成") && !deskOuterSheet.includes("拖动看立体"),
      `#132 desktop outer sheet hint unified (got "${deskOuterSheet}")`);

    // Touch mode (platform: ios): uses 往下划, never 滚轮, keeps 按住看反光 everywhere
    simPlatform = "ios";
    assert.equal(env.inputMode(), "touch", "#132: ios platform resolves to touch inputMode");
    store.state.tab = "today";
    store.state.selected = null;
    events.length = 0;
    todayCard.render(vp, store.state);
    const touchTodayTexts = events.filter((e) => e.op === "fillText").map((e) => e.text);
    const touchTodayCue = touchTodayTexts.find((t) => t.includes("看今日任务"));
    assert.ok(touchTodayCue && touchTodayCue.includes("按住看反光") && touchTodayCue.includes("往下划看今日任务") && !touchTodayCue.includes("滚轮"),
      `#132 touch Today cue unified (got "${touchTodayCue}")`);
    const touchOuterToday = render.stageHintText(store.state, { stage: "", multiToday: true, todayVideo: false });
    assert.ok(touchOuterToday.includes("按住看反光") && touchOuterToday.includes("往下划看今日任务") && !touchOuterToday.includes("滚轮"),
      `#132 touch outer Today hint unified (got "${touchOuterToday}")`);

    store.state.tab = "collection";
    store.state.selected = cards132[0];
    events.length = 0;
    offEvents.length = 0;
    render.renderSheet(vp, store.state);
    const touchSheetTexts = events.concat(offEvents).filter((e) => e.op === "fillText").map((e) => e.text);
    assert.ok(touchSheetTexts.includes("往下划可以合成 ↓"), "#132 touch detail sheet uses 往下划可以合成 ↓");
    assert.ok(!touchSheetTexts.some((t) => t.includes("拖动看立体") || t.includes("滚轮")), "#132 touch detail sheet drops 拖动看立体 & 滚轮");
    const touchOuterSheet = render.stageHintText(store.state, { sheetVideo: false });
    assert.ok(touchOuterSheet.includes("按住看反光") && touchOuterSheet.includes("往下划可以合成") && !touchOuterSheet.includes("拖动看立体"),
      `#132 touch outer sheet hint unified (got "${touchOuterSheet}")`);

    // === #133: Card-owned fusion entries & progress (card name + current stock/cost everywhere) ===
    // 1) Collection goal panel clearly attributes fusion entry & progress to 雅典娜 (not generic global fusion)
    store.state.selected = null;
    events.length = 0;
    render.renderCollection(vp, store.state);
    const col133Texts = events.filter((e) => e.op === "fillText").map((e) => e.text);
    assert.ok(col133Texts.some((t) => t.includes("雅典娜") && t.includes("2") && t.includes("可合成彩光")),
      `#133 collection goal panel explicitly shows card name + stock/cost (got ${JSON.stringify(col133Texts)})`);
    assert.ok(col133Texts.some((t) => t.includes("去合成雅典娜")), "#133 collection fusion CTA explicitly names target card 雅典娜");

    // 2) Detail sheet fusion panel header & buttons explicitly attribute to 雅典娜·清醒 + show stock/cost
    store.state.selected = cards132[0];
    store.state.sheetScroll = 200;
    events.length = 0;
    offEvents.length = 0;
    render.renderSheet(vp, store.state);
    const sh133Texts = events.concat(offEvents).filter((e) => e.op === "fillText").map((e) => e.text);
    assert.ok(sh133Texts.includes(`${athena.name} · 卡牌合成`), `#133 detail fusion panel title names current card (${athena.name} · 卡牌合成)`);
    assert.ok(sh133Texts.some((t) => t.startsWith(`材料库存：${athena.name}`)), "#133 detail inventory summary names current card");
    assert.ok(sh133Texts.includes("合成彩光（2/2）"), "#133 holo fusion button shows current stock/cost (2/2)");
    assert.ok(sh133Texts.includes("合成特效（0/2，差2张）"), "#133 effect fusion button shows current stock/cost + missing");

    // 3) Today page secondary fusion chip explicitly names the active card & stock/cost
    store.state.tab = "today";
    store.state.selected = null;
    events.length = 0;
    todayCard.render(vp, store.state);
    const td133Texts = events.filter((e) => e.op === "fillText").map((e) => e.text);
    assert.ok(td133Texts.some((t) => t.includes(athena.name) && t.includes("2/2") && t.includes("合成彩光")),
      `#133 Today fusion chip names card + stock/cost (got ${JSON.stringify(td133Texts)})`);

    // === #134: Tightened swipe follow deadzone (12-14px << 60px) while tap-to-flip & button clicks remain crisp ===
    assert.ok(app.TODAY_SWIPE_ENGAGE_PX >= 8 && app.TODAY_SWIPE_ENGAGE_PX <= 16, `#134 TODAY_SWIPE_ENGAGE_PX=${app.TODAY_SWIPE_ENGAGE_PX} in [8, 16]`);
    assert.ok(app.TODAY_SWIPE_CARD_ENGAGE_PX >= 8 && app.TODAY_SWIPE_CARD_ENGAGE_PX <= 16, `#134 TODAY_SWIPE_CARD_ENGAGE_PX=${app.TODAY_SWIPE_CARD_ENGAGE_PX} in [8, 16]`);
    todayCard.reset();
    store.state.scroll = 0;
    const T134 = 20000;
    animMod.withTime(T134, () => app.render(T134));
    const rCard = todayCard.rect(vp);
    const cardCx = (rCard.x + rCard.w / 2) * sx;
    const cardCy = (rCard.y + rCard.h / 2) * sx;
    // (a) 18px horizontal drag on card engages follow immediately (swipeOffsetX !== 0, way below old 64px deadzone)
    animMod.withTime(T134 + 100, () => {
      app.onTouchStart({ touches: [{ identifier: 21, clientX: cardCx, clientY: cardCy }] });
      app.onTouchMove({ touches: [{ identifier: 21, clientX: cardCx - 18 * sx, clientY: cardCy }] });
    });
    assert.ok(todayCard.snapshot().swipeOffsetX < -10, `#134: 18px horizontal drag immediately moves card (offset=${todayCard.snapshot().swipeOffsetX})`);
    // Releasing at 18px (< 76px commit) rebounds without switching card or flipping
    animMod.withTime(T134 + 130, () => {
      app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 21, clientX: cardCx - 18 * sx, clientY: cardCy }] });
    });
    animMod.withTime(T134 + 400, () => app.render(T134 + 400));
    assert.equal(store.state.draw.role.id, "athena", "#134: 18px release rebounds without accidental card switch");
    assert.equal(todayCard.snapshot().back, false, "#134: 18px drag release never accidentally flips card");

    // (b) Tap with tiny 3px tremor on card flips card normally without engaging swipe
    animMod.withTime(T134 + 500, () => {
      app.onTouchStart({ touches: [{ identifier: 22, clientX: cardCx, clientY: cardCy }] });
      app.onTouchMove({ touches: [{ identifier: 22, clientX: cardCx + 3 * sx, clientY: cardCy + 2 * sx }] });
      app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 22, clientX: cardCx + 3 * sx, clientY: cardCy + 2 * sx }] });
    });
    animMod.withTime(T134 + 950, () => app.render(T134 + 950));
    assert.equal(todayCard.snapshot().back, true, "#134: tap with 3px jitter flips card cleanly");
  } finally {
    ad.resetCache();
  }

  assert.equal(getShadowBlurWrites(), 0, "SE132: zero shadowBlur writes");
});

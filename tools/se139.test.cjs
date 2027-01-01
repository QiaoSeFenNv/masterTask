const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.resolve(__dirname, "..");

function fresh(names) {
  for (const n of names) delete require.cache[require.resolve(`../game/js/${n}.js`)];
}
function makeCtx(events) {
  const stack = [];
  return {
    font: "12px sans-serif", fillStyle: "#000", strokeStyle: "#000", lineWidth: 1,
    globalAlpha: 1, textAlign: "left", textBaseline: "alphabetic", globalCompositeOperation: "source-over",
    save() { stack.push({ globalAlpha: this.globalAlpha, fillStyle: this.fillStyle, font: this.font }); },
    restore() { const s = stack.pop(); if (s) Object.assign(this, s); },
    setTransform() {}, transform() {}, translate() {}, scale() {}, rotate() {}, setLineDash() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, bezierCurveTo() {}, arc() {}, ellipse() {}, rect() {}, clip() {},
    stroke() {}, fill() {}, clearRect() {}, drawImage() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    measureText(t) { return { width: String(t || "").length * 8 }; },
    fillRect() {},
    fillText(t, x, y) { events.push({ text: String(t), x, y }); },
  };
}

test("SE139 v142: 三入口/合成独立/图鉴只鉴赏/选包-数量-撕包-多张揭晓无环", async () => {
  fresh(["env","api","ad","config","theme","layout","starfield","backdrop","effects","glass","pack","fusion","card-level","role-art","today-card","packview","render","store","app","draw","animation","assets","cardface","cardback","holo-card","parallax-card","role-lines","role-video","story","share-card","athena-fx","sfx","bg","pag-reveal","pag-tear"]);
  const env = require("../game/js/env.js");
  const config = require("../game/js/config.js");
  const pack = require("../game/js/pack.js");
  const render = require("../game/js/render.js");
  const packview = require("../game/js/packview.js");
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");
  const fusion = require("../game/js/fusion.js");
  const roles = require("../shared/roles.json").roles;
  const previewApiMod = await import("file://" + path.join(ROOT, "web/preview-api.js"));

  assert.equal(config.BUILD_TAG, "v156");
  assert.equal(pack.TEAR_SWIPE, 150);
  assert.equal(pack.FLIP_MS, 420);
  assert.deepEqual(render.TABS.map(t => t.id), ["today", "fusion", "collection"]);
  assert.deepEqual(render.TABS.map(t => t.label), ["今日", "合成", "图鉴"]);

  const localMap = new Map();
  const previewApi = previewApiMod.createPreviewAPI(roles, {
    storage: { getItem: k => localMap.get(k) ?? null, setItem: (k, v) => localMap.set(k, String(v)), removeItem: k => localMap.delete(k) },
    getToday: () => "2026-12-25",
  });
  const events = [], offEvents = [];
  const mainCv = { width: 750, height: 1624, getContext: () => makeCtx(events) };
  const wxStorage = {};
  const wx = {
    getStorageSync: k => wxStorage[k] || "", setStorageSync: (k, v) => { wxStorage[k] = v; }, removeStorageSync: k => { delete wxStorage[k]; },
    login: o => o.success({ code: "se139" }),
    request: o => queueMicrotask(() => o.success(previewApi.request(o.method || "GET", o.url, o.data))),
    getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, screenWidth: 375, screenHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778, right: 375 } }),
    getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778, right: 375 }, platform: "ios" }),
    createCanvas: () => mainCv,
    createOffscreenCanvas: o => ({ width: o.width, height: o.height, getContext: () => makeCtx(offEvents) }),
    showToast() {}, vibrateShort() {}, onTouchStart() {}, onTouchMove() {}, onTouchEnd() {},
  };
  env.setWx(wx); env.refreshMetrics(); app.setCanvas(mainCv);
  const vp = env.viewport();
  const texts = () => events.map(e => e.text);

  await store.loadToday({ nowDate: "2026-12-25" });
  assert.equal(store.state.quota.remaining, 2, "基础1+节日1");
  assert.equal(store.stage(), "pack", "先选包");
  // 看视频取消不扣、完播+1回抽卡页，攒到3次
  const pCancel = store.watchAdForQuota({ mockDelayMs: 60 });
  store.cancelAdMock();
  assert.equal((await pCancel).ok, false);
  assert.equal(store.state.quota.remaining, 2, "取消不发放");
  await store.watchAdForQuota({ mockDelayMs: 30 });
  assert.equal(store.state.quota.remaining, 3, "视频后与已有机会合并攒3次");
  assert.equal(store.stage(), "packPick", "视频后直接回多包选择");
  events.length = 0;
  let zones = packview.render(vp, store.state).zones;
  assert.equal(zones.filter(z => z.id === "pack-option").length, 1, "只有中间包可选");
  assert.deepEqual(zones.filter(z => z.id === "pack-side").map(z => z.packIndex), [19, 1], "首尾相连的两侧包可居中");
  assert.ok(texts().includes("选一个卡包"));

  // 选包->数量（默认全部3）->选1包扣1剩2
  store.chooseSeries("joy");
  assert.equal(store.state.anim.kind, "packPick", "先显示多个实体卡包");
  store.choosePack(0);
  assert.equal(store.state.anim.kind, "quantity");
  events.length = 0;
  zones = packview.render(vp, store.state).zones;
  assert.deepEqual(zones.filter(z => z.id === "draw-count").map(z => z.count), [1, 2, 3]);
  assert.ok(texts().some(t => t === "撕开 3 包"), "默认全部");
  store.setDrawCount(1); store.confirmDrawCount();
  assert.equal(store.state.anim.kind, "opening");
  store.enterTear(); store.openPack();
  const single = await store.completeTear();
  assert.equal(single.length, 1);
  assert.equal(store.state.quota.remaining, 2, "选1包扣1剩2");
  store.finishReveal();
  assert.equal(store.stage(), "", "揭晓后去今日");

  // 视频后合并多开：再看视频攒到3，一次撕3包揭晓3张扣3
  await store.resumeDraw();
  assert.equal(store.stage(), "pack", "抽卡页保留");
  await store.watchAdForQuota({ mockDelayMs: 30 });
  assert.equal(store.state.quota.remaining, 3);
  store.chooseSeries("joy");
  assert.equal(store.state.anim.kind, "packPick", "先显示多个实体卡包");
  store.choosePack(0);
  assert.equal(store.state.anim.kind, "quantity");
  store.confirmDrawCount(); store.enterTear(); store.openPack();
  const multi = await store.completeTear();
  assert.equal(multi.length, 3, "攒3次选3包一次揭晓3张");
  assert.equal(store.state.revealDraws.length, 3);
  assert.equal(store.state.quota.remaining, 0, "一次扣3");
  events.length = 0;
  packview.render(vp, store.state);
  assert.ok(texts().some(t => t === "第 1 / 3 张"));
  for (let i = 0; i < multi.length; i++) {
    events.length = 0;
    packview.render(vp, store.state);
    assert.ok(texts().some(t => t.includes(multi[i].role.name)), "135 逐张揭晓全名完整: " + multi[i].role.name);
    if (i < multi.length - 1) assert.equal(store.advanceReveal(), true);
  }
  assert.ok(!texts().some(t => t.includes("…") && t.includes("普绪克")), "长卡名不截断");
  store.finishReveal();
  assert.equal(store.state.drawsToday.length, 4, "今日多卡保留（合并×N由今日页 dedupe）");

  // 额度用完抽卡页仍保留；视频已用完显示灰置文案无 watch-ad zone
  await store.resumeDraw();
  assert.equal(store.stage(), "pack");
  events.length = 0;
  zones = packview.render(vp, store.state).zones;
  assert.ok(!zones.some(z => z.id === "watch-ad"), "视频用完无可点入口");
  assert.ok(texts().includes("今日视频已用完"));
  store.finishDrawing();
  // 只有1次机会：选包直接撕，无数量步
  store.state.quota = { base: 1, adGrants: 2, adMax: 2, holiday: 1, cap: 3, used: 3, remaining: 1 };
  store.state.inPackFlow = true;
  store.state.anim = { kind: "pack", at: 0, series: "joy" };
  store.chooseSeries("joy");
  assert.equal(store.state.anim.kind, "packPick", "先显示多个实体卡包");
  store.choosePack(0);
  assert.equal(store.state.anim.kind, "opening", "1次无数量步");
  store.finishDrawing();

  // 底部三入口一键切换
  store.setTab("fusion"); assert.equal(store.state.tab, "fusion");
  store.setTab("collection"); assert.equal(store.state.tab, "collection");
  store.setTab("today"); assert.equal(store.state.tab, "today");
  const tabRects = render.renderTabbar(vp, "fusion", {});
  assert.deepEqual(tabRects.map(r => r.id), ["today", "fusion", "collection"]);

  // 合成独立页：seed库存走通一次合成，长卡名完整、无重复小卡
  await store.loadCollection();
  const psyche = roles.find(r => r.id === "psycheeros");
  store.state.fusion = { version: 1, roles: { psycheeros: { plain: 2, holo: 0, effect: 0, seenTimes: 3, displayTier: 1 }, athena: { plain: 1, holo: 0, effect: 0, seenTimes: 1, displayTier: 1 } } };
  store.setTab("fusion"); store.selectFusionRole("psycheeros");
  await store.loadCollection();
  events.length = 0;
  const fz = render.renderFusion(vp, store.state).zones;
  assert.ok(fz.some(z => z.id === "fuse-holo"), "合成页有合成按钮");
  assert.ok(fz.some(z => z.id === "fusion-tier"), "合成页有档位选择");
  assert.ok(fz.some(z => z.id === "fusion-select"), "合成页选卡");
  assert.ok(texts().includes(psyche.name), "135 合成页全名完整");
  assert.ok(texts().some(t => t.includes(psyche.name + " · 卡牌合成")), "135 合成标题全名");
  assert.ok(!texts().some(t => t.includes("普绪克与厄…") || t.includes("普绪克…")), "135 无截断");
  const res = store.fuseCard("psycheeros", "holo");
  assert.equal(res.ok, true, "合成页独立完成一次合成");
  assert.equal(fusion.getRoleCounts(store.state.fusion, "psycheeros").holo, 1);
  store.closeFusionCelebration();

  // 图鉴只鉴赏：无合成控件/下一步按钮；详情无合成/档位控件、无上方重复小卡(136)
  store.setTab("collection");
  await store.loadCollection();
  events.length = 0;
  const cz = render.renderCollection(vp, store.state).zones;
  assert.ok(cz.length && cz.every(z => z.id === "card"), "图鉴只有卡片入口: " + cz.map(z => z.id));
  assert.ok(!texts().some(t => t.includes("去合成") || t.includes("集齐目标")), "图鉴不引导合成");
  const card = store.state.collection.cards.find(c => c.id === "psycheeros");
  store.selectCard(card);
  events.length = 0;
  const bgZones = render.renderCollection(vp, store.state).zones;
  assert.deepEqual(bgZones, [], "136 详情打开时图鉴背景无重复小卡入口");
  const sheetZones = render.renderSheet(vp, store.state);
  const sheetIds = sheetZones.map(z => z.id);
  for (const bad of ["fuse-holo", "fuse-effect", "sheet-tier", "viewer-tier", "sheet-fusion-jump"]) {
    assert.ok(!sheetIds.includes(bad), "详情无合成控件 " + bad + ": " + sheetIds);
  }
  assert.ok(!texts().some(t => t.includes("卡牌合成") || t.includes("合成彩光") || t.includes("合成特效")), "详情无合成文案");
  store.closeSelected();

  // 普卡零特效 + 源码无环入口
  assert.equal(fusion.shouldUseParallax(psyche, fusion.TIER_PLAIN, "sheet"), false);
  const appSrc = fs.readFileSync(path.join(ROOT, "game/js/app.js"), "utf8");
  const packSrc = fs.readFileSync(path.join(ROOT, "game/js/packview.js"), "utf8");
  assert.ok(!appSrc.includes("flipCard("), "app 无环翻牌入口");
  assert.ok(!packSrc.includes('kind === "ring") return renderRing'), "packview 流程无环");
  assert.ok(fs.readFileSync(path.join(ROOT, "web/index.html"), "utf8").includes(">v156<"));

  // 短屏自检：quantity/fusion/multi-reveal zones 不越界
  const layout = require("../game/js/layout.js");
  for (const shortVp of [{ width: 375, height: 568, safeTop: 20, safeBottom: 0 }, { width: 390, height: 440, safeTop: 16, safeBottom: 12 }]) {
    const bot = layout.contentBottom(shortVp);
    const qz = packview.render(shortVp, { ...store.state, inPackFlow: true, drawCount: 3, quota: { base: 1, adGrants: 2, adMax: 2, holiday: 1, cap: 3, used: 0, remaining: 3 }, anim: { kind: "quantity", at: 0, series: "joy" } }).zones;
    for (const z of qz) assert.ok(z.rect.y + z.rect.h <= bot + 1, "quantity zone in bounds " + z.id);
    const fz2 = render.renderFusion(shortVp, { ...store.state, tab: "fusion", scroll: 0 }).zones;
    for (const z of fz2) assert.ok(z.rect.y + z.rect.h <= bot + 40, "fusion zone reachable " + z.id);
    const draws3 = store.state.drawsToday.slice(0, 3);
    if (draws3.length === 3) {
      const rz = packview.render(shortVp, { ...store.state, draw: draws3[2], revealDraws: draws3, quota: { base: 1, adGrants: 2, adMax: 2, holiday: 1, cap: 3, used: 4, remaining: 0 }, anim: { kind: "reveal", at: 0, series: "joy" } }).zones;
      for (const z of rz) assert.ok(z.rect.y + z.rect.h <= bot + 1, "multi reveal zone in bounds " + z.id);
    }
  }
});

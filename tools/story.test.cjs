const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const env = require("../game/js/env.js");
const draw = require("../game/js/draw.js");
const layout = require("../game/js/layout.js");
const animation = require("../game/js/animation.js");
const pack = require("../game/js/pack.js");
const storyData = require("../game/js/story-data.js");
const story = require("../game/js/story.js");
const roles = require("../game/data/roles.js").roles.slice(0, 2); // Existing two-card interaction fixture.
const buildStory = require("./build-story-data.cjs");

const ROOT = path.resolve(__dirname, "..");

function makeCanvasSetup(opts = {}) {
  const ops = [];
  const requests = [];
  const stack = [];
  let shadowBlurWrites = 0;
  const win = () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778 } });
  const wx = {
    getWindowInfo: win,
    getSystemInfoSync: win,
    getStorageSync: () => "",
    setStorageSync: () => {},
    removeStorageSync: () => {},
    createImage: () => {
      const img = { width: 512, height: 768 };
      Object.defineProperty(img, "src", {
        set(src) {
          img.source = src;
          requests.push(img);
        },
      });
      return img;
    },
  };
  if (opts.storage) {
    const storeMap = opts.storage;
    wx.getStorageSync = (k) => (storeMap.has(k) ? storeMap.get(k) : "");
    wx.setStorageSync = (k, v) => storeMap.set(k, v);
    wx.removeStorageSync = (k) => storeMap.delete(k);
  }
  env.setWx(wx);
  const target = {
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    lineWidth: 1,
    strokeStyle: "#000",
    fillStyle: "#000",
    save() { stack.push(this.globalAlpha); },
    restore() { this.globalAlpha = stack.pop() ?? 1; },
    measureText: (s) => ({ width: String(s).length * (opts.charWidth || 7) }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    fillText: (...args) => ops.push(["text", ...args]),
    drawImage: (...args) => ops.push(["image", ...args]),
    stroke: () => ops.push(["stroke"]),
    fill: () => ops.push(["fill"]),
  };
  const ctx = new Proxy(target, {
    get(o, k) { return k in o ? o[k] : () => {}; },
    set(o, k, v) {
      if (k === "shadowBlur" && Number(v) > 0) shadowBlurWrites++;
      o[k] = v;
      return true;
    },
  });
  const canvas = { width: 750, height: 1624, getContext: () => ctx };
  draw.init(canvas);
  return { vp: env.viewport(), ops, requests, canvas, wx, getShadowBlurWrites: () => shadowBlurWrites };
}

function freshModules(names) {
  for (const name of names) {
    const resolved = require.resolve(`../game/js/${name}.js`);
    delete require.cache[resolved];
  }
}

test("Story data matches story-psyche.md verbatim: 12 chapters + epilogue, titles, paragraphs, and char count", () => {
  const mdPath = buildStory.DEFAULT_SOURCE;
  assert.ok(fs.existsSync(mdPath), "source markdown story-psyche.md exists");
  const rawMd = fs.readFileSync(mdPath, "utf8").replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const nonEmptyLines = rawMd.split("\n").filter((line) => line.trim() !== "");

  const parsed = buildStory.parseStoryMarkdown(rawMd);
  const st = storyData.stories.psycheeros;
  assert.ok(st, "psycheeros story exists in story-data.js");
  assert.equal(st.title, "普绪克与厄洛斯");
  assert.equal(st.subtitleEn, "Psyche & Eros");
  assert.equal(st.subtitleZh, "灵魂与爱的故事");

  const mainChapters = st.chapters.filter((c) => !c.isEpilogue);
  const epilogues = st.chapters.filter((c) => c.isEpilogue);
  assert.equal(mainChapters.length, 12, "exactly 12 main chapters");
  assert.equal(epilogues.length, 1, "exactly 1 epilogue");
  assert.equal(st.chapters.length, 13, "total 13 sections");

  assert.equal(st.chapters[0].title, "第一章：被众人赞美的少女");
  assert.equal(st.chapters[11].title, "第十二章：灵魂与爱的婚礼");
  assert.equal(st.chapters[12].title, "尾声：灵魂与爱");

  // Reconstruct non-empty lines from story-data.js and verify exact 1:1 parity with md
  const rebuilt = ["# " + st.title, "## " + st.subtitleEn, "### " + st.subtitleZh];
  for (const ch of st.chapters) {
    assert.ok(Object.prototype.hasOwnProperty.call(ch, "cardId"), `chapter ${ch.id} reserves cardId`);
    assert.equal(ch.cardId, "psycheeros");
    assert.ok(ch.paragraphs.length > 0, `chapter ${ch.id} has paragraphs`);
    rebuilt.push("## " + ch.title);
    for (const p of ch.paragraphs) rebuilt.push(p);
  }
  assert.equal(rebuilt.length, nonEmptyLines.length, "non-empty line count matches md exactly");
  assert.deepEqual(rebuilt, nonEmptyLines, "every heading and paragraph matches story-psyche.md verbatim");

  // Verify first & last paragraph and total stats
  assert.equal(
    st.chapters[0].paragraphs[0],
    "很久以前，在一个遥远的国度里，住着一位国王和他的王后。他们有三个女儿，每一个都生得十分美丽。"
  );
  assert.equal(st.chapters[12].paragraphs[st.chapters[12].paragraphs.length - 1], "心有所向，行有所往。");
  assert.equal(st.stats.paragraphCount, parsed.stats.paragraphCount);
  assert.equal(st.stats.charCount, parsed.stats.charCount);
  assert.equal(st.stats.paragraphCount, 269);
  assert.equal(st.stats.charCount, 6636);
});

test("Pure storyUnlockState enforces locked titles-only, owned full unlock, future 18-card mapping, and removes legacy hidden card state", () => {
  // v163: all catalog roles now have their own story; unknown roles still have none.
  assert.equal(story.storyForRole("athena").roleId, "athena");
  assert.equal(story.storyForRole({ id: "athena" }).roleId, "athena");
  assert.equal(story.storyForRole("unknown"), null);
  assert.ok(story.storyForRole("psycheeros"), "psycheeros maps to Greek story");
  assert.equal(story.hiddenCardState, undefined, "legacy hiddenCardState is removed");
  assert.equal(storyData.stories.psycheeros.hiddenCard, undefined, "story-data has no hidden card metadata");

  // Unowned psycheeros -> 0/12, titles only, ZERO paragraphs exposed
  const locked1 = story.storyUnlockState([]);
  assert.equal(locked1.unlockedCount, 0);
  assert.equal(locked1.totalCount, 12);
  assert.equal(locked1.allUnlocked, false);
  assert.equal(locked1.progressText, "0/12");
  assert.equal(locked1.chapters.length, 13);
  for (const ch of locked1.chapters) {
    assert.equal(ch.unlocked, false);
    assert.ok(ch.title.length > 0);
    assert.deepEqual(ch.paragraphs, [], `locked chapter ${ch.id} exposes zero body paragraphs`);
  }

  // Owning only athena still leaves psycheeros story locked
  const lockedAthena = story.storyUnlockState([{ id: "athena", owned: true, times: 3 }, { id: "psycheeros", owned: false, times: 0 }]);
  assert.equal(lockedAthena.unlockedCount, 0);
  assert.equal(lockedAthena.allUnlocked, false);

  // Owned psycheeros -> 12/12 + epilogue unlocked with full verbatim paragraphs
  const unlocked = story.storyUnlockState(["psycheeros"]);
  assert.equal(unlocked.unlockedCount, 12);
  assert.equal(unlocked.unlockedSections, 13);
  assert.equal(unlocked.allUnlocked, true);
  assert.equal(unlocked.progressText, "12/12");
  for (let i = 0; i < unlocked.chapters.length; i++) {
    assert.equal(unlocked.chapters[i].unlocked, true);
    assert.deepEqual(unlocked.chapters[i].paragraphs, storyData.stories.psycheeros.chapters[i].paragraphs);
  }

  // Future 18-card extensibility: distinct cardId per chapter
  const customStory = {
    ...storyData.stories.psycheeros,
    chapters: storyData.stories.psycheeros.chapters.map((ch, idx) => ({
      ...ch,
      cardId: idx < 12 ? `greek-ch-${idx + 1}` : "greek-epilogue",
    })),
  };
  const partialOwned = ["greek-ch-1", "greek-ch-2", "greek-ch-3", "greek-ch-4", "greek-ch-5"];
  const partialUnlock = story.storyUnlockState(partialOwned, customStory);
  assert.equal(partialUnlock.unlockedCount, 5);
  assert.equal(partialUnlock.totalCount, 12);
  assert.equal(partialUnlock.progressText, "5/12");
  assert.equal(partialUnlock.allUnlocked, false);
  assert.ok(partialUnlock.chapters[0].paragraphs.length > 0, "owned chapter 1 exposes paragraphs");
  assert.deepEqual(partialUnlock.chapters[5].paragraphs, [], "unowned chapter 6 exposes zero paragraphs");

  const all13 = [...Array.from({ length: 12 }, (_, i) => `greek-ch-${i + 1}`), "greek-epilogue"];
  const fullUnlock = story.storyUnlockState(all13, customStory);
  assert.equal(fullUnlock.allUnlocked, true);
  assert.equal(fullUnlock.progressText, "12/12");
});

test("Draw pool in Web preview API strictly contains only the 2 Greek roles and rejects unknown card IDs without consuming quota", async () => {
  const preview = await import("../web/preview-api.js");
  const mem = new Map();
  const storage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  const api = preview.createPreviewAPI(roles, { storage, getToday: () => "2026-12-22" });
  const today = api.request("GET", "/api/draw/today").data.data;
  assert.equal(today.offer.length, 9);
  assert.ok(today.offer.every((c) => c.id === "athena" || c.id === "psycheeros"), "offer strictly uses the 2-card pool");
  const badDraw = api.request("POST", "/api/draw", { roleId: "nonexistent-card" });
  assert.equal(badDraw.statusCode, 400);
  assert.equal(badDraw.data.error.code, "NOT_IN_OFFER");
  const after = api.request("GET", "/api/draw/today").data.data;
  assert.equal(after.quota.used, 0, "rejected draw consumes zero quota");
  assert.equal(after.quota.remaining, 1);
});

test("Collection renders only role slots without extra bonus slot, and detail sheet renders locked titles-only vs owned full scrollable story with viewport culling", () => {
  const { vp, ops, requests, getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["assets", "role-art", "cardback", "cardface", "holo-card", "render"]);
  const view = require("../game/js/render.js");

  // 1. All locked collection: strictly 2 role slots, no extra slot or legacy copy, zero portrait requests
  const lockedCards = roles.map((r) => ({ ...r, owned: false, times: 0, level: 0 }));
  ops.length = 0;
  requests.length = 0;
  const colLocked = view.renderCollection(vp, { collection: { cards: lockedCards, loading: false }, scroll: 0 });
  assert.equal(requests.length, 0, "locked silhouettes request no remote portraits or backs");
  assert.equal(colLocked.zones.filter((z) => z.id === "card").length, roles.length, "collection grid has strictly roles.length card slots (no extra bonus card slot)");
  const lockedTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(!lockedTexts.some((t) => t.includes("隐藏") || t.includes("集齐章节插画激活")), "no legacy bonus slot text");

  // 2. Owned psycheeros: still strictly 2 role slots with zero shadowBlur
  const ownedCards = roles.map((r) => ({
    ...r,
    owned: r.id === "psycheeros",
    times: r.id === "psycheeros" ? 2 : 0,
    level: r.id === "psycheeros" ? 2 : 0,
  }));
  ops.length = 0;
  const colOwned = view.renderCollection(vp, { collection: { cards: ownedCards, loading: false }, scroll: 0 });
  const ownedTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.equal(colOwned.zones.filter((z) => z.id === "card").length, roles.length, "owned collection grid still has strictly roles.length card slots");
  assert.ok(!ownedTexts.some((t) => t.includes("隐藏") || t.includes("已激活 · 12/12")), "no activated legacy slot text");
  assert.equal(getShadowBlurWrites(), 0, "collection renders with zero shadowBlur");

  // 3. Unowned psycheeros detail sheet: locked card back + chapter titles on scroll, ZERO body paragraphs
  const lockedPe = { ...roles.find((r) => r.id === "psycheeros"), owned: false, times: 0, level: 0 };
  const lockedSheetState = { selected: lockedPe, sheetScroll: 0, sheetScrollMax: 0 };
  ops.length = 0;
  const reqCountBeforeLockedSheet = requests.length;
  view.renderSheet(vp, lockedSheetState);
  assert.ok(lockedSheetState.sheetScrollMax > 0, "locked psycheeros sheet is scrollable to view chapter titles");
  const firstParaSnippet = "很久以前，在一个遥远的国度里";

  // Scroll through the entire locked sheet (including exact bottom) and collect every rendered text
  const lockedSheetAllTexts = [];
  const sampleYs = [];
  for (let y = 0; y < lockedSheetState.sheetScrollMax; y += 220) sampleYs.push(y);
  sampleYs.push(lockedSheetState.sheetScrollMax);
  for (const y of sampleYs) {
    ops.length = 0;
    lockedSheetState.sheetScroll = y;
    view.renderSheet(vp, lockedSheetState);
    for (const op of ops) {
      if (op[0] === "text") lockedSheetAllTexts.push(String(op[1]));
    }
  }
  const lockedJoined = lockedSheetAllTexts.join("\n");
  assert.ok(lockedJoined.includes("第一章：被众人赞美的少女"), "locked sheet renders chapter 1 title");
  assert.ok(lockedJoined.includes("第十二章：灵魂与爱的婚礼"), "locked sheet renders chapter 12 title");
  assert.ok(lockedJoined.includes("尾声：灵魂与爱"), "locked sheet renders epilogue title");
  assert.ok(lockedJoined.includes("未解锁"), "locked sheet renders locked indicator");
  assert.ok(!lockedJoined.includes(firstParaSnippet), "locked sheet NEVER renders story body text");
  assert.ok(!lockedJoined.includes("心有所向，行有所往"), "#175 locked sheet hides its motto");
  assert.ok(!lockedJoined.includes("灵魂找到了爱，而爱也终于拥有了灵魂"), "locked chapter bodies remain hidden");
  assert.ok(
    !requests.slice(reqCountBeforeLockedSheet).some((img) => img.source.includes("greek-psyche-eros")),
    "locked psycheeros sheet never requests psycheeros portrait"
  );

  // 4. Owned psycheeros detail sheet: first screen shows card only, scrolling reveals full story with viewport culling
  const ownedPe = { ...roles.find((r) => r.id === "psycheeros"), owned: true, times: 2, level: 2 };
  const ownedSheetState = { selected: ownedPe, sheetScroll: 0, sheetScrollMax: 0 };
  ops.length = 0;
  view.renderSheet(vp, ownedSheetState);
  assert.ok(ownedSheetState.sheetScrollMax > 2000, "full 12-chapter+epilogue story produces substantial scroll height");
  const topFrameTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(!topFrameTexts.join(" ").includes(firstParaSnippet), "first screen keeps story below fold");

  // Scroll to Chapter 1 start: viewport culling renders only a small window of lines per frame
  ops.length = 0;
  ownedSheetState.sheetScroll = 320;
  view.renderSheet(vp, ownedSheetState);
  const ch1FrameTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(ch1FrameTexts.length < 40, "viewport culling bounds per-frame text draws (" + ch1FrameTexts.length + ")");
  assert.ok(ch1FrameTexts.join("").includes("第一章：被众人赞美的少女"), "scrolling reveals chapter 1 title");
  assert.ok(ch1FrameTexts.join("").includes("很久以前"), "scrolling reveals chapter 1 body text");

  // Scroll to bottom: reveals Epilogue & final line
  ops.length = 0;
  ownedSheetState.sheetScroll = ownedSheetState.sheetScrollMax;
  const endZones = view.renderSheet(vp, ownedSheetState);
  const endFrameTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(endFrameTexts.join("").includes("心有所向，行有所往"), "scrolling to end reveals epilogue closing line");
  assert.ok(endZones.some((z) => z.id === "sheet-top"), "scrolled story exposes back-to-top control");
  assert.ok(endZones.some((z) => z.id === "sheet-close"), "scrolled story keeps close control");
  assert.equal(getShadowBlurWrites(), 0, "story sheet renders with zero shadowBlur");

  // 5. Athena has its own chapters and still keeps fusion out of appreciation.
  const ownedAthena = { ...roles.find((r) => r.id === "athena"), owned: true, times: 1, level: 1 };
  const athenaState = { selected: ownedAthena, sheetScroll: 0, sheetScrollMax: 0 };
  ops.length = 0;
  view.renderSheet(vp, athenaState);
  ops.length = 0;
  view.renderSheet(vp, athenaState);
  const athenaTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1])).join("\n");
  assert.ok(!athenaTexts.includes("卡牌合成"), "athena detail only appreciation, no fusion panel");
  assert.ok(view.sheetMetricsFor(vp, athenaState).unlock.roleId === "athena");
  assert.ok(!athenaTexts.includes("被众人赞美的少女"), "athena never borrows Psyche's story");
});

test("Today multi-card merges duplicate roles, shows ×N and Lv, swipes only unique cards, omits 同角 copy, and preserves raw drawsToday", () => {
  const storage = new Map();
  const { vp, ops, canvas } = makeCanvasSetup({ storage });
  freshModules(["store", "today-card", "render", "app"]);
  const store = require("../game/js/store.js");
  const todayCard = require("../game/js/today-card.js");
  const app = require("../game/js/app.js");

  // Pure clamp helper boundary tests
  assert.equal(store.clampTodayIndex(-5, 3), 0);
  assert.equal(store.clampTodayIndex(0, 3), 0);
  assert.equal(store.clampTodayIndex(2, 3), 2);
  assert.equal(store.clampTodayIndex(9, 3), 2);
  assert.equal(store.clampTodayIndex(1, 0), 0);

  app.setCanvas(canvas);
  const athena = roles.find((r) => r.id === "athena");
  const psyche = roles.find((r) => r.id === "psycheeros");

  // 1. Single-card mode behaves identically to before (no prev/next/thumb zones, no ×N)
  const singleDraw = { date: "2026-12-22", seed: "single-1", role: athena, tasks: [], seq: 1, times: 1, level: 1 };
  Object.assign(store.state, {
    tab: "today",
    status: "ready",
    date: "2026-12-22",
    draw: singleDraw,
    drawsToday: [singleDraw],
    activeDrawIndex: 0,
    roleTimes: { athena: 1 },
    quota: null,
    inPackFlow: false,
    offer: [],
    anim: { kind: "" },
    scroll: 0,
    selected: null,
  });
  ops.length = 0;
  const singleRes = todayCard.render(vp, store.state);
  assert.deepEqual(singleRes.zones.map((z) => z.id), ["today-card"], "single draw exposes only today-card at scroll=0");
  const singleTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(!singleTexts.some((t) => t.includes("×")), "single draw has no ×N badge");

  // 2. 3 draws with 2 duplicate athena + 1 psycheeros: [athena #1, psyche #2, athena #3]
  //    Cumulative roleTimes.athena = 3 (Lv.3) while today's athena count is ×2
  const d1 = { date: "2026-12-22", seed: "m-1", role: athena, tasks: [], seq: 1, times: 2, level: 2 };
  const d2 = { date: "2026-12-22", seed: "m-2", role: psyche, tasks: [], seq: 2, times: 1, level: 1 };
  const d3 = { date: "2026-12-22", seed: "m-3", role: athena, tasks: [], seq: 3, times: 3, level: 3 };

  const deduped = todayCard.dedupeDrawsToday([d1, d2, d3]);
  assert.equal(deduped.length, 2, "dedupeDrawsToday merges 3 draws with 2 duplicates into 2 unique items");
  assert.equal(deduped[0].roleId, "athena");
  assert.equal(deduped[0].count, 2);
  assert.equal(deduped[0].rawIndex, 2);
  assert.equal(deduped[1].roleId, "psycheeros");
  assert.equal(deduped[1].count, 1);
  assert.equal(deduped[1].rawIndex, 1);

  Object.assign(store.state, {
    draw: d3,
    drawsToday: [d1, d2, d3],
    activeDrawIndex: 2,
    roleTimes: { athena: 3, psycheeros: 1 },
    fusion: { version: 1, roles: { athena: { plain: 1, holo: 0, effect: 1, seenTimes: 5 }, psycheeros: { plain: 1, holo: 0, effect: 0, seenTimes: 1 } } },
    scroll: 0,
  });

  // Render first frame via app so hit zones are live
  animation.withTime(1000, () => app.render(1000));
  ops.length = 0;
  const multi0 = todayCard.render(vp, store.state);
  const multi0Ids = multi0.zones.map((z) => z.id);
  assert.equal(store.state.drawsToday.length, 3, "raw store.state.drawsToday remains untouched (3 items)");
  assert.ok(!multi0Ids.includes("today-prev"), "unique index 0 has no prev button");
  assert.ok(multi0Ids.includes("today-next"), "unique index 0 exposes next button");
  const thumbs0 = multi0.zones.filter((z) => z.id === "today-thumb");
  assert.equal(thumbs0.length, 2, "renders only 2 deduplicated thumbnails for 3 draws with 2 duplicates");
  assert.deepEqual(thumbs0.map((z) => z.roleId), ["athena", "psycheeros"]);
  const texts0 = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(texts0.some((t) => t.includes("1/2") && t.includes("×2")), "duplicate card shows 1/2 page and today's ×2 count");
  assert.ok(texts0.some((t) => t === "特效"), "synthesized effect card displays tier badge (特效)");
  assert.ok(texts0.some((t) => t === "×2"), "duplicate thumbnail shows ×2 count badge");
  assert.ok(!texts0.some((t) => t.includes("同角")), "omits legacy 同角#N copy");
  assert.ok(!texts0.some((t) => t.includes("1/3") || t.includes("3/3")), "page count uses deduplicated total (2), not raw 3");

  const cardRect = todayCard.rect(vp);
  const cx = cardRect.x + cardRect.w / 2;
  const cy = cardRect.y + cardRect.h / 2;

  // At unique index 0 (athena), swiping right (prev) stays clamped at athena
  animation.withTime(1100, () => {
    app.onTouchStart({ touches: [{ identifier: 1, clientX: cx, clientY: cy }] });
    app.onTouchMove({ touches: [{ identifier: 1, clientX: cx + 80, clientY: cy }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 1, clientX: cx + 80, clientY: cy }] });
  });
  assert.equal(store.state.draw.role.id, "athena", "swiping right at unique index 0 stays clamped at athena");
  assert.equal(todayCard.activeUniqueIndex(deduped, store.state), 0);

  // Small horizontal drag (30px) stays in holo/parallax and does NOT switch cards
  animation.withTime(1200, () => {
    app.onTouchStart({ touches: [{ identifier: 2, clientX: cx, clientY: cy }] });
    app.onTouchMove({ touches: [{ identifier: 2, clientX: cx - 30, clientY: cy }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 2, clientX: cx - 30, clientY: cy }] });
  });
  assert.equal(store.state.draw.role.id, "athena", "small horizontal drag does not switch cards");

  // Large left swipe (-80px) switches to unique index 1 (psycheeros)
  animation.withTime(1300, () => {
    app.onTouchStart({ touches: [{ identifier: 3, clientX: cx, clientY: cy }] });
    app.onTouchMove({ touches: [{ identifier: 3, clientX: cx - 80, clientY: cy + 4 }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 3, clientX: cx - 80, clientY: cy + 4 }] });
  });
  assert.equal(store.state.draw.role.id, "psycheeros", "large left swipe advances to unique index 1 (psycheeros)");
  assert.equal(store.state.activeDrawIndex, 1);
  assert.equal(todayCard.activeUniqueIndex(deduped, store.state), 1);

  // Render index 1 -> verify 2/2, prev enabled, next hidden, no 同角 copy, tap flips without switching
  ops.length = 0;
  animation.withTime(1400, () => app.render(1400));
  const texts1 = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(texts1.some((t) => t.includes("2/2")), "second unique card displays 2/2");
  assert.ok(!texts1.some((t) => t.includes("同角")), "second card omits 同角 copy");
  const multi1 = todayCard.render(vp, store.state);
  const multi1Ids = multi1.zones.map((z) => z.id);
  assert.ok(multi1Ids.includes("today-prev"), "unique index 1 exposes prev button");
  assert.ok(!multi1Ids.includes("today-next"), "unique index 1 has no next button");

  animation.withTime(1500, () => {
    app.onTouchStart({ touches: [{ identifier: 4, clientX: cx, clientY: cy }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 4, clientX: cx, clientY: cy }] });
  });
  animation.withTime(1500 + todayCard.TURN_MS, () => app.render(1500 + todayCard.TURN_MS));
  assert.equal(todayCard.snapshot().back, true, "tap flips multi-draw card to back");
  assert.equal(store.state.draw.role.id, "psycheeros", "tap flip does not change active card");

  // Vertical drag scrolls down to reveal task panel without switching cards
  animation.withTime(2100, () => {
    app.onTouchStart({ touches: [{ identifier: 5, clientX: cx, clientY: cy }] });
    app.onTouchMove({ touches: [{ identifier: 5, clientX: cx + 4, clientY: cy - 120 }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 5, clientX: cx + 4, clientY: cy - 120 }] });
  });
  assert.ok(store.state.scroll > 0, "vertical drag scrolls down to task panel");
  assert.equal(store.state.draw.role.id, "psycheeros", "vertical scroll does not switch card");

  // At last unique card (index 1, psycheeros), swiping left again stays clamped at psycheeros (no 3rd duplicate card!)
  store.state.scroll = 0;
  animation.withTime(2200, () => app.render(2200));
  animation.withTime(2300, () => {
    app.onTouchStart({ touches: [{ identifier: 6, clientX: cx, clientY: cy }] });
    app.onTouchMove({ touches: [{ identifier: 6, clientX: cx - 90, clientY: cy }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 6, clientX: cx - 90, clientY: cy }] });
  });
  assert.equal(store.state.draw.role.id, "psycheeros", "swiping left at last unique card stays clamped (only 2 cards in swipe cycle)");
  assert.equal(todayCard.activeUniqueIndex(deduped, store.state), 1);

  // Swiping right returns to unique index 0 (athena), resets flip to front
  animation.withTime(2400, () => {
    app.onTouchStart({ touches: [{ identifier: 7, clientX: cx, clientY: cy }] });
    app.onTouchMove({ touches: [{ identifier: 7, clientX: cx + 90, clientY: cy }] });
    app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 7, clientX: cx + 90, clientY: cy }] });
  });
  assert.equal(store.state.draw.role.id, "athena", "swiping right returns to unique index 0 (athena)");
  assert.equal(store.state.draw.seed, "m-3", "points to latest draw of the merged role");
  assert.equal(todayCard.activeUniqueIndex(deduped, store.state), 0);
  animation.withTime(2500, () => app.render(2500));
  assert.equal(todayCard.snapshot().back, false, "switching cards resets to front");

  // Clicking thumbnails and arrows switches across the 2 deduplicated cards
  const liveZones0 = todayCard.render(vp, store.state).zones;
  const thumbPsyche = liveZones0.find((z) => z.id === "today-thumb" && z.roleId === "psycheeros");
  assert.ok(thumbPsyche, "psycheeros thumbnail zone exists");
  animation.withTime(2600, () => app.render(2600));
  app.dispatch(thumbPsyche.rect.x + thumbPsyche.rect.w / 2, thumbPsyche.rect.y + thumbPsyche.rect.h / 2);
  assert.equal(store.state.draw.role.id, "psycheeros", "clicking 2nd thumbnail selects psycheeros");

  animation.withTime(2700, () => app.render(2700));
  const prevBtn = todayCard.render(vp, store.state).zones.find((z) => z.id === "today-prev");
  assert.ok(prevBtn, "prev arrow exists on 2nd unique card");
  app.dispatch(prevBtn.rect.x + prevBtn.rect.w / 2, prevBtn.rect.y + prevBtn.rect.h / 2);
  assert.equal(store.state.draw.role.id, "athena", "clicking prev arrow returns to athena");

  // 3. All-duplicate draws (2 draws of same role -> 1 unique card: shows ×2 & 普卡 badge without auto Lv2, no thumbs/arrows, no swipe)
  const dupA1 = { date: "2026-12-22", seed: "dup-1", role: athena, tasks: [], seq: 1, times: 1, level: 1 };
  const dupA2 = { date: "2026-12-22", seed: "dup-2", role: athena, tasks: [], seq: 2, times: 2, level: 1 };
  Object.assign(store.state, {
    draw: dupA2,
    drawsToday: [dupA1, dupA2],
    activeDrawIndex: 1,
    roleTimes: { athena: 2 },
    fusion: { version: 1, roles: { athena: { plain: 2, holo: 0, effect: 0, seenTimes: 2 } } },
    scroll: 0,
  });
  ops.length = 0;
  animation.withTime(2800, () => app.render(2800));
  const allDupRes = todayCard.render(vp, store.state);
  const allDupIds = allDupRes.zones.map((z) => z.id);
  assert.ok(!allDupIds.includes("today-thumb"), "all-duplicate draws render no thumbnail strip");
  assert.ok(!allDupIds.includes("today-prev") && !allDupIds.includes("today-next"), "all-duplicate draws render no prev/next arrows");
  const allDupTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(allDupTexts.some((t) => t.includes("×2")), "all-duplicate single card shows unified stock ×2 badge");
  assert.ok(!allDupTexts.some((t) => t === "普卡"), "普卡零标记，极简卡面");
  assert.ok(!allDupTexts.some((t) => t.includes("去合成")), "今日页无合成入口堆叠，底部合成足够");
  assert.ok(!allDupTexts.some((t) => t.includes("同角") || t.includes("1/2") || t.includes("1/1")), "no 同角 or redundant page indicator");

  // Each card maintains independent task checkmark by date + roleId
  assert.equal(todayCard.isTaskDone("2026-12-22", "athena"), false);
  assert.equal(todayCard.isTaskDone("2026-12-22", "psycheeros"), false);
  todayCard.toggleTaskDone("2026-12-22", "athena");
  assert.equal(todayCard.isTaskDone("2026-12-22", "athena"), true);
  assert.equal(todayCard.isTaskDone("2026-12-22", "psycheeros"), false);
});

test("Ring screen renders watch-ad button ONLY ONCE when user has already drawn >=1 card and continues on ring", t => {
  t.mock.method(require('../game/js/assets.js'), 'pack', () => ({width:512,height:1024}));
  const { ops, canvas } = makeCanvasSetup();
  freshModules(["store", "today-card", "render", "packview", "app"]);
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");

  app.setCanvas(canvas);
  const athena = roles.find((r) => r.id === "athena");
  const draw1 = { date: "2026-12-25", seed: "ring-1", role: athena, tasks: [], seq: 1, times: 1, level: 1 };
  const offer9 = Array.from({ length: 9 }, (_, i) => roles[i % roles.length]);

  Object.assign(store.state, {
    tab: "today",
    status: "ready",
    date: "2026-12-25",
    draw: draw1,
    drawsToday: [draw1],
    activeDrawIndex: 0,
    quota: { base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 1, remaining: 1 },
    offer: offer9,
    inPackFlow: true,
    packTorn: true,
    flippedSlots: { 0: { roleId: athena.id, draw: draw1, times: 1, level: 1, at: 500 } },
    anim: { kind: "pack", at: 900, series: "joy" },
    selected: null,
  });

  ops.length = 0;
  animation.withTime(1200, () => app.render(1200));
  ops.length = 0;
  animation.withTime(1600, () => app.render(1600));
  const adButtonTexts = ops.filter((op) => op[0] === "text" && op[1] === "看视频得机会");
  assert.equal(adButtonTexts.length, 1, "ring screen must render watch-ad CTA exactly once without 可选 wording, not duplicated behind ring");
  assert.ok(ops.some((op) => op[0] === "text" && String(op[1]).includes("可用机会 1 次")), "抽卡页显示可用机会，无环");
});

test("Collection tap opens locked story sheet for unowned psycheeros and supports sheet touch scroll & back-to-top", () => {
  const { vp, canvas } = makeCanvasSetup();
  freshModules(["store", "today-card", "render", "app"]);
  const store = require("../game/js/store.js");
  const app = require("../game/js/app.js");

  app.setCanvas(canvas);
  const lockedCards = roles.map((r) => ({ ...r, owned: false, times: 0, level: 0 }));
  Object.assign(store.state, {
    tab: "collection",
    status: "ready",
    collection: { cards: lockedCards, loading: false, error: "" },
    selected: null,
    scroll: 0,
    sheetScroll: 0,
    sheetScrollMax: 0,
  });
  animation.withTime(1000, () => app.render(1000));

  // Tap unowned athena (index 0) -> opens locked detail sheet showing fusion path without revealing artwork or fusion buttons
  const atRect = layout.collectionCardRect(0);
  const top = layout.contentTop(vp);
  app.dispatch(atRect.x + atRect.w / 2, top + atRect.y + atRect.h / 2);
  assert.ok(store.state.selected && store.state.selected.id === "athena" && store.state.selected.owned === false, "unowned athena opens locked sheet");
  const lockedAthenaZones = require("../game/js/render.js").renderSheet(vp, store.state);
  assert.ok(!lockedAthenaZones.some((z) => z.id === "fuse-holo" || z.id === "fuse-effect"), "locked role exposes no clickable fusion buttons");
  store.closeSelected();
  animation.withTime(1050, () => app.render(1050));

  // Tap unowned psycheeros (index 1) -> opens locked detail sheet to preview chapter titles
  const peRect = layout.collectionCardRect(1);
  app.dispatch(peRect.x + peRect.w / 2, top + peRect.y + peRect.h / 2);
  assert.ok(store.state.selected && store.state.selected.id === "psycheeros" && store.state.selected.owned === false);

  // Render locked sheet and vertical drag to scroll sheetScroll (NOT background scroll)
  animation.withTime(1100, () => app.render(1100));
  assert.ok(store.state.sheetScrollMax > 0);
  const sheet = layout.sheetRect(vp);
  app.onTouchStart({ touches: [{ identifier: 20, clientX: 180, clientY: sheet.y + 420 }] });
  app.onTouchMove({ touches: [{ identifier: 20, clientX: 180, clientY: sheet.y + 180 }] });
  app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 20, clientX: 180, clientY: sheet.y + 180 }] });
  assert.ok(store.state.sheetScroll > 200, "vertical drag inside sheet scrolls sheetScroll");
  assert.equal(store.state.scroll, 0, "scrolling sheet does not scroll collection list behind it");

  // Render scrolled sheet -> tap back-to-top resets sheetScroll to 0
  animation.withTime(1200, () => app.render(1200));
  const closeY = sheet.y + sheet.h - 46;
  const topBtnX = layout.W - layout.PAD - 64 - 66 + 29;
  app.dispatch(topBtnX, closeY + 15);
  assert.equal(store.state.sheetScroll, 0, "back-to-top resets sheetScroll to 0");

  // Tap close returns to collection
  app.dispatch(layout.W - layout.PAD - 32, closeY + 15);
  assert.equal(store.state.selected, null, "close returns to collection list");
});

test("Feedback #4: Detail sheet intro expands to full text without ellipsis, owned Psycheeros jumps to 12ch+epilogue, locked Psycheeros never leaks body", () => {
  // Use realistic CJK glyph width (12.5px) matching actual 12.5px PingFang SC rendering
  const { vp, ops, canvas } = makeCanvasSetup({ charWidth: 12.5 });
  freshModules(["store", "assets", "role-art", "cardback", "cardface", "holo-card", "render", "app"]);
  const store = require("../game/js/store.js");
  const view = require("../game/js/render.js");
  const app = require("../game/js/app.js");
  app.setCanvas(canvas);

  // 1. Owned Athena: initially truncated with clickable "展开全文 ▾", tapping expands full intro without ellipsis
  const athena = { ...roles.find((r) => r.id === "athena"), owned: true, days: 1, times: 1, tier: 1, level: 1 };
  Object.assign(store.state, {
    tab: "collection",
    status: "ready",
    collection: { cards: [athena], loading: false, error: "" },
    selected: athena,
    sheetScroll: 0,
    sheetScrollMax: 0,
    sheetIntroExpanded: false,
    anim: { kind: "" },
  });
  ops.length = 0;
  animation.withTime(1000, () => app.render(1000));
  const atCollapsedTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(atCollapsedTexts.includes("展开全文 ▾"), "athena collapsed intro shows clickable 展开全文 ▾");
  const atZones0 = view.renderSheet(vp, store.state);
  const expandBtn = atZones0.find((z) => z.id === "sheet-intro-toggle");
  assert.ok(expandBtn, "athena exposes clickable sheet-intro-toggle zone");
  assert.ok(atZones0.some((z) => z.id === "sheet-story-jump"), "athena exposes its own story jump button");

  // Tap expand -> auto-scrolls so full Athena intro AND "收起 ▴" are immediately visible without manual scrolling
  app.dispatch(expandBtn.rect.x + expandBtn.rect.w / 2, expandBtn.rect.y + expandBtn.rect.h / 2);
  assert.equal(store.state.sheetIntroExpanded, true);
  ops.length = 0;
  animation.withTime(1040, () => app.render(1040));
  const expandedMetrics = view.sheetMetricsFor(vp, store.state);
  assert.ok(expandedMetrics.actionRowBottom - store.state.sheetScroll <= expandedMetrics.bodyBottom, "expanding intro keeps the full text and collapse button in view");
  const atExpandedTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  const atJoined = atExpandedTexts.join("");
  assert.ok(atJoined.includes(athena.intro.slice(-20)), "expanded Athena intro shows full ending without ellipsis");
  assert.ok(!atJoined.includes("。。"), "expanded Athena intro has single period");
  assert.ok(atExpandedTexts.includes("收起 ▴"), "expanded intro immediately exposes visible collapse button");

  // Tap "收起 ▴" -> collapses intro ONLY, restores scroll cleanly, and STAYS on Athena detail sheet (never exits to collection list!)
  const atZonesExpanded = view.renderSheet(vp, store.state);
  const collapseBtns = atZonesExpanded.filter((z) => z.id === "sheet-intro-toggle");
  const collapseBtn = collapseBtns[collapseBtns.length - 1];
  assert.ok(collapseBtn, "expanded intro exposes clickable collapse zone");
  app.dispatch(collapseBtn.rect.x + collapseBtn.rect.w / 2, collapseBtn.rect.y + collapseBtn.rect.h / 2);
  assert.equal(store.state.sheetIntroExpanded, false, "tapping 收起 collapses expanded intro");
  assert.ok(store.state.selected && store.state.selected.id === "athena", "collapsing intro stays on detail sheet and never exits to collection list");
  assert.equal(store.state.sheetScroll, 0, "collapsing intro restores scroll back to pre-expand position");
  ops.length = 0;
  animation.withTime(1080, () => app.render(1080));
  const atReCollapsedTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(atReCollapsedTexts.includes("展开全文 ▾"), "collapsed intro restores 展开全文 ▾ cue while staying on detail sheet");

  // 2. Owned Psycheeros: exposes both "展开全文 ▾" and "阅读完整故事 · 12章 ↓" jumping to full story
  const psyche = { ...roles.find((r) => r.id === "psycheeros"), owned: true, days: 1, times: 1, tier: 1, level: 1 };
  store.selectCard(psyche);
  assert.equal(store.state.sheetIntroExpanded, false, "switching role resets sheetIntroExpanded");
  ops.length = 0;
  animation.withTime(1100, () => app.render(1100));
  const peTexts0 = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(peTexts0.includes("展开全文 ▾"), "owned psycheeros shows 展开全文 ▾");
  assert.ok(peTexts0.some((t) => t.includes("阅读完整故事")), "owned psycheeros shows jump-to-story CTA");
  const peZones0 = view.renderSheet(vp, store.state);
  const jumpBtn = peZones0.find((z) => z.id === "sheet-story-jump");
  assert.ok(jumpBtn && jumpBtn.targetScroll > 0, "owned psycheeros exposes clickable sheet-story-jump zone");

  // Tap story jump -> scrolls straight to Chapter 1
  app.dispatch(jumpBtn.rect.x + jumpBtn.rect.w / 2, jumpBtn.rect.y + jumpBtn.rect.h / 2);
  assert.ok(store.state.sheetScroll > 200, "tapping story jump scrolls down to story section");
  ops.length = 0;
  animation.withTime(1140, () => app.render(1140));
  const jumpedTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1])).join("");
  assert.ok(jumpedTexts.includes("第一章：被众人赞美的少女"), "jumping lands on Chapter 1");
  assert.ok(jumpedTexts.includes("很久以前"), "Chapter 1 body text is readable immediately after jump");

  // 3. #175 Locked Psycheeros: intro expansion and chapter body need ownership.
  const lockedPe = { ...roles.find((r) => r.id === "psycheeros"), owned: false, days: 0, times: 0, tier: 0, level: 0 };
  store.selectCard(lockedPe);
  ops.length = 0;
  animation.withTime(1200, () => app.render(1200));
  const lockedZones = view.renderSheet(vp, store.state);
  assert.ok(!lockedZones.some((z) => z.id === "sheet-intro-toggle"), "#175 locked role has no full intro action");
  assert.ok(!lockedZones.some((z) => z.id === "sheet-story-jump"), "locked chapters have no unlocked-story jump");
  const lockedTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1])).join("");
  assert.ok(!lockedTexts.includes("很久以前"), "locked psycheeros never leaks story body");
});

test("Feedback #5 & #7: Zero double periods (。。) across all role copy & aria-label; web preview restart requires confirmation", () => {
  const roleLines = require("../game/js/role-lines.js");
  for (const r of roles) {
    for (const field of ["name", "tagline", "intro", "trait"]) {
      assert.ok(!String(r[field] || "").includes("。。"), `${r.id}.${field} must not contain double period 。。`);
    }
    for (const t of r.tasks || []) {
      assert.ok(!String(t.text || "").includes("。。"), `${r.id}.task.${t.id} must not contain double period 。。`);
    }
    const lineObj = roleLines.of(r.id);
    if (lineObj) {
      for (const [k, v] of Object.entries(lineObj)) {
        assert.ok(!String(v || "").includes("。。"), `${r.id}.lines.${k} must not contain double period 。。`);
      }
    }
  }

  // Verify web/main.js aria-label avoids double period when role.intro already ends with 。
  const webMain = fs.readFileSync(path.join(ROOT, "web", "main.js"), "utf8");
  assert.doesNotMatch(webMain, /role\.intro\s*\+\s*['"]。/, "web/main.js must not blindly append 。 after role.intro");
  assert.match(webMain, /endSentence\(/, "web/main.js normalizes sentence-ending punctuation");

  // Verify web/main.js #restart uses in-canvas confirm modal (never window.confirm) before clearing data
  assert.doesNotMatch(webMain, /window\.confirm\s*\(/, "web/main.js must not rely on window.confirm");
  assert.match(webMain, /#restart[\s\S]*openConfirm\([\s\S]*清空[\s\S]*api\.reset\(\)/, "web/main.js #restart opens in-canvas confirm modal explaining data reset");
  assert.match(webMain, /#restart[\s\S]*clearRoleDates\(\)/, "web/main.js #restart clears local roleDates too");

  // Behavioral test for Canvas confirm modal (works in both mini-game and web preview):
  // cancel keeps data & original page; confirm executes onConfirm callback and closes modal; zero shadowBlur.
  const { vp, ops, canvas, getShadowBlurWrites } = makeCanvasSetup();
  freshModules(["store", "assets", "role-art", "cardback", "cardface", "holo-card", "render", "app"]);
  const store = require("../game/js/store.js");
  const view = require("../game/js/render.js");
  const app = require("../game/js/app.js");
  app.setCanvas(canvas);
  const athena = { ...roles.find((r) => r.id === "athena"), owned: true, days: 1, times: 1, tier: 1, level: 1 };
  Object.assign(store.state, {
    tab: "collection",
    status: "ready",
    collection: { cards: [athena], loading: false, error: "" },
    selected: athena,
    anim: { kind: "" },
  });

  let cleared = 0;
  let canceled = 0;
  store.openConfirm({
    title: "重新体验",
    message: "确定要重新体验吗？这将清空当前的抽卡记录、合成进度与体验数据。",
    confirmText: "确认清空",
    cancelText: "取消",
    danger: true,
    onConfirm: () => { cleared++; },
    onCancel: () => { canceled++; },
  });
  assert.ok(store.state.confirmModal, "confirmModal state opens");
  ops.length = 0;
  animation.withTime(1000, () => app.render(1000));
  assert.equal(getShadowBlurWrites(), 0, "confirm modal renders with zero shadowBlur");
  const modalTexts = ops.filter((op) => op[0] === "text").map((op) => String(op[1]));
  assert.ok(modalTexts.includes("重新体验"), "confirm modal renders title");
  assert.ok(modalTexts.some((t) => t.includes("清空")), "confirm modal explains data will be cleared");
  assert.ok(modalTexts.includes("取消") && modalTexts.includes("确认清空"), "confirm modal renders cancel and confirm buttons");

  const modalZones = view.renderConfirmModal(vp, store.state);
  const cancelBtn = modalZones.find((z) => z.id === "confirm-cancel");
  const okBtn = modalZones.find((z) => z.id === "confirm-ok");
  assert.ok(cancelBtn && okBtn, "confirm modal exposes cancel and ok hit zones");

  // Click cancel -> closes modal, does NOT clear data, stays on original detail sheet
  app.dispatch(cancelBtn.rect.x + cancelBtn.rect.w / 2, cancelBtn.rect.y + cancelBtn.rect.h / 2);
  assert.equal(store.state.confirmModal, null, "cancel closes confirm modal");
  assert.equal(cleared, 0, "cancel never clears data");
  assert.equal(canceled, 1, "cancel invokes onCancel callback");
  assert.equal(store.state.tab, "collection", "cancel keeps original tab");
  assert.equal(store.state.selected && store.state.selected.id, "athena", "cancel stays on original page");

  // Re-open and click confirm -> closes modal and invokes onConfirm
  store.openConfirm({
    title: "重新体验",
    message: "确定要重新体验吗？这将清空体验数据。",
    confirmText: "确认清空",
    cancelText: "取消",
    onConfirm: () => { cleared++; },
  });
  animation.withTime(1100, () => app.render(1100));
  const modalZones2 = view.renderConfirmModal(vp, store.state);
  const okBtn2 = modalZones2.find((z) => z.id === "confirm-ok");
  app.dispatch(okBtn2.rect.x + okBtn2.rect.w / 2, okBtn2.rect.y + okBtn2.rect.h / 2);
  assert.equal(store.state.confirmModal, null, "confirm closes confirm modal");
  assert.equal(cleared, 1, "confirm invokes onConfirm to clear data");
});

test("Redline constants and production roles remain untouched", () => {
  assert.equal(pack.TEAR_SWIPE, 150);
  assert.equal(pack.FLIP_MS, 420);
  assert.equal(pack.TOP_MS, 620);
  assert.equal(pack.REVEAL_MS, 2400);
  assert.equal(pack.RING.rx, 160);
  assert.equal(pack.RING.ry, 16);
  assert.equal(roles.length, 2);
});

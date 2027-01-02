var pack3DHost = null;
function setPack3DHost(host) { pack3DHost = host; }
/**
 * 小游戏启动器。
 * - 建全屏 canvas,按设备像素比设像素尺寸
 * - 订阅 store,状态一变就重绘
 * - 触摸按下/抬起做点按判定,拖动做滚动
 */

var env = require("./env.js");
var draw = require("./draw.js");
var layout = require("./layout.js");
var store = require("./store.js");
var view = require("./render.js");
var starfield = require("./starfield.js");
var packview = require("./packview.js");
var bg = require("./bg.js");
var backdrop = require("./backdrop.js");
var glass = require("./glass.js");
var assets = require("./assets.js");
var animation = require("./animation.js");
var pack = require("./pack.js");
var packFlow = require("./pack-flow.js");
var catalog = require("./catalog.js");
var pagReveal = require("./pag-reveal.js");
var pagTear = require("./pag-tear.js");
var sfx = require("./sfx.js");
var todayCard = require("./today-card.js");
var roleVideo = require("./role-video.js");
var fusion = require("./fusion.js");
var cardLevel = require("./card-level.js");
var shareCard = require("./share-card.js");
var story;
try {
  story = require("./story.js");
} catch (_) {
  story = { storyForRole: function () { return null; } };
}
// #128/#134 跟手死区收紧到 12-14px（消除 60px+ 拖不动迟滞），切卡提交阈值保持 76px 防误切，跟手阻尼 0.85、边界 0.30
var TODAY_SWIPE_ENGAGE_PX = 12;
var TODAY_SWIPE_CARD_ENGAGE_PX = 14;
var TODAY_SWIPE_COMMIT_PX = 76;
var SWIPE_ENGAGE_RATIO = 1.6;
var SWIPE_COMMIT_RATIO = 1.25;
var SWIPE_FOLLOW_RATIO = 0.85;
var SWIPE_EDGE_RATIO = 0.30;
var SWIPE_MAX_OFFSET_PX = 148;
var SWIPE_EDGE_MAX_PX = 28;

function computeSwipeOffset(dx, atEdge) {
  var n = Number(dx);
  if (!isFinite(n)) return 0;
  if (atEdge) {
    return Math.max(-SWIPE_EDGE_MAX_PX, Math.min(SWIPE_EDGE_MAX_PX, n * SWIPE_EDGE_RATIO));
  }
  return Math.max(-SWIPE_MAX_OFFSET_PX, Math.min(SWIPE_MAX_OFFSET_PX, n * SWIPE_FOLLOW_RATIO));
}
function shouldEngageSwipe(dx, dy, onCard) {
  var ax = Math.abs(Number(dx) || 0);
  var ay = Math.abs(Number(dy) || 0);
  var threshold = onCard ? TODAY_SWIPE_CARD_ENGAGE_PX : TODAY_SWIPE_ENGAGE_PX;
  return ax >= threshold && ax > ay * SWIPE_ENGAGE_RATIO;
}
function shouldCommitSwipe(dx, dy) {
  var ax = Math.abs(Number(dx) || 0);
  var ay = Math.abs(Number(dy) || 0);
  return ax >= TODAY_SWIPE_COMMIT_PX && ax > ay * SWIPE_COMMIT_RATIO;
}

var canvas = null;
var zones = [];
var drag = null;
var longPressTimer = null;
var longPressBurstTimer = null;
var longPressSeq = 0;
var lastPackTapAt = 0; // 上一次点卡包的时间（毫秒），用来认双击
var lastAutoRevealEndAt = 0; // #64/#71 揭晓自动结束时刻，防止刚抬手/慢半拍点「点一下，开始今天」误触今日卡翻背或底层按钮
var lastRevealContinueRect = null;
var AUTO_REVEAL_TAP_GUARD_MS = 320;
function resetTodayCardFront() {
  if (typeof todayCard.faceFront === "function") todayCard.faceFront();
  else todayCard.cancel();
}
var rolloverTimer = null;
var TAB_TITLES = { today: "今日角色", fusion: "卡牌合成", collection: "角色图鉴" };
var ENTRY_MS = 220;
var entryKey = "";
var entryAt = 0;
var entryFrame = { scale: 1, opacity: 1, cx: 0, cy: 0, tab: "", kind: "", busy: false };
var frameLoop = animation.createLoop({
  request: function (callback) { return env.requestFrame(callback, canvas); },
  cancel: env.cancelFrame,
  render: render,
});

function setCanvas(c) {
  canvas = c;
  draw.init(c);
  pagReveal.onFrame(requestFrame);
  pagTear.onFrame(requestFrame);
  syncPag();
  resize();
}

function resize() {
  if (!canvas) return;
  var m = env.size();
  // SE128 性能红线：DPR 封顶 2，避免 3x 高分屏 9 倍像素填充拖慢帧率
  var dpr = Math.max(1, Math.min(env.MAX_PIXEL_RATIO || 2, m.pixelRatio || 1));
  canvas.width = Math.round(m.width * dpr);
  canvas.height = Math.round(m.height * dpr);
  if (roleVideo.isActive()) {
    var snap = roleVideo.snapshot();
    var vp = env.viewport();
    var nextRect = snap.source === "sheet" ? layout.sheetCardRect(vp) : todayCard.rect(vp);
    roleVideo.updateRect(nextRect);
  }
  requestFrame();
}

function requestFrame() {
  if (canvas) frameLoop.request();
}

/** Tear owns its file/surface only until the packet opens; the SDK stays shared. */
function syncTearPag(st, kind) {
  var stg = store.stage();
  if (st.tab !== "today" || st.status !== "ready" || !stg || stg === "reveal") { pagTear.release(); return; }
  if (kind === "pack") { pagTear.preload(); return; }
  if (kind === "opening" || kind === "tear" || kind === "tearFinish") {
    pagTear.prepare(pack.seriesOf(st.anim.series));
    if (typeof assets.cardBack === "function") assets.cardBack();
    return;
  }
  pagTear.release();
}

/** Warm PAG while the player opens/selects cards; discard role resources on exit. */
function syncPag() {
  if (!canvas) return;
  var st = store.state;
  var kind = (st.anim || {}).kind;
  syncTearPag(st, kind);
  if (st.tab !== "today" || st.status !== "ready") { pagReveal.release(); return; }
  if (kind === "reveal" && st.draw) {
    // 当前包其余卡按已抽结果预热，不额外抽卡；首张仍由真实立绘门控。
    for (var ri = 0; ri < (st.revealDraws || []).length; ri++) {
      var nextRole = st.revealDraws[ri].role;
      if (nextRole && nextRole.id) assets.preloadRole(nextRole.id);
    }
    if (st.draw.role && st.draw.role.id) {
      if (typeof assets.preloadRole === "function") assets.preloadRole(st.draw.role.id);
    }
    pagReveal.prepare(st.draw.role);
    return;
  }
  if (!st.draw || st.inPackFlow) {
    pagReveal.preload();
    if (kind === "top") {
      for (var i = 0; i < st.offer.length; i++) {
        if (st.offer[i].id === st.slot) {
          if (typeof assets.preloadRole === "function") assets.preloadRole(st.offer[i].id);
          pagReveal.prepare(st.offer[i]);
          break;
        }
      }
      return;
    }
  }
  pagReveal.release();
}

/** 角色卡图按需 + 图鉴已拥有卡片有界并发预加载；离开图鉴时停止继续排入。 */
function syncRolePreload(st) {
  if (!st) return;
  if (st.tab === "today" && st.status === "ready") {
    var todayList = Array.isArray(st.drawsToday) && st.drawsToday.length ? st.drawsToday : (st.draw ? [st.draw] : []);
    for (var ti = 0; ti < todayList.length; ti++) {
      var d = todayList[ti];
      if (d && d.role && d.role.id) {
        if (typeof assets.preloadRole === "function") assets.preloadRole(d.role.id);
        var dTier = cardLevel.tierOfState(st, d.role.id);
        if (fusion.shouldUseParallax(d.role, dTier, "today") && typeof assets.preloadParallax === "function") {
          assets.preloadParallax(d.role.id);
        }
        if (typeof assets.cardBackFor === "function") assets.cardBackFor(d.role.id);
        else if (typeof assets.cardBack === "function") assets.cardBack();
      }
    }
  }
  if (st.selected && st.selected.id && st.selected.owned !== false) {
    var selRoleId = st.selected.id;
    assets.preloadRole(selRoleId);
    var selDisplayTier = cardLevel.displayTierOfState(st, selRoleId, st.selected.displayTier || st.selected.tier);
    var allowSelPar = fusion.shouldUseParallax(selRoleId, selDisplayTier, "sheet");
    if (allowSelPar && typeof assets.preloadParallax === "function") assets.preloadParallax(selRoleId);
    if (typeof assets.cardBackFor === "function") assets.cardBackFor(selRoleId);
  }
  if (st.tab === 'fusion' && st.collection) {
    var selection = catalog.fusionSelection(st);
    for (var ni = Math.max(0, selection.index-1); ni <= Math.min(selection.cards.length-1, selection.index+1); ni++) {
      if (selection.cards[ni].owned) assets.preloadRole(selection.cards[ni].id);
    }
  }
  if (st.tab === "collection" && st.collection && !st.collection.loading && !st.collection.error) {
    var cards = st.collection.cards || [];
    var ownedIds = [];
    for (var i = 0; i < cards.length; i++) {
      if (cards[i] && cards[i].owned && cards[i].id) ownedIds.push(cards[i].id);
    }
    if (typeof assets.preloadRoles === "function") assets.preloadRoles(ownedIds);
    return;
  }
  if (typeof assets.cancelPreloadRoles === "function") assets.cancelPreloadRoles();
}

/** 页面入场使用同一个时钟；详情弹层打开时底层直接落位，避免切换页签入场缩放与透明造成残影。 */
function sampleEntry(vp, state, kind, time) {
  var key = state.tab;
  if (state.tab === "today") {
    key += (state.draw && !state.inPackFlow) ? ":draw:" + state.draw.date + ":" + state.draw.role.id :
      state.status === "ready" && state.offer.length ? ":pack" : ":" + state.status;
  }
  var leavingReveal = entryFrame.kind === "reveal" && kind !== "reveal";
  if (key !== entryKey) {
    entryKey = key;
    // #63 揭晓进入今日页直接满不透明度落位，严禁从 opacity=0 淡入造成全屏白闪帧
    entryAt = (state.selected || kind === "reveal" || leavingReveal) ? time - ENTRY_MS : time;
  }
  if (leavingReveal || (state.selected && time < entryAt + ENTRY_MS)) {
    entryAt = time - ENTRY_MS;
  }
  var p = animation.tween(0, 1, entryAt, ENTRY_MS, "outCubic", time);
  entryFrame.opacity = p;
  entryFrame.scale = 0.96 + 0.04 * p;
  entryFrame.cx = vp.width / 2;
  entryFrame.cy = layout.contentTop(vp) + layout.contentH(vp) / 2;
  entryFrame.tab = state.tab;
  entryFrame.kind = kind;
  entryFrame.busy = time < entryAt + ENTRY_MS;
}
function beginEntry() {
  var c = draw.getCtx();
  c.save();
  c.translate(entryFrame.cx, entryFrame.cy);
  c.scale(entryFrame.scale, entryFrame.scale);
  c.translate(-entryFrame.cx, -entryFrame.cy);
  c.globalAlpha *= entryFrame.opacity;
}
function entryZones(list) {
  if (entryFrame.scale===1) return list;
  function transform(r) {
    var k=entryFrame.scale;
    return Object.assign({},r,{x:entryFrame.cx+(r.x-entryFrame.cx)*k,
      y:entryFrame.cy+(r.y-entryFrame.cy)*k,w:r.w*k,h:r.h*k});
  }
  return list.map(function(zone) {
    var next=Object.assign({},zone,{rect:transform(zone.rect)});
    if(zone.sourceRect) next.sourceRect=transform(zone.sourceRect);
    return next;
  });
}
function entryPoint(x, y, kind) {
  if (entryFrame.scale === 1 || entryFrame.tab !== store.state.tab || entryFrame.kind !== kind) return {x:x,y:y};
  return {x:entryFrame.cx + (x-entryFrame.cx)/entryFrame.scale,
    y:entryFrame.cy + (y-entryFrame.cy)/entryFrame.scale};
}

function render(time) {
  return animation.withTime(time, paint);
}

function paint() {
  var st = store.state;
  var widePage = st.selected || st.sharePreview || st.tab === 'collection' || st.tab === 'fusion' ||
    (st.tab === 'today' && (store.stage() === 'summary' || (st.draw && !store.stage())));
  env.setLayoutWidth(widePage && env.size().width >= env.WIDE_LAYOUT_MIN_WIDTH
    ? env.size().width : env.DESIGN_WIDTH);
  var v = env.viewport();
  var time = animation.now();
  var anim = st.anim || {};
  var revealArtReady = anim.kind !== "reveal" || packview.prepareReveal(st);
  // 所有阶段在画之前推进；一帧内的状态和命中区始终对应同一画面。
  if (anim.kind === "packPick") {
    store.tickPackCarousel(time);
  } else if (st.adBusy || st.adMock) {
    // 播放与领奖期间不推进开包或揭晓，原生广告同样独占交互。
  } else if (anim.kind === "opening" && time - anim.at >= pack.OPEN_MS) {
    store.enterTear();
  } else if ((anim.kind === "tear" || anim.kind === "tearFinish") && anim.doneAt) {
    // 一帧最多推进一次状态，不读刚写完的快照。尺寸不门控 PAG：舞台每帧
    // 按 tearRect 对齐，窗口变化不回退；只有 PAG 运行时失效才回退。
    if (anim.kind === "tear") {
      store.enterTearFinish(pagTear.begin(anim.doneAt, pack.seriesOf(anim.series), anim.tearDirection || 1), pagTear.status().durationMs);
    } else if (anim.finishMode === "pag" && pagTear.status().mode !== "pag") {
      store.fallbackTearFinish();
    } else if (time - anim.doneAt >= anim.finishMs) {
      store.completeTear();
    }
  } else if (anim.kind === "top" && time - anim.at >= pack.TOP_MS) {
    store.confirmPick().catch(function () {});
  } else if (anim.kind === "reveal" && revealArtReady && packview.revealReady(st) && (!st.revealDraws || st.revealDraws.length <= 1) && time - anim.at >= pack.REVEAL_MS) {
    // 多包等待逐张点击确认，不能因计时结束跳过尚未看过的卡。
    if (!store.advanceReveal()) {
      lastAutoRevealEndAt = time;
      resetTodayCardFront();
    }
  }
  anim = st.anim || {};
  // 旧状态若出现已移除的 calendar tab，安全回落 today 不崩溃
  if (st.tab !== "today" && st.tab !== "fusion" && st.tab !== "collection") {
    st.tab = "today";
  }
  var recoiling = store.tickTear(time);
  // 触摸与惯性统一用 Date.now，避免 RAF 时间戳原点不同。
  var ringMoving = false; // 无翻牌环
  syncRoleVideo(st);
  if (!todayCardActive(st)) todayCard.cancel();
  syncPag();

  draw.clear();
  starfield.paint(v);

  // 开卡包过场是全屏的，有它就不画标题
  var packStage = st.tab === "today" && st.status === "ready" ? store.stage() : "";
  sampleEntry(v, st, packStage, time);
  // 生成的外景整页淡铺：过场里跟着玩家挑的系列，平时按时段
  if (packStage && st.anim && st.anim.series) backdrop.pin(st.anim.series);
  else backdrop.unpin();
  backdrop.paint(v);

  var viewerFullscreen = Boolean(st.selected && view.cardViewer && view.cardViewer.isOpen());
  if (!viewerFullscreen && (!packStage || packStage === "reveal")) {
    var sub = "";
    if (st.tab === "today") {
      sub = st.draw ? "日期 " + layout.monthDay(st.draw.date) : "";
    }
    if (packStage === "reveal" && anim.extracted) {
      var headerCtx = draw.getCtx();
      headerCtx.save();
      headerCtx.globalAlpha *= revealArtReady ? animation.tween(0, 1, anim.at, packFlow.EXTRACTION_TURN_MS, "inOutCubic") : 0;
      view.header(v, TAB_TITLES[st.tab] || "", sub);
      headerCtx.restore();
    } else {
      view.header(v, TAB_TITLES[st.tab] || "", sub);
    }
  }

  // 揭晓主舞台期全权占屏避免不同尺寸卡面重影；#63 末段 180ms 退出进今日页时先铺满今日卡，
  // 使深青揭晓舞台连底平滑交叉溶入今日卡，彻底消除第三翻后全屏白闪帧。
  var revealLeavingToToday = Boolean(
    packStage === "reveal" &&
    (!st.revealDraws || st.revealDraws.length <= 1) &&
    !st.inPackFlow &&
    st.draw &&
    anim && anim.kind === "reveal" &&
    time >= (anim.at || 0) + pack.REVEAL_MS - 180
  );
  var result;
  if (viewerFullscreen) {
    result = { zones: [], contentH: layout.contentH(v) };
  } else if (packStage === "reveal" && !revealLeavingToToday) {
    result = { zones: [], contentH: layout.contentH(v) };
  } else if (revealLeavingToToday) {
    view.renderToday(v, st);
    result = { zones: [], contentH: layout.contentH(v) };
  } else {
    beginEntry();
    if (st.tab === "collection") result = view.renderCollection(v, st);
    else if (st.tab === "fusion") result = view.renderFusion(v, st);
    else result = view.renderToday(v, st);
    draw.restore();
  }

  var list = entryZones((result && result.zones) || []);
  var contentH = (result && result.contentH) || layout.contentH(v);
  if (!st.selected) {
    st.scrollMax = Math.max(0, contentH - layout.contentH(v));
    if (st.scroll > st.scrollMax) st.scroll = st.scrollMax;
  }

  var todayShareZone = null;
  if (!packStage && st.tab === "today" && st.status === "ready" && st.draw && !st.selected && !st.quota &&
      !list.some(function (z) { return z.id === 'share-card'; }) && typeof view.renderTodayShareButton === "function") {
    todayShareZone = view.renderTodayShareButton(v, st);
  }

  // SE128 性能+视觉减法：去掉每帧全画布 glass.capture() 离屏回读；今日页回到明亮浅底，仅揭晓瞬间用深青聚光
  var tabOnDarkStage = Boolean(packStage === "reveal");
  var tabRects = view.renderTabbar(v, st.tab, { onDarkStage: tabOnDarkStage });

  var tabZones = [];
  for (var ti = 0; ti < tabRects.length; ti++) {
    tabZones.push({ id: "tab", tab: tabRects[ti].id, rect: tabRects[ti] });
  }
  // 命中顺序 = 绘制顺序的逆序(上层优先):内容 → 今日分享按钮 → tabbar；弹层打开时独占命中避免点穿底层卡与导航
  zones = todayShareZone ? list.concat([todayShareZone], tabZones) : list.concat(tabZones);
  // 开卡包过场画在内容上方；揭晓的最后一段透出下面的今日卡牌。
  if (packStage) {
    // 选包放大和 PAG 自带完整时间轴，页面入场不叠加到这两段。
    var enteringPack = packStage !== "opening" && packStage !== "reveal" && packStage !== "packPick";
    if (enteringPack) beginEntry();
    var packRes = packview.render(v, st);
    if (enteringPack) draw.restore();
    zones = (enteringPack ? entryZones(packRes.zones || []) : packRes.zones || []).concat(tabZones);
    if (packStage === "reveal") {
      st.scrollMax = 0;
      var revCont = null;
      for (var rzi = 0; rzi < (packRes.zones || []).length; rzi++) {
        if (packRes.zones[rzi] && packRes.zones[rzi].id === "reveal-continue") {
          revCont = packRes.zones[rzi].rect;
          break;
        }
      }
      lastRevealContinueRect = revCont;
    }
  }
  if (packStage === "packPick" && st.pack3dActive) {
    if (pack3DHost) pack3DHost.paint(draw.getCtx());
    packview.paintPackPickFooter(v, st);
  }
  // #212：汇总卡片可打开详情；详情的绘制和命中都位于汇总之上。
  if (st.selected) zones = view.renderSheet(v, st);
  else view.renderSheet(v, st);
  // #44 合成结果全屏庆祝屏（绘于详情弹层之上、确认弹窗之下，关闭后回图鉴/详情）
  if (st.fusionCelebration && typeof view.renderFusionCelebration === "function") {
    zones = view.renderFusionCelebration(v, st);
  }
  // 提示条始终绘在弹层与开包过场之上，避免图鉴详情内合成 toast 被弹层遮住
  view.renderToast(v, st);
  zones = zones.concat(view.renderTaskUndo(v, st));
  if ((packStage === 'pack' || packStage === 'packPick') && st.quota && Number(st.quota.remaining) <= 0 && !store.canWatchAd(st.quota, st.drawsToday)) {
    draw.text(layout.quotaRefreshText(), layout.W / 2, v.safeTop + 74, {size:11,color:'#425b54',align:'center'});
  }
  if (roleVideo.isActive()) {
    roleVideo.paintOverlay(v);
  } else {
    roleVideo.paintCharge(v, packview.ringMotionReduced());
  }
  if (st.sharePreview && typeof view.renderSharePreview === "function") {
    zones = view.renderSharePreview(v, st);
  }
  if (st.adMock && typeof view.renderAdMockOverlay === "function") {
    zones = view.renderAdMockOverlay(v, st);
  }
  if (st.confirmModal) {
    zones = view.renderConfirmModal(v, st);
  }
  return Boolean(
    roleVideo.chargeBusy() ||
    (!roleVideo.isActive() && todayCardActive(st) && todayCard.snapshot().busy) ||
    (!roleVideo.isActive() && st.selected && st.selected.id && (
      view.sheetHolo.snapshot().busy ||
      (view.cardViewer && view.cardViewer.isOpen() && view.cardViewer.snapshot().busy)
    )) ||
    (st.fusionCelebration && time - (st.fusionCelebration.at || 0) < 1200) ||
    (st.fusionFx && time - st.fusionFx.at < 600) ||
    entryFrame.busy || starfield.isFading() || backdrop.isFading() ||
    (packStage && (recoiling || ringMoving || packview.busy(st))) ||
    (st.toast && !st.fusionCelebration && time - st.toastAt < 2000)
  );
}

/* ---------------- 命中 ---------------- */

var PRESSABLE_ZONES = {
  "task-undo": true,
  "fusion-get-cards": true,
  "collection-next-draw": true,
  "collection-next-fuse": true,
  "collection-next-inspect": true,
  "collection-next-today": true,
  "reveal-continue": true,
  "reveal-art-retry": true,
  "finish-draw": true,
  "resume-draw": true,
  "watch-ad": true,
  "go-collection-fusion": true,
  "share-card": true,
  "share-save": true,
  "share-close": true,
  "fusion-select": true,
  "fuse-holo": true,
  "fuse-effect": true,
  "fusion-celebrate-close": true,
  "ad-mock-cancel": true,
};

function setPressedZone(id) {
  var next = id || "";
  if (store.state.pressedZoneId !== next) {
    store.state.pressedZoneId = next;
    requestFrame();
  }
}

function hitZone(zone, x, y) {
  var r = zone.rect;
  if (x < r.x || x > r.x + r.w) return false;
  if (y < r.y || y > r.y + r.h) return false;
  return true;
}

function topZoneAt(x, y) {
  // 后画的在上层,所以从末尾往前找
  for (var i = zones.length - 1; i >= 0; i--) {
    if (hitZone(zones[i], x, y)) return zones[i];
  }
  return null;
}

/** 触摸坐标(逻辑像素)-> 设计稿单位 */
function toDesign(touch) {
  var sx = env.scale();
  var x = touch.clientX;
  var y = touch.clientY;
  if (x == null) x = 0;
  if (y == null) y = 0;
  return { x: x / sx, y: y / sx };
}

/* ---------------- 触摸 ---------------- */

function todayCardActive(st) {
  return st.tab === 'today' && st.status === 'ready' && st.draw && !store.stage() && !st.selected && !roleVideo.isActive();
}

function todayUniqueDraws(st) {
  if (typeof todayCard.dedupeDrawsToday === "function") {
    return todayCard.dedupeDrawsToday(st && st.drawsToday);
  }
  return (st && Array.isArray(st.drawsToday)) ? st.drawsToday : [];
}

function selectTodayCard(uniqueIndex) {
  var st = store.state;
  var list = todayUniqueDraws(st);
  if (!list.length) return false;
  var nextIdx = Math.max(0, Math.min(list.length - 1, Math.floor(Number(uniqueIndex) || 0)));
  var item = list[nextIdx];
  if (!item || typeof item.rawIndex !== "number") return false;
  return store.selectTodayDraw(item.rawIndex);
}

function stepTodayCard(delta) {
  var st = store.state;
  var list = todayUniqueDraws(st);
  if (list.length <= 1) return false;
  var curIdx = typeof todayCard.activeUniqueIndex === "function"
    ? todayCard.activeUniqueIndex(list, st)
    : 0;
  var nextIdx = Math.max(0, Math.min(list.length - 1, curIdx + (Number(delta) || 0)));
  if (nextIdx === curIdx) return false;
  var item = list[nextIdx];
  if (!item || typeof item.rawIndex !== "number") return false;
  return store.selectTodayDraw(item.rawIndex);
}

function todayCanSwipe(st) {
  return Boolean(todayCardActive(st) && todayUniqueDraws(st).length > 1);
}

function todaySwipeVisualOffset(st, dx) {
  var list = todayUniqueDraws(st);
  if (list.length <= 1) return 0;
  var idx = typeof todayCard.activeUniqueIndex === "function"
    ? todayCard.activeUniqueIndex(list, st)
    : (typeof st.activeDrawIndex === "number" ? st.activeDrawIndex : 0);
  var atEdge = (dx > 0 && idx <= 0) || (dx < 0 && idx >= list.length - 1);
  return computeSwipeOffset(dx, atEdge);
}

function isViewerOpen() {
  return Boolean(view.cardViewer && typeof view.cardViewer.isOpen === "function" && view.cardViewer.isOpen());
}

function syncViewerSelectionToStore() {
  if (!isViewerOpen()) return;
  var active = typeof view.cardViewer.activeCard === "function" ? view.cardViewer.activeCard() : null;
  var st = store.state;
  if (!active || !active.id || !st || !st.selected) return;
  if (st.selected.id === active.id) return;
  var originId = typeof view.cardViewer.originId === "function" ? view.cardViewer.originId() : "";
  var originScroll = typeof view.cardViewer.originScroll === "function" ? view.cardViewer.originScroll() : 0;
  st.selected = active;
  st.sheetScroll = active.id === originId ? originScroll : 0;
  st.sheetScrollMax = 0;
  st.sheetAutoScrollTo = "";
  st.sheetFocus = "";
  st.sheetIntroExpanded = false;
  store.emit();
}

function stepViewerCard(delta) {
  if (!isViewerOpen()) return false;
  var ok = (Number(delta) || 0) < 0 ? view.cardViewer.prev() : view.cardViewer.next();
  if (!ok) return false;
  syncViewerSelectionToStore();
  requestFrame();
  return true;
}

function closeViewer() {
  if (!isViewerOpen()) return false;
  view.cardViewer.close();
  requestFrame();
  return true;
}

function cardController(st) {
  if (roleVideo.isActive()) return null;
  if (isViewerOpen()) return null;
  if (st.selected && st.selected.id) return view.sheetHolo;
  return todayCardActive(st) ? todayCard : null;
}

function clearLongPress(dissipate) {
  longPressSeq++;
  if (longPressTimer !== null) {
    clearTimeout(longPressTimer);
    longPressTimer = null;
  }
  if (!dissipate && longPressBurstTimer !== null) {
    clearTimeout(longPressBurstTimer);
    longPressBurstTimer = null;
  }
  roleVideo.cancelCharge(Boolean(dissipate));
}

function isVideoTargetValid(st, source, roleId) {
  if (!roleId) return false;
  if (source === "today") {
    return Boolean(st.tab === "today" && st.status === "ready" && st.draw && !store.stage() &&
      !st.selected && st.draw.role && st.draw.role.id === roleId);
  }
  if (source === "sheet") {
    return Boolean(st.selected && st.selected.id === roleId && st.selected.owned !== false);
  }
  return false;
}

function syncRoleVideo(st) {
  if (roleVideo.isActive()) {
    var snap = roleVideo.snapshot();
    if (!isVideoTargetValid(st, snap.source, snap.roleId)) roleVideo.close();
  }
  var cSnap = roleVideo.chargeSnapshot();
  if ((cSnap.phase === "charging" || cSnap.phase === "bursting") && !isVideoTargetValid(st, cSnap.source, cSnap.roleId)) {
    clearLongPress(false);
  }
}

function videoTargetFor(st, zone, controller) {
  if (!zone || !controller) return null;
  if (controller === todayCard && zone.id === "today-card" && todayCardActive(st)) {
    var role = st.draw && st.draw.role;
    if (!roleVideo.canPlay(role)) return null;
    return {
      role: role,
      source: "today",
      getRect: function () { return todayCard.rect(env.viewport()); },
    };
  }
  if (controller === view.sheetHolo && zone.id === "sheet-card" && st.selected && st.selected.id) {
    if (!roleVideo.canPlay(st.selected)) return null;
    return {
      role: st.selected,
      source: "sheet",
      getRect: function () { return view.sheetHolo.rect() || layout.sheetCardRect(env.viewport()); },
    };
  }
  return null;
}

function openLongPressVideo(target) {
  if (!isVideoTargetValid(store.state, target.source, target.role.id)) {
    roleVideo.cancelCharge(false);
    return false;
  }
  roleVideo.finishBurst();
  var opened = roleVideo.open({
    role: target.role,
    source: target.source,
    rect: target.getRect(),
    onStateChange: requestFrame,
    onErrorToast: function (msg) {
      store.toast(msg);
    },
  });
  requestFrame();
  return opened;
}

function triggerLongPressBurst(target, seq) {
  if (!isVideoTargetValid(store.state, target.source, target.role.id)) {
    roleVideo.cancelCharge(false);
    return false;
  }
  if (drag) {
    drag.longPressed = true;
    if (drag.card) drag.card.cancel();
  }
  roleVideo.vibrateLight();
  roleVideo.burstCharge(target);
  requestFrame();
  longPressBurstTimer = setTimeout(function () {
    longPressBurstTimer = null;
    if (seq !== longPressSeq) return;
    openLongPressVideo(target);
  }, roleVideo.CHARGE_BURST_MS);
  if (longPressBurstTimer && typeof longPressBurstTimer.unref === "function") {
    longPressBurstTimer.unref();
  }
  return true;
}

function armLongPress(target) {
  clearLongPress(false);
  var seq = longPressSeq;
  roleVideo.beginCharge(target);
  longPressTimer = setTimeout(function () {
    longPressTimer = null;
    if (seq !== longPressSeq || !drag || !drag.card || drag.longPressed) return;
    triggerLongPressBurst(target, seq);
  }, roleVideo.LONG_PRESS_MS);
  if (longPressTimer && typeof longPressTimer.unref === "function") {
    longPressTimer.unref();
  }
}

function firstTouch(e) {
  if (e.touches && e.touches.length) return e.touches[0];
  if (e.changedTouches && e.changedTouches.length) return e.changedTouches[0];
  return null;
}

function findTouchById(list, id) {
  if (!list || id == null) return null;
  for (var i = 0; i < list.length; i++) {
    if (list[i] && list[i].identifier === id) return list[i];
  }
  return null;
}

function onTouchStart(e) {
  if (pack3DHost && pack3DHost.touchStart(e)) return;
  if (typeof store.refreshIfDayRolled === "function") {
    store.refreshIfDayRolled();
  }
  if (store.state.confirmModal) {
    var ct = firstTouch(e);
    if (!ct) return;
    var cp = toDesign(ct);
    drag = {
      confirmModal: true,
      startX: cp.x,
      startY: cp.y,
      lastX: cp.x,
      lastY: cp.y,
      moved: false,
    };
    return;
  }
  if (store.state.adMock) {
    var at = firstTouch(e);
    if (!at) return;
    var ap = toDesign(at);
    var az = topZoneAt(ap.x, ap.y);
    drag = {
      adMock: true,
      pressedZone: az && PRESSABLE_ZONES[az.id] ? az : null,
      startX: ap.x,
      startY: ap.y,
      lastX: ap.x,
      lastY: ap.y,
      moved: false,
    };
    setPressedZone(drag.pressedZone ? drag.pressedZone.id : "");
    // #162: cancel on press, before the countdown can settle while the finger is held.
    // Keep this drag until release so the same gesture cannot select a packet underneath.
    if (az && az.id === "ad-mock-cancel") store.cancelAdMock();
    return;
  }
  if (store.state.fusionCelebration) {
    var ft = firstTouch(e);
    if (!ft) return;
    var fp = toDesign(ft);
    var fz = topZoneAt(fp.x, fp.y);
    drag = {
      fusionCelebration: true,
      pressedZone: fz && PRESSABLE_ZONES[fz.id] ? fz : null,
      startX: fp.x,
      startY: fp.y,
      lastX: fp.x,
      lastY: fp.y,
      moved: false,
    };
    setPressedZone(drag.pressedZone ? drag.pressedZone.id : "");
    return;
  }
  if (roleVideo.isActive()) {
    // 视频播放中：长按手指尚未抬起时忽略副手指；新的点击准备关闭并销毁视频。
    if (drag && drag.longPressed) return;
    if (!drag) drag = { dismissVideo: true };
    return;
  }
  // 满 3 秒正在爆发进入视频的极短窗口内忽略新按下，避免打断爆发过渡。
  if (roleVideo.chargeSnapshot().phase === "bursting") return;
  if (drag && drag.longPressed) drag = null;
  if (store.state.sharePreview) {
    if (drag) return;
    var shareTouch = firstTouch(e);
    if (!shareTouch) return;
    var sharePoint = toDesign(shareTouch), shareZone = topZoneAt(sharePoint.x, sharePoint.y);
    drag = {sharePreview: true, primaryId: shareTouch.identifier, preview: store.state.sharePreview,
      scroll: store.state.sharePreview.scroll || 0, startX: sharePoint.x, startY: sharePoint.y,
      lastX: sharePoint.x, lastY: sharePoint.y, moved: false,
      canScroll: Boolean(shareZone && shareZone.id === 'share-sheet')};
    return;
  }
  if (isViewerOpen()) {
    if (e && e.scrollOnly) return;
    if (drag && drag.viewer) return;
    var vt = firstTouch(e);
    if (!vt) return;
    sfx.unlock();
    var vp0 = toDesign(vt);
    var vZone = topZoneAt(vp0.x, vp0.y);
    if (vZone && vZone.id === "viewer-card") {
      drag = {
        viewer: true,
        mode: "card",
        primaryId: vt.identifier,
        startX: vp0.x,
        startY: vp0.y,
        lastX: vp0.x,
        lastY: vp0.y,
        moved: false,
        swiping: false,
      };
      view.cardViewer.begin(vp0.x, vp0.y);
      requestFrame();
      return;
    }
    drag = {
      viewer: true,
      mode: "tap",
      primaryId: vt.identifier,
      startX: vp0.x,
      startY: vp0.y,
      lastX: vp0.x,
      lastY: vp0.y,
      moved: false,
      swiping: false,
      canSwipe: Boolean(vZone && vZone.id === "viewer-backdrop"),
    };
    return;
  }
  // 再次按下立即停环；点按按当前显示位置命中。
  if (ringDragging(store.state)) { store.beginRing(Date.now()); requestFrame(); }
  if(drag && drag.card) return; // A second finger must not restart the card gesture.
  if (drag && drag.packCarousel) return;
  if (drag && drag.fusionCard) return;
  var t = firstTouch(e);
  if (!t) return;
  sfx.unlock();
  var p = toDesign(t);
  var vp = env.viewport();
  var fusionZone = store.state.tab === "fusion" && !store.state.selected && !store.state.sharePreview && topZoneAt(p.x, p.y);
  if (!(e && e.scrollOnly) && fusionZone && (fusionZone.id === "fusion-card" || fusionZone.id === "fusion-swipe")) {
    // 卡面与留白统一阈值，轻晃不切卡；拖动 48 设计单位后切换一张。
    drag = {fusionCard: true, primaryId: t.identifier, roleId: fusionZone.roleId,
      commitPx: 48,
      startX: p.x, startY: p.y, lastX: p.x, lastY: p.y, scroll: store.state.scroll, axis: ""};
    return;
  }
  if (store.state.tab === "today" && store.stage() === "packPick" && !store.state.selected && !store.state.sharePreview) {
    // 自动轮播按下即冻结；更新命中区后记录当时的中间包，长按抬手也不会换包。
    if (store.state.packCarousel && store.state.packCarousel.auto) {
      store.pausePackCarousel();
      render(animation.now());
    }
    var carouselZone = topZoneAt(p.x, p.y);
    var canCarousel = !(e && e.scrollOnly) && p.y >= layout.contentTop(vp) + 54 && p.y < layout.contentBottom(vp) - 46;
    var interrupted = canCarousel && packFlow.carouselBusy(store.state.packCarousel, animation.now());
    var origin = interrupted ? store.beginPackCarousel() : packFlow.carouselPosition(store.state.packCarousel, animation.now());
    drag = { packCarousel: true, primaryId: t.identifier, startX: p.x, startY: p.y, lastX: p.x, lastY: p.y,
      startZone: carouselZone, canCarousel: canCarousel, origin: origin, active: interrupted, axis: "",
      moved: Boolean(interrupted || (e && e.scrollOnly)), lastAt: animation.now(), velocity: 0 };
    setPressedZone("");
    requestFrame();
    return;
  }
  var localPack=entryPoint(p.x,p.y,(store.state.anim||{}).kind);
  packview.hover(vp,store.state,localPack.x,localPack.y);
  var packet = tearDragging(store.state) ? pack.tearRect(layout.contentTop(vp),vp) : null;
  var packetPoint = entryPoint(p.x, p.y, "tear");
  function inPacket(point) {
    return packet && point.x >= packet.x - 12 && point.x <= packet.x + packet.w + 12 &&
      point.y >= packet.y && point.y <= packet.y + packet.h;
  }
  // 入场期间同时接受画面坐标和设计稿坐标，包边缘起手也能把玩。
  var tilting = inPacket(packetPoint) || inPacket(p);
  var packZone = (store.state.anim || {}).kind === "pack" ? topZoneAt(p.x, p.y) : null;
  var flipPack = packZone && packZone.id === "series" ? {seriesId: packZone.seriesId, packW: packZone.rect.w, from: null} : null;
  var zone = topZoneAt(p.x, p.y);
  drag = {
    startX: p.x,
    startY: p.y,
    lastX: p.x,
    lastY: p.y,
    prevX: p.x,
    prevY: p.y,
    tearDirection: 0,
    scroll: store.state.scroll,
    sheetScroll: store.state.sheetScroll || 0,
    moved: false,
    turned: false,
    todaySwipe: false,
    flipPack: flipPack,
    flipping: false,
    longPressed: false,
    startStage: store.stage(),
    startZoneId: zone ? zone.id : "",
    suppressAutoRevealTap: false,
  };
  if (tilting && (store.state.anim.tilt || store.state.anim.tiltAt)) {
    store.tiltTear(store.state.anim.tilt || 0);
  }
  if (!(e && e.scrollOnly) && zone && PRESSABLE_ZONES[zone.id]) {
    drag.pressedZone = zone;
    setPressedZone(zone.id);
  } else {
    setPressedZone("");
  }
  // #64/#71 若揭晓刚自动结束的极短窗口内落点在今日卡或原「点一下，开始今天」按钮位置，绝不误触发翻卡背或底层按钮
  var hitPrevRevealStart = Boolean(
    lastRevealContinueRect &&
    p.x >= lastRevealContinueRect.x && p.x <= lastRevealContinueRect.x + lastRevealContinueRect.w &&
    p.y >= lastRevealContinueRect.y && p.y <= lastRevealContinueRect.y + lastRevealContinueRect.h
  );
  var inAutoRevealGuard = Boolean(
    !store.stage() &&
    ((zone && zone.id === "today-card") || hitPrevRevealStart) &&
    lastAutoRevealEndAt > 0 &&
    animation.now() - lastAutoRevealEndAt >= 0 &&
    animation.now() - lastAutoRevealEndAt < AUTO_REVEAL_TAP_GUARD_MS
  );
  if (inAutoRevealGuard) {
    drag.suppressAutoRevealTap = true;
    setPressedZone("");
    return;
  }
  var controller=cardController(store.state);
  if (e && e.scrollOnly && controller === todayCard) {
    todayCard.leave();
  }
  if(!(e && e.scrollOnly) && controller && zone && (zone.id==='today-card' || zone.id==='sheet-card')) {
    var cardPoint=controller===todayCard?entryPoint(p.x,p.y,''):p;
    if(controller.begin(cardPoint.x,cardPoint.y)!==false) {
      drag.card=controller;
      drag.identifier=t.identifier;
      var target = videoTargetFor(store.state, zone, controller);
      if (target) armLongPress(target);
      requestFrame();
    }
  } else if (!(e && e.scrollOnly) && store.stage() === "reveal" && packview.revealParallax && packview.revealParallax.begin(vp, store.state, p.x, p.y)) {
    drag.revealParallax = true;
    requestFrame();
  }
}

/** 环形阶段：横向拖动 = 转动转盘 */
function ringDragging(st) {
  return st.tab === "today" && store.stage() === "ring";
}

/** 撕开阶段：任意位置、任意方向的划动推进撕开，不要求沿封口划。 */
function tearDragging(st) {
  return (
    st.tab === "today" &&
    store.stage() === "tear" &&
    st.anim &&
    !st.anim.doneAt
  );
}

function cardTouch(e, ending) {
  if(!drag || !drag.card || drag.identifier==null) return firstTouch(e);
  var touches=ending?e.changedTouches:e.touches;
  if(!touches) return null;
  for(var i=0;i<touches.length;i++) if(touches[i].identifier===drag.identifier) return touches[i];
  return null;
}
function onMouseMove(e) {
  if(drag || roleVideo.isActive() || store.state.confirmModal || store.state.adMock || store.state.fusionCelebration) return;
  var p=toDesign({clientX:e.clientX==null?e.x:e.clientX,clientY:e.clientY==null?e.y:e.clientY});
  var localPack=entryPoint(p.x,p.y,(store.state.anim||{}).kind);
  if(packview.hover(env.viewport(),store.state,localPack.x,localPack.y)) {requestFrame();return;}
  if(store.state.selected && store.state.selected.id) {
    if(isViewerOpen()) {
      if(view.cardViewer.hover(p.x,p.y)) requestFrame();
      return;
    }
    if(view.sheetHolo.hover(p.x,p.y)) requestFrame();
    return;
  }
  if(!todayCardActive(store.state)) return;
  var local=entryPoint(p.x,p.y,'');
  if(todayCard.hover(local.x,local.y)) requestFrame();
}
function onMouseLeave() {
  packview.leave();requestFrame();
  if(!drag && todayCard.leave()) requestFrame();
  if(!drag && isViewerOpen()) {
    if(view.cardViewer.leave()) requestFrame();
    return;
  }
  if(!drag && view.sheetHolo.leave()) requestFrame();
}
/** 横向意图锁定后全程跟手；纵向/斜向位移也取消点按，绝不透传撕包。 */
function movePackCarousel(point, scrollOnly) {
  var dx = point.x - drag.startX, dy = point.y - drag.startY;
  var ax = Math.abs(dx), ay = Math.abs(dy), time = animation.now();
  if (ax > 6 || ay > 6 || scrollOnly) drag.moved = true;
  if (!drag.axis && drag.moved) {
    if (scrollOnly || ay > ax * 1.25) drag.axis = "y";
    else if (ax > ay * 1.25) drag.axis = "x";
  }
  if (drag.axis === "x" && drag.canCarousel && store.stage() === "packPick") {
    if (!drag.active) {
      drag.origin = store.beginPackCarousel();
      drag.active = drag.origin != null;
    }
    if (drag.active) {
      var step = point.x - drag.lastX;
      if (step) {
        drag.velocity = step / Math.max(1, time - drag.lastAt);
        drag.lastAt = time;
      }
      store.dragPackCarousel(drag.origin - dx / packFlow.CAROUSEL_STEP);
      requestFrame();
    }
  }
  drag.lastX = point.x;
  drag.lastY = point.y;
}

function onTouchMove(e) {
  if (pack3DHost && pack3DHost.touchMove(e)) return;
  if (drag && drag.packCarousel) {
    var carouselTouch = drag.primaryId == null ? firstTouch(e) : findTouchById(e && e.touches, drag.primaryId);
    if (!carouselTouch) return;
    movePackCarousel(toDesign(carouselTouch), e && e.scrollOnly);
    return;
  }
  if (!drag || drag.dismissVideo) return;
  if (drag.sharePreview) {
    var shareMove = drag.primaryId == null ? firstTouch(e) : findTouchById(e && e.touches, drag.primaryId);
    if (!shareMove || store.state.sharePreview !== drag.preview) return;
    var shareP = toDesign(shareMove), shareDy = shareP.y - drag.startY;
    drag.lastX = shareP.x; drag.lastY = shareP.y;
    if (Math.abs(shareDy) > 8 || (e && e.scrollOnly)) drag.moved = true;
    if (drag.canScroll && drag.moved) drag.preview.scroll = Math.max(0, Math.min(drag.preview.scrollMax || 0, drag.scroll - shareDy));
    requestFrame(); return;
  }
  if (drag.fusionCard) {
    var ft = drag.primaryId == null ? firstTouch(e) : findTouchById(e && e.touches, drag.primaryId);
    if (!ft) return;
    var fp = toDesign(ft), fx = fp.x - drag.startX, fy = fp.y - drag.startY;
    drag.lastX = fp.x; drag.lastY = fp.y;
    if (!drag.axis) {
      if (shouldEngageSwipe(fx, fy, true)) drag.axis = "x";
      else if (Math.abs(fy) > 12 && Math.abs(fy) > Math.abs(fx) * 1.35) drag.axis = "y";
    }
    if (drag.axis === "x") {
      var fs = catalog.fusionSelection(store.state);
      var edge = fx > 0 ? fs.index === 0 : fs.index === fs.cards.length - 1;
      store.state.fusionSwipeOffset = computeSwipeOffset(fx, edge);
    } else if (drag.axis === "y") store.state.scroll = Math.max(0, Math.min(store.state.scrollMax, drag.scroll - fy));
    requestFrame(); return;
  }
  if (drag.confirmModal) {
    var ct = firstTouch(e);
    if (!ct) return;
    var cp = toDesign(ct);
    drag.lastX = cp.x;
    drag.lastY = cp.y;
    if (Math.abs(cp.x - drag.startX) > 10 || Math.abs(cp.y - drag.startY) > 10) drag.moved = true;
    return;
  }
  if (drag.adMock) {
    var atm = firstTouch(e);
    if (!atm) return;
    var apm = toDesign(atm);
    drag.lastX = apm.x;
    drag.lastY = apm.y;
    if (drag.pressedZone) {
      var prAd = drag.pressedZone.rect;
      var slop = 8;
      var stillIn = prAd && apm.x >= prAd.x - slop && apm.x <= prAd.x + prAd.w + slop &&
        apm.y >= prAd.y - slop && apm.y <= prAd.y + prAd.h + slop;
      if (!stillIn) {
        drag.moved = true;
        drag.pressedZone = null;
        setPressedZone("");
      }
    } else if (Math.abs(apm.x - drag.startX) > 12 || Math.abs(apm.y - drag.startY) > 12) {
      drag.moved = true;
    }
    return;
  }
  if (drag.fusionCelebration) {
    var ftm = firstTouch(e);
    if (!ftm) return;
    var fpm = toDesign(ftm);
    drag.lastX = fpm.x;
    drag.lastY = fpm.y;
    if (Math.abs(fpm.x - drag.startX) > 10 || Math.abs(fpm.y - drag.startY) > 10) {
      drag.moved = true;
      drag.pressedZone = null;
      setPressedZone("");
    }
    return;
  }
  if (drag.longPressed) return;
  if (drag.viewer) {
    if (!isViewerOpen()) {
      view.cardViewer.cancel();
      drag = null;
      return;
    }
    var vt = (drag.primaryId != null && e && e.touches) ? findTouchById(e.touches, drag.primaryId) : firstTouch(e);
    if (!vt) return;
    var vp = toDesign(vt);
    var vdx = vp.x - drag.startX;
    var vdy = vp.y - drag.startY;
    drag.lastX = vp.x;
    drag.lastY = vp.y;
    var canSwitch = view.cardViewer.snapshot().count > 1;
    if (drag.mode === "card") {
      if (drag.swiping) {
        view.cardViewer.setSwipeOffset(computeSwipeOffset(vdx, false));
        requestFrame();
        return;
      }
      // #128 小位移留在卡面看反光/2.5D视差，超过高阈值横向划动才切卡（跟手阻尼 0.85）
      if (canSwitch && shouldEngageSwipe(vdx, vdy, true)) {
        view.cardViewer.end(true, false);
        drag.swiping = true;
        drag.moved = true;
        view.cardViewer.setSwipeOffset(computeSwipeOffset(vdx, false));
        requestFrame();
        return;
      }
      if (Math.abs(vdx) > 5 || Math.abs(vdy) > 5) drag.moved = true;
      view.cardViewer.move(vp.x, vp.y);
      requestFrame();
      return;
    }
    if (drag.swiping || (drag.canSwipe && canSwitch && shouldEngageSwipe(vdx, vdy, false))) {
      drag.swiping = true;
      drag.moved = true;
      view.cardViewer.setSwipeOffset(computeSwipeOffset(vdx, false));
      requestFrame();
      return;
    }
    if (Math.abs(vdx) > 8 || Math.abs(vdy) > 8) drag.moved = true;
    return;
  }
  var t = cardTouch(e,false);
  if (!t) return;
  var p = toDesign(t);
  var dx = p.x - drag.startX;
  var dy = p.y - drag.startY;
  drag.lastX = p.x;
  drag.lastY = p.y;

  if(drag.card) {
    if(dx * dx + dy * dy > roleVideo.LONG_PRESS_MOVE_PX * roleVideo.LONG_PRESS_MOVE_PX) {
      if (longPressTimer !== null) {
        clearLongPress(true);
        requestFrame();
      }
    }
    if(cardController(store.state)!==drag.card) {clearLongPress(false);drag.card.cancel();return;}
    if (drag.card === todayCard && store.state.scrollMax > 0 && !drag.cardMode) {
      var absX = Math.abs(dx), absY = Math.abs(dy);
      if (absX > roleVideo.LONG_PRESS_MOVE_PX || absY > roleVideo.LONG_PRESS_MOVE_PX) {
        var canScrollDir = (dy < 0 && drag.scroll < store.state.scrollMax) || (dy > 0 && drag.scroll > 0);
        if (absY > absX * 1.65 && canScrollDir) {
          drag.card.end(true);
          drag.card = null;
          drag.moved = true;
        } else {
          drag.cardMode = "holo";
        }
      }
    }
    if (drag.card === view.sheetHolo && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
      // 起点在图鉴详情大卡内：上下左右自由拖动均归卡片（不再纵向放行详情滚动），同时取消长按蓄力
      if (longPressTimer !== null) clearLongPress(true);
      drag.cardMode = "free";
    }
    // #128 今日多张：小位移/按住留在卡面看反光视差，大位移横向划动才进入切卡
    if (drag.card === todayCard && todayCanSwipe(store.state)) {
      if (shouldEngageSwipe(dx, dy, true)) {
        drag.card.end(true);
        drag.card = null;
        drag.todaySwipe = true;
        drag.moved = true;
      }
    }
    if (drag.card) {
      if(Math.abs(dx)>5 || Math.abs(dy)>5) drag.moved=true;
      if(drag.moved || drag.card===todayCard || drag.card===view.sheetHolo) {
        var cardPoint=drag.card===todayCard?entryPoint(p.x,p.y,''):p;
        drag.card.move(cardPoint.x, cardPoint.y);
        requestFrame();
      }
      return;
    }
  }
  if (drag.pressedZone) {
    var ptNow = firstTouch(e);
    if (ptNow) {
      var dpNow = toDesign(ptNow);
      if (Math.abs(dpNow.x - drag.startX) > 10 || Math.abs(dpNow.y - drag.startY) > 10 || !hitZone(drag.pressedZone, dpNow.x, dpNow.y)) {
        drag.pressedZone = null;
        setPressedZone("");
      }
    }
  }
  if (drag.todaySwipe || (todayCanSwipe(store.state) && !(e && e.scrollOnly) && shouldEngageSwipe(dx, dy, false))) {
    drag.todaySwipe = true;
    drag.moved = true;
    if (typeof todayCard.setSwipeOffset === "function") {
      todayCard.setSwipeOffset(todaySwipeVisualOffset(store.state, dx));
    }
    requestFrame();
    return;
  }
  if (drag.revealParallax) {
    if (store.stage() !== "reveal") {
      if (packview.revealParallax) packview.revealParallax.cancel();
      drag.revealParallax = false;
      return;
    }
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) drag.moved = true;
    if (drag.moved && packview.revealParallax) {
      packview.revealParallax.move(env.viewport(), store.state, p.x, p.y);
      requestFrame();
    }
    return;
  }

  // Horizontal tearing follows the hand; a vertical gesture never opens the packet.
  if (tearDragging(store.state)) {
    var packPoint=entryPoint(p.x,p.y,"tear");packview.hover(env.viewport(),store.state,packPoint.x,packPoint.y);
    var stepX = p.x - (drag.prevX == null ? drag.startX : drag.prevX);
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      if (!drag.tearDirection && Math.abs(dy) > Math.abs(dx) * 1.35) drag.tearVertical = true;
      if (!drag.tearVertical) {
        if (!drag.tearDirection) { drag.tearDirection = dx < 0 ? -1 : 1; stepX = dx; }
        if (Math.abs(stepX) > 0) store.swipeTear(Math.abs(stepX), drag.tearDirection);
      }
    }
    drag.prevX = p.x;
    drag.prevY = p.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) drag.moved = true;
    requestFrame();
    return;
  }

  // 转盘：横向为主就别拿去滚动页面
  if (ringDragging(store.state) && (drag.turned || Math.abs(dx) > 6)) {
    drag.turned = true;
    drag.moved = true;
    store.rotateRing(p.x - (drag.prevX == null ? drag.startX : drag.prevX), Date.now());
    drag.prevX = p.x;
    requestFrame();
    return;
  }
  if (drag.turned) {
    drag.prevX = p.x;
    return;
  }

  // 选包页：横着划卡包就翻面，翻面跟着手指走
  if (drag.flipPack && (store.state.anim || {}).kind === "pack") {
    if (pack.classifyDragAxis(dx, dy) === "x") {
      if (!drag.flipping) { drag.flipping = store.beginFlipDrag(); }
      if (drag.flipping) { drag.moved = true; store.dragFlip(dx, drag.flipPack.packW); requestFrame(); }
      return;
    }
    if (drag.flipping) { store.dragFlip(dx, drag.flipPack.packW); requestFrame(); return; }
  }

  if (Math.abs(dy) > 8 || (e && e.scrollOnly && Math.abs(dy) > 0)) drag.moved = true;
  if (store.state.selected) {
    if (drag.moved && store.state.sheetScrollMax > 0) {
      if (store.state.sheetFocus === "fusion" && Math.abs(dy) > 24) {
        store.state.sheetFocus = "";
      }
      var nextSheet = drag.sheetScroll - dy;
      if (nextSheet < 0) nextSheet = 0;
      if (nextSheet > store.state.sheetScrollMax) nextSheet = store.state.sheetScrollMax;
      if (nextSheet <= 2 && store.state.sheetFocus === "fusion") {
        store.state.sheetFocus = "";
      }
      store.state.sheetScroll = nextSheet;
      requestFrame();
    }
    return;
  }
  if (drag.moved && store.state.scrollMax > 0) {
    var next = drag.scroll - dy;
    if (next < 0) next = 0;
    if (next > store.state.scrollMax) next = store.state.scrollMax;
    store.state.scroll = next;
    requestFrame();
  }
}

function onTouchEnd(e) {
  if (pack3DHost && pack3DHost.touchEnd(e)) return;
  if (!drag) return;
  if (drag.sharePreview) {
    if (drag.primaryId != null && !(e && e.canceled) && e && e.changedTouches && e.changedTouches.length && !findTouchById(e.changedTouches, drag.primaryId)) return;
    var shareEnd = drag, shareEnded = drag.primaryId == null ? firstTouch(e) : findTouchById(e && e.changedTouches, drag.primaryId);
    var shareEndP = shareEnded ? toDesign(shareEnded) : {x: drag.lastX, y: drag.lastY};
    drag = null;
    if (!(e && e.canceled) && !shareEnd.moved && store.state.sharePreview === shareEnd.preview) dispatch(shareEndP.x, shareEndP.y);
    requestFrame(); return;
  }
  if (drag.fusionCard) {
    if (drag.primaryId != null && !(e && e.canceled) && e && e.changedTouches && e.changedTouches.length && !findTouchById(e.changedTouches, drag.primaryId)) return;
    var fe = drag.primaryId == null ? firstTouch(e) : findTouchById(e && e.changedTouches, drag.primaryId);
    var fep = fe ? toDesign(fe) : {x: drag.lastX, y: drag.lastY};
    var fdx = fep.x - drag.startX, fdy = fep.y - drag.startY;
    var activeFusion = catalog.fusionSelection(store.state).card;
    var canStep = !(e && e.canceled) && drag.axis !== "y" && activeFusion && activeFusion.id === drag.roleId;
    var commitFusion = Math.abs(fdx) >= drag.commitPx && Math.abs(fdx) > Math.abs(fdy) * SWIPE_COMMIT_RATIO;
    drag = null; store.state.fusionSwipeOffset = 0;
    if (canStep && commitFusion) store.stepFusionRole(fdx < 0 ? 1 : -1);
    requestFrame(); return;
  }
  if (drag.packCarousel) {
    var carouselEnd = drag.primaryId == null ? firstTouch(e) : findTouchById(e && e.changedTouches, drag.primaryId);
    if (!carouselEnd && !(e && e.canceled) && e && e.changedTouches && e.changedTouches.length) return;
    var carouselPoint = carouselEnd ? toDesign(carouselEnd) : { x: drag.lastX, y: drag.lastY };
    if (!(e && e.canceled)) movePackCarousel(carouselPoint, e && e.scrollOnly);
    var gesture = drag;
    drag = null;
    if (store.stage() !== "packPick") return;
    if (gesture.active) {
      var position = packFlow.carouselPosition(store.state.packCarousel, animation.now());
      var velocity = !(e && e.canceled) && gesture.axis === "x" && animation.now() - gesture.lastAt < 100
        ? -gesture.velocity * 1000 / packFlow.CAROUSEL_STEP : 0;
      store.snapPackCarousel(packFlow.carouselRelease(gesture.origin, position, velocity).target);
    } else if (!(e && e.canceled) && !gesture.moved && gesture.startZone && hitZone(gesture.startZone, carouselPoint.x, carouselPoint.y)) {
      dispatch(carouselPoint.x, carouselPoint.y);
    } else {
      store.snapPackCarousel(Math.round(store.state.packCarousel.position));
    }
    requestFrame();
    return;
  }
  packview.leave();
  if (drag.confirmModal) {
    var cWasDrag = drag.moved;
    var ctEnd = firstTouch(e);
    var cPoint = ctEnd ? toDesign(ctEnd) : { x: drag.lastX, y: drag.lastY };
    drag = null;
    if ((!e || !e.canceled) && !cWasDrag) dispatch(cPoint.x, cPoint.y);
    return;
  }
  if (drag.adMock) {
    drag = null;
    setPressedZone("");
    // The overlay owned the press, even if it disappeared before this release.
    return;
  }
  if (drag.fusionCelebration) {
    var fWasDrag = drag.moved;
    var ftEnd = firstTouch(e);
    var fPoint = ftEnd ? toDesign(ftEnd) : { x: drag.lastX, y: drag.lastY };
    drag = null;
    setPressedZone("");
    if ((!e || !e.canceled) && !fWasDrag) dispatch(fPoint.x, fPoint.y);
    return;
  }
  if (drag.dismissVideo) {
    drag = null;
    if (!e || !e.canceled) roleVideo.close();
    requestFrame();
    return;
  }
  if (drag.viewer) {
    if (e && e.canceled) {
      view.cardViewer.clearSwipeOffset();
      view.cardViewer.end(true, false);
      drag = null;
      requestFrame();
      return;
    }
    if (!isViewerOpen()) {
      view.cardViewer.cancel();
      drag = null;
      return;
    }
    if (drag.primaryId != null && e && e.changedTouches && !findTouchById(e.changedTouches, drag.primaryId)) return;
    var vtEnd = findTouchById(e && e.changedTouches, drag.primaryId) || firstTouch(e);
    var vPoint = vtEnd ? toDesign(vtEnd) : { x: drag.lastX, y: drag.lastY };
    var vTotalDx = vPoint.x - drag.startX;
    var vTotalDy = vPoint.y - drag.startY;
    var vWasSwiping = drag.swiping;
    var vWasMode = drag.mode;
    var vWasDrag = drag.moved;
    drag = null;
    if (vWasSwiping) {
      if (shouldCommitSwipe(vTotalDx, vTotalDy)) {
        view.cardViewer.clearSwipeOffset();
        if (vTotalDx < 0) stepViewerCard(1);
        else stepViewerCard(-1);
      } else if (typeof view.cardViewer.reboundSwipeOffset === "function") {
        view.cardViewer.reboundSwipeOffset();
      } else {
        view.cardViewer.clearSwipeOffset();
      }
      requestFrame();
      return;
    }
    if (vWasMode === "card") {
      view.cardViewer.end(false, !vWasDrag);
      requestFrame();
      return;
    }
    if (!vWasDrag) dispatch(vPoint.x, vPoint.y);
    return;
  }
  if(drag.card && e && !e.canceled && !cardTouch(e,true)) return;
  if (drag.longPressed) {
    drag = null;
    requestFrame();
    return;
  }
  var cSnap = roleVideo.chargeSnapshot();
  var heldCharge = Boolean(longPressTimer !== null && cSnap.phase === "charging" && cSnap.progress >= 0.14);
  if (longPressTimer !== null || cSnap.phase === "charging") {
    clearLongPress(true);
  }
  if (store.state.pressedZoneId) {
    setPressedZone("");
  }
  if (e && e.canceled) {
    store.stopRing(); // 取消触摸不视为甩动
    var wasTearing = tearDragging(store.state);
    var wasFlippingCancel = drag.flipping;
    var wasRevealCancel = drag.revealParallax;
    var wasTodaySwipeCancel = drag.todaySwipe;
    if (drag.card) { drag.card.end(true); requestFrame(); }
    drag = null;
    if (wasTodaySwipeCancel && typeof todayCard.clearSwipeOffset === "function") { todayCard.clearSwipeOffset(); requestFrame(); }
    if (wasRevealCancel && packview.revealParallax) { packview.revealParallax.end(); requestFrame(); }
    if (wasFlippingCancel) { store.endFlipDrag(); requestFrame(); }
    if (wasTearing) { store.releaseTear(); requestFrame(); }
    return;
  }
  var t = firstTouch(e);
  var wasDrag = drag.moved;
  var wasTurned = drag.turned;
  var wasRing = ringDragging(store.state);
  var point = t ? toDesign(t) : { x: drag.lastX, y: drag.lastY };
  var totalDx = point.x - drag.startX;
  var totalDy = point.y - drag.startY;
  var tearing = tearDragging(store.state);
  var wasCard = drag.card;
  var wasFlipping = drag.flipping;
  var wasRevealParallax = drag.revealParallax;
  var wasTodaySwipe = drag.todaySwipe;
  var wasStartStage = drag.startStage;
  var wasSuppressAutoReveal = drag.suppressAutoRevealTap;
  drag = null;
  if (wasSuppressAutoReveal) {
    todayCard.cancel();
    requestFrame();
    return;
  }
  // #64 按下时仍在揭晓屏、抬手前揭晓恰好切入今日页：只完成进入今日，绝不把这一次抬手透传给今日卡翻背
  if (wasStartStage === "reveal" && store.stage() !== "reveal") {
    todayCard.cancel();
    requestFrame();
    return;
  }
  if (wasTodaySwipe) {
    var didStep = false;
    if (todayCanSwipe(store.state) && shouldCommitSwipe(totalDx, totalDy)) {
      didStep = totalDx < 0 ? stepTodayCard(1) : stepTodayCard(-1);
    }
    if (didStep) {
      if (typeof todayCard.clearSwipeOffset === "function") todayCard.clearSwipeOffset();
    } else if (typeof todayCard.reboundSwipeOffset === "function") {
      todayCard.reboundSwipeOffset();
    } else if (typeof todayCard.clearSwipeOffset === "function") {
      todayCard.clearSwipeOffset();
    }
    requestFrame();
    return;
  }
  if (wasRevealParallax && packview.revealParallax) {
    packview.revealParallax.end();
    requestFrame();
  }
  if (wasRing) {
    if (wasDrag && wasTurned && !wasCard && !wasFlipping && !tearing) {
      store.releaseRing(Date.now(), packview.ringMotionReduced());
    } else {
      store.stopRing(); // 点按和其他手势不产生惯性
    }
    requestFrame();
  }
  if (wasFlipping) { store.endFlipDrag(); requestFrame(); return; }
  if (wasCard) {
    if (cardController(store.state)===wasCard) wasCard.end(false, !wasDrag && !heldCharge);
    else wasCard.cancel();
    requestFrame();
    return;
  }
  if (tearing && wasDrag) {
    // 松手：撕到哪儿算哪儿，弹回去一点点，不用从头再划
    store.releaseTear();
    requestFrame();
    return;
  }
  if (wasDrag) return;
  // 点卡包不再翻面：翻面改成横着划（跟着手指走，过半松手就翻过去）。
  // 选包页点一下还是选包；撕包页双击还是直接拆包。
  if (tearing) {
    var vp = env.viewport(), top = layout.contentTop(vp), pr = pack.tearRect(top, vp);
    if (point.x >= pr.x - 12 && point.x <= pr.x + pr.w + 12 && point.y >= pr.y && point.y <= pr.y + pr.h) {
      var nowMs = animation.now(), gap = nowMs - lastPackTapAt;
      lastPackTapAt = nowMs;
      if (gap > 0 && gap < 250) {
        lastPackTapAt = 0;
        store.openPack();
        requestFrame();
      } else if (store.state.anim.tilt && !store.state.anim.tiltAt) {
        store.releaseTear();
        requestFrame();
      }
      return;
    }
  }
  dispatch(point.x, point.y);
}

/* ---------------- 派发 ---------------- */

/** 开卡包过场正在（或该）占屏时，内容区的点击只给过场用 */
function packOwnsScreen(st) {
  var stg = store.stage();
  return st.tab === "today" && Boolean(stg && stg !== "reveal");
}

function dispatch(x, y) {
  var z = topZoneAt(x, y);
  var st = store.state;

  // Canvas 确认弹窗独占顶层点击，绝不穿透到环/卡面/底层导航
  if (st.confirmModal) {
    if (z && z.id === "confirm-ok") {
      store.resolveConfirm(true);
      requestFrame();
    } else if (z && (z.id === "confirm-cancel" || z.id === "confirm-backdrop")) {
      store.resolveConfirm(false);
      requestFrame();
    }
    return;
  }

  // #121 激励视频预览模拟层独占点击：期间防重入/防点穿，仅「取消观看（不发放）」可提前退出且不发奖
  if (st.adMock) {
    if (z && z.id === "ad-mock-cancel") {
      if (typeof store.cancelAdMock === "function") store.cancelAdMock();
      requestFrame();
    }
    return;
  }
  if (st.adBusy) return;

  if (st.sharePreview) {
    if (z && z.id === "share-save") {
      shareCard.shareRoleCard({ role: z.role || st.sharePreview.role, date: z.date || st.sharePreview.date, onToast: function (msg) { if (msg) store.toast(msg); } });
    } else if (z && (z.id === "share-close" || z.id === "share-backdrop")) {
      store.closeSharePreview();
    }
    requestFrame();
    return;
  }

  // #44 合成结果全屏庆祝屏独占点击，点确认按钮关闭回到图鉴/详情且绝不点穿底层
  if (st.fusionCelebration) {
    if (z && z.id === "fusion-celebrate-close") {
      store.closeFusionCelebration();
      requestFrame();
    }
    return;
  }

  if (!z) return;

  if (z.id === "today-card" && todayCardActive(st)) {
    todayCard.flip(); requestFrame(); return;
  }
  if (z.id === "today-thumb" && todayCardActive(st)) {
    selectTodayCard(z.index);
    requestFrame();
    return;
  }
  if (z.id === "today-prev" && todayCardActive(st)) {
    stepTodayCard(-1);
    requestFrame();
    return;
  }
  if (z.id === "today-next" && todayCardActive(st)) {
    stepTodayCard(1);
    requestFrame();
    return;
  }
  if (z.id === "collection-next-draw") {
    store.resumeDraw();
    requestFrame();
    return;
  }
  if (z.id === "collection-next-fuse") {
    if (z.roleId) {
      store.openCollectionRole(z.roleId);
    } else {
      store.setTab("collection");
    }
    requestFrame();
    return;
  }
  if (z.id === "collection-next-inspect") {
    var inspectCard = z.card || null;
    if (!inspectCard && z.roleId && st.collection && Array.isArray(st.collection.cards)) {
      for (var ici = 0; ici < st.collection.cards.length; ici++) {
        if (st.collection.cards[ici] && st.collection.cards[ici].id === z.roleId) {
          inspectCard = st.collection.cards[ici];
          break;
        }
      }
    }
    if (inspectCard) store.selectCard(inspectCard);
    requestFrame();
    return;
  }
  if (z.id === "collection-next-today") {
    store.setTab("today");
    requestFrame();
    return;
  }
  if (z.id === "go-collection-fusion") {
    todayCard.cancel();
    glass.invalidate();
    store.openCollectionRole(z.roleId);
    requestFrame();
    return;
  }
  if (z.id === 'collection-empty-fusion') { store.setTab('fusion'); requestFrame(); return; }
  if (z.id === 'fusion-get-cards') {
    if (z.action === 'collection') store.setTab('collection');
    else if (z.action === 'ad') store.watchAdForQuota();
    else store.resumeDraw();
    requestFrame(); return;
  }
  if (z.id === "fuse-holo" || z.id === "fuse-effect") {
    if (!z.enabled) {
      var shortage = fusion.canFuse(st.fusion, z.roleId, z.target);
      if (shortage.code !== 'INSUFFICIENT') { store.fuseCard(z.roleId, z.target); requestFrame(); return; }
      var exhausted = st.quota && Number(st.quota.remaining) <= 0;
      var canAd = exhausted && layout.canWatchAd(st.quota, st.drawsToday);
      var unavailable = exhausted && !canAd;
      store.openConfirm({title:'材料还不够', message:(shortage.reason || '抽到相同角色可累计合成材料') + (unavailable ? '。今日次数已用完，明日刷新后可继续收集。' : ''),
        confirmText:unavailable ? '看图鉴' : canAd ? '看视频得机会' : '去抽卡', cancelText:'继续看看',
        onConfirm:function () { if (unavailable) store.setTab('collection'); else if (canAd) store.watchAdForQuota(); else store.resumeDraw(); }});
      requestFrame(); return;
    }
    store.fuseCard(z.roleId, z.target || (z.id === "fuse-effect" ? "effect" : "holo"));
    requestFrame();
    return;
  }
  if (z.id === "fusion-tier" || z.id === "sheet-tier" || z.id === "viewer-tier") {
    store.setCardDisplayTier(z.roleId, z.tier);
    requestFrame();
    return;
  }
  if (z.id === "pack-art-retry") { assets.retryPack(z.seriesId); requestFrame(); return; }
  if (z.id === "pack-pick-back") { store.backToPackPick(); requestFrame(); return; }
  if (z.id === "pack-side") {
    if (st.anim.kind === "packPick") store.centerPack(z.packIndex, z.carouselSlot);
    requestFrame(); return;
  }
  if (z.id === "pack-option") {
    store.choosePack(z.packIndex);
    requestFrame(); return;
  }
  if (z.id === "fusion-select") { store.selectFusionRole(z.roleId); requestFrame(); return; }
  if (z.id === "resume-draw") {
    // #235：按钮已承诺看视频；零次时这一点直接开始播放并保留今日卡。
    if (st.quota && Number(st.quota.remaining) <= 0) store.watchAdForQuota();
    else store.resumeDraw();
    return;
  }
  if (z.id === "watch-ad") {
    store.watchAdForQuota();
    return;
  }
  if (z.id === "finish-draw") {
    lastAutoRevealEndAt = 0;
    lastRevealContinueRect = null;
    store.finishDrawing();
    resetTodayCardFront();
    requestFrame();
    return;
  }
  if (z.id === "today-scroll-cue" && todayCardActive(st) && st.scrollMax > 0) {
    st.scroll = st.scrollMax;
    requestFrame();
    return;
  }
  if (z.id === "today-task" && todayCardActive(st)) {
    var taskDate = z.date || (st.draw && st.draw.date) || st.date || "";
    var taskRoleId = z.roleId || (st.draw && st.draw.role && st.draw.role.id) || "";
    if (taskDate && taskRoleId && typeof todayCard.toggleTaskDone === "function") {
      var previousDone = todayCard.isTaskDone(taskDate, taskRoleId);
      var previousScroll = st.scroll;
      var nextDone = todayCard.toggleTaskDone(taskDate, taskRoleId);
      st.taskUndo = {date:taskDate, roleId:taskRoleId, before:previousDone, done:nextDone, scroll:previousScroll, at:animation.now()};
      st.scroll = previousScroll;
      requestFrame();
    }
    return;
  }
  if (z.id === 'task-undo' && st.taskUndo && animation.now()-st.taskUndo.at <= 5000) {
    var undo = st.taskUndo;
    todayCard.setTaskDone(undo.date, undo.roleId, undo.before);
    st.taskUndo = null; requestFrame(); return;
  }
  if (z.id.indexOf('collection-filter-') === 0) { store.setCollectionFilter(z.filter); return; }
  if (z.id === 'collection-clear') { st.collectionQuery = ''; store.setCollectionFilter('all'); return; }
  if (z.id === 'collection-search') {
    var w = env.getWx();
    if (w && typeof w.showModal === 'function') w.showModal({title:'搜索图鉴', editable:true, content:st.collectionQuery || '', placeholderText:'输入卡名或编号', success:function (res) { if (res.confirm) store.setCollectionQuery(res.content || ''); }});
    return;
  }
  if (z.id === "share-card") {
    var shareRole = z.role || (st.draw && st.draw.role) || null;
    var shareDate = z.date || (st.draw && st.draw.date) || st.date || "";
    if (shareRole) store.openSharePreview(shareRole, shareDate);
    requestFrame();
    return;
  }
  if (z.id === "tab") {
    store.setTab(z.tab);
    return;
  }
  if (z.id === "reveal-art-retry") {
    if (st.draw && st.draw.role) assets.retryRole(st.draw.role.id);
    requestFrame();
    return;
  }
  if (z.id === "reveal-continue") {
    if (!packview.revealReady(st)) { requestFrame(); return; }
    // #71 显式点击「点一下，开始今天 / 继续抽」按钮立即响应，不吞点、不翻卡背
    lastAutoRevealEndAt = 0;
    lastRevealContinueRect = null;
    if (!store.advanceReveal()) resetTodayCardFront();
    requestFrame();
    return;
  }
  if (z.id === "reveal") {
    if (!packview.revealReady(st)) { requestFrame(); return; }
    if (animation.now() - st.anim.at >= pack.REVEAL_FOCUS_MS) {
      lastAutoRevealEndAt = 0;
      lastRevealContinueRect = null;
      if (!store.advanceReveal()) resetTodayCardFront();
      requestFrame();
    }
    return;
  }
  if (packOwnsScreen(st)) {
    if (z.id === "series") {
      store.chooseSeries(z.seriesId);
      return;
    }
  }
  if (z.id === "retry") {
    store.loadToday();
    return;
  }
  if (z.id === "retry-collection") {
    store.loadCollection();
    return;
  }
  if (z.id === "card" || z.id === "summary-card") {
    if (z.card) {
      store.selectCard(z.card);
    }
    return;
  }
  if (z.id === "viewer-close" || z.id === "viewer-backdrop") {
    closeViewer();
    return;
  }
  if (z.id === "viewer-prev") {
    stepViewerCard(-1);
    return;
  }
  if (z.id === "viewer-next") {
    stepViewerCard(1);
    return;
  }
  if (z.id === "viewer-card") {
    if (view.cardViewer) view.cardViewer.flip();
    requestFrame();
    return;
  }
  if (z.id === "sheet-card" && st.selected && st.selected.id && view.cardViewer && !isViewerOpen()) {
    view.cardViewer.open(st);
    requestFrame();
    return;
  }
  if (z.id === "sheet-intro-toggle") {
    store.toggleSheetIntro();
    requestFrame();
    return;
  }
  if (z.id === 'sheet-locked-chapter') {
    var unlock = view.sheetMetricsFor(env.viewport(), st).unlock;
    store.openConfirm({title:'章节尚未解锁',
      message:'抽到' + (unlock ? unlock.unlockName : st.selected.name) + '后解锁本章与故事全文。',
      confirmText:'知道了', cancelText:'返回目录'});
    requestFrame(); return;
  }
  if (z.id === "sheet-story-jump" || z.id === "sheet-fusion-jump") {
    var maxSheetS = store.state.sheetScrollMax || 0;
    var targetSheetS = typeof z.targetScroll === "number" ? z.targetScroll : 0;
    store.state.sheetFocus = "";
    store.state.sheetAutoScrollTo = "";
    if (z.id === "sheet-story-jump") store.openSheetStory(targetSheetS);
    else store.state.sheetScroll = Math.max(0, Math.min(maxSheetS, targetSheetS));
    requestFrame();
    return;
  }
  if (z.id === "sheet-top") {
    store.state.sheetFocus = "";
    store.state.sheetScroll = 0;
    store.state.sheetStoryReturn = null;
    requestFrame();
    return;
  }
  if (z.id === "sheet-close") {
    var sheetMetrics = view.sheetMetricsFor(env.viewport(), st);
    if (st.sheetStoryReturn || (sheetMetrics.storyLayout && st.sheetScroll >= sheetMetrics.storyScrollStart)) {
      store.returnToSheetDetail();
    } else store.closeSelected();
    return;
  }
}

/* ---------------- 启动 ---------------- */

function stopRolloverWatcher() {
  if (rolloverTimer !== null) {
    clearInterval(rolloverTimer);
    rolloverTimer = null;
  }
}

function startRolloverWatcher() {
  stopRolloverWatcher();
  rolloverTimer = setInterval(function () {
    if (typeof store.refreshIfDayRolled === "function") {
      store.refreshIfDayRolled();
    }
    var st = store.state;
    var expiredUndo = st.taskUndo && animation.now() - st.taskUndo.at > 5000;
    if (expiredUndo) st.taskUndo = null;
    var clockVisible = st.tab === 'today' && st.quota && Number(st.quota.remaining) <= 0 && !store.canWatchAd(st.quota, st.drawsToday);
    if (expiredUndo || st.taskUndo || clockVisible) requestFrame();
  }, 1000);
  if (rolloverTimer && typeof rolloverTimer.unref === "function") {
    rolloverTimer.unref();
  }
}

function boot() {
  packview.resetMotion();
  var w = env.getWx();
  env.refreshMetrics();
  bg.apply(); // 启动时应用唯一主题（明亮）

  // 生成的图（卡包外表 + 卡包背景）开始加载；到了就重画一帧
  assets.onLoad(requestFrame);
  assets.preload();
  assets.preloadSounds();
  sfx.resume();

  var runtime = w && typeof w.createCanvas === "function" ? w.createCanvas() : null;
  if (runtime) setCanvas(runtime);

  if (w && typeof w.onHide === "function") w.onHide(function () { store.pausePackCarousel(); stopRolloverWatcher(); setPressedZone(""); clearLongPress(false); drag = null; if (typeof store.cancelAdMock === "function") store.cancelAdMock(); roleVideo.close(); packview.leave(); if (packview.revealParallax) packview.revealParallax.cancel(); todayCard.cancel(); if (view.cardViewer) view.cardViewer.cancel(); view.sheetHolo.cancel(); frameLoop.pause(); pagReveal.pause(); pagTear.pause(); sfx.pause(); });
  if (w && typeof w.onShow === "function") w.onShow(function () { pagReveal.resume(); pagTear.resume(); frameLoop.resume(); sfx.resume(); startRolloverWatcher(); if (typeof store.refreshIfDayRolled === "function") store.refreshIfDayRolled({ forceFetch: true }); });

  if (w && typeof w.onTouchStart === "function") {
    w.onTouchStart(onTouchStart);
    w.onTouchMove(onTouchMove);
    w.onTouchEnd(onTouchEnd);
    if(typeof w.onTouchCancel==='function') w.onTouchCancel(function(e) {
      onTouchEnd(Object.assign({},e,{canceled:true}));
    });
  }
  if(w && typeof w.onMouseMove==='function') w.onMouseMove(onMouseMove);
  if(w && typeof w.onMouseLeave==='function') w.onMouseLeave(onMouseLeave);
  if (w && typeof w.onDeviceTilt === "function") {
    w.onDeviceTilt(function (ev) {
      if (!ev || drag || roleVideo.isActive()) return;
      var st = store.state;
      if (!st) return;
      var nx = Number(ev.nx), ny = Number(ev.ny);
      if (!isFinite(nx) || !isFinite(ny)) return;
      if (st.selected && st.selected.id && st.selected.owned !== false) {
        var activeViewerCard = isViewerOpen() && typeof view.cardViewer.activeCard === "function" ? view.cardViewer.activeCard() : null;
        var tiltCard = activeViewerCard || st.selected;
        var tiltRoleId = tiltCard.id;
        var tiltTier = cardLevel.displayTierOfState(st, tiltRoleId, tiltCard.displayTier || tiltCard.tier);
        var allowSheetTilt = fusion.shouldUseParallax(tiltRoleId, tiltTier, "sheet");
        if (allowSheetTilt && tiltRoleId && typeof assets.hasParallax === "function" && assets.hasParallax(tiltRoleId)) {
          if (typeof view.sheetHolo.setTilt === "function" && view.sheetHolo.setTilt(nx, ny)) requestFrame();
        }
        return;
      }
      if (todayCardActive(st) && st.draw && st.draw.role) {
        var todayTier = cardLevel.tierOfState(st, st.draw.role.id);
        if (fusion.shouldUseParallax(st.draw.role, todayTier, "today") && typeof assets.hasParallax === "function" && assets.hasParallax(st.draw.role.id)) {
          if (typeof todayCard.setTilt === "function" && todayCard.setTilt(nx, ny)) requestFrame();
        }
      }
    });
  }
  return runtime;
}

function start() {
  var c = boot();
  if (c) {
    requestFrame();
  }
  var prevStage = store.stage();
  var prevSelectedId = store.state.selected && store.state.selected.id || "";
  store.subscribe(function (st) {
    if (st.confirmModal && roleVideo.isActive()) roleVideo.close();
    syncRoleVideo(st);
    var curStage = store.stage();
    var curSelectedId = st.selected && st.selected.id || "";
    var prevS = prevStage;
    var prevId = prevSelectedId;
    prevStage = curStage;
    prevSelectedId = curSelectedId;
    if (curSelectedId !== prevId && isViewerOpen() && curSelectedId !== view.cardViewer.activeId()) {
      view.cardViewer.close();
      if (drag && drag.viewer) drag = null;
    }
    if (prevS === "reveal" && !curStage) {
      resetTodayCardFront();
      if (st.tab === "today" && st.draw && st.draw.role) {
        var unlockHint = roleVideo.consumeFirstUnlockHint(st.draw.role);
        if (unlockHint) store.toast(unlockHint);
      }
    } else if (curSelectedId && curSelectedId !== prevId && st.selected.owned !== false) {
      var sheetHint = roleVideo.consumeFirstUnlockHint(st.selected);
      if (sheetHint) store.toast(sheetHint);
    }
    syncRolePreload(st);
    syncPag();
    requestFrame();
  });
  startRolloverWatcher();
  store.loadToday();
  return {
    canvas: canvas,
    store: store,
    render: render,
    dispatch: dispatch,
    setCanvas: setCanvas,
    resize: resize,
    selectTodayCard: selectTodayCard,
    stepTodayCard: stepTodayCard,
    stepViewerCard: stepViewerCard,
    closeViewer: closeViewer,
  };
}

module.exports = {
  setPack3DHost: setPack3DHost,
  start: start,
  setCanvas: setCanvas,
  resize: resize,
  render: render,
  dispatch: dispatch,
  selectTodayCard: selectTodayCard,
  stepTodayCard: stepTodayCard,
  stepViewerCard: stepViewerCard,
  closeViewer: closeViewer,
  onTouchStart: onTouchStart,
  onTouchMove: onTouchMove,
  onTouchEnd: onTouchEnd,
  TODAY_SWIPE_ENGAGE_PX: TODAY_SWIPE_ENGAGE_PX,
  TODAY_SWIPE_CARD_ENGAGE_PX: TODAY_SWIPE_CARD_ENGAGE_PX,
  TODAY_SWIPE_COMMIT_PX: TODAY_SWIPE_COMMIT_PX,
  SWIPE_FOLLOW_RATIO: SWIPE_FOLLOW_RATIO,
  SWIPE_EDGE_RATIO: SWIPE_EDGE_RATIO,
  computeSwipeOffset: computeSwipeOffset,
  shouldEngageSwipe: shouldEngageSwipe,
  shouldCommitSwipe: shouldCommitSwipe,
};

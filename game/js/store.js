/**
 * 状态与动作。这里不碰画布,只维护数据并调用 api。
 * 渲染层通过 subscribe 收到「脏了」的通知再重绘。
 */

var api = require("./api.js");
var layout = require("./layout.js");
var pack = require("./pack.js");
var sfx = require("./sfx.js");
var animation = require("./animation.js");
var scratch = require("./scratch.js");
var env = require("./env.js");
var SCRATCH_KEY = "roles.scratch.v1";

var state = {
  tab: "today", // today | calendar | collection
  status: "loading", // loading | ready | error；未落定时看 state.offer 判断显示哪一屏
  error: "",
  date: "",
  scratch: null, // today-only content cover; persisted by draw seed
  draw: null, // normalized by layout.normalizeDraw，落定后才有
  offer: [], // [{id,name,emoji,tagline,intro,gradient,accent}] 今天摊开的 9 张，只能看外观
  picked: [], // 已点开的 roleId，最多 1 个
  pickedAt: {}, // roleId -> 翻面起始时间，只给翻面动画用
  ringSpin: 0, // 环角度，单位为弧度
  ringMotion: null, // 仅记录玩家拖动产生的速度
  slot: "", // 本次翻开待落定的 roleId
  shifting: false, // 落定进行中
  canRedraw: false, // 服务端是否允许重新抽卡（测试环境才有）
  anim: { kind: "", at: 0, series: "" }, // 过场：pack(选卡包) | opening(就位) | tear(撕开) | tearFinish(完成) | ring(环形) | top(单张飞起) | reveal(揭晓)
  stats: { streak: 0, totalDays: 0, totalTasks: 0, doneTasks: 0, completionRate: 0, collected: [] },
  shuffling: false,
  noteDraft: "",
  noteEditing: false,
  toast: "",
  toastAt: 0,
  calendar: { year: 0, month: 0, cells: [], streak: 0, loading: true, error: "" },
  collection: { cards: [], loading: true, error: "" },
  selected: null,
  scroll: 0,
  scrollMax: 0,
};

var listeners = [];
var STATS_TTL_MS = 10000;
var statsUpdatedAt = null;
var statsRequest = null;
var statsVersion = 0;
var todayReqId = 0;
var calendarReqId = 0;
var collectionReqId = 0;
var calendarDirty = false;
var collectionDirty = false;

function subscribe(fn) {
  listeners.push(fn);
  return function () {
    listeners = listeners.filter(function (f) {
      return f !== fn;
    });
  };
}

function emit() {
  for (var i = 0; i < listeners.length; i++) listeners[i](state);
}

function msgOf(err) {
  return (err && err.message) || "网络异常,稍后再试";
}

function toast(text) {
  state.toast = text;
  state.toastAt = animation.now();
  emit();
}

function resetToast() {
  state.toast = "";
  emit();
}

/* ---------------- 今日 ---------------- */

function saveScratch() {
  if (!state.scratch) return;
  try { env.getWx().setStorageSync(SCRATCH_KEY, JSON.stringify(scratch.snapshot(state.scratch))); } catch (e) { /* best-effort local progress */ }
}
function prepareScratch(raw) {
  state.scratch = null;
  if (!raw || !state.draw) return;
  // The server seed also isolates different users and same-role development redraws.
  var key = [raw.date, raw.role.id, raw.seed || (raw.tasks || []).map(function (t) {return t.id;}).join(",")].join(":");
  var saved;
  try { saved = env.getWx().getStorageSync(SCRATCH_KEY); } catch (e) { /* local storage may be unavailable */ }
  if (typeof saved === "string") { try { saved = JSON.parse(saved); } catch (e) { saved = null; } }
  state.scratch = scratch.restore(key, saved);
  if ((raw.checkins || []).some(function (c) { return c.done || c.note; })) {
    state.scratch.complete = true; state.scratch.progress = 1;
  }
}
function scratchPending() { return Boolean(state.draw && state.scratch && !state.scratch.complete); }
function scratchStroke(from, to) {
  if (state.status !== "ready" || state.tab !== "today" || state.anim.kind === "reveal" || !scratchPending()) return false;
  var changed = scratch.add(state.scratch, from, to);
  if (changed) {
    if (state.scratch.complete) saveScratch();
    emit();
  }
  return changed;
}

function loadToday() {
  saveScratch();
  var reqId = ++todayReqId;
  state.status = "loading";
  state.error = "";
  emit();
  return api
    .get("/api/draw/today")
    .then(function (res) {
      if (reqId !== todayReqId) return;
      if (state.date && state.date !== res.date) {
        invalidateStats();
        calendarDirty = true;
        collectionDirty = true;
      }
      state.date = res.date;
      state.draw = layout.normalizeDraw(res.drawn ? res.draw : null);
      prepareScratch(res.drawn ? res.draw : null);
      state.offer = state.draw ? [] : res.offer || [];
      state.canRedraw = Boolean(res.canRedraw);
      state.picked = [];
      state.pickedAt = {};
      stopRing();
      state.ringSpin = 0;
      state.slot = "";
      state.anim = { kind: state.draw ? "" : "pack", at: animation.now(), series: "" };
      state.noteDraft = state.draw ? state.draw.noteDraft : "";
      state.status = "ready";
      emit();
      return loadStats();
    })
    .catch(function (err) {
      if (reqId !== todayReqId) return;
      state.status = "error";
      state.error = msgOf(err);
      emit();
    });
}

function invalidateStats() {
  statsUpdatedAt = null;
  statsRequest = null;
  statsVersion++;
}

/** Share fresh stats and in-flight requests between today and collection. */
function fetchStats() {
  if (statsUpdatedAt !== null) {
    var age = Date.now() - statsUpdatedAt;
    if (age >= 0 && age < STATS_TTL_MS) return Promise.resolve(state.stats);
  }
  if (statsRequest) return statsRequest;
  var version = statsVersion;
  var request = api.get("/api/stats")
    .then(function (s) {
      // A draw/checkin may finish while an older stats request is still pending.
      if (version !== statsVersion) return fetchStats();
      state.stats = s;
      statsUpdatedAt = Date.now();
      return s;
    })
    .then(function (s) {
      if (statsRequest === request) statsRequest = null;
      return s;
    }, function (err) {
      if (statsRequest === request) statsRequest = null;
      throw err;
    });
  statsRequest = request;
  return request;
}

function loadStats() {
  return fetchStats()
    .then(function () {
      emit();
    })
    .catch(function () {
      /* 统计失败不阻塞主流程 */
    });
}

/* ---------------- 开卡包流程 ---------------- */

function findOffer(roleId) {
  for (var i = 0; i < state.offer.length; i++) {
    if (state.offer[i].id === roleId) return state.offer[i];
  }
  return null;
}

/** 选一个系列的卡包，先放大移动，再等待玩家撕开 */
function chooseSeries(seriesId) {
  if (state.anim.kind !== "pack") return;
  var s = pack.seriesOf(seriesId);
  state.anim = { kind: "opening", at: animation.now(), series: s.id };
  emit();
}

/** Move the selected packet into place before accepting tear gestures. */
function enterTear() {
  var a = state.anim;
  if (!a || a.kind !== "opening") return;
  state.anim = {kind:"tear",at:a.at+pack.OPEN_MS,series:a.series,p:0,doneAt:0,recoilAt:0,tilt:0,tiltAt:0,tearDirection:1,flipAt:0,flipFrom:0,flipTo:0};
  emit();
}

/**
 * 划动距离推进封口剥离，起手位置和划动方向都不受撕线限制。
 * dx 是这一小段实际划动距离（设计稿单位），原 TEAR_SWIPE 阈值不变。
 */
function swipeTear(dx,direction) {
  var a = state.anim;
  if (!a || a.kind !== "tear" || a.doneAt || !isFinite(dx)) return;
  if ((a.p || 0) === 0 && (a.flipAt || a.flipTo || a.flipFrom)) { a.flipAt = 0; a.flipFrom = 0; a.flipTo = 0; } // 撕开只撕正面，翻面先回正面
  a.recoilAt = 0; // 手又动了，取消回弹
  a.p = pack.clamp01((a.p || 0) + dx / pack.TEAR_SWIPE);
  // 左划向左倾斜，其余划动保持原来的拉扯倾角，幅度与回正时长不变。
  if (dx > 0) {
    a.tearDirection = direction === -1 ? -1 : 1;
    a.tilt = a.p * 8 * a.tearDirection; a.tiltAt = 0;
  }
  // 像素换算的浮点误差不能挡住刚好划满原距离的手势。
  if (a.p >= 1 - 1e-9) {
    a.p = 1;
    a.doneAt = animation.now(); // 撕通了，那一条开始飘走
    returnTearTilt(a);
    sfx.play("tear");
  }
  emit();
}

/** 整包倾斜独立于撕口进度；手势只改变角度，不改变撕开的距离。 */
function tiltTear(degrees) {
  var a = state.anim;
  if (!a || a.kind !== "tear" || a.doneAt || !isFinite(degrees)) return;
  a.tiltAt = 0;
  a.tilt = Math.max(-8, Math.min(8, degrees));
  emit();
}

function returnTearTilt(a) {
  if (!a.tilt) return;
  a.tiltFrom = a.tilt;
  a.tiltAt = animation.now() || 1;
}

/**
 * 松手：纸弹回去一点，但不会全退 —— 撕到哪儿算哪儿，
 * 玩家不用从头再划一遍。
 */
function releaseTear() {
  var a = state.anim;
  if (!a || a.kind !== "tear" || a.doneAt) return;
  var p = a.p || 0;
  if (p <= 0 && !a.tilt) return;
  if (p > 0) {
    a.recoilFrom = p;
    a.recoilTo = Math.max(0, p - 0.25);
    a.recoilAt = animation.now() || 1;
  }
  returnTearTilt(a);
  emit();
}

/** 回弹缓动，由 app 每帧推一次；真的在动就返回 true（要连续出帧） */
function tickTear(tms) {
  var a = state.anim;
  if (!a || (a.kind !== "tear" && a.kind !== "tearFinish")) return false;
  var moving = false;
  if (a.recoilAt) {
    var t = animation.progress(a.recoilAt, 260, tms);
    a.p = animation.tween(a.recoilFrom, a.recoilTo, a.recoilAt, 260, "outCubic", tms);
    if (t >= 1) a.recoilAt = 0;
    moving = true;
  }
  if (a.tiltAt) {
    a.tilt = animation.tween(a.tiltFrom, 0, a.tiltAt, 260, "outCubic", tms);
    if (animation.progress(a.tiltAt, 260, tms) >= 1) a.tiltAt = 0;
    moving = true;
  }
  return moving;
}

/** 单击卡包：3D 翻面（正面 <-> 背面封条），只在还没开始撕时有效 */
function flipProgress(a, now) {
  if (!a) return 0;
  if (!a.flipAt) return a.flipTo || 0;
  return animation.tween(a.flipFrom || 0, a.flipTo || 0, a.flipAt, pack.PACK_FLIP_MS, "outCubic", now);
}
function flipPack() {
  var a = state.anim;
  if (!a || (a.kind !== "tear" && a.kind !== "pack")) return;
  if (a.kind === "tear" && (a.doneAt || (a.p || 0) > 0)) return;
  var now = animation.now();
  var cur = flipProgress(a, now);
  var to = cur >= 0.5 ? 0 : 1;
  a.flipFrom = cur; a.flipTo = to; a.flipAt = now;
  sfx.play("flip");
  emit();
}

/** 拖着翻面（选包页）：手指划过卡包，翻面跟着手指走；松手过半就翻过去，不到半就弹回来 */
function beginFlipDrag() {
  var a = state.anim;
  if (!a || a.kind !== "pack") return false;
  a.flipDragFrom = flipProgress(a, animation.now()) >= 0.5 ? 1 : 0;
  a.flipP = a.flipDragFrom; a.flipAt = 0;
  return true;
}
function dragFlip(dx, packW) {
  var a = state.anim;
  if (!a || a.kind !== "pack" || a.flipDragFrom == null || !packW) return;
  var t = Math.abs(dx) / packW;
  a.flipP = a.flipDragFrom === 0 ? Math.max(0, Math.min(1, t)) : Math.max(0, Math.min(1, 1 - t));
  emit();
}
function endFlipDrag() {
  var a = state.anim;
  if (!a || a.kind !== "pack" || a.flipP == null || a.flipDragFrom == null) return;
  var from = a.flipDragFrom, p = a.flipP;
  var to = from === 0 ? (p > 0.5 ? 1 : 0) : (p < 0.5 ? 0 : 1);
  a.flipFrom = p; a.flipTo = to; a.flipAt = animation.now();
  a.flipP = null; a.flipDragFrom = null;
  if (to !== from) sfx.play("flip");
  emit();
}
/** 双击卡包：直接拆包（等同于一次划满的撕开），从正面开始撕 */
function openPack() {
  var a = state.anim;
  if (!a || a.kind !== "tear" || a.doneAt) return;
  a.flipAt = 0; a.flipFrom = 0; a.flipTo = 0;
  a.p = 1;
  a.doneAt = animation.now();
  returnTearTilt(a);
  sfx.play("tear");
  emit();
}
/** 撕通后锁定本次渲染器；慢到的 PAG 不能把 Canvas 完成段切走。 */
function enterTearFinish(mode, durationMs) {
  var a = state.anim;
  if (!a || a.kind !== "tear" || !a.doneAt) return;
  var pag = mode === "pag" && typeof durationMs === "number" && isFinite(durationMs) && durationMs > 0;
  state.anim = Object.assign({}, a, {kind:"tearFinish",finishMode:pag ? "pag" : "fallback",
    finishMs:pag ? durationMs : require("./tear-flight.js").DURATION_MS});
  emit();
}
function fallbackTearFinish() {
  var a = state.anim;
  if (!a || a.kind !== "tearFinish" || a.finishMode !== "pag") return;
  a.finishMode = "fallback"; // Keep the same deadline and extraction progress on renderer failure.
  emit();
}

/** 撕开完成段播放结束后进环形；由 app 在统一时钟里推进。 */
function enterRing() {
  if (state.anim.kind !== "tear" && state.anim.kind !== "tearFinish") return;
  if (!state.anim.doneAt) return; // 还没撕通，不许进去
  state.anim = { kind: "ring", at: animation.now(), series: state.anim.series };
  stopRing();
  state.ringSpin = 0;
  emit();
}

// RING_MOTION_BEGIN
var RING_DRAG_K = 0.012;
var RING_V_MAX = 0.012; // rad/ms
var RING_V_STOP = 0.00006;
var RING_SAMPLE_MS = 45;
var RING_FRICTION_MS = 520; // 滑行衰减时间常数，太小甩完就停、没手感

function addRingAngle(delta) {
  var next = (state.ringSpin || 0) + delta;
  // 回到 [-2π, 2π]：等价角度，手感连续
  var TAU = Math.PI * 2;
  if (next > TAU || next < -TAU) next = next % TAU;
  state.ringSpin = next;
}

function stopRing() {
  state.ringMotion = null;
}

/** 按下即接管：停在已显示的位置，不追补未显示的滑行。 */
function beginRing(tms) {
  stopRing();
  if (!state.anim || state.anim.kind !== "ring") return;
  if (tms == null) tms = Date.now();
  state.ringMotion = {
    v: 0,
    sampleAt: tms,
    lastAt: tms,
    dragging: true,
    sliding: false,
  };
}

/** 玩家左右拖动环：位移直接跟手，速度按事件间隔平滑。 */
function rotateRing(dx, tms) {
  if (!state.anim || state.anim.kind !== "ring") return;
  if (!isFinite(dx)) return;
  if (tms == null) tms = Date.now();

  var m = state.ringMotion;
  if (!m || !m.dragging) {
    beginRing(tms);
    m = state.ringMotion;
  }

  var dt = Math.max(0, tms - m.sampleAt);
  var delta = dx * RING_DRAG_K;
  addRingAngle(delta);

  // 极密事件限制分母，避免一个事件产生异常高速。
  var raw = delta / Math.max(4, dt);
  raw = Math.max(-RING_V_MAX, Math.min(RING_V_MAX, raw));
  var mix = 1 - Math.exp(-dt / RING_SAMPLE_MS);
  m.v += (raw - m.v) * mix;
  m.sampleAt = tms;
  m.lastAt = tms;
}

/** 松手前若停顿，削弱陈旧速度；超过 120ms 视为主动停住。 */
function releaseRing(tms, reduced) {
  var m = state.ringMotion;
  if (!state.anim || state.anim.kind !== "ring" ||
      !m || !m.dragging || reduced) {
    stopRing();
    return false;
  }
  if (tms == null) tms = Date.now();

  var age = Math.max(0, tms - m.sampleAt);
  m.v = age >= 120 ? 0 : m.v * Math.exp(-age / 80);
  m.dragging = false;
  m.lastAt = tms;

  if (Math.abs(m.v) <= RING_V_STOP) {
    stopRing();
    return false;
  }

  m.sliding = true;
  return true;
}

/** 指数摩擦的解析积分，帧间隔不影响总滑行距离。 */
function tickRing(tms, reduced) {
  if (!state.anim || state.anim.kind !== "ring") {
    stopRing();
    return false;
  }

  var m = state.ringMotion;
  if (!m || !m.sliding) return false;
  if (reduced) {
    stopRing();
    return false;
  }
  if (tms == null) tms = Date.now();

  var dt = Math.max(0, tms - m.lastAt);
  if (dt === 0) return true;

  var speed = Math.abs(m.v);
  if (speed <= RING_V_STOP) {
    stopRing();
    return false;
  }

  // 最后一帧只积分到停止阈值，避免长帧多滑一截。
  var stopDt = RING_FRICTION_MS * Math.log(speed / RING_V_STOP);
  var usedDt = Math.min(dt, stopDt);
  var decay = Math.exp(-usedDt / RING_FRICTION_MS);
  addRingAngle(m.v * RING_FRICTION_MS * (1 - decay));

  m.v *= decay;
  m.lastAt = tms;

  if (dt >= stopDt) {
    stopRing();
    return false;
  }
  return true;
}
// RING_MOTION_END

/** 环里点一张：翻开的这张就是本次抽取，失败后点它可重试 */
function flipCard(roleId) {
  stopRing(); // 翻牌即停环，残余速度不串到下一阶段
  if (state.anim.kind !== "ring") return;
  if (state.shifting || state.draw) return;
  if (!findOffer(roleId)) return;
  if (state.picked.indexOf(roleId) >= 0) {
    // 已翻开的牌重试：保留翻面时间，不重复播放翻牌音效。
    state.anim = { kind: "top", at: animation.now() + pack.FLIP_MS, series: state.anim.series };
    emit();
    return;
  }
  if (state.picked.length >= 1) return;
  var now = animation.now();
  state.picked.push(roleId);
  state.slot = roleId;
  state.pickedAt[roleId] = now;
  sfx.play("flip");
  state.anim = { kind: "top", at: now + pack.FLIP_MS, series: state.anim.series };
  emit();
}

/** 翻开的这张就是本次抽取，飞起后自动确认，落定后当天不可再改。 */
function confirmPick() {
  if (state.shifting || state.draw) return Promise.resolve();
  if (!state.slot || state.picked.indexOf(state.slot) < 0) {
    return Promise.resolve();
  }
  var target = state.slot;
  var slotIndex = state.picked.indexOf(target);
  var series = state.anim.series;
  state.shifting = true;
  emit();
  return api
    .post("/api/draw", { roleId: target })
    .then(function (d) {
      invalidateStats();
      calendarDirty = true;
      collectionDirty = true;
      state.date = d.date;
      state.draw = layout.normalizeDraw(d);
      prepareScratch(d);
      state.offer = [];
      state.picked = [];
      state.pickedAt = {};
      stopRing();
      state.ringSpin = 0;
      state.slot = "";
      state.anim = { kind: "reveal", at: animation.now(), series: series, slotIndex: slotIndex };
      state.scroll = 0;
      state.noteDraft = state.draw.noteDraft;
      state.shifting = false;
      sfx.play("settle");
      emit();
      return loadStats();
    })
    .catch(function (err) {
      state.shifting = false;
      if (state.anim.kind === "top") {
        state.anim = { kind: "ring", at: animation.now(), series: series };
      }
      emit();
      toast(msgOf(err));
      throw err;
    });
}

/** 保留旧名:老调用点直接拨到「落定」 */
function drawToday() {
  return confirmPick();
}

/**
 * 重新抽卡（测试专用）：作废今天已落定的卡，重新开一包。
 * 服务端只在开发环境放开；这里额外做一层本地自检，省一次无谓的请求。
 */
function redrawToday() {
  if (!state.canRedraw) {
    toast("重新抽卡只在测试环境开放");
    return Promise.resolve(false);
  }
  if (state.shifting) return Promise.resolve(false);
  state.shifting = true;
  emit();
  return api
    .post("/api/draw/redraw", {})
    .then(function () {
      invalidateStats();
      calendarDirty = true;
      collectionDirty = true;
      state.shifting = false;
      // 服务端已经作废今天的卡；回到空态再拉一次，就会重新发一包牌
      state.draw = null;
      state.scratch = null;
      try { env.getWx().removeStorageSync(SCRATCH_KEY); } catch (e) { /* local storage unavailable */ }
      state.offer = [];
      state.picked = [];
      state.pickedAt = {};
      stopRing();
      state.ringSpin = 0;
      state.slot = "";
      state.anim = { kind: "pack", at: animation.now(), series: "" };
      emit();
      return loadToday().then(function () {
        toast("换了一包新的");
        return true;
      });
    })
    .catch(function (err) {
      state.shifting = false;
      emit();
      toast(msgOf(err));
      throw err;
    });
}

/** 揭晓只影响展示，角色在接口成功时已经落定。 */
function finishReveal() {
  if (state.anim.kind !== "reveal") return;
  state.anim = { kind: "", at: 0, series: "" };
  emit();
}

/** 现在流程在哪一步；已落定且揭晓结束则为空 */
function stage() {
  if (state.draw && state.anim.kind === "reveal") return "reveal";
  if (state.draw) return "";
  return state.anim.kind || "pack";
}

function toggleTask(taskId) {
  if (!state.draw) return;
  var t = null;
  for (var i = 0; i < state.draw.tasks.length; i++) {
    if (state.draw.tasks[i].id === taskId) t = state.draw.tasks[i];
  }
  if (!t) return;

  var was = t.done;
  t.done = !was;
  state.draw.doneCount = state.draw.tasks.filter(function (x) {
    return x.done;
  }).length;
  emit();

  api
    .patch("/api/checkin", {
      date: state.draw.date,
      taskId: t.id,
      done: t.done,
      note: t.note || "",
    })
    .then(function () {
      invalidateStats();
      if (t.done && state.draw.doneCount === state.draw.tasks.length) {
        toast("今日任务全部完成");
      }
    })
    .catch(function (err) {
      t.done = was;
      state.draw.doneCount = state.draw.tasks.filter(function (x) {
        return x.done;
      }).length;
      emit();
      toast(msgOf(err));
    });
}

function setNoteDraft(text) {
  state.noteDraft = String(text || "").slice(0, 200);
  emit();
}

function saveNote() {
  if (!state.draw) return Promise.resolve();
  var tasks = state.draw.tasks;
  var target = null;
  for (var i = 0; i < tasks.length; i++) {
    if (tasks[i].done) {
      target = tasks[i];
      break;
    }
  }
  if (!target) target = tasks[0];
  if (!target) return Promise.resolve();

  var text = state.noteDraft.trim();
  return api
    .patch("/api/checkin", {
      date: state.draw.date,
      taskId: target.id,
      done: target.done,
      note: text,
    })
    .then(function () {
      invalidateStats();
      target.note = text;
      state.noteEditing = false;
      emit();
      toast("已保存");
    })
    .catch(function (err) {
      toast(msgOf(err));
    });
}

/* ---------------- 日历 ---------------- */

function loadCalendar(year, month) {
  var reqId = ++calendarReqId;
  var first = new Date(year, month - 1, 1);
  var last = new Date(year, month, 0);
  function d2(n) {
    return n < 10 ? "0" + n : String(n);
  }
  var from = first.getFullYear() + "-" + d2(first.getMonth() + 1) + "-01";
  var to = last.getFullYear() + "-" + d2(last.getMonth() + 1) + "-" + d2(last.getDate());

  state.calendar.year = year;
  state.calendar.month = month;
  state.calendar.loading = true;
  state.calendar.error = "";
  emit();

  return api
    .get("/api/calendar?from=" + from + "&to=" + to)
    .then(function (res) {
      if (reqId !== calendarReqId) return;
      calendarDirty = false;
      state.calendar = {
        year: year,
        month: month,
        cells: buildCells(year, month, res.entries || [], res.today),
        streak: res.streak || 0,
        loading: false,
        error: "",
      };
      emit();
    })
    .catch(function (err) {
      if (reqId !== calendarReqId) return;
      state.calendar.loading = false;
      state.calendar.error = msgOf(err);
      emit();
    });
}

/** 6 行 x 7 列;首格为周一,空白补 null */
function buildCells(year, month, entries, today) {
  var byDate = {};
  entries.forEach(function (e) {
    byDate[e.date] = e;
  });
  var daysInMonth = new Date(year, month, 0).getDate();
  var firstWeekday = new Date(year, month - 1, 1).getDay(); // 0=周日
  var lead = (firstWeekday + 6) % 7; // 周一为一周起点
  var mm = month < 10 ? "0" + month : String(month);

  var cells = [];
  for (var i = 0; i < lead; i++) cells.push({ type: "blank" });
  for (var d = 1; d <= daysInMonth; d++) {
    var dd = d < 10 ? "0" + d : String(d);
    var date = year + "-" + mm + "-" + dd;
    cells.push({
      type: "day",
      day: d,
      date: date,
      entry: byDate[date] || null,
      isToday: date === today,
      future: today ? date > today : false,
    });
  }
  while (cells.length % 7 !== 0) cells.push({ type: "blank" });
  return cells;
}

/* ---------------- 图鉴 ---------------- */

function loadCollection() {
  var reqId = ++collectionReqId;
  state.collection.loading = true;
  state.collection.error = "";
  emit();

  var roles = require("../data/roles.js");
  return fetchStats()
    .then(function (s) {
      if (reqId !== collectionReqId) return;
      collectionDirty = false;
      var map = {};
      (s.collected || []).forEach(function (c) {
        map[c.roleId] = c.times;
      });
      state.collection = {
        loading: false,
        error: "",
        cards: roles.roles.map(function (r) {
          return {
            id: r.id,
            name: r.name,
            emoji: r.emoji,
            tagline: r.tagline,
            intro: r.intro,
            gradient: r.gradient,
            accent: r.accent,
            taskCount: (r.tasks || []).length,
            times: map[r.id] || 0,
            owned: Boolean(map[r.id]),
          };
        }),
      };
      emit();
    })
    .catch(function (err) {
      if (reqId !== collectionReqId) return;
      state.collection.loading = false;
      state.collection.error = msgOf(err);
      emit();
    });
}

/* ---------------- 通用 ---------------- */

function setTab(tab) {
  if (state.tab === tab) return;
  saveScratch();
  state.tab = tab;
  state.selected = null;
  state.scroll = 0;
  emit();
  if (tab === "calendar" && (state.calendar.year === 0 || state.calendar.error || calendarDirty)) {
    var y = state.calendar.year;
    var m = state.calendar.month;
    if (!y || !m) {
      var now = new Date();
      y = now.getFullYear();
      m = now.getMonth() + 1;
    }
    loadCalendar(y, m);
  }
  if (tab === "collection" && (state.collection.cards.length === 0 || state.collection.error || collectionDirty)) {
    loadCollection();
  }
}

function selectCard(card) {
  state.selected = card;
  emit();
}

function closeSelected() {
  state.selected = null;
  emit();
}

module.exports = {
  state: state,
  subscribe: subscribe,
  emit: emit,
  toast: toast,
  resetToast: resetToast,
  loadToday: loadToday,
  scratchPending: scratchPending,
  scratchStroke: scratchStroke,
  saveScratch: saveScratch,
  loadStats: loadStats,
  drawToday: drawToday,
  redrawToday: redrawToday,
  chooseSeries: chooseSeries,
  enterTear: enterTear,
  swipeTear: swipeTear,
  tiltTear: tiltTear,
  releaseTear: releaseTear,
  tickTear: tickTear,
  enterTearFinish: enterTearFinish,
  fallbackTearFinish: fallbackTearFinish,
  enterRing: enterRing,
  rotateRing: rotateRing,
  beginRing: beginRing,
  releaseRing: releaseRing,
  stopRing: stopRing,
  tickRing: tickRing,
  flipCard: flipCard,
  flipPack: flipPack,
  beginFlipDrag: beginFlipDrag,
  dragFlip: dragFlip,
  endFlipDrag: endFlipDrag,
  openPack: openPack,
  flipProgress: flipProgress,
  stage: stage,
  finishReveal: finishReveal,
  confirmPick: confirmPick,
  toggleTask: toggleTask,
  setNoteDraft: setNoteDraft,
  saveNote: saveNote,
  loadCalendar: loadCalendar,
  loadCollection: loadCollection,
  setTab: setTab,
  selectCard: selectCard,
  closeSelected: closeSelected,
  buildCells: buildCells,
};
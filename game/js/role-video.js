/**
 * 角色小传视频播放层。
 * - 小游戏端通过 wx.createVideo 覆盖卡片区域播放
 * - Web 预览端通过 wx-bridge.js 提供的 wx.createVideo（HTML <video>）等价实现
 * - 统一管理播放状态、加载失败自动关闭与提示、轻震动及首次解锁一次性引导
 */

var env = require("./env.js");
var config = require("./config.js");
var draw = require("./draw.js");
var theme = require("./theme.js");
var animation = require("./animation.js");
var effects = require("./effects.js");
var roleLines = require("./role-lines.js");

var LONG_PRESS_MS = 3000;
var LONG_PRESS_MOVE_PX = 10;
var CHARGE_BURST_MS = 280;
var CHARGE_DISSIPATE_MS = 320;
var CHARGE_MIN_DISSIPATE_P = 0.02;
var PRELOAD_DELAY_MS = 300;
var LOAD_TIMEOUT_MS = 20000;
var ERROR_TOAST = "视频没加载出来，等会儿再试试";
var HINT_SEEN_KEY = "role_video_hint_seen";

var active = null;
var charge = null;
var preload = null;
var preloadTimerId = null;

function copyRect(rect) {
  if (!rect || !rect.w || !rect.h) return null;
  return {
    x: rect.x,
    y: rect.y,
    w: rect.w,
    h: rect.h,
    r: rect.r,
  };
}

function resolveChargeRect(entry) {
  if (!entry) return null;
  if (entry.phase !== "dissipating" && typeof entry.getRect === "function") {
    try {
      var fresh = copyRect(entry.getRect());
      if (fresh) entry.rect = fresh;
    } catch (e) {}
  }
  return entry.rect;
}

function beginCharge(target, nowMs) {
  if (!target || !canPlay(target.role)) return false;
  var rect = copyRect(typeof target.getRect === "function" ? target.getRect() : target.rect);
  if (!rect) return false;
  cancelPreload();
  var t = nowMs == null ? animation.now() : nowMs;
  charge = {
    phase: "charging",
    role: target.role,
    roleId: target.role.id,
    source: target.source || "",
    getRect: typeof target.getRect === "function" ? target.getRect : null,
    rect: rect,
    startAt: t,
    burstAt: 0,
    dissipateAt: 0,
    fromP: 0,
  };
  schedulePreload(target.role);
  return true;
}

function burstCharge(target, nowMs) {
  var t = nowMs == null ? animation.now() : nowMs;
  if (!charge) {
    if (!target || !canPlay(target.role)) return false;
    var rect = copyRect(typeof target.getRect === "function" ? target.getRect() : target.rect);
    if (!rect) return false;
    charge = {
      phase: "bursting",
      role: target.role,
      roleId: target.role.id,
      source: target.source || "",
      getRect: typeof target.getRect === "function" ? target.getRect : null,
      rect: rect,
      startAt: t - LONG_PRESS_MS,
      burstAt: t,
      dissipateAt: 0,
      fromP: 1,
    };
    startPreload(target.role, rect);
    return true;
  }
  var resolvedRect = resolveChargeRect(charge);
  charge.phase = "bursting";
  charge.burstAt = t;
  charge.fromP = 1;
  var burstRole = (target && target.role) || charge.role;
  if (burstRole && resolvedRect) startPreload(burstRole, resolvedRect);
  return true;
}

function cancelCharge(dissipate, nowMs) {
  if (!dissipate) {
    cancelPreload();
  }
  if (!charge) return false;
  if (!dissipate) {
    charge = null;
    return true;
  }
  if (charge.phase !== "charging") return false;
  cancelPreload();
  var t = nowMs == null ? animation.now() : nowMs;
  var p = animation.progress(charge.startAt, LONG_PRESS_MS, t);
  if (p < CHARGE_MIN_DISSIPATE_P) {
    charge = null;
    return false;
  }
  resolveChargeRect(charge);
  charge.phase = "dissipating";
  charge.dissipateAt = t;
  charge.fromP = p;
  return true;
}

function finishBurst() {
  if (charge && charge.phase === "bursting") {
    charge = null;
    return true;
  }
  return false;
}

function chargeSnapshot(nowMs) {
  var t = nowMs == null ? animation.now() : nowMs;
  if (!charge) {
    return { phase: "idle", progress: 0, fromP: 0, roleId: "", source: "", busy: false };
  }
  if (charge.phase === "charging") {
    var cp = animation.progress(charge.startAt, LONG_PRESS_MS, t);
    return {
      phase: "charging",
      progress: cp,
      fromP: cp,
      roleId: charge.roleId,
      source: charge.source,
      busy: true,
    };
  }
  if (charge.phase === "bursting") {
    var bp = animation.progress(charge.burstAt, CHARGE_BURST_MS, t);
    return {
      phase: "bursting",
      progress: bp,
      fromP: 1,
      roleId: charge.roleId,
      source: charge.source,
      busy: bp < 1,
    };
  }
  if (charge.phase === "dissipating") {
    var dp = animation.progress(charge.dissipateAt, CHARGE_DISSIPATE_MS, t);
    if (dp >= 1) {
      charge = null;
      return { phase: "idle", progress: 0, fromP: 0, roleId: "", source: "", busy: false };
    }
    return {
      phase: "dissipating",
      progress: dp,
      fromP: charge.fromP,
      roleId: charge.roleId,
      source: charge.source,
      busy: true,
    };
  }
  charge = null;
  return { phase: "idle", progress: 0, fromP: 0, roleId: "", source: "", busy: false };
}

function chargeBusy(nowMs) {
  return chargeSnapshot(nowMs).busy;
}

function paintCharge(vp, reduced) {
  if (active || !charge) return false;
  var rect = resolveChargeRect(charge);
  if (!rect) return false;
  var t = animation.now();
  var opts = { reduced: Boolean(reduced) };
  if (charge.phase === "charging") {
    var cp = animation.progress(charge.startAt, LONG_PRESS_MS, t);
    if (typeof effects.rainbowCharge === "function") {
      effects.rainbowCharge(rect, cp, opts);
    }
    return true;
  }
  if (charge.phase === "bursting") {
    var bp = animation.progress(charge.burstAt, CHARGE_BURST_MS, t);
    if (bp > 0 && bp < 1 && typeof effects.rainbowBurst === "function") {
      effects.rainbowBurst(rect, bp, opts);
      return true;
    }
    if (bp === 0 && typeof effects.rainbowCharge === "function") {
      effects.rainbowCharge(rect, 1, opts);
      return true;
    }
    return false;
  }
  if (charge.phase === "dissipating") {
    var dp = animation.progress(charge.dissipateAt, CHARGE_DISSIPATE_MS, t);
    if (dp >= 1) {
      charge = null;
      return false;
    }
    if (dp > 0 && typeof effects.rainbowDissipate === "function") {
      effects.rainbowDissipate(rect, charge.fromP, dp, opts);
      return true;
    }
    if (dp === 0 && typeof effects.rainbowCharge === "function") {
      effects.rainbowCharge(rect, charge.fromP, opts);
      return true;
    }
    return false;
  }
  return false;
}

function canPlay(role) {
  return Boolean(role && role.id && role.owned !== false && roleLines.hasVideo(role));
}

function isActive() {
  return Boolean(active);
}

function snapshot() {
  if (!active) {
    return { active: false, roleId: "", source: "", ready: false, rect: null, src: "" };
  }
  return {
    active: true,
    roleId: active.roleId,
    source: active.source,
    ready: active.ready,
    rect: active.rect ? Object.assign({}, active.rect) : null,
    src: active.src,
  };
}

function preloadSnapshot() {
  if (!preload || preload.state !== "preloading") {
    return { active: false, roleId: "", ready: false, src: "" };
  }
  return {
    active: true,
    roleId: preload.roleId,
    ready: preload.ready,
    src: preload.src,
  };
}

function toPixelRect(rect) {
  var k = env.scale();
  var radius = rect.r != null ? rect.r : Math.round(18 * rect.w / 280);
  return {
    x: Math.round(rect.x * k),
    y: Math.round(rect.y * k),
    width: Math.round(rect.w * k),
    height: Math.round(rect.h * k),
    radius: Math.max(0, Math.round(radius * k)),
  };
}

function setVideoRect(video, px) {
  if (!video || !px) return false;
  try {
    if (typeof video.setRect === "function") {
      video.setRect(px);
    } else {
      video.x = px.x;
      video.y = px.y;
      video.width = px.width;
      video.height = px.height;
    }
    return true;
  } catch (e) {
    return false;
  }
}

function destroyVideo(video) {
  if (!video) return;
  try {
    if (typeof video.pause === "function") video.pause();
  } catch (e) {}
  try {
    if (typeof video.stop === "function") video.stop();
  } catch (e) {}
  try {
    if (typeof video.destroy === "function") video.destroy();
  } catch (e) {}
}

function clearPreloadTimer() {
  if (preloadTimerId != null) {
    clearTimeout(preloadTimerId);
    preloadTimerId = null;
  }
}

function discardPreload(entry) {
  if (!entry) return;
  if (preload === entry) preload = null;
  if (entry.state === "destroyed") return;
  entry.state = "destroyed";
  var v = entry.video;
  entry.video = null;
  destroyVideo(v);
}

function cancelPreload() {
  clearPreloadTimer();
  if (preload) {
    discardPreload(preload);
    return true;
  }
  return false;
}

function clearTimer(session) {
  if (session && session.timerId != null) {
    clearTimeout(session.timerId);
    session.timerId = null;
  }
}

function close() {
  if (!active) return false;
  var session = active;
  active = null;
  if (session.entry) session.entry.state = "destroyed";
  clearTimer(session);
  destroyVideo(session.video);
  if (typeof session.onStateChange === "function") {
    try { session.onStateChange(); } catch (e) {}
  }
  return true;
}

function isIgnorableError(err, session) {
  if (session && session.video && "src" in session.video && !session.video.src) return true;
  if (!err) return false;
  if (err.name === "AbortError" || err.code === 1) return true;
  var msg = String(err.errMsg || err.message || "");
  if (/AbortError|MEDIA_ERR_ABORTED/i.test(msg)) return true;
  return false;
}

function scheduleTimer(session, delayMs, fn) {
  clearTimer(session);
  var ms = Math.max(1, Math.round(delayMs));
  session.timerId = setTimeout(function () {
    session.timerId = null;
    if (active === session && !session.ready) fn();
  }, ms);
  if (session.timerId && typeof session.timerId.unref === "function") {
    session.timerId.unref();
  }
}

function failSession(session) {
  if (active !== session) return;
  var onErrorToast = session.onErrorToast;
  close();
  if (typeof onErrorToast === "function") {
    try { onErrorToast(ERROR_TOAST); } catch (e) {}
  }
}

function tryPlay(session, mutedRetry) {
  if (active !== session || !session.video || typeof session.video.play !== "function") return;
  var video = session.video;
  var res;
  try {
    res = video.play();
  } catch (err) {
    if (active !== session) return;
    if (isIgnorableError(err, session)) return;
    if (!mutedRetry) {
      try { video.muted = true; } catch (e) {}
      tryPlay(session, true);
      return;
    }
    if (err && err.name === "NotAllowedError") return;
    handleVideoError(session, err);
    return;
  }
  if (res && typeof res.catch === "function") {
    res.catch(function (err) {
      if (active !== session) return;
      if (isIgnorableError(err, session)) return;
      if (!mutedRetry) {
        try { video.muted = true; } catch (e) {}
        tryPlay(session, true);
        return;
      }
      if (err && err.name === "NotAllowedError") return;
      handleVideoError(session, err);
    });
  }
}

function retrySession(session) {
  if (active !== session || session.retried) return false;
  session.retried = true;
  var video = session.video;
  if (!video) return false;
  try { video.muted = true; } catch (e) {}
  try {
    if (typeof video.load === "function") {
      video.load();
    } else if ("src" in video && session.src) {
      video.src = session.src;
    }
  } catch (e) {}
  tryPlay(session, true);
  return active === session;
}

function handleVideoError(session, err) {
  if (active !== session) return;
  if (isIgnorableError(err, session)) return;
  if (!session.retried) {
    session.ready = false;
    scheduleTimer(session, session.retryWaitMs, function () {
      failSession(session);
    });
    if (retrySession(session)) return;
  }
  failSession(session);
}

function createVideoPlayer(src, px, opts) {
  var w = null;
  try { w = env.getWx(); } catch (e) { w = null; }
  if (!w || typeof w.createVideo !== "function") return null;
  var isPreload = Boolean(opts && opts.preload);
  var createOpts = {
    x: isPreload ? -Math.max(4000, px.width * 2) : px.x,
    y: isPreload ? -Math.max(4000, px.height * 2) : px.y,
    width: px.width,
    height: px.height,
    src: src,
    controls: false,
    showCenterPlayBtn: false,
    showProgress: false,
    showProgressInControlMode: false,
    enableProgressGesture: false,
    enablePlayGesture: false,
    autoplay: !isPreload,
    loop: false,
    objectFit: "cover",
    muted: true,
    obeyMuteSwitch: false,
    backgroundColor: "#0c1119",
    borderRadius: px.radius,
  };
  if (isPreload) createOpts.hidden = true;
  try {
    return w.createVideo(createOpts);
  } catch (e) {
    return null;
  }
}

function markSessionReady(session) {
  if (!session || active !== session || session.ready) return;
  session.ready = true;
  clearTimer(session);
  if (typeof session.onStateChange === "function") {
    try { session.onStateChange(); } catch (e) {}
  }
}

function bindVideoEntry(entry) {
  var video = entry.video;
  function onMediaReady() {
    if (entry.state === "destroyed") return;
    entry.ready = true;
    if (entry.state === "active") markSessionReady(entry.session);
  }
  function onPlaybackActive() {
    if (entry.state === "active") {
      entry.ready = true;
      markSessionReady(entry.session);
    }
  }
  if (typeof video.onPlay === "function") video.onPlay(onPlaybackActive);
  if (typeof video.onTimeUpdate === "function") video.onTimeUpdate(onPlaybackActive);
  if (typeof video.onLoadedData === "function") video.onLoadedData(onMediaReady);
  if (typeof video.onCanplay === "function") video.onCanplay(onMediaReady);
  if (typeof video.onCanPlay === "function") video.onCanPlay(onMediaReady);
  if (typeof video.onEnded === "function") {
    video.onEnded(function () {
      if (entry.state === "active" && active === entry.session) close();
    });
  }
  if (typeof video.onError === "function") {
    video.onError(function (err) {
      if (entry.state === "destroyed") return;
      if (entry.state === "preloading") {
        if (!isIgnorableError(err, entry)) discardPreload(entry);
        return;
      }
      if (entry.state === "active") handleVideoError(entry.session, err);
    });
  }
  if (typeof video.onTap === "function") {
    video.onTap(function () {
      if (entry.state === "active" && active === entry.session) close();
    });
  }
}

function startPreload(role, rect) {
  clearPreloadTimer();
  if (active || !canPlay(role) || !rect || !rect.w || !rect.h) return false;
  var src = config.videoUrl(role.id);
  if (!src) return false;
  if (preload && preload.state === "preloading" && preload.roleId === role.id && preload.src === src && preload.video) {
    return true;
  }
  cancelPreload();
  var px = toPixelRect(rect);
  var video = createVideoPlayer(src, px, { preload: true });
  if (!video) return false;
  var entry = {
    state: "preloading",
    roleId: role.id,
    src: src,
    video: video,
    ready: false,
    session: null,
  };
  preload = entry;
  try {
    bindVideoEntry(entry);
  } catch (e) {
    discardPreload(entry);
    return false;
  }
  return preload === entry;
}

function schedulePreload(role) {
  clearPreloadTimer();
  if (!role || !role.id) return;
  var roleId = role.id;
  preloadTimerId = setTimeout(function () {
    preloadTimerId = null;
    if (!charge || charge.phase !== "charging" || charge.roleId !== roleId || active) return;
    var rect = resolveChargeRect(charge);
    if (!rect) return;
    startPreload(charge.role || role, rect);
  }, PRELOAD_DELAY_MS);
  if (preloadTimerId && typeof preloadTimerId.unref === "function") {
    preloadTimerId.unref();
  }
}

function open(opts) {
  var options = opts || {};
  var role = options.role;
  var rect = options.rect;
  if (!canPlay(role) || !rect || !rect.w || !rect.h) return false;

  var src = config.videoUrl(role.id);
  if (!src) {
    charge = null;
    cancelPreload();
    close();
    if (typeof options.onErrorToast === "function") options.onErrorToast(ERROR_TOAST);
    return false;
  }

  clearPreloadTimer();
  var reusedEntry = null;
  if (preload && preload.state === "preloading" && preload.roleId === role.id && preload.src === src && preload.video) {
    reusedEntry = preload;
    preload = null;
  } else {
    cancelPreload();
  }

  charge = null;
  close();

  var px = toPixelRect(rect);
  var entry = reusedEntry;
  var video = entry ? entry.video : null;

  if (entry && video) {
    setVideoRect(video, px);
    if (typeof video.setVisible === "function") {
      try { video.setVisible(true); } catch (e) {}
    }
  } else {
    video = createVideoPlayer(src, px, { preload: false });
    if (!video) {
      if (typeof options.onErrorToast === "function") options.onErrorToast(ERROR_TOAST);
      return false;
    }
    entry = {
      state: "active",
      roleId: role.id,
      src: src,
      video: video,
      ready: false,
      session: null,
    };
  }

  var timeoutMs = typeof options.timeoutMs === "number" && options.timeoutMs > 0
    ? options.timeoutMs : LOAD_TIMEOUT_MS;
  var firstWaitMs = Math.max(1, Math.floor(timeoutMs / 2));
  var retryWaitMs = Math.max(1, timeoutMs - firstWaitMs);

  var session = {
    roleId: role.id,
    role: role,
    source: options.source || "",
    rect: Object.assign({}, rect),
    src: src,
    video: video,
    entry: entry,
    ready: Boolean(reusedEntry && reusedEntry.ready),
    retried: false,
    timeoutMs: timeoutMs,
    retryWaitMs: retryWaitMs,
    timerId: null,
    onStateChange: options.onStateChange || null,
    onErrorToast: options.onErrorToast || null,
  };
  entry.session = session;
  entry.state = "active";
  active = session;

  if (!reusedEntry) {
    try {
      bindVideoEntry(entry);
    } catch (e) {
      failSession(session);
      return false;
    }
  }

  if (!session.ready) {
    scheduleTimer(session, firstWaitMs, function () {
      if (!session.retried) {
        retrySession(session);
        if (active === session && !session.ready) {
          scheduleTimer(session, retryWaitMs, function () {
            failSession(session);
          });
        }
      } else {
        failSession(session);
      }
    });
  }

  tryPlay(session, false);

  if (typeof session.onStateChange === "function") {
    try { session.onStateChange(); } catch (e) {}
  }
  return active === session;
}

function updateRect(rect) {
  if (!active || !rect || !rect.w || !rect.h) return false;
  active.rect = Object.assign({}, rect);
  return setVideoRect(active.video, toPixelRect(rect));
}

function paintOverlay(vp) {
  if (!active || !active.rect) return;
  var c = draw.getCtx();
  if (!c) return;
  var r = active.rect;
  var radius = r.r != null ? r.r : Math.round(18 * r.w / 280);

  c.save();
  c.fillStyle = "rgba(7,17,25,0.52)";
  c.fillRect(0, 0, vp.width, vp.height);
  c.restore();

  draw.strokeRoundRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2, radius + 1, "rgba(237,220,171,0.55)", 1.2);

  var tip = active.ready ? "轻点任意处关闭" : "正在加载小传视频…";
  var tipY = Math.min(vp.height - (vp.safeBottom || 0) - 24, r.y + r.h + 30);
  draw.text(tip, vp.width / 2, tipY, {
    size: 12,
    color: theme.toastText || "#f5ecd7",
    align: "center",
  });
}

function vibrateLight() {
  var w = null;
  try { w = env.getWx(); } catch (e) { return false; }
  if (!w || typeof w.vibrateShort !== "function") return false;
  try {
    w.vibrateShort({ type: "light" });
    return true;
  } catch (e) {
    try {
      w.vibrateShort();
      return true;
    } catch (e2) {
      return false;
    }
  }
}

function hasSeenHint() {
  try {
    var w = env.getWx();
    if (w && typeof w.getStorageSync === "function") {
      return Boolean(w.getStorageSync(HINT_SEEN_KEY));
    }
  } catch (e) {}
  return false;
}

function markHintSeen() {
  try {
    var w = env.getWx();
    if (w && typeof w.setStorageSync === "function") {
      w.setStorageSync(HINT_SEEN_KEY, "1");
    }
  } catch (e) {}
}

function consumeFirstUnlockHint(role) {
  if (!canPlay(role) || hasSeenHint()) return "";
  markHintSeen();
  return "试试长按3秒，看看" + roleLines.pronounOf(role) + "动起来";
}

module.exports = {
  LONG_PRESS_MS: LONG_PRESS_MS,
  LONG_PRESS_MOVE_PX: LONG_PRESS_MOVE_PX,
  CHARGE_BURST_MS: CHARGE_BURST_MS,
  CHARGE_DISSIPATE_MS: CHARGE_DISSIPATE_MS,
  PRELOAD_DELAY_MS: PRELOAD_DELAY_MS,
  LOAD_TIMEOUT_MS: LOAD_TIMEOUT_MS,
  ERROR_TOAST: ERROR_TOAST,
  HINT_SEEN_KEY: HINT_SEEN_KEY,
  canPlay: canPlay,
  isActive: isActive,
  snapshot: snapshot,
  preloadSnapshot: preloadSnapshot,
  toPixelRect: toPixelRect,
  open: open,
  close: close,
  updateRect: updateRect,
  paintOverlay: paintOverlay,
  beginCharge: beginCharge,
  burstCharge: burstCharge,
  cancelCharge: cancelCharge,
  finishBurst: finishBurst,
  chargeSnapshot: chargeSnapshot,
  chargeBusy: chargeBusy,
  paintCharge: paintCharge,
  vibrateLight: vibrateLight,
  hasSeenHint: hasSeenHint,
  markHintSeen: markHintSeen,
  consumeFirstUnlockHint: consumeFirstUnlockHint,
};

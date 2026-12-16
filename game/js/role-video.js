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
var roleLines = require("./role-lines.js");

var LONG_PRESS_MS = 500;
var LONG_PRESS_MOVE_PX = 10;
var LOAD_TIMEOUT_MS = 10000;
var ERROR_TOAST = "视频没加载出来，等会儿再试试";
var HINT_SEEN_KEY = "role_video_hint_seen";

var active = null;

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
  clearTimer(session);
  destroyVideo(session.video);
  if (typeof session.onStateChange === "function") {
    try { session.onStateChange(); } catch (e) {}
  }
  return true;
}

function failSession(session) {
  if (active !== session) return;
  var onErrorToast = session.onErrorToast;
  close();
  if (typeof onErrorToast === "function") {
    try { onErrorToast(ERROR_TOAST); } catch (e) {}
  }
}

function open(opts) {
  var options = opts || {};
  var role = options.role;
  var rect = options.rect;
  if (!canPlay(role) || !rect || !rect.w || !rect.h) return false;

  close();

  var src = config.videoUrl(role.id);
  if (!src) {
    if (typeof options.onErrorToast === "function") options.onErrorToast(ERROR_TOAST);
    return false;
  }

  var w = null;
  try { w = env.getWx(); } catch (e) { w = null; }
  if (!w || typeof w.createVideo !== "function") {
    if (typeof options.onErrorToast === "function") options.onErrorToast(ERROR_TOAST);
    return false;
  }

  var px = toPixelRect(rect);
  var video = null;
  try {
    video = w.createVideo({
      x: px.x,
      y: px.y,
      width: px.width,
      height: px.height,
      src: src,
      controls: false,
      showCenterPlayBtn: false,
      showProgress: false,
      showProgressInControlMode: false,
      enableProgressGesture: false,
      enablePlayGesture: false,
      autoplay: true,
      loop: true,
      objectFit: "cover",
      muted: false,
      obeyMuteSwitch: false,
      backgroundColor: "#0c1119",
      borderRadius: px.radius,
    });
  } catch (e) {
    video = null;
  }

  if (!video) {
    if (typeof options.onErrorToast === "function") options.onErrorToast(ERROR_TOAST);
    return false;
  }

  var session = {
    roleId: role.id,
    role: role,
    source: options.source || "",
    rect: Object.assign({}, rect),
    src: src,
    video: video,
    ready: false,
    timerId: null,
    onStateChange: options.onStateChange || null,
    onErrorToast: options.onErrorToast || null,
  };
  active = session;

  function markReady() {
    if (active !== session || session.ready) return;
    session.ready = true;
    clearTimer(session);
    if (typeof session.onStateChange === "function") {
      try { session.onStateChange(); } catch (e) {}
    }
  }

  try {
    if (typeof video.onPlay === "function") video.onPlay(markReady);
    if (typeof video.onTimeUpdate === "function") video.onTimeUpdate(markReady);
    if (typeof video.onError === "function") {
      video.onError(function () { failSession(session); });
    }
    if (typeof video.onTap === "function") {
      video.onTap(function () {
        if (active === session) close();
      });
    }
  } catch (e) {
    failSession(session);
    return false;
  }

  var timeoutMs = typeof options.timeoutMs === "number" && options.timeoutMs > 0
    ? options.timeoutMs : LOAD_TIMEOUT_MS;
  session.timerId = setTimeout(function () {
    if (active === session && !session.ready) {
      failSession(session);
    }
  }, timeoutMs);
  if (session.timerId && typeof session.timerId.unref === "function") {
    session.timerId.unref();
  }

  try {
    if (typeof video.play === "function") {
      var res = video.play();
      if (res && typeof res.catch === "function") {
        res.catch(function (err) {
          if (active !== session) return;
          if (err && (err.name === "AbortError" || err.name === "NotAllowedError")) return;
          failSession(session);
        });
      }
    }
  } catch (e) {
    failSession(session);
    return false;
  }

  if (typeof session.onStateChange === "function") {
    try { session.onStateChange(); } catch (e) {}
  }
  return active === session;
}

function updateRect(rect) {
  if (!active || !rect || !rect.w || !rect.h) return false;
  active.rect = Object.assign({}, rect);
  var px = toPixelRect(rect);
  var v = active.video;
  try {
    if (typeof v.setRect === "function") {
      v.setRect(px);
    } else {
      v.x = px.x;
      v.y = px.y;
      v.width = px.width;
      v.height = px.height;
    }
    return true;
  } catch (e) {
    return false;
  }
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
  return "试试长按卡片，看看" + roleLines.pronounOf(role) + "动起来";
}

module.exports = {
  LONG_PRESS_MS: LONG_PRESS_MS,
  LONG_PRESS_MOVE_PX: LONG_PRESS_MOVE_PX,
  LOAD_TIMEOUT_MS: LOAD_TIMEOUT_MS,
  ERROR_TOAST: ERROR_TOAST,
  HINT_SEEN_KEY: HINT_SEEN_KEY,
  canPlay: canPlay,
  isActive: isActive,
  snapshot: snapshot,
  toPixelRect: toPixelRect,
  open: open,
  close: close,
  updateRect: updateRect,
  paintOverlay: paintOverlay,
  vibrateLight: vibrateLight,
  hasSeenHint: hasSeenHint,
  markHintSeen: markHintSeen,
  consumeFirstUnlockHint: consumeFirstUnlockHint,
};

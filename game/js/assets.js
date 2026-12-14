/**
 * 图片资源：卡包外表、场景背景和已完成的角色肖像。
 *
 * 启动预加载卡包和当前时段背景，其余按需加载；没加载好时返回 null，
 * 调用方自己退回纯渐变的画法，
 * 所以启动第一帧永远是完整的，图片到了下一帧自然顶上去。
 *
 * 只在有 wx.createImage 的环境里真的去加载（小游戏 / 模拟器）；
 * Node 里跑测试时没有，就一直是 null，走的还是渐变那条路。
 */

var env = require("./env.js");

var BASE = "assets/";

/** id -> { img, state }  state: "idle" | "loading" | "ok" | "fail" */
var table = {};
var pendingCount = 0;
var listeners = [];
var waiters = {};
var kicked = false;

var PACK_IDS = ["joy"];
var SOUND_FILES = {tear:"sfx/tear.wav",flip:"sfx/flip.wav",settle:"sfx/settle.wav"};
var sounds = {};

/** 要加载的全部文件：键名 -> 文件名 */
var FILES = {};
PACK_IDS.forEach(function (id) {
  FILES["pack:" + id] = "pack-" + id + ".jpg";
  FILES["bg:" + id] = "bg-" + id + ".jpg";
});
FILES["bg:light"] = "bg-light.jpg";

FILES["foil:shared"] = "packet-foil-deep.png";
FILES["cardback:shared"] = "card-back.jpg";

// Only register artwork that actually ships; missing portraits must not issue 404s.
FILES["role:shenhuo"] = "role-shenhuo.jpg";
FILES["role:bailu"] = "role-bailu.jpg";
FILES["role:guyishun"] = "role-guyishun.jpg";
FILES["role:shenmo"] = "role-shenmo.jpg";
FILES["role:zhongjiu"] = "role-zhongjiu.jpg";
FILES["role:gubei"] = "role-gubei.jpg";
FILES["role:mowen"] = "role-mowen.jpg";
FILES["role:tieniu"] = "role-tieniu.jpg";
FILES["role:bairi"] = "role-bairi.jpg";

// Single pool: all 9 characters fall back to the joy backdrop, regardless of pack.
var ROLE_SCENES = {};
var SCENE_ROLES = {
  joy: ["shenhuo", "bailu", "guyishun", "shenmo", "zhongjiu", "gubei", "mowen", "tieniu", "bairi"]
};
Object.keys(SCENE_ROLES).forEach(function (scene) {
  SCENE_ROLES[scene].forEach(function (id) { ROLE_SCENES[id] = scene; });
});

function notify() {
  for (var i = 0; i < listeners.length; i++) {
    try {
      listeners[i]();
    } catch (e) {
      /* 监听方自己崩了不该拖垮别的 */
    }
  }
}

function settle(key) {
  var list = waiters[key];
  if (!list) return;
  delete waiters[key];
  for (var i = 0; i < list.length; i++) {
    try {
      list[i]();
    } catch (e) {
      /* 单个等待方异常不阻塞其他回调 */
    }
  }
}

function load(key, file) {
  if (table[key]) return;
  var w = env.getWx();
  if (!w || typeof w.createImage !== "function") return;

  var entry = { img: null, state: "loading" };
  table[key] = entry;
  pendingCount++;

  var img;
  try {
    img = w.createImage();
  } catch (e) {
    entry.state = "fail";
    pendingCount--;
    return;
  }

  img.onload = function () {
    if (entry.state !== "loading") return;
    pendingCount--;
    entry.img = img;
    entry.state = "ok";
    settle(key);
    notify();
  };
  img.onerror = function () {
    if (entry.state !== "loading") return;
    pendingCount--;
    entry.state = "fail";
    settle(key);
  };
  img.src = BASE + file;
}

/** 启动时调一次就够了，重复调不会重复加载 */
function preload() {
  if (kicked) return;
  kicked = true;
  // Match backdrop's phase mapping, including the active light theme.
  var phase = require("./theme.js").phase;
  var currentBg = { light: "light", morning: "joy", midday: "joy" }[phase] || "light";
  Object.keys(FILES).forEach(function (k) {
    if (k.indexOf("pack:") === 0 || k === "bg:" + currentBg) load(k, FILES[k]);
  });
}

function get(key) {
  var e = table[key];
  return e && e.state === "ok" ? e.img : null;
}

/** 卡包外表（2:3 竖图） */
function pack(seriesId) {
  return get("pack:" + seriesId);
}

/** Tarot card back: one shared black-gold celestial design for both pools. */
function cardBack() {
  var key = "cardback:shared";
  load(key, FILES[key]);
  return get(key);
}

/** Transparent satin highlights for seals and folds; the original art stays separate. */
function foil(seriesId) {
  if (PACK_IDS.indexOf(seriesId) < 0) return null;
  var key = "foil:shared";
  load(key, FILES[key]);
  return get(key);
}

/** 卡包背景（正方形） */
function bg(seriesId) {
  var key = "bg:" + seriesId;
  if (FILES[key]) load(key, FILES[key]);
  return get(key);
}

/** Role portraits load only when a visible, unlocked card requests one. */
function role(roleId) {
  var key = "role:" + roleId;
  if (FILES[key]) load(key, FILES[key]);
  var scene = Object.prototype.hasOwnProperty.call(ROLE_SCENES, roleId) ? ROLE_SCENES[roleId] : null;
  return get(key) || (scene ? bg(scene) : null);
}

/** Return the loaded role portrait only (no scenery fallback, no side effects). */
function peekRole(roleId) {
  if (!roleId) return null;
  return get("role:" + roleId);
}

/** Start loading a target role portrait without triggering the scenery fallback image. */
function preloadRole(roleId) {
  if (!roleId) return null;
  var key = "role:" + roleId;
  if (FILES[key]) load(key, FILES[key]);
  return get(key);
}

/** Wait for a target role portrait to finish loading (or fail/timeout) before baking bitmaps. */
function waitRole(roleId, timeoutMs) {
  if (!roleId) return Promise.resolve(null);
  var key = "role:" + roleId;
  if (!FILES[key]) return Promise.resolve(null);
  load(key, FILES[key]);
  var entry = table[key];
  if (!entry || entry.state !== "loading") return Promise.resolve(get(key));
  return new Promise(function (resolve) {
    var done = false;
    var timer = null;
    function finish() {
      if (done) return;
      done = true;
      if (timer != null) {
        clearTimeout(timer);
        timer = null;
      }
      var list = waiters[key];
      if (list) {
        var idx = list.indexOf(finish);
        if (idx >= 0) list.splice(idx, 1);
        if (!list.length) delete waiters[key];
      }
      resolve(get(key));
    }
    if (!waiters[key]) waiters[key] = [];
    waiters[key].push(finish);
    if (timeoutMs > 0) {
      timer = setTimeout(finish, timeoutMs);
      if (timer && typeof timer.unref === "function") timer.unref();
    }
  });
}

/** 图片到齐 / 有新的到了就回调一次，用来触发重绘 */
function onLoad(cb) {
  if (typeof cb === "function" && listeners.indexOf(cb) < 0) listeners.push(cb);
}

/** 还有没有在路上的（调试 / 测试用） */
function pending() {
  return pendingCount;
}

/** Three cached short sounds; loading does not start playback. */
function sound(name) {
  if (!Object.prototype.hasOwnProperty.call(SOUND_FILES, name)) return null;
  if (sounds[name]) return sounds[name].state === "fail" ? null : sounds[name].audio;
  var w;
  try { w = env.getWx(); } catch (e) { return null; }
  if (!w || typeof w.createInnerAudioContext !== "function") return null;
  var entry = {audio:null,state:"loading"};
  sounds[name] = entry;
  try {
    var audio = w.createInnerAudioContext();
    entry.audio = audio;
    audio.autoplay = false;
    audio.loop = false;
    audio.volume = 0.18;
    audio.obeyMuteSwitch = true;
    if (typeof audio.onCanplay === "function") audio.onCanplay(function () { if (entry.state === "loading") entry.state = "ok"; });
    if (typeof audio.onError === "function") audio.onError(function () {
      if (entry.state === "fail") return;
      entry.state = "fail";
      entry.audio = null;
      try { audio.destroy(); } catch (e) { /* Already unavailable. */ }
    });
    audio.src = BASE + SOUND_FILES[name];
    return entry.audio;
  } catch (e) {
    entry.state = "fail";
    if (entry.audio) { try { entry.audio.destroy(); } catch (ignored) {} }
    entry.audio = null;
    return null;
  }
}
function preloadSounds() { Object.keys(SOUND_FILES).forEach(sound); }
function stopSounds() {
  Object.keys(sounds).forEach(function (name) {
    var audio = sounds[name].audio;
    if (audio) { try { audio.stop(); } catch (e) { /* Optional sound. */ } }
  });
}
function releaseSounds() {
  Object.keys(sounds).forEach(function (name) {
    var entry = sounds[name];
    var audio = entry.audio;
    entry.state = "fail";
    entry.audio = null;
    if (audio) { try { audio.destroy(); } catch (e) { /* Optional sound. */ } }
  });
  sounds = {};
}

module.exports = {
  preload: preload,
  preloadSounds: preloadSounds,
  sound: sound,
  stopSounds: stopSounds,
  releaseSounds: releaseSounds,
  SOUND_FILES: SOUND_FILES,
  pack: pack,
  cardBack: cardBack,
  foil: foil,
  bg: bg,
  role: role,
  peekRole: peekRole,
  preloadRole: preloadRole,
  waitRole: waitRole,
  onLoad: onLoad,
  pending: pending,
  FILES: FILES
};

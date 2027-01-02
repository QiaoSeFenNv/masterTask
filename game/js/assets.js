/**
 * 图片资源：卡包封面与角色卡图走远端托管（CARD_BASE_URL），
 * 场景背景、铝箔高光和音效保持本地 assets/。
 *
 * 启动预加载封面优先 + 当前时段背景，角色卡图按需加载，图鉴页按并发上限渐进预加载；
 * 没加载好或加载失败时返回 null，调用方退回渐变占位，
 * 所以启动第一帧永远是完整的，图片到了下一帧自然顶上去。
 *
 * 只在有 wx.createImage 的环境里真的去加载（小游戏 / 模拟器 / 浏览器桥接）；
 * Node 里跑测试时没有，就一直是 null，走的还是渐变那条路。
 */

var env = require("./env.js");
var config = require("./config.js");

var BASE = "assets/";
var PRELOAD_CONCURRENCY = 3;
var IMAGE_LOAD_TIMEOUT_MS = 12000;

/** id -> { img, state }  state: "idle" | "loading" | "ok" | "fail" */
var table = {};
var pendingCount = 0;
var listeners = [];
var waiters = {};
var kicked = false;
var rolePreloadQueue = [];
var rolePreloadInFlight = 0;
var pumpingPreload = false;

var PACK_IDS = ["joy"];
var packSurfaces = {};
var selectedPackSurfaces = {};
var SOUND_FILES = {tear:"sfx/tear.wav",flip:"sfx/flip.wav",settle:"sfx/settle.wav"};
var sounds = {};

/** 本地随包资源（背景与铝箔高光）：键名 -> 相对 assets/ 的路径 */
var FILES = {};
PACK_IDS.forEach(function (id) {
  FILES["bg:" + id] = "bg-" + id + ".jpg";
});
FILES["bg:light"] = "bg-light.jpg";
FILES["foil:shared"] = "packet-foil-deep.png";

// 从统一卡图映射取得 18 个角色 ID；缺失立绘不发 404 请求。
var ROLE_IDS = Object.keys(config.CARD_FILES).filter(function (id) {
  return config.CARD_FILES[id].indexOf("greek18-v156/") === 0;
});

// 卡面仍由服务器托管，不写入小游戏包；Web 构建镜像相同文件。
var REMOTE_FILES = {
  "pack:joy": config.CARD_FILES.cover,
  "cardback:shared": "card-back-greek.jpg",
  "cardback:psycheeros": "back-psyche-eros.jpg",
};
ROLE_IDS.forEach(function (id) {
  if (config.CARD_FILES[id]) REMOTE_FILES["role:" + id] = config.CARD_FILES[id];
});

// 2.5D 三层视差远端图层（仅按需在卡面展示态加载，未加载完或任一层失败回退静态整图）。
var PARALLAX_ROLES = (config && config.PARALLAX_FILES) || {
  psycheeros: {
    bg: "parallax/bg-window.jpg",
    fg: "parallax/fg-people.webp",
    frame: "parallax/frame.webp",
  },
};
var PARALLAX_LAYERS = ["bg", "fg", "frame"];
var parallaxCache = {};

// Single pool: all Greek test characters fall back to the joy backdrop, regardless of pack.
var ROLE_SCENES = {};
var SCENE_ROLES = {
  joy: ROLE_IDS.slice()
};
Object.keys(SCENE_ROLES).forEach(function (scene) {
  SCENE_ROLES[scene].forEach(function (id) { ROLE_SCENES[id] = scene; });
});

function sourceOf(key) {
  if (Object.prototype.hasOwnProperty.call(REMOTE_FILES, key)) {
    return config.cardUrl(REMOTE_FILES[key]);
  }
  if (key && key.indexOf("parallax:") === 0) {
    var parts = key.split(":");
    var roleId = parts[1];
    var layer = parts[2];
    if (roleId && layer && Object.prototype.hasOwnProperty.call(PARALLAX_ROLES, roleId)) {
      var spec = PARALLAX_ROLES[roleId];
      if (spec && Object.prototype.hasOwnProperty.call(spec, layer)) {
        return config.cardUrl(spec[layer]);
      }
    }
    return "";
  }
  if (Object.prototype.hasOwnProperty.call(FILES, key)) {
    return BASE + FILES[key];
  }
  return "";
}

function hasAsset(key) {
  return Boolean(sourceOf(key));
}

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

function finishCallback(cb) {
  if (typeof cb !== "function") return;
  try {
    cb();
  } catch (e) {
    /* 队列调度回调异常不影响主加载流程 */
  }
}

function load(key, onDone) {
  if (table[key]) {
    finishCallback(onDone);
    return;
  }
  var src = sourceOf(key);
  if (!src) {
    finishCallback(onDone);
    return;
  }
  var w = env.getWx();
  if (!w || typeof w.createImage !== "function") {
    finishCallback(onDone);
    return;
  }

  var entry = { img: null, state: "loading" };
  table[key] = entry;
  pendingCount++;

  var img;
  try {
    img = w.createImage();
  } catch (e) {
    entry.state = "fail";
    pendingCount--;
    settle(key);
    finishCallback(onDone);
    return;
  }

  var timer = null;
  img.onload = function () {
    if (entry.state !== "loading") return;
    if (timer != null) clearTimeout(timer);
    pendingCount--;
    entry.img = img;
    entry.state = "ok";
    settle(key);
    notify();
    finishCallback(onDone);
  };
  img.onerror = function () {
    if (entry.state !== "loading") return;
    if (timer != null) clearTimeout(timer);
    pendingCount--;
    entry.state = "fail";
    settle(key);
    notify();
    finishCallback(onDone);
  };
  timer = setTimeout(img.onerror, IMAGE_LOAD_TIMEOUT_MS);
  if (timer && typeof timer.unref === 'function') timer.unref();
  if ((key.indexOf('role:') === 0 || key.indexOf('pack:') === 0) && typeof w.downloadFile === 'function') require('./portrait-cache.js').load(w, img, src, img.onload, img.onerror);
  else { try { img.src = src; } catch (_) { img.onerror(); } }
}

/** 启动时调一次就够了，重复调不会重复加载；封面优先，其次当前主题背景 */
function preload() {
  if (kicked) return;
  kicked = true;
  PACK_IDS.forEach(function (id) {
    load("pack:" + id);
  });
  // Match backdrop's phase mapping, including the active light theme.
  var phase = require("./theme.js").phase;
  var currentBg = { light: "light", morning: "joy", midday: "joy" }[phase] || "light";
  load("bg:" + currentBg);
}

function get(key) {
  var e = table[key];
  return e && e.state === "ok" ? e.img : null;
}

/** 优先使用合成后的包面，否则返回远端封面原图。 */
function pack(seriesId, packIndex) {
  if (packSurfaces[seriesId]) return selectedPackSurface(seriesId, packSurfaces[seriesId], packIndex);
  var key = "pack:" + seriesId;
  if (hasAsset(key)) load(key);
  return selectedPackSurface(seriesId, get(key), packIndex);
}

/** One cached selected sleeve; opening, body and detached strip share its pixels. */
function selectedPackSurface(seriesId, source, index) {
  if (!source || !Number.isInteger(index) || index < 0 || index >= 20) return source;
  var print = require('./pack-print.js'), variant = index % print.count;
  var entry = selectedPackSurfaces[seriesId];
  if (entry && entry.source === source && entry.variant === variant) return entry.image;
  var w = env.getWx(), canvas = null;
  try {
    if (w && typeof w.createOffscreenCanvas === 'function') canvas = w.createOffscreenCanvas({type: '2d', width: 417, height: 834});
    else if (w && typeof w.createCanvas === 'function') canvas = w.createCanvas();
    if (!canvas) return source;
    canvas.width = 417; canvas.height = 834;
    var c = canvas.getContext('2d');
    if (!c) return source;
    var rect = {x: 0, y: 0, w: canvas.width, h: canvas.height};
    require('./packet-surface.js').paint(c, source, rect, require('./pack.js').seriesOf(seriesId), {shadow: false, foil: foil(seriesId), sheen: false});
    print.paint(c, rect, index);
    canvas._pack3dFace = true;
    canvas._pack3dBack = source._pack3dBack;
    selectedPackSurfaces[seriesId] = {source: source, variant: variant, image: canvas};
    return canvas;
  } catch (_) { return source; }
}

/** 封面与人物一起就绪；调用方在此之前显示加载提示，失败可显式重试。 */
function packState(seriesId) {
  if (packSurfaces[seriesId]) return "ready";
  var entry = table["pack:" + seriesId];
  return !entry ? "idle" : entry.state === "ok" ? "ready" : entry.state === "fail" ? "failed" : "loading";
}
function retryPack(seriesId) {
  var key = "pack:" + seriesId;
  if (table[key] && table[key].state === "fail") delete table[key];
  return pack(seriesId);
}

/** Keep the locally printed 3D pouch face through opening and PAG tearing. */
function setPackSurface(seriesId, front, back) {
  if (!front || !front.width || !front.height) return;
  front._pack3dFace = true;
  front._pack3dBack = back;
  packSurfaces[seriesId] = front;
}

/** 统一希腊卡背（2:3 竖图，远端 CARD_BASE_URL/card-back-greek.jpg）；加载中或失败返回 null 退回渐变占位。 */
function cardBack() {
  var key = "cardback:shared";
  if (!hasAsset(key)) return null;
  load(key);
  return get(key);
}

/**
 * 角色专属卡背（仅用于已翻开/今日页翻面/图鉴详情翻面/历史卡翻面，绝不用于盲抽环/撕包/锁定态）。
 * 若该角色配置了专属卡背（如 psycheeros -> back-psyche-eros.jpg），按需远端加载，加载中或失败返回 null（退回统一背/占位，绝不叠字）；
 * 无专属卡背的角色（如 athena 或未知 roleId）直接返回统一背 cardBack()。
 */
function cardBackFor(roleId) {
  var id = typeof roleId === "string" ? roleId : (roleId && roleId.id ? String(roleId.id) : "");
  if (id) {
    var key = "cardback:" + id;
    if (hasAsset(key)) {
      load(key);
      return get(key);
    }
  }
  return cardBack();
}

/** Transparent satin highlights for seals and folds; the original art stays separate. */
function foil(seriesId) {
  if (packSurfaces[seriesId]) return null; // Silver seals are already in the shared face.
  if (PACK_IDS.indexOf(seriesId) < 0) return null;
  var key = "foil:shared";
  load(key);
  return get(key);
}

/** 卡包背景（正方形，本地 assets/） */
function bg(seriesId) {
  var key = "bg:" + seriesId;
  if (hasAsset(key)) load(key);
  return get(key);
}

/** Role portraits load only when a visible, unlocked card requests one. */
function role(roleId) {
  var key = "role:" + roleId;
  if (hasAsset(key)) load(key);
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
  if (hasAsset(key)) load(key);
  return get(key);
}

/** Portrait status excludes the scenery fallback. */
function roleState(roleId) {
  var entry = table["role:" + roleId];
  return !entry ? "idle" : entry.state === "ok" ? "ready" : entry.state === "fail" ? "failed" : "loading";
}

/** An explicit retry never redraws or spends a draw. */
function retryRole(roleId) {
  var key = "role:" + roleId;
  if (table[key] && table[key].state === "fail") delete table[key];
  return preloadRole(roleId);
}

/** Whether a role has 2.5D 3-layer parallax artwork configured. */
function hasParallax(roleId) {
  return Boolean(roleId && Object.prototype.hasOwnProperty.call(PARALLAX_ROLES, roleId));
}

/** Return the 3 loaded parallax layers only if every layer succeeded (pure read). */
function peekParallax(roleId) {
  if (!hasParallax(roleId)) return null;
  if (parallaxCache[roleId]) return parallaxCache[roleId];
  var bgImg = get("parallax:" + roleId + ":bg");
  var fgImg = get("parallax:" + roleId + ":fg");
  var frameImg = get("parallax:" + roleId + ":frame");
  if (!bgImg || !fgImg || !frameImg) return null;
  parallaxCache[roleId] = { bg: bgImg, fg: fgImg, frame: frameImg };
  return parallaxCache[roleId];
}

/** Trigger lazy loading of all 3 parallax layers for a supported role without retry storms. */
function preloadParallax(roleId) {
  if (!hasParallax(roleId)) return null;
  for (var i = 0; i < PARALLAX_LAYERS.length; i++) {
    load("parallax:" + roleId + ":" + PARALLAX_LAYERS[i]);
  }
  return peekParallax(roleId);
}

/** Request 3-layer parallax assets; returns { bg, fg, frame } only when all 3 are ready, else null. */
function parallax(roleId) {
  return preloadParallax(roleId);
}

/** Diagnostic state of a role's parallax layers: "none" | "idle" | "loading" | "ready" | "failed". */
function parallaxState(roleId) {
  if (!hasParallax(roleId)) return "none";
  var okCount = 0;
  var loadingCount = 0;
  for (var i = 0; i < PARALLAX_LAYERS.length; i++) {
    var e = table["parallax:" + roleId + ":" + PARALLAX_LAYERS[i]];
    if (!e) continue;
    if (e.state === "fail") return "failed";
    if (e.state === "ok") okCount++;
    else if (e.state === "loading") loadingCount++;
  }
  if (okCount === PARALLAX_LAYERS.length) return "ready";
  if (loadingCount > 0 || okCount > 0) return "loading";
  return "idle";
}

function onRolePreloadSettled() {
  if (rolePreloadInFlight > 0) rolePreloadInFlight--;
  pumpRolePreload();
}

function pumpRolePreload() {
  if (pumpingPreload) return;
  var w = env.getWx();
  if (!w || typeof w.createImage !== "function") {
    rolePreloadQueue.length = 0;
    return;
  }
  pumpingPreload = true;
  try {
    while (rolePreloadInFlight < PRELOAD_CONCURRENCY && rolePreloadQueue.length > 0) {
      var key = rolePreloadQueue.shift();
      if (table[key] || !hasAsset(key)) continue;
      rolePreloadInFlight++;
      load(key, onRolePreloadSettled);
    }
  } finally {
    pumpingPreload = false;
  }
}

/**
 * 图鉴预加载：仅对已拥有角色做有界并发预热（最多 PRELOAD_CONCURRENCY 路），
 * 已缓存/加载中/失败的角色自动跳过，不触发背景回退图加载。
 */
function preloadRoles(roleIds) {
  if (!Array.isArray(roleIds) || !roleIds.length) {
    rolePreloadQueue.length = 0;
    return;
  }
  var next = [];
  var seen = {};
  for (var i = 0; i < roleIds.length; i++) {
    var id = roleIds[i];
    if (!id) continue;
    var key = "role:" + id;
    if (seen[key] || table[key] || !hasAsset(key)) continue;
    seen[key] = true;
    next.push(key);
  }
  rolePreloadQueue = next;
  pumpRolePreload();
}

/** 离开图鉴页时停止继续排入新的远端角色预加载，已缓存图片保留。 */
function cancelPreloadRoles() {
  rolePreloadQueue.length = 0;
}

/** Wait for a target role portrait to finish loading (or fail/timeout) before baking bitmaps. */
function waitRole(roleId, timeoutMs) {
  if (!roleId) return Promise.resolve(null);
  return waitImage("role:" + roleId, timeoutMs);
}

/** Reuse the startup request, even when pack() already returns a printed surface. */
function waitPackArt(seriesId) {
  return waitImage("pack:" + seriesId);
}

function waitImage(key, timeoutMs) {
  if (!hasAsset(key)) return Promise.resolve(null);
  load(key);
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
  packState: packState,
  retryPack: retryPack,
  setPackSurface: setPackSurface,
  hasPackSurface: function (seriesId) { return Boolean(packSurfaces[seriesId]); },
  cardBack: cardBack,
  cardBackFor: cardBackFor,
  foil: foil,
  bg: bg,
  role: role,
  peekRole: peekRole,
  roleState: roleState,
  retryRole: retryRole,
  preloadRole: preloadRole,
  hasParallax: hasParallax,
  peekParallax: peekParallax,
  preloadParallax: preloadParallax,
  parallax: parallax,
  parallaxState: parallaxState,
  PARALLAX_ROLES: PARALLAX_ROLES,
  preloadRoles: preloadRoles,
  cancelPreloadRoles: cancelPreloadRoles,
  PRELOAD_CONCURRENCY: PRELOAD_CONCURRENCY,
  waitRole: waitRole,
  waitPackArt: waitPackArt,
  onLoad: onLoad,
  pending: pending,
  FILES: FILES,
  REMOTE_FILES: REMOTE_FILES,
};

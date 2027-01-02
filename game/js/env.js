/**
 * 运行时适配层。
 * - 微信小游戏:用真实 wx + 真实屏幕尺寸
 * - Node(测试 / 桌面预览):用 mock wx,逻辑尺寸固定 375 x 812
 *
 * 其他模块只依赖 env,不直接碰 wx,所以同一份代码两边都能跑。
 */

var DESIGN_WIDTH = 375;
// The desktop preview's 900px breakpoint leaves about 850px after padding/borders.
var WIDE_LAYOUT_MIN_WIDTH = 840;
var MAX_PIXEL_RATIO = 2;
var layoutWidth = DESIGN_WIDTH;

var wxRef = null;
var metrics = {
  width: DESIGN_WIDTH,
  height: 812,
  pixelRatio: 2,
  safeTop: 44,
  safeBottom: 34,
};

function isNode() {
  if (typeof process === "undefined" || !process) return false;
  if (!process.versions) return false;
  return Boolean(process.versions.node);
}

function readWindowInfo(w) {
  if (!w) return null;
  if (typeof w.getWindowInfo === "function") {
    try {
      var win = w.getWindowInfo();
      if (win) return win;
    } catch (e) {}
  }
  if (typeof w.getSystemInfoSync === "function") {
    try {
      return w.getSystemInfoSync();
    } catch (e) {}
  }
  return null;
}

function detectMetrics(w) {
  var info = readWindowInfo(w);
  if (!info) return metrics;
  var rawHeight = info.windowHeight || info.screenHeight;
  var rawWidth = info.windowWidth || info.screenWidth;
  var height = typeof rawHeight === "number" && isFinite(rawHeight) && rawHeight > 0 ? rawHeight : 812;
  var width = typeof rawWidth === "number" && isFinite(rawWidth) && rawWidth > 0 ? rawWidth : DESIGN_WIDTH;
  var dpr = typeof info.pixelRatio === "number" && isFinite(info.pixelRatio) && info.pixelRatio > 0 ? info.pixelRatio : 2;
  var safeTop = 44;
  var safeBottom = 34;
  var safeRight = 0;
  var safe = info.safeArea;
  if (safe) {
    safeTop = typeof safe.top === "number" && isFinite(safe.top) ? Math.max(0, safe.top) : 0;
    safeBottom = typeof safe.bottom === "number" && isFinite(safe.bottom) ? Math.max(0, height - safe.bottom) : 0;
    safeRight = typeof safe.right === "number" && isFinite(safe.right) ? Math.max(0, width - safe.right) : 0;
  }
  return {
    width: width,
    height: height,
    pixelRatio: dpr,
    safeTop: safeTop,
    safeBottom: safeBottom,
    safeRight: safeRight,
  };
}

function makeMockWx() {
  var storage = {};
  function mockWindowInfo() {
    return {
      windowWidth: metrics.width,
      windowHeight: metrics.height,
      screenWidth: metrics.width,
      screenHeight: metrics.height,
      pixelRatio: metrics.pixelRatio,
      safeArea: {
        top: metrics.safeTop,
        bottom: metrics.height - metrics.safeBottom,
      },
    };
  }
  return {
    getStorageSync: function (k) {
      return k in storage ? storage[k] : "";
    },
    setStorageSync: function (k, v) {
      storage[k] = v;
    },
    removeStorageSync: function (k) {
      delete storage[k];
    },
    login: function (opts) {
      opts.success({ code: "mock_" + Date.now() });
    },
    request: function (opts) {
      if (typeof fetch !== "function") {
        opts.fail({ errMsg: "fetch unavailable" });
        return;
      }
      var method = opts.method || "GET";
      fetch(opts.url, {
        method: method,
        headers: opts.header || {},
        body: method === "GET" ? undefined : JSON.stringify(opts.data || {}),
      })
        .then(function (res) {
          return res.json().then(function (body) {
            opts.success({ statusCode: res.status, data: body });
          });
        })
        .catch(function (e) {
          opts.fail({ errMsg: String(e) });
        });
    },
    getWindowInfo: mockWindowInfo,
    getSystemInfoSync: mockWindowInfo,
    createCanvas: function () {
      return null;
    },
    showToast: function (o) {
      console.log("[toast]", o.title);
    },
    vibrateShort: function () {},
    onTouchStart: function () {},
    onTouchMove: function () {},
    onTouchEnd: function () {},
  };
}

function getWx() {
  if (wxRef) return wxRef;
  if (typeof wx !== "undefined" && wx) {
    wxRef = wx;
    return wxRef;
  }
  if (isNode()) {
    wxRef = makeMockWx();
    return wxRef;
  }
  throw new Error("no wx runtime found");
}

function setWx(w) {
  wxRef = w;
}

function refreshMetrics() {
  metrics = detectMetrics(getWx());
  return metrics;
}

function size() {
  return metrics;
}

function scale() {
  return metrics.width / layoutWidth;
}

function setLayoutWidth(width) {
  layoutWidth = typeof width === 'number' && isFinite(width) && width >= DESIGN_WIDTH ? width : DESIGN_WIDTH;
}

/** 以设计稿单位表示的视口；宽屏主页面扩展横向空间，手机沿用 375。 */
function viewport() {
  var k = scale();
  return {
    width: layoutWidth,
    displayWidth: metrics.width,
    height: metrics.height / k,
    safeTop: metrics.safeTop / k,
    safeBottom: metrics.safeBottom / k,
    safeRight: (metrics.safeRight || 0) / k,
  };
}

function cancelGlobalFrame(id) {
  cancelAnimationFrame(id);
}

function cancelTimerFrame(id) {
  clearTimeout(id);
}

/** 小游戏用全局 RAF；浏览器 canvas 预览与 Node 测试有独立回退。 */
function requestFrame(callback, canvas) {
  if (typeof requestAnimationFrame === "function") {
    return {
      id: requestAnimationFrame(callback),
      cancel: typeof cancelAnimationFrame === "function" ? cancelGlobalFrame : null,
    };
  }
  if (canvas && typeof canvas.requestAnimationFrame === "function") {
    return {
      id: canvas.requestAnimationFrame(callback),
      cancel: typeof canvas.cancelAnimationFrame === "function"
        ? function (id) { canvas.cancelAnimationFrame(id); } : null,
    };
  }
  var id = setTimeout(function () { callback(Date.now()); }, 16);
  // Node 冒烟测试不应该被等待中的画帧定时器阻止退出。
  if (id && typeof id.unref === "function") id.unref();
  return { id: id, cancel: cancelTimerFrame };
}

function cancelFrame(ticket) {
  if (ticket && ticket.cancel) ticket.cancel(ticket.id);
}

function inputMode() {
  try {
    var w = getWx();
    var info = w && typeof w.getSystemInfoSync === "function" ? w.getSystemInfoSync() : readWindowInfo(w);
    if (info && info.platform === "web") {
      if (typeof matchMedia === "function") {
        var coarse = false;
        var fine = false;
        try { coarse = Boolean(matchMedia("(pointer: coarse)").matches); } catch (_) {}
        try { fine = Boolean(matchMedia("(pointer: fine)").matches); } catch (_) {}
        if (coarse && !fine) return "touch";
      }
      return "desktop";
    }
  } catch (_) {}
  return "touch";
}

module.exports = {
  DESIGN_WIDTH: DESIGN_WIDTH,
  WIDE_LAYOUT_MIN_WIDTH: WIDE_LAYOUT_MIN_WIDTH,
  MAX_PIXEL_RATIO: MAX_PIXEL_RATIO,
  isNode: isNode,
  getWx: getWx,
  setWx: setWx,
  refreshMetrics: refreshMetrics,
  size: size,
  scale: scale,
  setLayoutWidth: setLayoutWidth,
  viewport: viewport,
  inputMode: inputMode,
  requestFrame: requestFrame,
  cancelFrame: cancelFrame,
};

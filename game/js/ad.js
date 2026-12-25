/**
 * 激励视频广告封装口子。
 *
 * 正式版边界（微信小游戏流量主）：
 * - 当 config.REWARDED_AD_UNIT_ID（或 opts.adUnitId）非空且运行在微信小游戏环境（wx.createRewardedVideoAd 可用）时，
 *   走真实的 wx.createRewardedVideoAd，严格要求 onClose(res) 且 res.isEnded === true 时才返回 completed: true。
 *
 * 预览版模拟边界（Web 预览 / Space / 本地开发，adUnitId 为空或非微信环境）：
 * - 明确走预览模拟倒计时（默认 MOCK_DURATION_MS = 3000ms），通过 onProgress 通知渲染层展示模拟态与倒计时，
 *   并标注「预览模拟，正式版为微信激励视频」；
 * - 倒计时未结束前绝不发放奖励；支持 cancelMockAd() 提前取消（取消后不发放且清除计时器）；
 * - 同一时刻最多一个模拟会话，防重复触发与重复发奖。
 */

var env = require("./env.js");
var config = require("./config.js");

var MOCK_DURATION_MS = 3000;
var MOCK_TICK_MS = 200;
var MOCK_NOTICE = "预览模拟，正式版为微信激励视频";

var cachedAdUnitId = "";
var cachedAdInstance = null;
var activeMockSession = null;
var mockSessionSeq = 0;

function resolveAdUnitId(opts) {
  if (opts && typeof opts.adUnitId === "string") return opts.adUnitId.trim();
  var raw = config.adUnitId || config.REWARDED_AD_UNIT_ID || "";
  return String(raw).trim();
}

function getWxVideoAd(w, adUnitId) {
  if (cachedAdInstance && cachedAdUnitId === adUnitId) return cachedAdInstance;
  cachedAdInstance = w.createRewardedVideoAd({ adUnitId: adUnitId });
  cachedAdUnitId = adUnitId;
  return cachedAdInstance;
}

function detach(videoAd, closeFn, errFn) {
  try {
    if (typeof videoAd.offClose === "function") videoAd.offClose(closeFn);
  } catch (_) {}
  try {
    if (typeof videoAd.offError === "function") videoAd.offError(errFn);
  } catch (_) {}
}

function isMockActive() {
  return Boolean(activeMockSession && !activeMockSession.settled);
}

/** 取消正在播放的预览模拟广告（不发放奖励，清除全部计时器）。 */
function cancelMockAd(reason) {
  var sess = activeMockSession;
  if (!sess || sess.settled) return false;
  sess.finish({
    completed: false,
    mode: "mock",
    reason: reason || "cancelled",
    message: "已取消观看，未发放翻卡机会",
  });
  return true;
}

/**
 * 展示一次激励视频广告。
 * @param {object} [opts]
 * @param {string} [opts.adUnitId] 覆盖 config.adUnitId（测试用）
 * @param {number} [opts.mockDelayMs] 模拟模式时长毫秒（默认 MOCK_DURATION_MS=3000，传 0 供快测立即完成）
 * @param {function} [opts.onProgress] 模拟模式进度回调 ({ active, startedAt, durationMs, remainingMs, remainingSec, progress, notice })
 * @returns {Promise<{completed: boolean, mode: 'wx'|'mock', reason?: string, message?: string}>}
 */
function showRewardedAd(opts) {
  var o = opts || {};
  var adUnitId = resolveAdUnitId(o);
  var w = env.getWx();

  // ===== 微信小游戏正式激励视频入口（stub 边界保留，切勿与预览模拟混用） =====
  if (adUnitId && w && typeof w.createRewardedVideoAd === "function") {
    return new Promise(function (resolve) {
      var settled = false;
      var videoAd;
      try {
        videoAd = getWxVideoAd(w, adUnitId);
      } catch (err) {
        resolve({
          completed: false,
          mode: "wx",
          reason: "init_error",
          message: (err && err.message) || "广告组件初始化失败",
        });
        return;
      }

      function finish(result) {
        if (settled) return;
        settled = true;
        detach(videoAd, onClose, onError);
        resolve(result);
      }

      function onClose(res) {
        // 严格要求 onClose 返回 isEnded === true 才算完整观看并允许发奖
        var ended = Boolean(res && res.isEnded === true);
        finish({
          completed: ended,
          mode: "wx",
          reason: ended ? "ended" : "closed_early",
          message: ended ? "" : "看完视频才能拿到额外翻卡机会哦",
        });
      }

      function onError(err) {
        finish({
          completed: false,
          mode: "wx",
          reason: "error",
          message: (err && (err.errMsg || err.message)) || "广告暂时没加载出来，稍后再试",
        });
      }

      if (typeof videoAd.onClose === "function") videoAd.onClose(onClose);
      if (typeof videoAd.onError === "function") videoAd.onError(onError);

      var showPromise;
      try {
        showPromise = videoAd.show();
      } catch (err) {
        onError(err);
        return;
      }
      if (showPromise && typeof showPromise.catch === "function") {
        showPromise.catch(function () {
          if (settled) return;
          if (typeof videoAd.load !== "function") {
            onError({ message: "广告加载失败" });
            return;
          }
          Promise.resolve(videoAd.load())
            .then(function () {
              if (!settled) return videoAd.show();
            })
            .catch(function (err2) {
              onError(err2);
            });
        });
      }
    });
  }

  // ===== 预览模拟入口（adUnitId 为空或非微信环境） =====
  if (isMockActive()) {
    return Promise.resolve({
      completed: false,
      mode: "mock",
      reason: "busy",
      message: "模拟视频播放中，请稍候",
    });
  }

  var delay = typeof o.mockDelayMs === "number" && isFinite(o.mockDelayMs) ? o.mockDelayMs : MOCK_DURATION_MS;
  if (delay <= 0) {
    return Promise.resolve({ completed: true, mode: "mock", reason: "mock_ended" });
  }

  return new Promise(function (resolve) {
    var startedAt = Date.now();
    var onProgress = typeof o.onProgress === "function" ? o.onProgress : null;
    var tickInterval = Math.min(MOCK_TICK_MS, Math.max(20, Math.floor(delay / 6)));

    var session = {
      id: ++mockSessionSeq,
      settled: false,
      finishTimer: null,
      tickTimer: null,
      finish: function (result) {
        if (session.settled) return;
        session.settled = true;
        if (session.finishTimer !== null) {
          clearTimeout(session.finishTimer);
          session.finishTimer = null;
        }
        if (session.tickTimer !== null) {
          clearInterval(session.tickTimer);
          session.tickTimer = null;
        }
        if (activeMockSession === session) {
          activeMockSession = null;
        }
        if (onProgress) {
          try { onProgress(null); } catch (_) {}
        }
        resolve(result);
      },
    };
    activeMockSession = session;

    function reportProgress() {
      if (session.settled || activeMockSession !== session || !onProgress) return;
      var elapsed = Math.max(0, Date.now() - startedAt);
      var remainingMs = Math.max(0, delay - elapsed);
      var remainingSec = Math.max(1, Math.ceil(remainingMs / 1000));
      var progress = Math.max(0, Math.min(1, elapsed / delay));
      try {
        onProgress({
          active: true,
          sessionId: session.id,
          startedAt: startedAt,
          durationMs: delay,
          remainingMs: remainingMs,
          remainingSec: remainingSec,
          progress: progress,
          notice: MOCK_NOTICE,
        });
      } catch (_) {}
    }

    reportProgress();
    session.tickTimer = setInterval(reportProgress, tickInterval);
    if (session.tickTimer && typeof session.tickTimer.unref === "function") session.tickTimer.unref();

    session.finishTimer = setTimeout(function () {
      if (session.settled || activeMockSession !== session) return;
      session.finish({ completed: true, mode: "mock", reason: "mock_ended" });
    }, delay);
    if (session.finishTimer && typeof session.finishTimer.unref === "function") session.finishTimer.unref();
  });
}

function resetCache() {
  cancelMockAd("reset");
  cachedAdUnitId = "";
  cachedAdInstance = null;
}

module.exports = {
  MOCK_DURATION_MS: MOCK_DURATION_MS,
  MOCK_NOTICE: MOCK_NOTICE,
  showRewardedAd: showRewardedAd,
  cancelMockAd: cancelMockAd,
  isMockActive: isMockActive,
  resolveAdUnitId: resolveAdUnitId,
  resetCache: resetCache,
};

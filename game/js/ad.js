/**
 * 激励视频广告封装口子。
 * - config.adUnitId 为空时（Web 预览 / Space / 本地开发）走模拟完播发奖。
 * - 微信小游戏环境且 config.adUnitId 非空时走 wx.createRewardedVideoAd，仅 onClose(res) 且 res.isEnded === true 时发奖。
 */

var env = require("./env.js");
var config = require("./config.js");

var cachedAdUnitId = "";
var cachedAdInstance = null;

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

/**
 * 展示一次激励视频广告。
 * @param {object} [opts]
 * @param {string} [opts.adUnitId] 覆盖 config.adUnitId（测试用）
 * @param {number} [opts.mockDelayMs] 模拟模式延迟毫秒（默认 280，传 0 立即 resolve）
 * @returns {Promise<{completed: boolean, mode: 'wx'|'mock', reason?: string, message?: string}>}
 */
function showRewardedAd(opts) {
  var o = opts || {};
  var adUnitId = resolveAdUnitId(o);
  var w = env.getWx();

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

  // adUnitId 为空（或非微信环境）：走模拟完播发奖，方便 Web 预览与 Space 体验
  var delay = typeof o.mockDelayMs === "number" ? o.mockDelayMs : 280;
  if (delay <= 0) {
    return Promise.resolve({ completed: true, mode: "mock", reason: "mock_ended" });
  }
  return new Promise(function (resolve) {
    var timer = setTimeout(function () {
      resolve({ completed: true, mode: "mock", reason: "mock_ended" });
    }, delay);
    if (timer && typeof timer.unref === "function") timer.unref();
  });
}

function resetCache() {
  cachedAdUnitId = "";
  cachedAdInstance = null;
}

module.exports = {
  showRewardedAd: showRewardedAd,
  resolveAdUnitId: resolveAdUnitId,
  resetCache: resetCache,
};

/**
 * 服务端地址配置。
 * 开发版（develop）走本地 3000；体验版 / 正式版走 PROD_BASE_URL。
 * 上线前把 PROD_BASE_URL 改成你部署的服务器地址，例如 https://api.example.com。
 * 留空时体验版 / 正式版也会回落到本地地址（仅供调试，切勿上线）。
 */

var env = require('./env.js');

var PROD_BASE_URL = 'https://roles-api.keyseek.online';
var DEV_BASE_URL = 'http://127.0.0.1:3000';
var VIDEO_BASE_URL = 'https://roles-api.keyseek.online/videos/';

function baseUrl() {
  try {
    var w = env.getWx();
    if (w && typeof w.getAccountInfoSync === 'function') {
      var info = w.getAccountInfoSync();
      var version = info && info.miniProgram && info.miniProgram.envVersion;
      if ((version === 'trial' || version === 'release') && PROD_BASE_URL) {
        return PROD_BASE_URL;
      }
    }
  } catch (e) {}
  return DEV_BASE_URL;
}

var configExports = {
  baseUrl: baseUrl,
  videoUrl: videoUrl,
  PROD_BASE_URL: PROD_BASE_URL,
  DEV_BASE_URL: DEV_BASE_URL,
  VIDEO_BASE_URL: VIDEO_BASE_URL,
};

function videoUrl(roleId, baseOverride) {
  if (!roleId) return '';
  var base = typeof baseOverride === 'string' ? baseOverride : configExports.VIDEO_BASE_URL;
  if (!base) return '';
  if (base.charAt(base.length - 1) !== '/') base += '/';
  return base + 'role-' + encodeURIComponent(String(roleId)) + '.mp4';
}

module.exports = configExports;

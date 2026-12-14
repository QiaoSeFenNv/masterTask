/**
 * 服务端地址配置。
 * 开发版（develop）走本地 3000；体验版 / 正式版走 PROD_BASE_URL。
 * 上线前把 PROD_BASE_URL 改成你部署的服务器地址，例如 https://api.example.com。
 * 留空时体验版 / 正式版也会回落到本地地址（仅供调试，切勿上线）。
 */

var env = require('./env.js');

var PROD_BASE_URL = 'https://roles-api.keyseek.online';
var DEV_BASE_URL = 'http://127.0.0.1:3000';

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

module.exports = {
  baseUrl: baseUrl,
  PROD_BASE_URL: PROD_BASE_URL,
  DEV_BASE_URL: DEV_BASE_URL,
};

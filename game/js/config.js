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
var CARD_BASE_URL = 'https://roles-api.keyseek.online/cards/';
/** 微信激励视频广告位 ID（留空时走模拟完播发奖；上线接入微信流量主后填入真实 adUnitId） */
var REWARDED_AD_UNIT_ID = '';
/** 可见构建版本号标记（供 Web 预览确认已加载最新 bundle） */
var BUILD_TAG = 'v163';

var CARD_FILES = {
  cover: 'pack-front-bluehair-1024x2048.jpg',
  cardBack: 'card-back-greek.jpg',
  backPsycheeros: 'back-psyche-eros.jpg',
  athena: 'greek18-v156/02-athena.jpg',
  psycheeros: 'greek18-v156/01-psyche-eros.jpg',
  chronos: 'greek18-v156/03-chronos.jpg',
  hypnos: 'greek18-v156/04-hypnos.jpg',
  hestia: 'greek18-v156/05-hestia.jpg',
  nyx: 'greek18-v156/06-nyx.jpg',
  hades: 'greek18-v156/07-hades.jpg',
  artemis: 'greek18-v156/08-artemis.jpg',
  muse: 'greek18-v156/09-muse.jpg',
  eros: 'greek18-v156/10-eros.jpg',
  ares: 'greek18-v156/11-ares.jpg',
  dionysus: 'greek18-v156/12-dionysus.jpg',
  momus: 'greek18-v156/13-momus.jpg',
  aphrodite: 'greek18-v156/14-aphrodite.jpg',
  persephone: 'greek18-v156/15-persephone.jpg',
  hebe: 'greek18-v156/16-hebe.jpg',
  nike: 'greek18-v156/17-nike.jpg',
  pothos: 'greek18-v156/18-pothos.jpg',
};

var PARALLAX_FILES = {
  psycheeros: {
    bg: 'parallax/bg-window.jpg',
    fg: 'parallax/fg-people.webp',
    frame: 'parallax/frame.webp',
  },
};

function envVersion() {
  try {
    var w = env.getWx();
    if (w && typeof w.getAccountInfoSync === 'function') {
      var info = w.getAccountInfoSync();
      return info && info.miniProgram && info.miniProgram.envVersion;
    }
  } catch (e) {}
}

function baseUrl() {
  var version = envVersion();
  return (version === 'trial' || version === 'release') && PROD_BASE_URL ? PROD_BASE_URL : DEV_BASE_URL;
}

var configExports = {
  baseUrl: baseUrl,
  videoUrl: videoUrl,
  cardUrl: cardUrl,
  parallaxUrls: parallaxUrls,
  PROD_BASE_URL: PROD_BASE_URL,
  DEV_BASE_URL: DEV_BASE_URL,
  VIDEO_BASE_URL: VIDEO_BASE_URL,
  CARD_BASE_URL: CARD_BASE_URL,
  COVER_BASE_URL: undefined, // Web 预览仅重定向包面，角色与卡背仍用 CARD_BASE_URL。
  ROLE_BASE_URL: undefined, // 仅重定向 18 张角色图；卡背与视差图层沿用现有路径。
  REWARDED_AD_UNIT_ID: REWARDED_AD_UNIT_ID,
  adUnitId: REWARDED_AD_UNIT_ID,
  BUILD_TAG: BUILD_TAG,
  CARD_FILES: CARD_FILES,
  PARALLAX_FILES: PARALLAX_FILES,
};

function videoUrl(roleId, baseOverride) {
  if (!roleId) return '';
  var base = typeof baseOverride === 'string' ? baseOverride : configExports.VIDEO_BASE_URL;
  if (!base) return '';
  if (base.charAt(base.length - 1) !== '/') base += '/';
  return base + 'role-' + encodeURIComponent(String(roleId)) + '.mp4';
}

function encodePath(relPath) {
  var parts = String(relPath).split('/');
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    if (!parts[i]) continue;
    out.push(encodeURIComponent(parts[i]));
  }
  return out.join('/');
}

function cardUrl(fileOrId, baseOverride) {
  if (!fileOrId) return '';
  var key = String(fileOrId).replace(/^\/+/, '');
  if (!key) return '';
  var filename = Object.prototype.hasOwnProperty.call(CARD_FILES, key) ? CARD_FILES[key] : key;
  if (filename.indexOf('greek18-v156/') === 0 && typeof baseOverride !== 'string') {
    baseOverride = configExports.ROLE_BASE_URL;
    if (!baseOverride && envVersion() === 'develop') baseOverride = DEV_BASE_URL + '/static/cards/';
  }
  if (filename === CARD_FILES.cover && typeof baseOverride !== 'string') {
    // 本地 API 通过 /static/ 提供仓库内资源，体验版和正式版沿用卡图服务器。
    baseOverride = configExports.COVER_BASE_URL;
    if (!baseOverride && envVersion() === 'develop') baseOverride = DEV_BASE_URL + '/static/cards/';
  }
  var base = typeof baseOverride === 'string' ? baseOverride : configExports.CARD_BASE_URL;
  if (!base) return '';
  if (base.charAt(base.length - 1) !== '/') base += '/';
  return base + encodePath(filename);
}

function parallaxUrls(roleId, baseOverride) {
  if (!roleId || !Object.prototype.hasOwnProperty.call(PARALLAX_FILES, roleId)) return null;
  var spec = PARALLAX_FILES[roleId];
  return {
    bg: cardUrl(spec.bg, baseOverride),
    fg: cardUrl(spec.fg, baseOverride),
    frame: cardUrl(spec.frame, baseOverride),
  };
}

module.exports = configExports;

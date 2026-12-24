/**
 * 主题色：只有一个主题——明亮（Apple 浅色 + 克制金青仪式感）。
 *
 * 保持明亮洁净白底 + 深墨字；青色（#0e7c7b）作主色，暖金（#c59436）作仪式高光。
 * 别的模块 require 一次，拿到的是同一个对象；apply() 永远铺浅色。
 */

/** 明亮（唯一主题，Apple 浅色 + 金青仪式氛围） */
var LIGHT = {
  name: "明亮",
  bg: "#ffffff",
  bgTop: "#fdf4dd",
  bgMid: "#e6f2ef",
  bgBottom: "#c6dfd9",

  text: "#182226",
  body: "#344247",
  bodyBright: "#0f171a",
  muted: "#45454d",
  faint: "#787880",

  gold: "#0e7c7b",
  teal: "#0e7c7b",
  tealSoft: "rgba(14,124,123,0.12)",
  tealBorder: "rgba(14,124,123,0.26)",
  tealAtmosphere: "rgba(14,124,123,0.11)",
  accentWarm: "#c59436",
  ritualGold: "#c59436",
  ritualGoldDeep: "#5c3a04",
  ritualGoldInk: "#4a2d02",
  ritualGoldBright: "#e5be67",
  ritualGoldSoft: "rgba(197,148,54,0.16)",
  ritualGoldWash: "rgba(218,172,76,0.22)",
  ritualGoldBorder: "rgba(197,148,54,0.48)",
  goldMotifLine: "rgba(181,132,38,0.44)",
  goldMotifAccent: "rgba(181,132,38,0.72)",
  tealMotifLine: "rgba(14,124,123,0.34)",
  stageDeepTop: "#092028",
  stageDeepMid: "#0f3842",
  stageDeepBottom: "#071a22",
  stageGoldText: "#ffe69e",
  stageKickerText: "#f5d88a",
  stageBodyText: "#f5f3ec",
  stageMotifGold: "rgba(238,200,112,0.48)",
  stageMotifTeal: "rgba(68,198,194,0.34)",
  celebratePink: "#e67c9a",
  celebratePinkSoft: "rgba(232,148,168,0.28)",
  primaryFill: "#0e7c7b",
  primaryPressed: "#0a5e5d",
  primaryBorder: "rgba(197,148,54,0.52)",
  primaryText: "#ffffff",
  secondaryFill: "rgba(255,255,255,0.92)",
  secondaryPressed: "rgba(14,124,123,0.10)",
  secondaryBorder: "rgba(14,124,123,0.20)",
  ghostFill: "rgba(255,255,255,0.56)",
  ghostPressed: "rgba(14,124,123,0.12)",
  ghostBorder: "rgba(14,124,123,0.28)",
  ghostText: "#2b4d50",
  disabledFill: "rgba(120,120,128,0.14)",
  disabledBorder: "rgba(60,60,67,0.18)",
  disabledText: "#5c5c63",
  disabledDarkFill: "rgba(164,174,178,0.18)",
  disabledDarkBorder: "rgba(176,188,192,0.38)",
  disabledDarkText: "rgba(212,222,224,0.76)",
  disabledDarkNote: "rgba(216,232,230,0.90)",
  surfaceCard: "rgba(255,255,255,0.92)",

  line: "rgba(14,42,46,0.065)",
  frame: "rgba(0,0,0,0.07)",
  softBorder: "rgba(14,124,123,0.11)",

  navFill: "rgba(255,255,255,0.78)",
  lockedFill: "rgba(14,42,46,0.04)",
  lockedQ: "rgba(14,42,46,0.30)",

  tabbarFill: "rgba(252,253,251,0.93)",
  tabbarBorder: "rgba(14,124,123,0.18)",
  tabbarDarkFuseTint: "rgba(244,250,248,0.74)",
  sheetFill: "#ffffff",
  toastFill: "#182226",
  toastText: "#ffffff",
  scrim: "#000000",

  packTop: "#faf8f4",
  packMid: "#ffffff",
  packBottom: "#eff3f2",

  idleInner: "rgba(14,124,123,0.12)",
  idleQ: "rgba(14,124,123,0.50)",
  idleRule: "rgba(197,148,54,0.36)",
  idleBtn: "rgba(14,124,123,0.09)",
  closeFill: "rgba(14,42,46,0.06)",

  glassTint: "rgba(255,254,250,0.84)",
  glassTintSheet: "rgba(255,255,255,0.88)",
  glassHairline: "rgba(197,148,54,0.32)",
  headerGlazeTop: "rgba(255,253,246,0.68)",
  headerGlazeBot: "rgba(255,253,246,0)",
  chromePillFill: "rgba(255,252,244,0.78)",
  chromePillBorder: "rgba(197,148,54,0.36)",
  tabActiveFill: "rgba(14,124,123,0.105)",
  tabActiveBorder: "rgba(197,148,54,0.38)",
  tabActiveText: "#0b6e6d",
  tabInactiveText: "#4c5c61",
};

/**
 * 全站按钮主次稳定规范（单源常量，严禁随剩余次数/配额状态翻转主次）：
 * - 主行动（primary，实心黛青 + 金边白字）：固定占左位/主位
 *   - 揭晓页：用剩余次数继续抽（reveal-continue）
 *   - 环形选卡：去今日（finish-draw，已抽卡时稳定为实心主按钮）
 *   - 今日页：用剩余次数继续抽（resume-draw）
 *   - 图鉴集齐目标：下一步行动（collection-next-draw / collection-next-fuse / collection-next-inspect / collection-next-today 仅主位）
 *   - 合成结果庆祝屏：确认收下（fusion-celebrate-close）
 * - 次行动（ghost，通透描边弱化）：固定占右位/辅助位，永不因状态切换升级成实心主按钮
 *   - 看视频再翻（watch-ad）：选包 / 环 / 今日全状态恒为 ghost
 *   - 揭晓页先去看今日（finish-draw 在揭晓双按钮右侧）：恒为 ghost
 *   - 图鉴次级出口（右侧「去合成」/「看今日」）：恒为 ghost
 *   - 今日页去合成提示按钮（go-collection-fusion）与分享按钮（share-card）：恒为 ghost
 */
var BUTTON_HIERARCHY = {
  PRIMARY: "primary",
  GHOST: "ghost",
  byAction: {
    "reveal-continue": "primary",
    "reveal-finish": "ghost",
    "ring-finish": "ghost",
    "ring-continue": "primary",
    "ring-watch-ad": "primary",
    "resume-draw": "primary",
    "watch-ad": "ghost",
    "share-card": "ghost",
    "go-collection-fusion": "ghost",
    "collection-primary": "primary",
    "collection-secondary": "ghost",
    "fusion-celebrate-close": "primary",
  },
};

function buttonVariant(actionKey) {
  if (actionKey && Object.prototype.hasOwnProperty.call(BUTTON_HIERARCHY.byAction, actionKey)) {
    return BUTTON_HIERARCHY.byAction[actionKey];
  }
  return BUTTON_HIERARCHY.GHOST;
}

/** 对外暴露的就是这个对象，apply() 原地改键，所有引用自动跟着变 */
var theme = { phase: "light" };

function apply() {
  var keys = Object.keys(LIGHT);
  for (var i = 0; i < keys.length; i++) {
    theme[keys[i]] = LIGHT[keys[i]];
  }
  theme.phase = "light";
  return theme;
}

/* 启动时按浅色铺一遍。 */
apply();

module.exports = theme;
module.exports.apply = apply;
module.exports.PALETTES = { light: LIGHT };
module.exports.BUTTON_HIERARCHY = BUTTON_HIERARCHY;
module.exports.buttonVariant = buttonVariant;

/**
 * 主题色：只有一个主题——明亮（Apple 浅色 + 克制金青仪式感）。
 *
 * 保持明亮洁净白底 + 深墨字；青色（#0e7c7b）作主色，暖金（#c59436）作仪式高光。
 * 别的模块 require 一次，拿到的是同一个对象；apply() 永远铺浅色。
 */

/** 明亮（唯一主题，Apple 浅色 + 金青） */
var LIGHT = {
  name: "明亮",
  bg: "#ffffff",
  bgTop: "#ffffff",
  bgMid: "#fafcfb",
  bgBottom: "#f3f6f6",

  text: "#182226",
  body: "#344247",
  bodyBright: "#0f171a",
  muted: "#636366",
  faint: "#787880",

  gold: "#0e7c7b",
  teal: "#0e7c7b",
  tealSoft: "rgba(14,124,123,0.10)",
  tealBorder: "rgba(14,124,123,0.22)",
  accentWarm: "#c59436",
  ritualGold: "#c59436",
  ritualGoldBright: "#e5be67",
  ritualGoldSoft: "rgba(197,148,54,0.13)",
  ritualGoldBorder: "rgba(197,148,54,0.34)",
  primaryFill: "#0e7c7b",
  primaryPressed: "#0a5e5d",
  primaryBorder: "rgba(197,148,54,0.42)",
  primaryText: "#ffffff",
  secondaryFill: "rgba(255,255,255,0.90)",
  secondaryPressed: "rgba(14,124,123,0.10)",
  secondaryBorder: "rgba(14,124,123,0.18)",
  ghostFill: "rgba(255,255,255,0.46)",
  ghostPressed: "rgba(14,124,123,0.10)",
  ghostBorder: "rgba(14,124,123,0.22)",
  ghostText: "#3a5458",
  disabledFill: "rgba(120,120,128,0.12)",
  disabledBorder: "rgba(60,60,67,0.14)",
  disabledText: "#5c5c63",
  surfaceCard: "rgba(255,255,255,0.90)",

  line: "rgba(14,42,46,0.065)",
  frame: "rgba(0,0,0,0.07)",
  softBorder: "rgba(14,124,123,0.11)",

  navFill: "rgba(255,255,255,0.78)",
  lockedFill: "rgba(14,42,46,0.04)",
  lockedQ: "rgba(14,42,46,0.30)",

  tabbarFill: "rgba(255,255,255,0.88)",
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

  glassTint: "rgba(255,255,255,0.76)",
  glassTintSheet: "rgba(255,255,255,0.88)",
  glassHairline: "rgba(14,124,123,0.09)",
};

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

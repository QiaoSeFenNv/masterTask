/**
 * 主题色：只有一个主题——明亮（Apple 浅色）。
 *
 * 以前是深空（深蓝底 + 浅字），现在换成 Apple 浅色：白底 + 深字 +
 * 系统蓝强调色。别的模块 require 一次，拿到的是同一个对象；
 * apply() 永远铺浅色。
 */

/** 明亮（唯一主题，Apple 浅色） */
var LIGHT = {
  name: "明亮",
  bg: "#ffffff",
  bgTop: "#ffffff",
  bgMid: "#fbfbfc",
  bgBottom: "#f5f5f7",

  text: "#1c1c1e",
  body: "#3c3c43",
  bodyBright: "#000000",
  muted: "#636366",
  faint: "#787880",

  gold: "#007aff",
  accentWarm: "#b8841f",
  primaryFill: "#007aff",
  primaryText: "#ffffff",
  secondaryFill: "rgba(255,255,255,0.88)",
  secondaryBorder: "rgba(60,60,67,0.10)",
  disabledFill: "rgba(120,120,128,0.12)",
  disabledBorder: "rgba(60,60,67,0.14)",
  disabledText: "#5c5c63",
  surfaceCard: "rgba(255,255,255,0.86)",

  line: "rgba(0,0,0,0.06)",
  frame: "rgba(0,0,0,0.07)",
  softBorder: "rgba(0,0,0,0.055)",

  navFill: "rgba(255,255,255,0.75)",
  lockedFill: "rgba(0,0,0,0.04)",
  lockedQ: "rgba(0,0,0,0.30)",

  tabbarFill: "rgba(255,255,255,0.85)",
  sheetFill: "#ffffff",
  toastFill: "#1c1c1e",
  toastText: "#ffffff",
  scrim: "#000000",

  packTop: "#faf8f5",
  packMid: "#ffffff",
  packBottom: "#f0ede8",

  idleInner: "rgba(0,122,255,0.10)",
  idleQ: "rgba(0,122,255,0.50)",
  idleRule: "rgba(0,122,255,0.25)",
  idleBtn: "rgba(0,122,255,0.08)",
  closeFill: "rgba(0,0,0,0.06)",

  glassTint: "rgba(255,255,255,0.72)",
  glassTintSheet: "rgba(255,255,255,0.85)",
  glassHairline: "rgba(0,0,0,0.08)",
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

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
  bgMid: "#f7f7f9",
  bgBottom: "#f2f2f7",
  bgSoft: "#f7f7f9",

  text: "#1c1c1e",
  body: "#3c3c43",
  bodyBright: "#000000",
  muted: "#8e8e93",
  faint: "#aeaeb2",

  gold: "#007aff",
  goldDeep: "#0051d5",
  purple: "#5856d6",
  onGold: "#ffffff",

  line: "rgba(0,0,0,0.08)",
  frame: "rgba(0,0,0,0.12)",
  softFill: "rgba(0,0,0,0.04)",
  softBorder: "rgba(0,0,0,0.08)",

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

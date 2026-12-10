/**
 * 主题色：只有一个主题——静谧深空。
 *
 * 以前有晨雾 / 晴空 / 深空三套 + 手动循环 + 按时间切换，
 * 现在只保留深空，不再切换。别的模块 require 一次，拿到的是同一个对象；
 * apply() 永远铺深空。
 */

/** 静谧深空（唯一主题） */
var NIGHT = {
  name: "静谧深空",
  bg: "#070b16",
  bgTop: "#070b16",
  bgMid: "#091020",
  bgBottom: "#0b1220",
  bgSoft: "#0e1526",

  text: "#eef2fb",
  body: "#b3bdd4",
  bodyBright: "#dce3f3",
  muted: "#8590a8",
  faint: "#5d6880",

  gold: "#e8dcc8",
  goldDeep: "#cbb89a",
  purple: "#a9b6d6",
  onGold: "#1a1420",

  line: "rgba(200,218,255,0.08)",
  frame: "rgba(226,232,255,0.16)",
  softFill: "rgba(160,190,255,0.05)",
  softBorder: "rgba(170,200,255,0.09)",

  navFill: "rgba(255,255,255,0.06)",
  lockedFill: "rgba(255,255,255,0.025)",
  lockedQ: "rgba(255,255,255,0.14)",

  tabbarFill: "rgba(6,10,20,0.88)",
  sheetFill: "#17121f",
  toastFill: "#241d2e",
  toastText: "#f2f5fd",
  scrim: "#000000",

  packTop: "#1b2440",
  packMid: "#111a2c",
  packBottom: "#080d18",

  idleInner: "rgba(232,220,200,0.20)",
  idleQ: "rgba(232,220,200,0.55)",
  idleRule: "rgba(232,220,200,0.3)",
  idleBtn: "rgba(232,220,200,0.10)",
  closeFill: "rgba(232,220,200,0.12)",
};

/** 对外暴露的就是这个对象，apply() 原地改键，所有引用自动跟着变 */
var theme = { phase: "night" };

function apply() {
  var keys = Object.keys(NIGHT);
  for (var i = 0; i < keys.length; i++) {
    theme[keys[i]] = NIGHT[keys[i]];
  }
  theme.phase = "night";
  return theme;
}

/* 启动时按深空铺一遍。 */
apply();

module.exports = theme;
module.exports.apply = apply;
module.exports.PALETTES = { night: NIGHT };

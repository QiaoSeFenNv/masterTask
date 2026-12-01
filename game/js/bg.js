/**
 * 背景模式：只手动切换，不跟时间自动变。
 *
 * 点一下按钮按 晨雾 → 晴空 → 深空 → 晨雾 循环，
 * 选择存本地（wx.setStorageSync），下次进来还是这个模式。
 *
 * 默认深空。以前存的“自动”不再认，读到就当深空。
 */

var dayphase = require("./dayphase.js");
var theme = require("./theme.js");
var env = require("./env.js");

var KEY = "roles_bg_mode";

/** 循环顺序就是这个数组的顺序；没有“自动”，只手动 */
var MODES = [dayphase.MORNING, dayphase.MIDDAY, dayphase.NIGHT];

var LABELS = {};
LABELS[dayphase.MORNING] = "晨雾";
LABELS[dayphase.MIDDAY] = "晴空";
LABELS[dayphase.NIGHT] = "深空";

var mode = null; // 懒加载：第一次用时才读存储

function readStored() {
  var w = env.getWx();
  if (!w || typeof w.getStorageSync !== "function") return "";
  try {
    return String(w.getStorageSync(KEY) || "");
  } catch (e) {
    return "";
  }
}

function writeStored(m) {
  var w = env.getWx();
  if (!w || typeof w.setStorageSync !== "function") return;
  try {
    w.setStorageSync(KEY, m);
  } catch (e) {
    /* 存不进去就只影响下次启动，不影响本次 */
  }
}

function load() {
  var saved = readStored();
  mode = MODES.indexOf(saved) >= 0 ? saved : dayphase.NIGHT;
  return mode;
}

function current() {
  if (!mode) load();
  return mode;
}

/** 现在该画哪套：就是手动选的那套，不看钟 */
function resolve() {
  return current();
}

/** 把主题切到当前模式对应的配色 */
function apply() {
  theme.apply(resolve());
  return theme.phase;
}

/** 点一下：往后挪一格并记住 */
function cycle() {
  var i = MODES.indexOf(current());
  mode = MODES[(i + 1) % MODES.length];
  writeStored(mode);
  apply();
  return mode;
}

/** 按钮上的字：就是那套的名字 */
function label() {
  return LABELS[current()] || "深空";
}

/** 测试用：直接指定模式 */
function setMode(m) {
  mode = MODES.indexOf(m) >= 0 ? m : dayphase.NIGHT;
  writeStored(mode);
  apply();
  return mode;
}

module.exports = {
  MODES: MODES,
  LABELS: LABELS,
  current: current,
  resolve: resolve,
  apply: apply,
  cycle: cycle,
  label: label,
  setMode: setMode,
};

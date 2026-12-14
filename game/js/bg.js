/**
 * 背景模式：只有一个主题——明亮（Apple 浅色），不再切换。
 *
 * 以前点按钮按 晨雾 → 晴空 → 深空 循环并存本地，
 * 现在只保留明亮。cycle()/setMode() 保留为空操作（恒为明亮），
 * 免得旧调用方报错；label() 恒为“明亮”。
 */

var theme = require("./theme.js");

function current() { return "light"; }

/** 现在该画哪套：永远是明亮 */
function resolve() { return "light"; }

/** 把主题切到明亮 */
function apply() {
  theme.apply();
  return "light";
}

/** 以前是点一下往后挪一格；现在只有一个主题，什么都不做 */
function cycle() {
  apply();
  return "light";
}

/** 按钮上的字：恒为明亮 */
function label() {
  return "明亮";
}

/** 测试用：直接指定模式；现在只认明亮 */
function setMode() {
  apply();
  return "light";
}

module.exports = {
  MODES: ["light"],
  LABELS: { light: "明亮" },
  current: current,
  resolve: resolve,
  apply: apply,
  cycle: cycle,
  label: label,
  setMode: setMode,
};

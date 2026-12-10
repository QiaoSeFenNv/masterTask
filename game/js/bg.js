/**
 * 背景模式：只有一个主题——深空，不再切换。
 *
 * 以前点按钮按 晨雾 → 晴空 → 深空 循环并存本地，
 * 现在只保留深空。cycle()/setMode() 保留为空操作（恒为深空），
 * 免得旧调用方报错；label() 恒为“深空”。
 */

var theme = require("./theme.js");

function current() { return "night"; }

/** 现在该画哪套：永远是深空 */
function resolve() { return "night"; }

/** 把主题切到深空 */
function apply() {
  theme.apply();
  return "night";
}

/** 以前是点一下往后挪一格；现在只有一个主题，什么都不做 */
function cycle() {
  apply();
  return "night";
}

/** 按钮上的字：恒为深空 */
function label() {
  return "深空";
}

/** 测试用：直接指定模式；现在只认深空 */
function setMode() {
  apply();
  return "night";
}

module.exports = {
  MODES: ["night"],
  LABELS: { night: "深空" },
  current: current,
  resolve: resolve,
  apply: apply,
  cycle: cycle,
  label: label,
  setMode: setMode,
};

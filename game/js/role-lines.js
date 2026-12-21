/**
 * 希腊弹测试 2 位角色的客户端台词与今日任务表（文案-v2：一句话 / 今日任务 / 专属句）。
 * 专属句（motto）仅出现在今日页翻面卡背下半留白区；今日页任务区、图鉴详情与抽卡环统一卡背均不展示。
 */

var LINES = {
  athena: {
    pronoun: "她",
    line: "别光在脑子里想了，真动手干一件。",
    task: "拿张纸中间画条竖线，花5分钟把最近烦心的事分两边列出来。左边写“我自己动手能改的”，右边写“管不了的”。写完把右边撕下来扔进垃圾桶，从左边挑一件以前没试过的，比如直接打电话砍价，或者一个人去吃家没去过的馆子，今晚9点前办完。",
    motto: "",
    reveal: "「别光在脑子里想了，真动手干一件。」",
    today: "别光在脑子里想了，真动手干一件。",
  },
  psycheeros: {
    pronoun: "他们",
    line: "心里挑个人，今天的事就当做给他看。",
    task: "心里选定一个人，暗恋的、前任、讨厌的或者偶像都行。再挑一件一直拖着没办的正事，比如背完30个单词、跑够3公里，或者把放了好久的方案写完。今晚睡前弄完，别发朋友圈，也别让他知道。",
    motto: "For the one who doesn't know. 心有所向，行有所往。",
    reveal: "「心里挑个人，今天的事就当做给他看。」",
    today: "心里挑个人，今天的事就当做给他看。",
  },
};

function of(roleOrId) {
  var id = typeof roleOrId === "string" ? roleOrId : roleOrId && roleOrId.id;
  if (!id || !Object.prototype.hasOwnProperty.call(LINES, id)) return null;
  return LINES[id];
}

function lineOf(roleOrId) {
  var item = of(roleOrId);
  return item ? (item.line || item.today || "") : "";
}

function taskOf(roleOrId) {
  var item = of(roleOrId);
  return item ? (item.task || "") : "";
}

function mottoOf(roleOrId) {
  var item = of(roleOrId);
  return item ? (item.motto || "") : "";
}

function revealOf(roleOrId) {
  var item = of(roleOrId);
  return item ? item.reveal : "";
}

function todayOf(roleOrId) {
  var item = of(roleOrId);
  return item ? (item.line || item.today || "") : "";
}

// 希腊弹测试 2 位角色暂未生成小传视频；无视频不显示长按提示。
var VIDEO_ROLE_IDS = {};

function hasVideo(roleOrId) {
  var id = roleOrId && typeof roleOrId === "object" ? roleOrId.id : roleOrId;
  return Boolean(id && VIDEO_ROLE_IDS[id]);
}

function pronounOf(roleOrId) {
  var item = of(roleOrId);
  return (item && item.pronoun) || "这位";
}

function videoHintOf(roleOrId) {
  if (!hasVideo(roleOrId)) return "";
  return "长按3秒，看看" + pronounOf(roleOrId) + "动起来";
}

module.exports = {
  LINES: LINES,
  of: of,
  lineOf: lineOf,
  taskOf: taskOf,
  mottoOf: mottoOf,
  revealOf: revealOf,
  todayOf: todayOf,
  pronounOf: pronounOf,
  videoHintOf: videoHintOf,
  hasVideo: hasVideo,
  VIDEO_ROLE_IDS: VIDEO_ROLE_IDS,
};

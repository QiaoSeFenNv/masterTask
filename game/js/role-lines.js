/**
 * 希腊弹测试 2 位角色的客户端台词与今日任务表（文案-v2：一句话 / 今日任务 / 专属句）。
 * 专属句（motto）文案保留在数据表中（已固化进专属卡背整图），前端不再以代码叠字方式绘制。
 */

var LINES = {
  athena: {
    pronoun: "她",
    line: "别光在脑子里想了，真动手干一件。",
    task: "把最近拖着没办的一件事写下来，今晚九点前先动手做完第一步。",
    doneReply: "干得利落，今天替雅典娜记一功。",
    motto: "",
    reveal: "「别光在脑子里想了，真动手干一件。」",
    today: "别光在脑子里想了，真动手干一件。",
  },
  psycheeros: {
    pronoun: "他们",
    line: "心里挑个人，今天的事就当做给他看。",
    task: "心里选定一个人，今晚睡前默默做完一件拖了很久的正事，别发朋友圈。",
    doneReply: "心里那盏灯亮了一点，今天算没白过。",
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

function doneReplyOf(roleOrId) {
  var item = of(roleOrId);
  return item ? (item.doneReply || "今天这一小步，算数了。") : "今天这一小步，算数了。";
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
  doneReplyOf: doneReplyOf,
  mottoOf: mottoOf,
  revealOf: revealOf,
  todayOf: todayOf,
  pronounOf: pronounOf,
  videoHintOf: videoHintOf,
  hasVideo: hasVideo,
  VIDEO_ROLE_IDS: VIDEO_ROLE_IDS,
};

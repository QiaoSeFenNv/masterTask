/** 共用希腊 18 卡立意：今日/揭晓台词与任务不再维护第二份名单。 */
var roles = require("../data/roles.js").roles;
var LINES = {};
roles.forEach(function (role) {
  LINES[role.id] = {
    pronoun: role.pronoun || "这位",
    line: role.tagline,
    task: role.trait,
    doneReply: role.id === "athena" ? "干得利落，今天替雅典娜记一功。" :
      (role.id === "psycheeros" ? "心里那盏灯亮了一点，今天算没白过。" : "今天这一步，给自己记下了。"),
    // The existing share poster uses Psyche's bilingual signature only.
    // All detail-sheet mottos live on the shared role records.
    motto: role.id === "psycheeros" ? role.motto : "",
    reveal: "「" + role.tagline + "」",
    today: role.tagline,
  };
});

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

// 希腊 18 卡未配置小传视频；无视频不显示长按提示。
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
  DETAIL_HINT: "按住看反光 · 点一下看大图",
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

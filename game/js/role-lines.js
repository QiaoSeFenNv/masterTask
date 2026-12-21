/**
 * 希腊弹测试 2 位角色的客户端台词表（揭晓瞬间 + 今日页一句）。
 * 借心动与清醒对照：爱不是占有，借暗恋成长向。
 */

var LINES = {
  athena: {
    pronoun: "她",
    reveal: "「心动不用躲，但也别丢了章法。今天先替你把脑子理清楚。」",
    today: "「喜欢一个人很好，但别把时间全耗在猜消息上，先把自己手头的事办漂亮。」",
  },
  psycheeros: {
    pronoun: "他们",
    reveal: "「提着灯靠过去，不是为了把谁留住，是想借这点光走得更稳。」",
    today: "「爱不是攥紧不放，把今天那点暗暗的心动，换成让自己更勇敢的一小步吧。」",
  },
};

function of(roleOrId) {
  var id = typeof roleOrId === "string" ? roleOrId : roleOrId && roleOrId.id;
  if (!id || !Object.prototype.hasOwnProperty.call(LINES, id)) return null;
  return LINES[id];
}

function revealOf(roleOrId) {
  var item = of(roleOrId);
  return item ? item.reveal : "";
}

function todayOf(roleOrId) {
  var item = of(roleOrId);
  return item ? item.today : "";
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
  revealOf: revealOf,
  todayOf: todayOf,
  pronounOf: pronounOf,
  videoHintOf: videoHintOf,
  hasVideo: hasVideo,
  VIDEO_ROLE_IDS: VIDEO_ROLE_IDS,
};

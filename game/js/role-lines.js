/**
 * 九位角色的客户端台词表（揭晓瞬间 + 今日页一句）。
 * 放在客户端独立维护，不改动 shared/roles.json 与服务端契约。
 */

var LINES = {
  shenhuo: {
    pronoun: "她",
    reveal: "「急啥，再等半分钟，闻见味了再动。」",
    today: "「中午别凑合，哪怕煮碗面，水开了再下。」",
  },
  bailu: {
    pronoun: "她",
    reveal: "「刚给小绿剪了片叶子，道完歉心里还有点虚。」",
    today: "「赶路的时候顺手瞅一眼绿化带，就当歇脚了。」",
  },
  guyishun: {
    pronoun: "他",
    reveal: "「快门先放着，我在这路口站一小时了，光快挪过来了。」",
    today: "「今天手机相册别狂按，留一张真正想拍的就行。」",
  },
  shenmo: {
    pronoun: "他",
    reveal: "「别扔那张小票，背面还能写两句。」",
    today: "「有句憋着没说的话，找张废纸写完揣兜里，挺管用的。」",
  },
  zhongjiu: {
    pronoun: "他",
    reveal: "「拿过来我听听……啧，不是坏了，就是走太急。」",
    today: "「拖着那件事别想做完，定个十分钟，响了就扔下。」",
  },
  gubei: {
    pronoun: "她",
    reveal: "「走啊，前面那条死胡同我一直怀疑能穿过去。」",
    today: "「下班别走老路了，早一个路口拐进去，迷路了算我的。」",
  },
  mowen: {
    pronoun: "她",
    reveal: "「他刚才说了一堆，你有没有注意，有句话他没说？」",
    today: "「进常去的那个地方，多扫两眼，看看少了什么没。」",
  },
  tieniu: {
    pronoun: "他",
    reveal: "「行了别喘了，再来最后一个——真最后一个。」",
    today: "「觉得撑不住的时候别马上停，再顶十秒，完了你骂我都行。」",
  },
  bairi: {
    pronoun: "她",
    reveal: "「拉开门就算开机了啊，别刚出场就垮着脸。」",
    today: "「遇到烦心事就当剧本写崩了，晚上写句狠点的谢幕词就行。」",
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

// 已生成小传视频的角色（2026-12-16 定：顾北/铁牛/白日不生成，无视频不显示长按提示）。
var VIDEO_ROLE_IDS = {
  shenhuo: true, bailu: true, guyishun: true,
  shenmo: true, zhongjiu: true, mowen: true,
};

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
  return "长按卡片，看看" + pronounOf(roleOrId) + "动起来";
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

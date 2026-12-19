/**
 * 童话弹 18 位正反派角色的客户端台词表（揭晓瞬间 + 今日页一句）。
 * 正派主角 9 位（偏明亮鲜活/日常直觉）+ 反派 9 位（偏冷幽默/边界感/反鸡汤）。
 */

var LINES = {
  // 正派主角 9 位
  alice: {
    pronoun: "她",
    reveal: "「兔子刚拐过去，你愣着干嘛，跟上啊！」",
    today: "「今天别太按套路来，看见有意思的岔路就进去瞅一眼。」",
  },
  snowwhite: {
    pronoun: "她",
    reveal: "「红苹果我先替你挡了，屋子顺手也能一起拾掇。」",
    today: "「今天对自己好一点，顺便把桌角那堆杂物清了呗。」",
  },
  thumbelina: {
    pronoun: "她",
    reveal: "「别看我小，风往哪边吹，我比高个子先感觉到。」",
    today: "「今天别光盯着大事烦，顺手留意一个小到容易漏掉的细节。」",
  },
  sleepingbeauty: {
    pronoun: "她",
    reveal: "「嗯……这就醒了？行吧，陪你过今天，但午休不能省。」",
    today: "「撑不住就眯十分钟，天塌不下来，真塌了睡醒再说。」",
  },
  cinderella: {
    pronoun: "她",
    reveal: "「别看表了，离十二点还早，先去把今天走漂亮。」",
    today: "「该干的活利落收尾，到了你的零点，谁喊也别加班了。」",
  },
  peaprincess: {
    pronoun: "她",
    reveal: "「垫了二十层被子我还是硌得慌——你今天也别将就。」",
    today: "「觉得哪儿不对劲就调一下，委屈自己不算懂事。」",
  },
  redhood: {
    pronoun: "她",
    reveal: "「红斗篷系好了！篮子你拎着，咱直奔目的地不绕弯。」",
    today: "「路上好看的花多着呢，瞄两眼就行，别忘了正事在哪头。」",
  },
  mermaid: {
    pronoun: "她",
    reveal: "「水底下太安静了，今天陪你上岸吹吹风、听听热闹。」",
    today: "「别光在心里排练，真想说的话今天开口讲出来，声音别白留着。」",
  },
  swan: {
    pronoun: "它",
    reveal: "「鸭棚里那些话我早不往心里去了，水这么宽，慢慢游就行。」",
    today: "「别急着跟旁边的人比进度，你本来就不在同一个赛道里。」",
  },

  // 反派 9 位
  rosequeen: {
    pronoun: "她",
    reveal: "「谁把白玫瑰种我园子里的？算了，今天先替你把碍事的清干净。」",
    today: "「磨磨蹭蹭最讨厌了，不想要的东西、不想接的锅，今天一刀切。」",
  },
  wolf: {
    pronoun: "他",
    reveal: "「嘘，别声张。大路留给老实人慢慢走，咱抄近道先到先挑。」",
    today: "「今天别傻干，能用巧劲十分钟解决的活，绝不苦熬一小时。」",
  },
  seawitch: {
    pronoun: "她",
    reveal: "「咯咯，想要点什么？别急着签字，先把你的价码摆桌面上。」",
    today: "「白忙活的事少接，今天每出的一份力，都得值回票价才行。」",
  },
  evilqueen: {
    pronoun: "她",
    reveal: "「魔镜说今天轮到你坐头把交椅——怎么，你还打算谦虚一下？」",
    today: "「别整天给别人当背景板了，今天头抬高点，怎么顺眼怎么来。」",
  },
  stepmother: {
    pronoun: "她",
    reveal: "「站直了。既然今天归我管，那些拖拖拉拉的毛病就都收一收。」",
    today: "「心软只会给自己添乱，今天该立的规矩立死，谁求情都不好使。」",
  },
  darkfairy: {
    pronoun: "她",
    reveal: "「请柬漏了我的名字？正好，省得我陪着演客套戏。」",
    today: "「谁惹你不痛快就别强撑笑脸，摆张冷脸出来，清净多了。」",
  },
  towerwitch: {
    pronoun: "她",
    reveal: "「门我从里头闩上了，外面吵死了，今天谁喊也别往下放梯子。」",
    today: "「觉得人际耗电就回你的高塔关门歇着，消息晚点回天塌不了。」",
  },
  bluebeard: {
    pronoun: "他",
    reveal: "「钥匙都在这儿，随便逛——不过，最里头那间屋子你可别乱开。」",
    today: "「跟谁都别急着掏心掏肺，留一扇上锁的小门，心里才稳当。」",
  },
  snowqueen: {
    pronoun: "她",
    reveal: "「吵死了，周围温度太高了。先冷静三秒，再决定今天怎么走。」",
    today: "「别跟着别人的情绪上头，把心跳降下来，冷着眼看反而最清楚。」",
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

// 童话弹 18 位角色暂未生成小传视频；无视频不显示长按提示。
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

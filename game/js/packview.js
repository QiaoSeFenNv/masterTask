/**
 * 开卡包过场：卡包展示 → 撕开 → 九张环形 → 翻一张 → 飞起落定 → 揭晓。
 *
 * 只画，不改状态。阶段推进（比如飞行结束自动确认落定）由 app 回调 store 的对应方法。
 */

var draw = require("./draw.js");
var theme = require("./theme.js");
var layout = require("./layout.js");
var pack = require("./pack.js");
var assets = require("./assets.js");
var animation = require("./animation.js");
var effects = require("./effects.js");
var pagReveal = require("./pag-reveal.js");
var pagTear = require("./pag-tear.js");
var tearTemplate = require("./pag-tear-template.js");
var tearStageLayout = require("./tear-stage-layout.js");
var packetSurface = require("./packet-surface.js");
var packMotion = require("./pack-motion.js");
var tearFlight = require("./tear-flight.js");
var tearFlightsCache = Object.create(null);
var EMPTY_FLIGHTS = [];
function tearFlightsFor(count) {
  var n = count > 0 ? count : 0;
  if (!n) return EMPTY_FLIGHTS;
  return tearFlightsCache[n] || (tearFlightsCache[n] = tearFlight.plan(n));
}

var W = layout.W;
var PAD = layout.PAD;

/* ---------------- 小工具 ---------------- */

function now() {
  return animation.now();
}

function since(anim) {
  return Math.max(0, now() - (anim.at || 0));
}

function fillRound(x, y, w, h, r, color) {
  var c = draw.getCtx();
  draw.roundRect(x, y, w, h, r);
  c.fillStyle = color;
  c.fill();
}

/** 取出翻开的那张角色（state 里只有 id） */
function pickedRolesOf(state) {
  var out = [];
  var picked = state.picked || [];
  var offer = state.offer || [];
  for (var i = 0; i < picked.length; i++) {
    for (var j = 0; j < offer.length; j++) {
      if (offer[j].id === picked[i]) {
        out.push(offer[j]);
        break;
      }
    }
  }
  return out;
}

/* ---------------- 卡背 / 卡面 ---------------- */

/** 卡背：图自带金框，不再另画内描边；图没到就用系列渐变兜底 */
function cardBack(x, y, w, h, r, series, alpha) {
  var c = draw.getCtx();
  var a = (alpha == null ? 1 : alpha) * c.globalAlpha;
  c.save();

  var img = assets.cardBack();
  // 翻面动画会把卡横向压扁，这时按比例裁切就变成「放大」了，得改成拉伸
  var iw = img ? img.width || img.naturalWidth || 0 : 0;
  var ih = img ? img.height || img.naturalHeight || 0 : 0;
  var fit = "cover";
  if (iw > 0 && ih > 0 && h > 0) {
    var want = w / h;
    var have = iw / ih;
    if (want / have < 0.85 || want / have > 1.18) fit = "stretch";
  }
  if (!draw.image(img, x, y, w, h, r, a, fit)) {
    // 兜底：还是原来那套渐变 + 中央菱形
    c.globalAlpha = a;
    draw.fillGradientRect(x, y, w, h, [series.top, series.mid, series.bottom], 160, r);
    var cx = x + w / 2;
    var cy = y + h / 2;
    var d = Math.min(w, h) * 0.2;
    c.beginPath();
    c.moveTo(cx, cy - d);
    c.lineTo(cx + d * 0.62, cy);
    c.lineTo(cx, cy + d);
    c.lineTo(cx - d * 0.62, cy);
    c.closePath();
    c.fillStyle = series.accent;
    c.globalAlpha = a * 0.5;
    c.fill();
  }

  c.restore();
}

/** 卡面：角色立绘 + 渐变兜底 + 边框 */
var cardFace = require("./cardface.js").paint;

/* ---------------- 阶段一：卡包展示 ---------------- */

/** A shared packet surface for the picker and its movement into the tear stage. */
function paintSeriesPacket(s, rect, opacity, labelOpacity, flipP) {
  var c=draw.getCtx();c.save();c.globalAlpha=opacity;
  flipP = flipP || 0;
  var pose = packMotion.sample(s.id);
  if (flipP !== 0) {
    paintFlippedPacket(c, assets.pack(s.id), rect, s, flipP, {pose: pose});
  } else {
    packetSurface.draw(c,assets.pack(s.id),rect,s,{pose:pose});
  }
  var cx=rect.x+rect.w/2,alpha=opacity*labelOpacity;
  if (alpha > 0) {
    draw.text(s.name,cx,rect.y+rect.h+22,{size:15,weight:"600",serif:true,color:theme.text,align:"center",alpha:alpha});
    draw.text(s.desc,cx,rect.y+rect.h+41,{size:9.5,color:theme.bodyBright,align:"center",alpha:alpha});
  }
  c.restore();
}
function seriesRect(vp, index, at) {
  var gap=12,count=pack.SERIES.length,w=(layout.innerW()-gap*(count-1))/count;
  var h=Math.min(w*packetSurface.HEIGHT/packetSurface.WIDTH,Math.max(64,layout.contentH(vp)-130));
  w=h*packetSurface.WIDTH/packetSurface.HEIGHT;
  var left=(W-w*count-gap*(count-1))/2;
  return {x:left+index*(w+gap),y:layout.contentTop(vp)+68+(packMotion.reduced()?0:Math.sin(at/2600+index)*2),w:w,h:h};
}
function renderSeriesPick(vp, state, options) {
  options = options || {};
  var zones = [], top = layout.contentTop(vp);
  var opacity = (options.opacity == null ? 1 : options.opacity) * draw.getCtx().globalAlpha;
  var at = options.at == null ? now() : options.at;
  draw.text("今天的卡包", W/2, top+6, {size:15,weight:"600",color:theme.text,align:"center",alpha:opacity});
  draw.text("撕开看今天是谁", W/2, top+28, {size:11,color:theme.muted,align:"center",alpha:opacity});
  pack.SERIES.forEach(function(s,i) {
    if (s.id === options.skip) return;
    var rect = seriesRect(vp,i,at);
    paintSeriesPacket(s,rect,opacity,1,packFlipOf(state.anim));
    // The foil pouch and its caption are one selectable option.
    zones.push({id:"series",seriesId:s.id,rect:{x:rect.x,y:rect.y,w:rect.w,h:rect.h+48}});
  });
  return {zones:zones,contentH:layout.contentH(vp)};
}
function renderOpening(vp, state, anim) {
  packMotion.leave();
  var at = anim.at, s = pack.seriesOf(anim.series), index = pack.SERIES.indexOf(s);
  renderSeriesPick(vp,state,{skip:s.id,at:at,opacity:animation.tween(1,0,at,280,"outCubic")});
  var from = seriesRect(vp,index,at);
  var target = pack.tearRect(layout.contentTop(vp),vp);
  var rect = {x:animation.tween(from.x,target.x,at,pack.OPEN_MS,"inOutCubic"),
    y:animation.tween(from.y,target.y,at,pack.OPEN_MS,"inOutCubic"),
    w:animation.tween(from.w,target.w,at,pack.OPEN_MS,"inOutCubic"),
    h:animation.tween(from.h,target.h,at,pack.OPEN_MS,"inOutCubic")};
  paintSeriesPacket(s,rect,1,animation.tween(1,0,at+160,260,"outCubic"));
  return {zones:[],contentH:layout.contentH(vp)};
}

/* ---------------- 阶段二：撕开 ---------------- */

// 撕口是一条干净的横线：不画锯齿，也不画毛边纤维。

/**
 * 撕开这一阶段**等玩家自己划**，不再按时间自动跑完。
 *
 * 在包面任意位置、任意方向划动都有效，位移推进封口剥离。
 * 累计到原来的距离才撕通，松手保持原有回弹；不要求对齐封口。
 *
 * 之前那个版本把上半张绕撕口转了 35°，看起来像翻书页而不是撕纸，
 * 所以这里改成：已经撕下来的那一条**整条抬起来**跟着手指走，
 * 撕通之后再飘走 —— 全程只有一个平移，没有任何旋转。
 */
var tearGlowStopsCache = {};
function tearGlowStops(color) {
  return tearGlowStopsCache[color] || (tearGlowStopsCache[color] = [[0, color], [1, "rgba(0,0,0,0)"]]);
}

function renderTear(vp, state, anim) {
  var zones = [];
  var top = layout.contentTop(vp);
  var p = pack.clamp01(anim.p || 0); // 撕口走过包口全长的比例
  var fin = anim.doneAt ? pack.clamp01((now() - anim.doneAt) / (anim.finishMs || pack.TEAR_FINISH_MS)) : 0;
  var paperP = anim.doneAt ? animation.progress(anim.doneAt, pack.TEAR_FINISH_MS) : 0;
  var s = pack.seriesOf(anim.series);
  var c = draw.getCtx();
  var opacity = c.globalAlpha;

  var packet = pack.tearRect(top,vp);
  var w = packet.w;
  var h = packet.h;
  var cx = W / 2;
  var x0 = packet.x;
  var y0 = packet.y;
  var cw = w;
  var ch = h;
  var exit = tearFlight.packet(fin);

  // 从真正的封口剥离；起手位置无需与它对齐，闭合时不画撕线。
  var seamY = y0 + packetSurface.SEAM * packet.h / packetSurface.HEIGHT;
  var direction = anim.tearDirection === -1 ? -1 : 1;
  var seed = (s.id.charCodeAt(0) || 1) * 0.37;
  var tearX = x0 + cw * (direction > 0 ? p : 1-p);
  var tornLeft = direction > 0 ? x0 : tearX;
  var tornRight = direction > 0 ? tearX : x0+cw;

  // Cards leave the mouth separately, then converge on the unchanged ring slots.
  if (fin > 0) {
    var flights = tearFlightsFor(state && state.offer ? state.offer.length : 0);
    var localPacket = { x: packet.x, y: packet.y - top, w: packet.w, h: packet.h };
    for (var fi = 0; fi < flights.length; fi++) {
      var frame = tearFlight.sample(flights[fi], fin, localPacket);
      if (frame.opacity <= 0) continue;
      c.save(); c.translate(frame.x, top + frame.y); c.rotate(frame.rotation * Math.PI / 180);
      c.scale(frame.scaleX, frame.scaleY); c.globalAlpha *= frame.opacity;
      cardBack(-46, -69, 92, 138, 9, s, 1); c.restore();
    }
    var mouth = {x:x0,y:seamY-6,w:cw,h:12};
    effects.halo(mouth, s.accent, Math.sin(paperP * Math.PI) * 0.10);
    effects.burst(mouth, paperP, s.accent, seed, 6);
  }

  /* 撕口后面那团光：外景已经整页铺好了（见 backdrop.js），这里只补系列色 */
  if (typeof c.createRadialGradient === "function") {
    var gx = x0 + cw * (direction > 0 ? 0.5*p : 1-0.5*p);
    var rad = 140 + p * 70;
    c.save();
    c.globalAlpha = opacity * (0.02 + p * 0.06) * exit.opacity;
    if (typeof draw.radialGradient === "function" && typeof c.translate === "function" && typeof c.scale === "function") {
      c.translate(gx, seamY);
      c.scale(rad, rad);
      c.fillStyle = draw.radialGradient(0, 0, 0, 0, 0, 1, tearGlowStops(s.accent));
      c.fillRect(-gx / rad, (top - 40 - seamY) / rad, W / rad, 440 / rad);
    } else {
      var g = c.createRadialGradient(gx, seamY, 0, gx, seamY, rad);
      g.addColorStop(0, s.accent);
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.fillRect(0, top - 40, W, 440);
    }
    c.restore();
  }

  /** 有生成图就贴图，没有就退回渐变；还没撕时可以 3D 翻面看背面封条 */
  var flipP = packFlipOf(anim);
  var pose = packMotion.sample(s.id);
  var bodyOpts = {shadow:false,pose:pose,softTilt:false};
  function body(img) {
    if (p <= 0 && (flipP !== 0 || (anim.flipTo || 0) !== 0)) {
      paintFlippedPacket(c, img, packet, s, flipP, bodyOpts);
      return;
    }
    packetSurface.draw(c,img,packet,s,bodyOpts);
  }

  var img = assets.pack(s.id);

  // 只旋转还连着的包身；已撕下的纸条在这个作用域外保持平移。
  c.save();
  c.translate(cx, y0 + ch / 2 + exit.drop);
  c.rotate((anim.tilt || 0) * Math.PI / 180);
  c.scale(exit.scale,exit.scale);
  c.translate(-cx, -(y0 + ch / 2));
  c.globalAlpha *= exit.opacity;
  packetSurface.draw(c,img,packet,s,{shadowOnly:true,tilt:anim.tilt || 0});

  if (p > 0) packetSurface.interior(c,{x:x0-5,y:seamY-20,w:w+10,h:40},s,Math.min(1,p*2));
  if (p <= 0) {
    body(img);
  } else {
  /* --- 撕口以下：完整留着 --- */
  c.save();
  c.beginPath();
  c.moveTo(x0, seamY);
  c.lineTo(x0 + cw, seamY);
  c.lineTo(x0 + cw, y0 + ch);
  c.lineTo(x0, y0 + ch);
  c.closePath();
  c.clip();
  body(img);
  c.restore();

  /* --- 撕口以上、还没撕到的那一段（右边）：也留着 --- */
  if (p < 1) {
    c.save();
    c.beginPath();
    var keepLeft = direction > 0 ? tearX : x0;
    var keepRight = direction > 0 ? x0+cw : tearX;
    c.moveTo(keepLeft,y0-2);c.lineTo(keepRight,y0-2);
    c.lineTo(keepRight,seamY);
    c.lineTo(keepLeft,seamY);
    c.closePath();
    c.clip();
    body(img);
    c.restore();
  }

  }

  /* --- 留在包上的那侧撕口：一条发亮的横线 --- */
  if (p > 0.02) {
    var edgeA = Math.cos(((p - 0.02) / 0.98) * Math.PI * 0.5); // 越接近撕通越淡
    c.save();
    c.globalAlpha = opacity * Math.max(0.12, edgeA) * 0.34;
    c.strokeStyle = s.accent;
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(tornLeft,seamY);
    c.lineTo(tornRight,seamY);
    c.stroke();
    c.restore();
  }

  c.restore();

  /* --- 已经撕下来的那一条：整条抬起来，跟着手指往右上方走 --- */
  if (p > 0) {
    var dx = (6 + p * 22) * direction; // 与横向拉扯方向一致，纸条不旋转
    var dy = -4 - p * 16 - paperP * 90; // 往上飘
    var a = opacity * (1 - paperP) * (1 - p * 0.05);

    c.save();
    c.globalAlpha = a;
    c.translate(dx, dy);
    c.beginPath();
    c.moveTo(tornLeft,y0-2);
    c.lineTo(tornRight,y0-2);
    c.lineTo(tornRight,seamY);
    c.lineTo(tornLeft,seamY);
    c.closePath();
    c.clip();
    body(img);
    c.restore();
  }


  if (fin <= 0) {
    var hint = p <= 0.01 ? "划动卡包，撕开包装" : p < 1 ? "继续划开…" : "撕开了";
    draw.text(hint, W / 2, Math.min(y0 + ch + 32, layout.contentBottom(vp) - 14), {
      size: 12,
      color: theme.bodyBright,
      align: "center",
      alpha: opacity * exit.opacity,
    });
  }

  return { zones: zones, contentH: layout.contentH(vp) };
}

/** The complete transparent PAG packet replaces, rather than doubles, the Canvas packet. */
function renderTearFinish(vp, state, anim) {
  var top = layout.contentTop(vp);
  var s = pack.seriesOf(anim.series);
  var finish = animation.progress(anim.doneAt, anim.finishMs);
  if (anim.finishMode === "pag") {
    // 每帧按当前卡包矩形对齐舞台，卡包放大或窗口变化都不跳变。
    var rect = tearStageLayout.stageRect(pack.tearRect(top, vp), tearTemplate);
    rect.direction = anim.tearDirection || 1;
    if (pagTear.paint(draw.getCtx(), anim.doneAt, s, rect, finish)) {
      return {zones:[],contentH:layout.contentH(vp)};
    }
  }
  return renderTear(vp, state, anim);
}

/* ---------------- 阶段三：环形九张 ---------------- */

/**
 * 环的角度完全由玩家拖动决定（state.ringSpin），不自动转。
 * 试过一圈 36 秒的慢速流转，用户说不要旋转，只要上下浮动。
 */
function spinOf(state) {
  return (state && state.ringSpin) || 0;
}

var ringStarts = new WeakMap();
/** 漂浮和摇摆一直不停；渲染、点选和起飞共用同一组位置。 */
function ringOf(state, top, time) {
  var anim = state.anim || {}, start = ringStarts.get(state);
  if (anim.kind === "ring" && (!start || start.anim !== anim)) {
    start = { anim: anim, at: anim.at || 0 };
    ringStarts.set(state, start);
  }
  var elapsed = Math.max(0, (time == null ? now() : time) - (start ? start.at : anim.at || 0));
  var reduced = packMotion.reduced();
  // 漂浮的时间不停在走（从 t=0 起，和飞入落点同一相位，不会跳变）。
  var list = pack.ring(state.offer.length, spinOf(state), top, elapsed);
  if (reduced) {
    for (var i = 0; i < list.length; i++) {
      var slot = list[i];
      slot.y = top + pack.RING.cyOff + Math.cos(slot.a) * pack.RING.ry;
      slot.bob = 0;
    }
  }
  return list;
}

/** 某张已点开的牌翻面进度 0..1 */
/** 卡包厚度分布 t(y)：对齐 packet-surface.js 的上下封口压边（上 0~22.24、下 250.2~278）与撕口（46.5）。
    最大总厚度 8，上下封口平压 0.9（上 0~21、下 250~278），肩部 24/23 单位内以 smoothstep 展开到装卡区 6，
    装卡区 45~227（182 单位，贴合 2:3 角色卡高度）缓鼓至 8，90° 时呈对称薄封口+鼓卡腹轮廓。 */
var PACK_T_SEAL = 0.9;
var PACK_T_CARD = 6.0;
var PACK_T_MAX = 8.0;
var PACK_CORNER_R = 5; // 与 packet-surface.js face() 圆角一致
function packThickness(y) {
  var u;
  if (y <= 21) return PACK_T_SEAL;
  if (y < 45) { u = (y - 21) / 24; return PACK_T_SEAL + (PACK_T_CARD - PACK_T_SEAL) * u * u * (3 - 2 * u); }
  if (y <= 227) { var sn = Math.sin(Math.PI * (y - 45) / 182); return PACK_T_CARD + (PACK_T_MAX - PACK_T_CARD) * sn * sn; }
  if (y < 250) { u = (250 - y) / 23; return PACK_T_SEAL + (PACK_T_CARD - PACK_T_SEAL) * u * u * (3 - 2 * u); }
  return PACK_T_SEAL;
}
/** 与 packet-surface.js 二次贝塞尔圆角一致的水平内缩量，消除倾斜角顶底尖刺。 */
function packCornerInset(y, h) {
  var r = PACK_CORNER_R, t;
  if (y < r) { t = 1 - Math.sqrt(Math.max(0, y) / r); return r * t * t; }
  if (y > h - r) { t = 1 - Math.sqrt(Math.max(0, h - y) / r); return r * t * t; }
  return 0;
}
// 非均匀采样：精确命中圆角、封口金线、双肩部 S 曲线与卡腹顶点，兼顾平滑与轻量。
var PACK_SIDE_YS = [
  0, 1, 2.5, 5, 13, 21,
  24, 27, 30, 33, 36, 39, 42, 45,
  58, 71, 84, 97, 110, 123, 136, 149, 162, 175, 188, 201, 214, 227,
  230, 233, 236, 239, 242, 245, 248, 250,
  262, 273, 275.5, 277, 278,
];
var PACK_THICKNESS_SAMPLES = PACK_SIDE_YS.map(packThickness);
var PACK_THICKNESS_NORM = PACK_THICKNESS_SAMPLES.map(function (t) { return t / PACK_T_MAX; });
var PACK_CORNER_INSETS = PACK_SIDE_YS.map(function (y) {
  return packCornerInset(y, packetSurface.HEIGHT || 278);
});
// 对称金属箔基底：两端贴合正反面深靛边缘色，内侧暗折面衬托中脊金属感；90° 封口落于中脊区，正反衔接无跳变。
var PACK_SIDE_BASE_STOPS = [
  [0.00, "#242240"],
  [0.18, "#464468"],
  [0.34, "#1A1B32"],
  [0.50, "#595B7E"],
  [0.66, "#1C1E36"],
  [0.82, "#48466C"],
  [1.00, "#252544"],
];
// 随视角平滑滑动的冷银紫金属高光（单位渐变，零每帧分配）。
var PACK_SIDE_SPEC_STOPS = [
  [0.00, "rgba(216,224,242,0)"],
  [0.32, "rgba(188,198,224,0.34)"],
  [0.50, "rgba(232,238,250,0.82)"],
  [0.68, "rgba(188,198,224,0.34)"],
  [1.00, "rgba(216,224,242,0)"],
];
// 纵向明暗：顶部微提亮匹配上封口靛蓝，y=0.08 处微压暗呼应封口折痕，底部压暗融入正反面 #100e11 暗底。
var PACK_SIDE_VERT_STOPS = [
  [0.00, "rgba(180,188,220,0.12)"],
  [0.08, "rgba(10,10,22,0.14)"],
  [0.14, "rgba(255,255,255,0.04)"],
  [0.42, "rgba(255,255,255,0.08)"],
  [0.68, "rgba(12,10,20,0)"],
  [0.88, "rgba(12,10,18,0.34)"],
  [1.00, "rgba(10,8,14,0.54)"],
];
/** 计算翻面时的刚性正交投影几何：
    侧边始终以 sideMid 对称展开 ±t(y)*sinθ/2，封口处与面片齐平无缝；
    整体轮廓（侧边外缘至面片远缘）在 0°→90°→180° 全程精确居中于 cx，90° 时零跳变。 */
function packFlipMetrics(rect, flipP) {
  var theta = flipP * Math.PI;
  var s = Math.sin(theta);
  var cosT = Math.cos(theta);
  var k = Math.abs(cosT);
  var front = flipP < 0.5;
  var sgn = front ? 1 : -1;
  var scale = rect.w / packetSurface.WIDTH;
  var hMax = 0.5 * PACK_T_MAX * scale;
  var hSeal = 0.5 * PACK_T_SEAL * scale;
  var halfFace = (rect.w / 2) * k;
  var d = (hMax - hSeal) * 0.5 * s;
  var sideMidOffset = -sgn * Math.max(0, halfFace - d);
  var faceShift = sideMidOffset + sgn * (halfFace + hSeal * s);
  return {
    theta: theta,
    s: s,
    cosT: cosT,
    k: k,
    front: front,
    sgn: sgn,
    scale: scale,
    hMax: hMax,
    hSeal: hSeal,
    halfFace: halfFace,
    sideMidOffset: sideMidOffset,
    faceShift: faceShift,
  };
}
/** 翻面时面片中心的水平偏移：让面片+侧边的整体轮廓居中不漂移。 */
function packFlipShift(rect, flipP) {
  return packFlipMetrics(rect, flipP).faceShift;
}
/** 翻面时的刚性卡包绘制（选包页与撕包页共用）：先画面片，再画对称剖面侧边。 */
function paintFlippedPacket(c, img, rect, series, flipP, baseOpts) {
  var m = packFlipMetrics(rect, flipP);
  var cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
  // 极近 90° 时面片宽度趋近 0，不再强钳 0.015 把薄封口撑宽。
  if (m.k >= 0.003) {
    var pose = baseOpts.pose;
    // 选包页按压拖翻时 hover softTilt 会横向压缩并斜切面片，造成与竖直侧边错位；
    // 翻起初段平滑衰减 rx/ry 到 0，静止（0°/180°）时完整保留 hover 倾斜。
    if (pose && baseOpts.softTilt !== false && m.s > 0 && (pose.rx || pose.ry)) {
      var tiltDamp = 1 - Math.min(1, m.s * 8);
      pose = { rx: pose.rx * tiltDamp, ry: pose.ry * tiltDamp, mx: pose.mx, my: pose.my, glow: pose.glow, reduced: pose.reduced };
    }
    var opts = {
      shadow: baseOpts.shadow,
      pose: pose,
      softTilt: baseOpts.softTilt,
      back: !m.front,
    };
    c.save();
    // 目标中心 (cx + faceShift, cy)，按 k 刚性压扁，再以原中心 (-cx, -cy) 对齐，避免 shift 被误缩为 (1-k)*shift。
    c.translate(cx + m.faceShift, cy);
    c.scale(m.k, 1); // 硬挺的箔袋只转不拉伸：不放大、不晃
    c.translate(-cx, -cy);
    packetSurface.draw(c, img, rect, series, opts);
    c.restore();
  }
  drawPackSide(c, rect, flipP, m);
}
/** 翻面时卡包的侧边（厚度）：对称剖面 ±t(y)*sinθ/2，90° 居中且过中点零跳变。
    三层金属着色：对称靛紫箔基底 + 随角滑动冷银高光 + 纵向明暗衔接顶底。 */
function drawPackSide(c, rect, flipP, m) {
  m = m || packFlipMetrics(rect, flipP);
  var s = m.s;
  if (s < 0.01) return;
  var maxW = 2 * m.hMax * s;
  if (!(maxW > 0.12)) return;
  var cx = rect.x + rect.w / 2;
  var sideMid = cx + m.sideMidOffset;
  var leftX = sideMid - m.hMax * s;
  // 仅在薄封口/肩部下端（与面片重叠不足处）向面片内微压 ≤0.35 设计单位，消除抗锯齿接缝透底；
  // 装卡区本身已自然覆叠于面片边缘、90° 时 halfFace=0，均自动归零，不偏移轮廓中线。
  var seamTuck = Math.min(0.35 * m.scale, m.halfFace) * s;
  var cornerFactor = m.sgn * m.scale * m.k;
  var ys = PACK_SIDE_YS, norms = PACK_THICKNESS_NORM, insets = PACK_CORNER_INSETS;
  var n = ys.length, i, halfN, ci, px, py, tuck;
  var hRatio = rect.h / (packetSurface.HEIGHT || 278);
  var sealNorm = PACK_T_SEAL / PACK_T_MAX;
  var specCenter = 0.5 + 0.24 * m.cosT;
  var specWidth = 0.38;
  var local = typeof draw.getCtx === "function" && c === draw.getCtx() &&
    typeof draw.gradient === "function" && typeof c.translate === "function" && typeof c.scale === "function";
  c.save();
  if (local) {
    // 始终使用正缩放 scale(maxW, 1) 避免负缩放 CTM，全部渐变复用单位缓存。
    var invMaxW = 1 / maxW;
    var seamTuckLocal = seamTuck * invMaxW;
    var cornerLocal = cornerFactor * invMaxW;
    c.translate(leftX, rect.y);
    c.scale(maxW, 1);
    c.beginPath();
    for (i = 0; i < n; i++) {
      halfN = 0.5 * norms[i];
      ci = insets[i] * cornerLocal;
      tuck = m.front ? 0 : Math.max(0, seamTuckLocal - 0.5 * (norms[i] - sealNorm));
      px = 0.5 + ci - halfN - tuck;
      py = ys[i] * hRatio;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    for (i = n - 1; i >= 0; i--) {
      halfN = 0.5 * norms[i];
      ci = insets[i] * cornerLocal;
      tuck = m.front ? Math.max(0, seamTuckLocal - 0.5 * (norms[i] - sealNorm)) : 0;
      px = 0.5 + ci + halfN + tuck;
      py = ys[i] * hRatio;
      c.lineTo(px, py);
    }
    c.closePath();
    c.fillStyle = draw.gradient(0, 0, 1, 0, PACK_SIDE_BASE_STOPS);
    c.fill();
    c.clip();
    c.save();
    c.translate(specCenter - specWidth * 0.5, 0);
    c.scale(specWidth, 1);
    c.fillStyle = draw.gradient(0, 0, 1, 0, PACK_SIDE_SPEC_STOPS);
    c.fillRect(0, 0, 1, rect.h);
    c.restore();
    var maxCornerLocal = PACK_CORNER_R * Math.abs(cornerLocal);
    var minLocalX = -seamTuckLocal - maxCornerLocal - 0.1;
    var spanLocalX = 1 + 2 * seamTuckLocal + 2 * maxCornerLocal + 0.2;
    c.scale(1, rect.h);
    c.fillStyle = draw.gradient(0, 0, 0, 1, PACK_SIDE_VERT_STOPS);
    c.fillRect(minLocalX, 0, spanLocalX, 1);
  } else {
    var halfScale = 0.5 * s * m.scale;
    c.beginPath();
    for (i = 0; i < n; i++) {
      tuck = m.front ? 0 : Math.max(0, seamTuck - (PACK_THICKNESS_SAMPLES[i] - PACK_T_SEAL) * halfScale);
      px = sideMid + insets[i] * cornerFactor - PACK_THICKNESS_SAMPLES[i] * halfScale - tuck;
      py = rect.y + ys[i] * hRatio;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    for (i = n - 1; i >= 0; i--) {
      tuck = m.front ? Math.max(0, seamTuck - (PACK_THICKNESS_SAMPLES[i] - PACK_T_SEAL) * halfScale) : 0;
      px = sideMid + insets[i] * cornerFactor + PACK_THICKNESS_SAMPLES[i] * halfScale + tuck;
      py = rect.y + ys[i] * hRatio;
      c.lineTo(px, py);
    }
    c.closePath();
    var grad = c.createLinearGradient(leftX, 0, leftX + maxW, 0);
    for (i = 0; i < PACK_SIDE_BASE_STOPS.length; i++) {
      grad.addColorStop(PACK_SIDE_BASE_STOPS[i][0], PACK_SIDE_BASE_STOPS[i][1]);
    }
    c.fillStyle = grad;
    c.fill();
    c.clip();
    var specX0 = leftX + (specCenter - specWidth * 0.5) * maxW;
    var specGrad = c.createLinearGradient(specX0, 0, specX0 + specWidth * maxW, 0);
    for (i = 0; i < PACK_SIDE_SPEC_STOPS.length; i++) {
      specGrad.addColorStop(PACK_SIDE_SPEC_STOPS[i][0], PACK_SIDE_SPEC_STOPS[i][1]);
    }
    c.fillStyle = specGrad;
    c.fillRect(specX0, rect.y, specWidth * maxW, rect.h);
    var vertGrad = c.createLinearGradient(0, rect.y, 0, rect.y + rect.h);
    for (i = 0; i < PACK_SIDE_VERT_STOPS.length; i++) {
      vertGrad.addColorStop(PACK_SIDE_VERT_STOPS[i][0], PACK_SIDE_VERT_STOPS[i][1]);
    }
    var padX = PACK_CORNER_R * Math.abs(cornerFactor) + seamTuck + 1;
    c.fillStyle = vertGrad;
    c.fillRect(leftX - padX, rect.y, maxW + 2 * padX, rect.h);
  }
  c.restore();
}
/** 卡包翻面进度：0=正面，1=背面（封条）；没有翻面记录就是正面 */
function packFlipOf(anim) {
  if (!anim) return 0;
  if (anim.flipP != null) return anim.flipP; // 拖着翻面：进度跟着手指走
  if (!anim.flipAt) return anim.flipTo || 0;
  if (packMotion.reduced()) return anim.flipTo || 0;
  return animation.tween(anim.flipFrom || 0, anim.flipTo || 0, anim.flipAt, pack.PACK_FLIP_MS, "outCubic");
}

function ringMotionReduced() {
  return packMotion.reduced();
}

function flipOf(state, roleId) {
  var at = (state.pickedAt || {})[roleId];
  if (!at) return 1;
  return animation.tween(0, 1, at, pack.FLIP_MS, "inOutCubic");
}

var CARD_SHADOW_STOPS = [
  [0, "rgba(0,0,0,0.34)"], [0.30, "rgba(0,0,0,0.16)"],
  [0.65, "rgba(0,0,0,0.05)"], [1, "rgba(0,0,0,0)"],
];

/** 卡底的柔和接触阴影：侧转时收窄，远处更淡，始终保持扁椭圆。 */
function cardShadow(slot, w, h, shadow) {
  var c = draw.getCtx();
  if (!shadow) return;
  var rx = w * slot.wscale * 0.46;
  var ry = Math.min(10 * slot.scale, rx * 0.24);
  if (rx <= 0 || ry <= 0) return;
  // 漂得越高，影子越淡：浮起来才有离地感。
  var lift = slot.bob ? Math.max(0, -slot.bob) / pack.RING.bob : 0;
  c.save();
  c.globalAlpha *= (0.10 + pack.clamp01(slot.depth) * 0.22) * (1 - lift * 0.4);
  c.translate(slot.x, slot.y + h / 2);
  c.scale(rx, ry);
  c.fillStyle = shadow;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

function renderRing(vp, state, anim) {
  var zones = [];
  var top = layout.contentTop(vp);
  var s = pack.seriesOf(anim.series);
  var list = ringOf(state, top);
  var c = draw.getCtx();
  var reduced = packMotion.reduced();
  var picked = state.picked || [];
  var shadowGrad = typeof c.createRadialGradient === "function" && typeof draw.radialGradient === "function"
    ? draw.radialGradient(0, 0, 0, 0, 0, 1, CARD_SHADOW_STOPS)
    : null;

  draw.text("左右拖动转一圈，点一张", W / 2, top + 8, {
    size: 12,
    color: theme.bodyBright,
    align: "center",
  });

  for (var idx = 0; idx < list.length; idx++) {
    var slot = list[idx];
    var role = state.offer[slot.i];
    if (!role) continue;
    var on = picked.indexOf(role.id) >= 0;
    var cw = slot.w * slot.scale * slot.wscale;
    var ch = slot.h * slot.scale;

    cardShadow(slot, slot.w * slot.scale, ch, shadowGrad);

    // 卡一律正立，不跟着环歪着摆 —— 长方形就该是长方形。
    // 「转过去」靠横向压扁（wscale）表现，不用真旋转。
    c.save();
    c.translate(slot.x, slot.y);
    c.globalAlpha *= slot.alpha == null ? 1 : slot.alpha;

    if (on) {
      // 过中点才换面，翻开前仍只画卡背。
      var p = flipOf(state, role.id);
      var side = Math.sin(p * Math.PI);
      var k = Math.max(0.015, Math.abs(Math.cos(p * Math.PI)));
      var pop = reduced ? 1 : 1 + side * side * 0.035;
      c.save();
      c.scale(k, pop);
      if (p < 0.5) {
        cardBack(-cw / 2, -ch / 2, cw, ch, 14, s, 1);
      } else {
        cardFace(-cw / 2, -ch / 2, cw, ch, 14, role, {
          scale: slot.scale,
          border: theme.gold,
          borderWidth: 2,
          emojiSize: 62,
          nameSize: 22,
          taglineSize: 11,
        });
      }
      if (!reduced && side > 1e-4) {
        // 侧对镜头时压暗，像有厚度的牌转过去；遮罩只盖当前卡片。
        var left = -cw / 2, right = cw / 2, upper = -ch / 2, lower = ch / 2;
        var radius = Math.min(14, cw / 2, ch / 2);
        c.beginPath();
        c.moveTo(left + radius, upper);
        c.lineTo(right - radius, upper);
        c.quadraticCurveTo(right, upper, right, upper + radius);
        c.lineTo(right, lower - radius);
        c.quadraticCurveTo(right, lower, right - radius, lower);
        c.lineTo(left + radius, lower);
        c.quadraticCurveTo(left, lower, left, lower - radius);
        c.lineTo(left, upper + radius);
        c.quadraticCurveTo(left, upper, left + radius, upper);
        c.closePath();
        c.fillStyle = "rgba(12,18,30," + (0.22 * side * side) + ")";
        c.fill();
      }
      c.restore();
      if (!reduced && side > 0.05) {
        // 不随横向压缩变细，侧向保留一条克制的薄边。
        c.save();
        c.strokeStyle = "rgba(255,239,205," + (0.18 * Math.pow(side, 8)) + ")";
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(0, -ch * pop * 0.43);
        c.lineTo(0, ch * pop * 0.43);
        c.stroke();
        c.restore();
      }
      var pickedAt = state.pickedAt && state.pickedAt[role.id];
      if (pickedAt) {
        effects.burst({ x: -cw / 2, y: -ch / 2, w: cw, h: ch },
          animation.progress(pickedAt + pack.FLIP_MS / 2, 660),
          role.accent || theme.gold, slot.i + 1, 10);
      }
    } else {
      cardBack(-cw / 2, -ch / 2, cw, ch, 14, s, 1);
    }
    c.restore();

  }

  // 拖动提示：环下方一对箭头，暗示「可以左右拨」。
  // 要排在正前方那张的下边缘之外 —— 那张牌的最低点比环心低 ry + cardH/2。
  // 注意：这里只显示「第 N / 9 张」位置，不显示正前方那张的人物名；
  // 抽卡是盲抽，名字要等点开翻面之后才揭晓，提前露名就剧透了。
  var hintY = Math.min(top + pack.RING.cyOff + pack.RING.ry + pack.RING.cardH / 2 + 26, layout.contentBottom(vp) - 36);
  var front = list[list.length - 1];
  var frontRole = front && state.offer[front.i];
  if (frontRole) {
    // A short viewport keeps the caption readable above navigation without moving the ring.
    if (hintY < front.y + front.h * front.scale / 2 + 18) {
      fillRound(PAD, hintY - 21, layout.innerW(), 48, 12, theme.bg);
    }
    draw.text("第 " + (front.i + 1) + " / " + state.offer.length + " 张", W / 2, hintY, {
      size: 10.5, color: theme.muted, align: "center",
    });
  }
  c.save();
  c.globalAlpha *= 0.28;
  c.strokeStyle = theme.faint;
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(W / 2 - 46, hintY);
  c.lineTo(W / 2 - 66, hintY - 5);
  c.moveTo(W / 2 - 46, hintY);
  c.lineTo(W / 2 - 66, hintY + 5);
  c.moveTo(W / 2 + 46, hintY);
  c.lineTo(W / 2 + 66, hintY - 5);
  c.moveTo(W / 2 + 46, hintY);
  c.lineTo(W / 2 + 66, hintY + 5);
  c.stroke();
  c.restore();

  return { zones: zones, contentH: layout.contentH(vp), ring: list };
}

// TOP_POSE_BEGIN
/** 飞起姿态：位置与尺寸共用 outCubic 进度，叠一条抬升弧线，终点精确。 */
function topPose(start, dst, targetTop, at, time, reduced) {
  if (time == null) time = now();
  var p = Math.max(0, Math.min(1, (time - at) / pack.TOP_MS));
  var u = 1 - Math.pow(1 - p, 3);
  var endX = dst.x + dst.w / 2;
  var endY = targetTop + dst.y + dst.h / 2;
  var dx = endX - start.x;
  var dy = endY - start.y;
  // 目标在上方时限制弧高，保证 y 不越过落点再返回。
  var height = reduced ? 0 : Math.min(28, Math.abs(dy) * 0.24);
  var lift = 4 * u * (1 - u) * height;
  var tilt = reduced ? 0 :
    (dx < 0 ? -1 : dx > 0 ? 1 : 0) * 0.025 * Math.sin(Math.PI * u);
  // 明确返回精确终值，避免 sin(π) 和插值舍入残差。
  if (p >= 1) return { x: endX, y: endY, w: dst.w, h: dst.h, tilt: 0 };
  var startW = start.w * start.scale * start.wscale;
  var startH = start.h * start.scale;
  return {
    x: start.x + dx * u,
    y: start.y + dy * u - lift,
    w: startW + (dst.w - startW) * u,
    h: startH + (dst.h - startH) * u,
    tilt: tilt,
  };
}
// TOP_POSE_END

/** 单张飞起：翻开的牌飞到上方，随后自动确认。 */

function renderTop(vp, state, anim) {
  // 翻面完成之前继续画整个环，不能把等待时间画成一张静止的卡背。
  if (now() < anim.at) return renderRing(vp, state, anim);
  var top = layout.contentTop(vp);
  var targetTop = layout.pickTop(vp);
  var c = draw.getCtx();
  var picked = pickedRolesOf(state);
  // 冻结起飞位置，飞行过程中不再跟随环的漂浮重新算起点。
  var list = ringOf(state, top, anim.at);
  var from = {};
  for (var li = 0; li < list.length; li++) {
    var slotRole = state.offer[list[li].i];
    if (slotRole) from[slotRole.id] = list[li];
  }
  draw.text("就是它了", W / 2, targetTop + 8, {
    size: 12, color: theme.muted, align: "center",
  });
  var flightTime = now();
  var reduced = packMotion.reduced();
  var dst = layout.pickCardRect(1);
  for (var pi = 0; pi < picked.length; pi++) {
    var role = picked[pi];
    var start = from[role.id] || { x: W / 2, y: top + 220, w: dst.w, h: dst.h, scale: 0.8, wscale: 1 };
    var pose = topPose(start, dst, targetTop, anim.at, flightTime, reduced);
    c.save();
    c.translate(pose.x, pose.y);
    c.rotate(pose.tilt);
    c.scale(pose.w / dst.w, pose.h / dst.h);
    // 卡片已经在环上翻过，保持正面连续飞到揭晓起点，终点与旧行为一致。
    cardFace(-dst.w / 2, -dst.h / 2, dst.w, dst.h, 12, role, {
      emojiSize: 30, nameSize: 15, taglineSize: 9,
    });
    c.restore();
  }
  return { zones: [], contentH: layout.pickContentH(), done: animation.progress(anim.at, pack.TOP_MS) >= 1 };
}

/* ---------------- 阶段五：落定揭晓 ---------------- */

function renderReveal(vp, state, anim) {
  var c = draw.getCtx();
  var role = state.draw.role;
  var top = layout.contentTop(vp);
  var available = layout.contentH(vp);
  var source = layout.pickCardRect(1);
  var height = Math.min(270, available * 0.58);
  var width = height * 2 / 3;
  var curve = "outCubic";
  var x = animation.tween(source.x + source.w / 2, W / 2, anim.at, pack.REVEAL_FOCUS_MS, curve);
  var y = animation.tween(layout.pickTop(vp) + source.y + source.h / 2 - 6, top + available * 0.42, anim.at, pack.REVEAL_FOCUS_MS, curve);
  var w = animation.tween(source.w, width, anim.at, pack.REVEAL_FOCUS_MS, curve);
  var h = animation.tween(source.h, height, anim.at, pack.REVEAL_FOCUS_MS, curve);
  var fade = animation.tween(1, 0, anim.at + pack.REVEAL_MS - 180, 180, "inOutCubic");
  var rect = { x: x - w / 2, y: y - h / 2, w: w, h: h, r: 16 };
  var accent = role.accent || theme.gold;

  c.save();
  c.beginPath();
  c.rect(0, 0, W, layout.contentBottom(vp));
  c.clip();
  c.globalAlpha *= fade;
  c.fillStyle = theme.bg;
  c.fillRect(0, 0, W, layout.contentBottom(vp));
  var pagPainted = pagReveal.paint(c, anim, role, { x: x, y: y, w: w, h: h }, animation.progress(anim.at, pack.REVEAL_MS));
  if (!pagPainted) {
    effects.halo(rect, accent, animation.tween(0, 1, anim.at, 300));
    c.save();
    c.translate(x, y);
    c.scale(w / width, h / height);
    cardFace(-width / 2, -height / 2, width, height, 16, role, {
      emojiSize: 64, nameSize: 24, taglineSize: 11, border: accent, borderWidth: 2,
    });
    c.restore();
    effects.sweep(rect, animation.progress(anim.at + 220, 500));
    effects.burst(rect, animation.progress(anim.at + 100, 820), accent, (role.id || "").length + 1);
  }
  draw.text("今天，成为" + role.name, W / 2, top + available * 0.77, {
    size: 17, weight: "600", serif: true, color: theme.text, align: "center",
  });
  draw.text("点击继续", W / 2, top + available * 0.85, {
    size: 11, color: theme.muted, align: "center",
    alpha: fade * animation.tween(0, 1, anim.at + pack.REVEAL_FOCUS_MS, 180),
  });
  c.restore();
  return {
    zones: [{ id: "reveal", rect: { x: 0, y: top, w: W, h: available } }],
    contentH: available,
  };
}

/* ---------------- 入口 ---------------- */

/** 按阶段画，返回 { zones, contentH, done } */
function render(vp, state) {
  var anim = state.anim || {};
  var kind = anim.kind || "pack";
  if (kind === "reveal" && state.draw) return renderReveal(vp, state, anim);
  if (!state.offer || !state.offer.length) {
    return { zones: [], contentH: layout.contentH(vp) };
  }
  if (kind === "opening") return renderOpening(vp, state, anim);
  if (kind === "tear") return renderTear(vp, state, anim);
  if (kind === "tearFinish") return renderTearFinish(vp, state, anim);
  if (kind === "ring") return renderRing(vp, state, anim);
  if (kind === "top") return renderTop(vp, state, anim);
  return renderSeriesPick(vp, state);
}

/** 过场还在动吗（需要连续出帧） */
function busy(state) {
  var anim = state.anim || {};
  if (anim.kind === "opening") return since(anim) < pack.OPEN_MS;
  if (anim.kind === "tear") {
    if (anim.flipAt && now() - anim.flipAt < pack.PACK_FLIP_MS) return true;
    if (packMotion.busy(anim.series)) return true;
    // 撕开等玩家划；但撕通之后那条纸还在飘，这一段要连着出帧
    return Boolean(anim.doneAt) && now() - anim.doneAt < pack.TEAR_FINISH_MS;
  }
  if (anim.kind === "tearFinish") return now() - anim.doneAt < anim.finishMs;
  if (anim.kind === "reveal") return since(anim) < pack.REVEAL_MS;
  if (anim.kind === "ring") {
    // 滑行中要出帧推进惯性；刚打开减弱动效时也要出帧让 store 清理残余速度。
    if (state.ringMotion && state.ringMotion.sliding) return true;
    // 漂浮摇摆一直动，要连着出帧；不然浮动只在拖动/点选时才跳一格，看着又卡又僵。
    // 减弱动效下才停（翻面和点选的余波仍要出帧）。
    if (!packMotion.reduced()) return true;
    var pickedAt = state.pickedAt || {};
    var t = now();
    var flipEnd = Math.max(pack.FLIP_MS, pack.FLIP_MS / 2 + 660);
    for (var id in pickedAt) {
      if (t - pickedAt[id] < flipEnd) return true;
    }
    return false;
  }
  if (anim.kind === "top") return since(anim) < pack.TOP_MS;
  if (anim.kind === "pack") { if (anim.flipAt && now() - anim.flipAt < pack.PACK_FLIP_MS) return true; return !packMotion.reduced() || packMotion.busy(); } // 呼吸动画
  return false;
}

/** 环形里点中了哪张（没有就返回空） */
function hitRing(vp, state, x, y) {
  var anim = state.anim || {};
  if (anim.kind !== "ring" || !state.offer || !state.offer.length) return "";
  var top = layout.contentTop(vp);
  var list = ringOf(state, top);
  // 命中按绘制顺序的逆序找（近的优先）；不跳过已翻开的牌，确认失败回到环上后可点它重试。
  for (var i = list.length - 1; i >= 0; i--) {
    var slot = list[i];
    var role = state.offer[slot.i];
    if (!role) continue;
    var cw = slot.w * slot.scale;
    var ch = slot.h * slot.scale;
    if (pack.hitCard({ x: slot.x, y: slot.y, rot: 0, w: cw, h: ch, scale: 1, wscale: slot.wscale }, x, y)) {
      return role.id;
    }
  }
  return "";
}

/** 某张牌现在在屏幕上的中心点（测试和小游戏里都用得上） */
function pointOf(vp, state, roleId) {
  if (!state.offer || !state.offer.length) return null;
  var top = layout.contentTop(vp);
  var list = ringOf(state, top);
  for (var i = 0; i < list.length; i++) {
    var role = state.offer[list[i].i];
    if (role && role.id === roleId) return { x: list[i].x, y: list[i].y };
  }
  return null;
}

function hover(vp,state,x,y) {
  packMotion.leave();
  if(state.tab!=="today" || state.draw || !state.anim) return false;
  var kind=state.anim.kind,rect,id;
  if(kind==="pack") {
    for(var i=0;i<pack.SERIES.length;i++) {var r=seriesRect(vp,i,now());if(x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h) {rect=r;id=pack.SERIES[i].id;break;}}
  } else if(kind==="tear") {rect=pack.tearRect(layout.contentTop(vp),vp);id=state.anim.series;}
  if(rect&&x>=rect.x&&x<=rect.x+rect.w&&y>=rect.y&&y<=rect.y+rect.h) packMotion.move(id,x,y,rect);
  return kind==="pack" || kind==="tear";
}
module.exports = {
  hover:hover,
  leave:packMotion.leave,
  resetMotion:packMotion.reset,
  render: render,
  busy: busy,
  hitRing: hitRing,
  pointOf: pointOf,
  spinOf: spinOf,
  ringMotionReduced: ringMotionReduced,
  TEAR_SWIPE: pack.TEAR_SWIPE,
  TEAR_FINISH_MS: pack.TEAR_FINISH_MS,
  TOP_MS: pack.TOP_MS,
};

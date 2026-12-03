/**
 * 开卡包过场：选系列 → 撕开 → 单张揭晓 → 今日页。
 *
 * 只画，不改状态。需要推进状态的地方（比如飞行结束进入可选），
 * 回调 store 的对应方法。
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
var packetSurface = require("./packet-surface.js");
var packMotion = require("./pack-motion.js");
var tearFlight = require("./tear-flight.js");
var tearFlights = tearFlight.plan(9);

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

function strokeRound(x, y, w, h, r, color, lw) {
  draw.strokeRoundRect(x, y, w, h, r, color, lw || 1);
}

/** 按点开的顺序取出那三张角色（state 里只有 id） */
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
  if (iw > 0 && ih > 0) {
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

  c.globalAlpha = a;

  c.restore();
}

/** 卡面：角色自己的渐变 + emoji + 名字 */
var cardFace = require("./cardface.js").paint;

/* ---------------- 阶段一：选系列 ---------------- */

/** A shared packet surface for the picker and its movement into the tear stage. */
function paintSeriesPacket(s, rect, opacity, labelOpacity) {
  var c=draw.getCtx();c.save();c.globalAlpha=opacity;
  packetSurface.draw(c,assets.pack(s.id),rect,s,{pose:packMotion.sample(s.id)});
  var cx=rect.x+rect.w/2,alpha=opacity*labelOpacity;
  draw.text(s.name,cx,rect.y+rect.h+22,{size:15,weight:"600",serif:true,color:theme.text,align:"center",alpha:alpha});
  draw.text(s.desc,cx,rect.y+rect.h+41,{size:9.5,color:theme.bodyBright,align:"center",alpha:alpha});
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
    paintSeriesPacket(s,rect,opacity,1);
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
function renderTear(vp, state, anim) {
  var zones = [];
  var top = layout.contentTop(vp);
  var p = pack.clamp01(anim.p || 0); // 撕口走过包口全长的比例
  var fin = anim.doneAt ? pack.clamp01((now() - anim.doneAt) / (anim.finishMs || pack.TEAR_FINISH_MS)) : 0;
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
    tearFlights.forEach(function(flight) {
      var frame = tearFlight.sample(flight,fin,{x:packet.x,y:packet.y-top,w:packet.w,h:packet.h});
      if (frame.opacity <= 0) return;
      c.save(); c.translate(frame.x,top+frame.y); c.rotate(frame.rotation*Math.PI/180);
      c.scale(frame.scaleX,frame.scaleY); c.globalAlpha *= frame.opacity;
      cardBack(-46,-69,92,138,9,s,1); c.restore();
    });
  }

  if (fin > 0) {
    var mouth = {x:x0,y:seamY-6,w:cw,h:12};
    var paper = animation.progress(anim.doneAt,pack.TEAR_FINISH_MS);
    effects.halo(mouth, s.accent, Math.sin(paper*Math.PI)*0.10);
    effects.burst(mouth, paper, s.accent, seed, 6);
  }

  /* 撕口后面那团光：外景已经整页铺好了（见 backdrop.js），这里只补系列色 */
  if (typeof c.createRadialGradient === "function") {
    var gx = x0 + cw * (direction > 0 ? 0.5*p : 1-0.5*p);
    var g = c.createRadialGradient(gx, seamY, 0, gx, seamY, 140 + p * 70);
    g.addColorStop(0, s.accent);
    g.addColorStop(1, "rgba(0,0,0,0)");
    c.save();
    c.globalAlpha = opacity * (0.02 + p * 0.06) * exit.opacity;
    c.fillStyle = g;
    c.fillRect(0, top - 40, W, 440);
    c.restore();
  }

  /** 有生成图就贴图，没有就退回渐变 */
  function body(img) {
    packetSurface.draw(c,img,packet,s,{shadow:false,pose:packMotion.sample(s.id),softTilt:false});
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
    var paperP = anim.doneAt ? animation.progress(anim.doneAt,pack.TEAR_FINISH_MS) : 0;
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


  var hint =
    fin > 0 ? "撕开了" : p <= 0.01 ? "划动卡包，撕开包装" : p < 1 ? "继续划开…" : "撕开了";
  draw.text(hint, W / 2, Math.min(y0 + ch + 32, layout.contentBottom(vp) - 14), {
    size: 12,
    color: theme.bodyBright,
    align: "center",
    alpha: fin > 0 ? 0 : opacity * exit.opacity,
  });

  return { zones: zones, contentH: layout.contentH(vp) };
}

/** The complete transparent PAG packet replaces, rather than doubles, the Canvas packet. */
function renderTearFinish(vp, state, anim) {
  var top = layout.contentTop(vp);
  var s = pack.seriesOf(anim.series);
  var finish = animation.progress(anim.doneAt, anim.finishMs);
  if (anim.finishMode === "pag" && pagTear.paint(draw.getCtx(), anim.doneAt, s,
      {x:0,y:top,w:tearTemplate.width,h:tearTemplate.height,direction:anim.tearDirection || 1}, finish)) {
    return {zones:[],contentH:layout.contentH(vp)};
  }
  return renderTear(vp, state, anim);
}

/* ---------------- 阶段三：环形十张 ---------------- */

/**
 * 环的角度完全由玩家拖动决定（state.ringSpin），不自动转。
 * 试过一圈 36 秒的慢速流转，用户说不要旋转，只要上下浮动。
 */
/** 漂浮和摇摆一直不停；渲染、点选和起飞共用同一组位置。 */
/** 某张已点开的牌翻面进度 0..1 */
/** 正在翻面吗（需要连续出帧） */
/** 卡底的柔和接触阴影：侧转时收窄，远处更淡，始终保持扁椭圆。 */
/* ---------------- 阶段四：三张飞到候选排 ---------------- */

/* ---------------- 阶段五：从三张里选一张 ---------------- */

function renderDrawReady(vp, state, anim) {
  var c = draw.getCtx();
  var top = layout.contentTop(vp);
  var available = layout.contentH(vp);
  var height = Math.min(270, available * 0.58);
  var width = height * 2 / 3;
  var cx = W / 2;
  var cy = top + available * 0.42;
  var x = cx - width / 2;
  var y = cy - height / 2;
  var rect = { x: x, y: y, w: width, h: height };
  var s = pack.seriesOf(anim.series);
  var pulse = Math.sin((anim.at + since(anim)) / 420);
  var scale = 1 + pulse * 0.015;

  effects.halo(rect, s.accent, 0.12 + (pulse + 1) * 0.04);
  c.save();
  c.translate(cx, cy);
  c.scale(scale, scale);
  c.translate(-cx, -cy);
  cardBack(x, y, width, height, 16, s, 1);
  c.restore();

  draw.text("点一点，翻开今天的角色", cx, top + available * 0.77, {size: 17, weight: "600", serif: true, color: theme.text, align: "center"});
  draw.text("每天只能抽一张", cx, top + available * 0.85, {size: 11, color: theme.muted, align: "center"});

  return {
    zones: [{ id: "drawReady", rect: { x: x, y: y, w: width, h: height } }],
    contentH: available
  };
}

/* ---------------- 阶段六：落定揭晓 ---------------- */

function renderReveal(vp, state, anim) {
  var c = draw.getCtx();
  var role = state.draw.role;
  var top = layout.contentTop(vp);
  var available = layout.contentH(vp);
  var height = Math.min(270, available * 0.58);
  var width = height * 2 / 3;
  var source = anim.fromDrawReady ? { x: W/2 - width/2, y: top + available*0.42 - height/2, w: width, h: height } : pack.tearRect(layout.contentTop(vp), vp);
  var curve = "outCubic";
  var x = animation.tween(source.x + source.w / 2, W / 2, anim.at, pack.REVEAL_FOCUS_MS, curve);
  var y = animation.tween(source.y + source.h / 2, top + available * 0.42, anim.at, pack.REVEAL_FOCUS_MS, curve);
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
  if (kind === "drawReady" && state.draw) return renderDrawReady(vp, state, anim);
  if (!state.offer || !state.offer.length) {
    return { zones: [], contentH: layout.contentH(vp) };
  }
  if (kind === "opening") return renderOpening(vp, state, anim);
  if (kind === "tear") return renderTear(vp, state, anim);
  if (kind === "tearFinish") return renderTearFinish(vp, state, anim);
  return renderSeriesPick(vp, state);
}

/** 过场还在动吗（需要连续出帧） */
function busy(state) {
  var anim = state.anim || {};
  if (anim.kind === "opening") return since(anim) < pack.OPEN_MS;
  if (anim.kind === "tear") {
    if (packMotion.busy(anim.series)) return true;
    // 撕开等玩家划；但撕通之后那条纸还在飘，这一段要连着出帧
    return Boolean(anim.doneAt) && now() - anim.doneAt < pack.TEAR_FINISH_MS;
  }
  if (anim.kind === "tearFinish") return now() - anim.doneAt < anim.finishMs;
  if (anim.kind === "reveal") return since(anim) < pack.REVEAL_MS;
  if (anim.kind === "drawReady") return true;
  if (anim.kind === "pack") return !packMotion.reduced() || packMotion.busy(); // 呼吸动画
  return false;
}

/** 环形里点中了哪张（没有就返回空） */
/** 某张牌现在在屏幕上的中心点（测试和小游戏里都用得上） */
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



  TEAR_SWIPE: pack.TEAR_SWIPE,
  TEAR_FINISH_MS: pack.TEAR_FINISH_MS,
  TOP_MS: pack.TOP_MS,
};

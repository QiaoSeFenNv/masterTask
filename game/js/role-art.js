/** Collection artwork and detail thumbnails share the same image/fallback path. */
var draw = require("./draw.js");
var theme = require("./theme.js");
var assets = require("./assets.js");
var cardLevel = require("./card-level.js");

var EMPTY_OPTS = {};
var CAPTION_SHADE_STOPS = [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,0.82)"]];
var NAME_OPTS = {
  size: 15, weight: "600", serif: true, color: "#ffffff", align: "center",
  // The cached dark caption gradient supplies contrast without a text blur.
};
var TIMES_OPTS = {
  size: 10, color: "rgba(255,255,255,0.85)", align: "center",
};

function paint(rect, role, opts) {
  if (!role) return false;
  var o = opts || EMPTY_OPTS;
  // Always draw a complete first frame, even without image APIs or after decoding fails.
  var painted = draw.image(assets.role(role.id), rect.x, rect.y, rect.w, rect.h, rect.r);
  if (!painted) {
    draw.fillGradientRect(rect.x, rect.y, rect.w, rect.h,
      role.gradient || [theme.packTop, theme.packBottom], 150, rect.r);
  }
  if (o.caption !== false) {
    var c = draw.getCtx();
    var shadeTop = rect.h * 0.45;
    c.save();
    draw.roundRect(rect.x, rect.y, rect.w, rect.h, rect.r);
    c.clip();
    c.translate(rect.x, rect.y);
    c.fillStyle = draw.gradient(0, shadeTop, 0, rect.h, CAPTION_SHADE_STOPS);
    c.fillRect(0, shadeTop, rect.w, rect.h - shadeTop);
    c.restore();
    var nameStr = role.name || "";
    var nameOpts = NAME_OPTS;
    if (typeof draw.measure === "function" && draw.measure(nameStr, NAME_OPTS.size, NAME_OPTS.weight, NAME_OPTS.serif) > rect.w - 14) {
      var fitSize = NAME_OPTS.size;
      while (fitSize > 11 && draw.measure(nameStr, fitSize, NAME_OPTS.weight, NAME_OPTS.serif) > rect.w - 14) fitSize -= 1;
      nameOpts = { size: fitSize, weight: NAME_OPTS.weight, serif: NAME_OPTS.serif, color: NAME_OPTS.color, align: NAME_OPTS.align };
    }
    draw.text(nameStr, rect.x + rect.w / 2, rect.y + rect.h - 38, nameOpts);
    draw.text("当过 " + (role.times || 0) + " 天", rect.x + rect.w / 2, rect.y + rect.h - 18, TIMES_OPTS);
  }
  var lv = typeof role.level === "number" && role.level > 0 ? role.level : cardLevel.levelOf(role.times || 0);
  if (lv >= 2) {
    cardLevel.paintBorder(rect.x, rect.y, rect.w, rect.h, rect.r, lv);
  } else {
    draw.strokeRoundRect(rect.x, rect.y, rect.w, rect.h, rect.r, theme.frame, 1);
  }
  if (o.showLevel && lv >= 1) {
    cardLevel.paintBadge(rect.x + rect.w - 8, rect.y + 8, lv, role.times || 0, {
      align: "right",
      showTimes: true,
    });
  }
  return painted;
}

module.exports = { paint: paint };

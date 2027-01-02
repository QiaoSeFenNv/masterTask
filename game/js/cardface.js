/** Shared role artwork for interactive cards and the PAG replacement bitmap. */
var draw = require("./draw.js");
var theme = require("./theme.js");
var assets = require("./assets.js");
var portraitStatus = require("./portrait-status.js");

var EMPTY_OPTS = {};

function fitForRole(role, opts) {
  if (opts && opts.fit) return opts.fit;
  // 雅典娜原图 9:16 头盔紧贴上沿，2:3 卡面用 cover-top 顶对齐避免切头；
  // 其余原图先用 cover；重复构图的安全取景框由 role-portrait.js 统一应用。
  if (role && role.id === "athena") return "cover-top";
  return "cover";
}

function paint(x, y, w, h, r, role, opts) {
  if (!role) return;
  var o = opts || EMPTY_OPTS;

  // Role portrait fills the card (cover-crop); draw gradient only when the image is unavailable.
  if (!draw.image(assets.preloadRole(role.id), x, y, w, h, r, null, require("./role-portrait.js").fit(role, fitForRole(role, o)))) {
    portraitStatus.paint({x:x, y:y, w:w, h:h, r:r}, role, assets.roleState(role.id));
  }
  draw.strokeRoundRect(x, y, w, h, r, o.border || theme.frame, o.borderWidth || 1);
}

module.exports = { paint: paint, fitForRole: fitForRole };

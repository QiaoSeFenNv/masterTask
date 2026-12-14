/** Shared role artwork for interactive cards and the PAG replacement bitmap. */
var draw = require("./draw.js");
var theme = require("./theme.js");
var assets = require("./assets.js");

var EMPTY_OPTS = {};

function paint(x, y, w, h, r, role, opts) {
  if (!role) return;
  var o = opts || EMPTY_OPTS;

  // Role portrait fills the card (cover-crop); draw gradient only when the image is unavailable.
  if (!draw.image(assets.role(role.id), x, y, w, h, r)) {
    draw.fillGradientRect(x, y, w, h, role.gradient || [theme.packTop, theme.packBottom], 150, r);
  }
  draw.strokeRoundRect(x, y, w, h, r, o.border || theme.frame, o.borderWidth || 1);
}

module.exports = { paint: paint };

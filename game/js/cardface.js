/** Shared role artwork for interactive cards and the PAG replacement bitmap. */
var draw = require("./draw.js");
var theme = require("./theme.js");
var assets = require("./assets.js");

function paint(x, y, w, h, r, role, opts) {
  var o = opts || {};

  // Gradient fallback, then the role portrait fills the card (cover-crop).
  draw.fillGradientRect(x, y, w, h, role.gradient || [theme.packTop, theme.packBottom], 150, r);
  draw.image(assets.role(role.id), x, y, w, h, r);
  draw.strokeRoundRect(x, y, w, h, r, o.border || theme.frame, o.borderWidth || 1);
}

module.exports = { paint: paint };

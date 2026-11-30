/** Shared role artwork for interactive cards and the PAG replacement bitmap. */
var draw = require("./draw.js");
var theme = require("./theme.js");
var assets = require("./assets.js");

function paint(x, y, w, h, r, role, opts) {
  var o = opts || {};
  var s = o.scale == null ? 1 : o.scale;

  // Gradient fallback, then the role portrait fills the card (cover-crop).
  draw.fillGradientRect(x, y, w, h, role.gradient || [theme.packTop, theme.packBottom], 150, r);
  draw.image(assets.role(role.id), x, y, w, h, r);
  draw.strokeRoundRect(x, y, w, h, r, o.border || theme.frame, o.borderWidth || 1);

  // Bottom scrim so the name/tagline stay readable over the portrait.
  var c = draw.getCtx();
  c.save();
  draw.roundRect(x, y, w, h, r);
  c.clip();
  c.translate(x, y);
  var shade = draw.gradient(0, h * 0.55, 0, h, [
    [0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,0.82)"],
  ]);
  c.fillStyle = shade;
  c.fillRect(0, 0, w, h);
  c.restore();

  draw.text(role.name || "", x + w / 2, y + h * 0.84, {
    size: (o.nameSize || 13) * s,
    weight: "600",
    serif: true,
    color: "#ffffff",
    align: "center",
    shadow: { color: "rgba(0,0,0,0.35)", y: 1 },
  });
  if (o.tagline !== false) {
    draw.text(role.tagline || "", x + w / 2, y + h * 0.92, {
      size: (o.taglineSize || 8.5) * s,
      color: "rgba(255,255,255,0.76)",
      align: "center",
    });
  }
}

module.exports = { paint: paint };

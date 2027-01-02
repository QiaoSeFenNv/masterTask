/** Audited source windows: keep one composition from the original 18 server portraits.
 * Psyche/Eros keep their foreground pair; Athena, Chronos and Hypnos need no crop.
 * Coordinates are normalized so mini-game images and web decoded images share the same crop.
 */
var CROPS = {
  psycheeros: [.02, .18, .82, .82],
  hestia: [0, .25, .57, .75],
  nyx: [.04, .36, .92, .64],
  hades: [0, .25, .52, .75],
  artemis: [0, .29, .61, .71],
  muse: [0, .34, .77, .66],
  eros: [0, .36, .78, .64],
  ares: [0, .35, .85, .65],
  dionysus: [0, .36, .90, .64],
  momus: [0, .35, .82, .65],
  aphrodite: [0, .38, .90, .62],
  persephone: [0, .24, .56, .76],
  hebe: [0, .37, .82, .63],
  nike: [0, .37, .90, .63],
  pothos: [0, .40, 1, .60],
};
function fit(role, mode) {
  var crop = role && CROPS[role.id];
  return crop ? {crop: crop, align: 'top'} : mode;
}
module.exports = {fit: fit, crops: CROPS};

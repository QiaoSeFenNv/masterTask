/** 展示目录按立意编号排列；不改变服务端抽卡池的顺序、种子或次数。 */
var data = require('../data/roles.js');
var config = require('./config.js');
function numberOf(role) {
  var stem = String(config.CARD_FILES[role.id] || '').split('/').pop();
  var match = /^(\d+)-/.exec(stem);
  return match ? Number(match[1]) : 999;
}
function roles() {
  return data.roles.slice().sort(function (a, b) { return numberOf(a) - numberOf(b); });
}
function currentRole(role) {
  if (!role || !role.id) return role;
  for (var i = 0; i < data.roles.length; i++) {
    if (data.roles[i].id === role.id) return Object.assign({}, role, data.roles[i]);
  }
  return role;
}
function fusionSelection(state) {
  var cards = state.collection && state.collection.cards || [];
  var id = state.fusionRoleId || (state.draw && state.draw.role && state.draw.role.id) || state.lastRoleId;
  var index = -1;
  for (var i = 0; i < cards.length; i++) if (cards[i].id === id) index = i;
  if (index < 0) for (var j = 0; j < cards.length; j++) if (cards[j].owned) { index = j; break; }
  if (index < 0 && cards.length) index = 0;
  return {cards: cards, index: index, card: cards[index] || null};
}
module.exports = {roles: roles, numberOf: numberOf, currentRole: currentRole, fusionSelection: fusionSelection};

/** Primary Canvas game with a lazy, optional Three.js mini-game host. */
var app = require('./js/app.js');
var game = app.start();
require('./js/pack3d-host-wx.js').installWxPack3D({wx: require('./js/env.js').getWx(), game: game, app: app});

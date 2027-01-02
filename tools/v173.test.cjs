const test = require('node:test');
const assert = require('node:assert/strict');
const {carouselRect, carouselPose} = require('../game/js/pack-flow.js');
const {createPackArtwork} = require('../game/js/pack3d-scene.js');

test('#215: pack selection reserves a broad, nearly frontal neighbor on both sides, including short screens', () => {
  for (const height of [210, 300, 440, 650, 900]) {
    const hero = carouselRect(112, 112 + height, 0);
    for (const offset of [-1, 1]) {
      const side = carouselRect(112, 112 + height, offset), pose = carouselPose(offset);
      const visible = Math.min(375, side.x + side.w) - Math.max(0, side.x);
      assert.ok(Math.abs(pose.yaw) <= .25, 'measure the printed face, not a narrow turned edge');
      assert.ok(side.w >= hero.w * .90, 'the neighbor keeps most of the front print width');
      assert.ok(visible >= side.w * .60 && visible >= hero.w * .54, 'both exposed prints stay broad');
      assert.ok(offset < 0 ? side.x + side.w <= hero.x - 8 : side.x >= hero.x + hero.w + 8, 'clear gap around the complete hero');
    }
  }
});

function printHarness(art, deviceCapabilities) {
  const images = [];
  const ctx = new Proxy({drawImage: (...args) => images.push(args),
    createLinearGradient: () => ({addColorStop() {}})}, {get: (o, k) => k in o ? o[k] : () => {}});
  const artwork = createPackArtwork({art, deviceCapabilities, createCanvas: () => ({getContext: () => ctx})});
  return {artwork, images: images.filter(args => args[0] === art)};
}

test('#216: the single-character print excludes the remaining upper-right giant face at both texture tiers', () => {
  for (const scale of [1, 2]) for (const caps of [undefined, {deviceMemory: 8, maxTextureSize: 8192}]) {
    const art = {naturalWidth: 1024 * scale, naturalHeight: 2048 * scale, width: 512, height: 1024};
    const {artwork, images} = printHarness(art, caps);
    assert.equal(images.length, 1, 'one figure is drawn once, without an inset');
    const [, sx, sy, sw, sh, dx, dy, dw, dh] = images[0], w = art.naturalWidth, h = art.naturalHeight;
    // The v172 crop started below the large mouth but still included the chin
    // in this part of the actual source JPEG. Counting drawImage calls missed it.
    const duplicateChin = {x: w * .84, y: h * .3125, w: w * .16, h: h * .045};
    const overlapW = Math.min(sx + sw, duplicateChin.x + duplicateChin.w) - Math.max(sx, duplicateChin.x);
    const overlapH = Math.min(sy + sh, duplicateChin.y + duplicateChin.h) - Math.max(sy, duplicateChin.y);
    assert.ok(overlapW <= 0 || overlapH <= 0, 'no pixels from the enlarged second face enter the print');
    assert.ok(sy >= h * .30 && sx + sw <= w * .82 + 1e-8, 'keep the crop inside the lower figure');
    assert.ok(sx <= w * .20 && sx + sw >= w * .76 && sy <= h * .34 && sy + sh >= h * .86, 'retain the main face, chin and torso together');
    assert.ok(sx >= 0 && sy >= 0 && sx + sw <= w && sy + sh <= h);
    assert.ok(Math.abs(sw / sh - dw / dh) < 1e-10, 'uniform print scaling');
    assert.equal(dx, 0); assert.equal(dy, 57); assert.equal(dw, 512);
    assert.ok(Math.abs(dy + dh - (1004 - 1024 * .105)) < 1e-8);
    assert.equal(artwork.front.width, caps ? 1024 : 512);
  }
});

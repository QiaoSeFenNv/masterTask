/** Check the shipped bundle, its real store/API entry and reset, without browser or TCP dependencies. */
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {pathToFileURL} = require('node:url');
const {createServer} = require('./serve-web.cjs');
const {requestLocal} = require('./test-http.cjs');
const ROOT = path.resolve(__dirname, '..');
async function check() {
  const dist = path.join(ROOT, 'web/dist');
  const manifest = JSON.parse(await fs.readFile(path.join(dist, 'manifest.json'), 'utf8'));
  const source = await fs.readFile(path.join(dist, manifest.bundleFile), 'utf8');
  assert.equal(crypto.createHash('sha256').update(source).digest('hex'), manifest.bundleSha256);
  assert.equal(source, await fs.readFile(path.join(dist, 'game.bundle.js'), 'utf8'));
  assert.ok((await fs.readFile(path.join(dist, 'index.html'), 'utf8')).includes(manifest.mainFile));
  assert.ok((await fs.readFile(path.join(dist, manifest.mainFile), 'utf8')).includes(manifest.bundleFile));
  const {createPreviewAPI} = await import(pathToFileURL(path.join(dist, 'preview-api.js')).href);
  const roles = require('../shared/roles.json').roles;
  const memory = new Map(), date = '2027-01-01';
  const storage = {getItem: k => memory.get(k) || null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k)};
  let api = createPreviewAPI(roles, {storage, getToday: () => date});
  async function runtime(scenario, owned) {
    const req = vm.runInNewContext(source.replace('export function requireGame', 'function requireGame') + String.fromCharCode(10) + 'requireGame;', {setTimeout, clearTimeout, console});
    const local = new Map();
    req('js/env.js').setWx({
      getStorageSync: k => local.get(k) || '', setStorageSync: (k, v) => local.set(k, v), removeStorageSync: k => local.delete(k),
      login: o => o.success({code: 'artifact-check'}),
      request: o => queueMicrotask(() => o.success(api.request(o.method, o.url, o.data))),
    });
    assert.equal(req('js/config.js').BUILD_TAG, manifest.buildTag);
    assert.equal(JSON.stringify(req('data/roles.js').roles), JSON.stringify(roles));
    const store = req('js/store.js');
    await store.loadToday({nowDate: date});
    store.setTab('collection'); await store.loadCollection();
    const cards = store.state.collection.cards;
    assert.equal(cards.length, 18); assert.equal(cards.filter(c => c.owned).length, owned);
    assert.equal(cards[0].name, '普绪克×厄洛斯·正源之爱');
    assert.equal(cards[1].name, '雅典娜·勇气');
    if (store.state.draw) assert.equal(store.state.draw.role.name, '雅典娜·勇气');
    store.setTab('fusion'); store.selectFusionRole(cards[0].id);
    for (let i = 1; i < 18; i++) {
      assert.equal(store.stepFusionRole(1), true);
      assert.equal(store.state.fusionRoleId, cards[i].id);
    }
    assert.equal(store.stepFusionRole(1), false);
    return {scenario, catalog: cards.length, owned: cards.filter(c => c.owned).length, first: cards[0].name, last: cards[17].name, fusionLast: store.state.fusionRoleId, today: store.state.draw && store.state.draw.role.name};
  }
  const results = [await runtime('fresh', 0)];
  memory.set('roles.web-preview.v1', JSON.stringify({version: 2, visitor: 'v157-legacy-check',
    draws: {[date]: [{date, role: {...roles[0], name: '雅典娜·清醒'}, seed: 'legacy', tasks: [], checkins: [], seq: 1, source: 'base'}]}, rounds: {}, adGrants: {}}));
  api = createPreviewAPI(roles, {storage, getToday: () => date});
  results.push(await runtime('legacy two-card history', 1));
  api.reset(); results.push(await runtime('after reset/reload', 0));
  const server = createServer();
  for (const role of roles) {
    const file = require('../game/js/config.js').CARD_FILES[role.id];
    const response = await requestLocal(server, '/cards/' + file);
    assert.equal(response.status, 200);
    assert.ok(response.headers.get('content-type').includes('image/jpeg'));
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), await fs.readFile(path.join(ROOT, 'static/cards', file)));
  }
  return {buildVer: manifest.buildVer, bundleSha256: manifest.bundleSha256, roleFacesHTTP200: roles.length, runtime: results, visualVerified: false};
}
if (require.main === module) check().then(async result => {
  const output = path.join(ROOT, 'docs/v157');
  await fs.mkdir(output, {recursive: true});
  await fs.writeFile(path.join(output, 'artifact-check.json'), JSON.stringify(result, null, 2) + String.fromCharCode(10));
  console.log(JSON.stringify(result, null, 2));
}).catch(error => {console.error(error); process.exitCode = 1;});
module.exports = {check};

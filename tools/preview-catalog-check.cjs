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
  const indexSource = await fs.readFile(path.join(dist, 'index.html'), 'utf8');
  const mainSource = await fs.readFile(path.join(dist, manifest.mainFile), 'utf8');
  assert.ok(indexSource.includes(manifest.mainFile));
  for (const [name, hash] of Object.entries(manifest.files)) {
    assert.equal(crypto.createHash('sha256').update(await fs.readFile(path.join(dist, name))).digest('hex'), hash);
    assert.ok(name.includes(manifest.buildVer));
    if (name !== manifest.mainFile && !name.endsWith('.css')) assert.ok(mainSource.includes(name));
  }
  assert.ok(indexSource.includes(manifest.runtimeFiles['style.css']));
  const {createPreviewAPI} = await import(pathToFileURL(path.join(dist, manifest.runtimeFiles['preview-api.js'])).href);
  const {default: previewCatalog} = await import(pathToFileURL(path.join(dist, manifest.catalogFile)).href);
  for (const key of ['buildTag', 'buildVer', 'contentSha256', 'sourceRevision', 'sourceSnapshot', 'buildExplanation'])
    assert.deepEqual(previewCatalog[key], manifest[key]);
  const roles = require('../shared/roles.json').roles;
  const memory = new Map();
  let date = '2027-01-01';
  const storage = {getItem: k => memory.get(k) || null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k)};
  let api = createPreviewAPI(roles, {storage, getToday: () => date});
  async function runtime(scenario, owned, staleCatalog = false) {
    const req = vm.runInNewContext(source.replace('export function requireGame', 'function requireGame') + String.fromCharCode(10) + 'requireGame;', {setTimeout, clearTimeout, console});
    const local = new Map();
    req('js/env.js').setWx({
      getStorageSync: k => local.get(k) || '', setStorageSync: (k, v) => local.set(k, v), removeStorageSync: k => local.delete(k),
      login: o => o.success({code: 'artifact-check'}),
      request: o => queueMicrotask(() => o.success(api.request(o.method, o.url, o.data))),
    });
    assert.equal(req('js/config.js').BUILD_TAG, manifest.buildTag);
    assert.equal(JSON.stringify(req('data/roles.js').roles), JSON.stringify(roles));
    // Check the packaged dependency too: render.js catches missing story modules
    // and would otherwise silently hide every chapter in the browser preview.
    const story = req('js/story.js');
    for (const id of ['psycheeros', 'chronos', 'hebe']) {
      const sourceStory = story.storyForRole(id);
      assert.ok(sourceStory?.chapters.length > 1, id + ' chapters are in the shipped bundle');
      assert.equal(story.storyUnlockState([], sourceStory).unlockedSections, 0);
      assert.equal(story.storyUnlockState([id], sourceStory).allUnlocked, true);
    }
    if (staleCatalog) req('data/roles.js').roles = roles.slice(0, 2).map(r => ({...r, name: '旧两卡名称'}));
    const elements = new Map(), globalEvents = {};
    const element = selector => {
      if (!elements.has(selector)) elements.set(selector, {setAttribute() {}, addEventListener() {}});
      return elements.get(selector);
    };
    vm.runInNewContext(mainSource.replace(/^import .*;$/gm, ''), {
      document: {querySelector: element}, window: {addEventListener(name, fn) {globalEvents[name] = fn;}},
      ResizeObserver: class {observe() {}}, previewCatalog,
      createPreviewAPI(runtimeRoles) {
        assert.equal(runtimeRoles.length, 18);
        api = createPreviewAPI(runtimeRoles, {storage, getToday: () => date});
        return api;
      },
      installWechatBridge() {}, installPack3DHost: () => ({}),
      requireGame(name) {return name === 'js/app.js' ? {start: () => ({store: req('js/store.js')})} : req(name);},
    });
    assert.equal(element('#build-tag').textContent, manifest.buildTag + ' · 18卡');
    assert.ok(element('#build-tag').title.includes(manifest.buildVer));
    assert.equal(element('#build-tag').title, manifest.buildExplanation);
    assert.equal(element('#build-info').textContent, manifest.buildExplanation);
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
      globalEvents.keydown({key: 'ArrowRight', target: {}, preventDefault() {}});
      assert.equal(store.state.fusionRoleId, cards[i].id);
    }
    assert.equal(store.stepFusionRole(1), false);
    return {scenario, catalog: cards.length, badge: element('#build-tag').textContent, owned: cards.filter(c => c.owned).length, first: cards[0].name, last: cards[17].name, fusionLast: store.state.fusionRoleId, today: store.state.draw && store.state.draw.role.name};
  }
  const results = [await runtime('fresh', 0)];
  memory.set('roles.web-preview.v1', JSON.stringify({version: 2, visitor: 'v158-legacy-check',
    draws: {[date]: [{date, role: {...roles[0], name: '雅典娜·清醒'}, seed: 'legacy', tasks: [], checkins: [], seq: 1, source: 'base'}]}, rounds: {}, adGrants: {}}));
  api = createPreviewAPI(roles, {storage, getToday: () => date});
  results.push(await runtime('legacy two-card history', 1));
  api.reset(); results.push(await runtime('after reset/reload', 0));
  results.push(await runtime('stale two-card module repaired at actual main entry', 0, true));
  api.reset();
  const drawn = new Set();
  for (let day = 0; day < 80 && drawn.size < 18; day++) {
    date = new Date(Date.UTC(2027, 2, 1 + day)).toISOString().slice(0, 10);
    const today = api.request('GET', '/api/draw/today').data.data;
    const choice = today.offer.find(role => !drawn.has(role.id)) || today.offer[0];
    const result = api.request('POST', '/api/draw', {roleId: choice.id});
    assert.equal(result.statusCode, 200);
    assert.equal(result.data.data.role.name, roles.find(role => role.id === choice.id).name);
    assert.equal(result.data.data.quota.remaining, today.quota.remaining - 1);
    drawn.add(result.data.data.role.id);
  }
  assert.equal(drawn.size, 18, 'the API created by the actual main entry can draw every role');
  const server = createServer();
  for (const file of Object.keys(manifest.files)) {
    const response = await requestLocal(server, '/' + file);
    assert.equal(response.status, 200);
    assert.equal(crypto.createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex'), manifest.files[file]);
  }
  for (const role of roles) {
    const file = require('../game/js/config.js').CARD_FILES[role.id];
    const response = await requestLocal(server, '/cards/' + file);
    assert.equal(response.status, 200);
    assert.ok(response.headers.get('content-type').includes('image/jpeg'));
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), await fs.readFile(path.join(ROOT, 'static/cards', file)));
  }
  return {buildVer: manifest.buildVer, contentSha256: manifest.contentSha256, sourceRevision: manifest.sourceRevision,
    buildExplanation: manifest.buildExplanation, bundleSha256: manifest.bundleSha256, roleFacesHTTP200: roles.length, runtime: results, actualEntryDrawPool: [...drawn], visualVerified: false};
}
if (require.main === module) check().then(async result => {
  const output = path.join(ROOT, 'docs', require('../game/js/config.js').BUILD_TAG);
  await fs.mkdir(output, {recursive: true});
  await fs.writeFile(path.join(output, 'artifact-check.json'), JSON.stringify(result, null, 2) + String.fromCharCode(10));
  console.log(JSON.stringify(result, null, 2));
}).catch(error => {console.error(error); process.exitCode = 1;});
module.exports = {check};

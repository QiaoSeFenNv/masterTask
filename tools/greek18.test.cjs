const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {roles} = require('../shared/roles.json');
const config = require('../game/js/config.js');
const ROOT = path.resolve(__dirname, '..');
// Independent oracle, transcribed from 希腊弹18立意定版.
const EXPECTED = [
  ['psycheeros', '01-psyche-eros', '普绪克×厄洛斯·正源之爱', '不必等他回应'],
  ['athena', '02-athena', '雅典娜·勇气', '能改变与不能改变'],
  ['chronos', '03-chronos', '克洛诺斯·停滞', '下班公交'],
  ['hypnos', '04-hypnos', '许普诺斯·长眠', '十二小时'],
  ['hestia', '05-hestia', '赫斯提亚·厨神', '不点外卖'],
  ['nyx', '06-nyx', '倪克斯·熬夜', '晚睡一次'],
  ['hades', '07-hades', '哈迪斯·告别', '旧聊天'],
  ['artemis', '08-artemis', '阿尔忒弥斯·独行', '没去过'],
  ['muse', '09-muse', '缪斯·嘴甜', '不必每句话都剖白内心'],
  ['eros', '10-eros', '厄洛斯·告白', '把喜欢说清楚'],
  ['ares', '11-ares', '阿瑞斯·破坏', '旧衣服或卷纸'],
  ['dionysus', '12-dionysus', '狄俄尼索斯·任性', '没必要'],
  ['momus', '13-momus', '摩摩斯·笨蛋', '小小的犯傻'],
  ['aphrodite', '14-aphrodite', '阿佛洛狄忒·收拾', '洗头、刮胡子、化妆'],
  ['persephone', '15-persephone', '珀尔塞福涅·素颜', '不化妆，不额外收拾'],
  ['hebe', '16-hebe', '赫柏·撒娇', '撒一次娇'],
  ['nike', '17-nike', '尼刻·认输', '也可以是爱情'],
  ['pothos', '18-pothos', '波托斯·渴望', '大声说出来'],
];

function jpegSize(bytes) {
  assert.equal(bytes.readUInt16BE(0), 0xffd8);
  for (let i = 2; i < bytes.length;) {
    assert.equal(bytes[i], 0xff);
    const marker = bytes[i + 1], length = bytes.readUInt16BE(i + 2);
    if (marker === 0xc0 || marker === 0xc2) return [bytes.readUInt16BE(i + 7), bytes.readUInt16BE(i + 5)];
    i += 2 + length;
  }
  throw new Error('Missing JPEG dimensions');
}

test('v156: all 18 final names, identities, task IDs and client lines use the shared intent', async () => {
  assert.equal(roles.length, 18);
  assert.deepEqual(require('../game/data/roles.js'), require('../shared/roles.json'));
  const server = await import('../server/src/services/roles.ts');
  assert.deepEqual(server.ROLES, roles);
  const lines = require('../game/js/role-lines.js');
  const taskIds = new Set();
  for (const [id, , name, intent] of EXPECTED) {
    const role = roles.find(r => r.id === id);
    assert.equal(role.name, name);
    assert.ok(role.intro.includes(intent), id + ': identity follows intent');
    assert.equal(role.attribute, name.split('·')[1]);
    assert.equal(lines.taskOf(id), role.trait);
    assert.equal(lines.lineOf(id), role.tagline);
    assert.equal(role.tasks.length, 4);
    for (const task of role.tasks) { assert.ok(!taskIds.has(task.id)); taskIds.add(task.id); }
  }
  assert.equal(taskIds.size, 72);
});

test('v156: 18 compressed faces map one-to-one and remain outside the mini game package', () => {
  const assets = require('../game/js/assets.js');
  let total = 0;
  assert.equal(Object.keys(assets.REMOTE_FILES).filter(key => key.startsWith('role:')).length, 18);
  for (const [id, stem] of EXPECTED) {
    const file = 'greek18-v156/' + stem + '.jpg';
    assert.equal(config.CARD_FILES[id], file);
    assert.equal(assets.REMOTE_FILES['role:' + id], file);
    const bytes = fs.readFileSync(path.join(ROOT, 'static/cards', file));
    assert.deepEqual(jpegSize(bytes), [768, 1152]);
    assert.ok(bytes.length < 350 * 1024, id + ': bounded image transfer');
    assert.ok(!fs.existsSync(path.join(ROOT, 'game/assets', file)));
    total += bytes.length;
  }
  assert.ok(total < 5 * 1024 * 1024);
  assert.ok(Object.values(assets.FILES).every(file => !file.includes('greek18')));
});

test('v156: role-only preview/develop URLs preserve production, backs, cover and parallax routing', t => {
  const env = require('../game/js/env.js');
  const previousWx = env.getWx(), previousBase = config.ROLE_BASE_URL;
  t.after(() => { env.setWx(previousWx); config.ROLE_BASE_URL = previousBase; });
  config.ROLE_BASE_URL = undefined;
  for (const version of ['trial', 'release', 'develop']) {
    env.setWx({getAccountInfoSync: () => ({miniProgram: {envVersion: version}})});
    for (const [id, stem] of EXPECTED) {
      const base = version === 'develop' ? config.DEV_BASE_URL + '/static/cards/' : config.CARD_BASE_URL;
      assert.equal(config.cardUrl(id), base + 'greek18-v156/' + stem + '.jpg');
    }
    assert.equal(config.cardUrl('cardBack'), config.CARD_BASE_URL + 'card-back-greek.jpg');
  }
  config.ROLE_BASE_URL = './cards/';
  for (const [id, stem] of EXPECTED) {
    assert.equal(config.cardUrl(id), './cards/greek18-v156/' + stem + '.jpg');
    assert.equal(config.cardUrl(id, 'https://test.example/cards'), 'https://test.example/cards/greek18-v156/' + stem + '.jpg');
  }
  assert.equal(config.cardUrl('backPsycheeros'), config.CARD_BASE_URL + 'back-psyche-eros.jpg');
  assert.equal(config.parallaxUrls('psycheeros').bg, config.CARD_BASE_URL + 'parallax/bg-window.jpg');
});

test('v156: the real preview pool can draw all 18 and keeps refresh stability, names and task content', async () => {
  const {createPreviewAPI} = await import('../web/preview-api.js');
  const mem = new Map([['roles.web-preview.v1', JSON.stringify({version: 2, visitor: 'greek18-v156', draws: {}, rounds: {}, adGrants: {}})]]);
  let date = '2027-03-01';
  const api = createPreviewAPI(roles, {storage: {getItem: k => mem.get(k) || null, setItem: (k, v) => mem.set(k, v)}, getToday: () => date});
  const seen = new Set();
  for (let day = 0; day < 80 && seen.size < 18; day++) {
    date = new Date(Date.UTC(2027, 2, 1 + day)).toISOString().slice(0, 10);
    const before = api.request('GET', '/api/draw/today').data.data;
    assert.equal(before.offer.length, 9);
    assert.equal(new Set(before.offer.map(r => r.id)).size, 9);
    assert.deepEqual(api.request('GET', '/api/draw/today').data.data.offer, before.offer);
    const chosen = before.offer.find(r => !seen.has(r.id)) || before.offer[0];
    const result = api.request('POST', '/api/draw', {roleId: chosen.id});
    assert.equal(result.statusCode, 200);
    const current = roles.find(r => r.id === chosen.id), draw = result.data.data;
    assert.equal(draw.role.name, current.name);
    assert.equal(draw.role.intro, current.intro);
    assert.ok(draw.tasks.every(task => current.tasks.some(t => t.id === task.id && t.text === task.text)));
    assert.equal(draw.quota.remaining, before.quota.remaining - 1);
    seen.add(chosen.id);
  }
  assert.equal(seen.size, 18);
  assert.equal(api.request('GET', '/api/stats').data.data.collected.length, 18);
});

test('v156: existing two-card preview history keeps ownership but displays the updated full name', async () => {
  const {createPreviewAPI} = await import('../web/preview-api.js');
  const date = '2027-03-01';
  const old = {...roles[0], name: '雅典娜·清醒'};
  const profile = {version: 2, visitor: 'legacy', draws: {[date]: [{date, role: old, seed: 'old', tasks: [], checkins: [], seq: 1, source: 'base'}]}, rounds: {}, adGrants: {}};
  const api = createPreviewAPI(roles, {storage: {getItem: () => JSON.stringify(profile), setItem() {}}, getToday: () => date});
  const today = api.request('GET', '/api/draw/today').data.data;
  assert.equal(today.draw.role.name, '雅典娜·勇气');
  assert.equal(today.draw.role.id, 'athena');
  assert.equal(today.draw.times, 1);
});

function setup() {
  const env = require('../game/js/env.js'), draw = require('../game/js/draw.js');
  const requests = [], ops = [], stack = [];
  const info = () => ({windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: {top: 44, bottom: 778}});
  env.setWx({getWindowInfo: info, getSystemInfoSync: info, createImage() {
    const img = {width: 768, height: 1152};
    Object.defineProperty(img, 'src', {set(source) { img.source = source; requests.push(img); }});
    return img;
  }});
  const ctx = new Proxy({font: '12px sans-serif', globalAlpha: 1,
    save() { stack.push({font: this.font, globalAlpha: this.globalAlpha}); },
    restore() { Object.assign(this, stack.pop() || {}); },
    measureText(text) { return {width: String(text).length * (parseFloat(/([\d.]+)px/.exec(this.font)?.[1]) || 12)}; },
    createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}}),
    drawImage: (...args) => ops.push(['image', ...args]), fillText: (...args) => ops.push(['text', ...args]),
  }, {get: (target, key) => key in target ? target[key] : () => {}});
  draw.init({width: 750, height: 1624, getContext: () => ctx});
  for (const name of ['assets', 'role-art', 'cardface', 'cardback', 'today-card', 'render']) delete require.cache[require.resolve('../game/js/' + name + '.js')];
  const assets = require('../game/js/assets.js');
  for (const role of roles) assets.preloadRole(role.id);
  requests.forEach(img => img.onload());
  return {vp: env.viewport(), ops, assets, view: require('../game/js/render.js')};
}

test('v156: today, collection and fusion paint the correct loaded face for every role; synthesis keeps that identity', () => {
  const {vp, ops, assets, view} = setup();
  const fusion = require('../game/js/fusion.js'), layout = require('../game/js/layout.js');
  const today = require('../game/js/today-card.js').create();
  const inventory = {version: 1, roles: Object.fromEntries(roles.map(r => [r.id, {plain: 2, holo: 0, effect: 0, seenTimes: 2, displayTier: 1}]))};
  const cards = roles.map(r => ({...r, owned: true, times: 2, tier: 1}));
  for (let i = 0; i < roles.length; i++) {
    const role = roles[i], img = assets.peekRole(role.id);
    assert.ok(img, role.id + ': ready');
    const state = {tab: 'today', status: 'ready', date: '2027-03-01', draw: {date: '2027-03-01', seed: role.id, role, tasks: []}, anim: {kind: ''}, scroll: 0, fusion: inventory, collection: {cards, loading: false}, fusionRoleId: role.id};
    ops.length = 0;
    today.render(vp, state, {hint: false});
    assert.ok(ops.some(op => op[0] === 'image' && op[1] === img), role.id + ': today face');
    ops.length = 0;
    view.renderCollection(vp, {...state, scroll: Math.max(0, layout.collectionCardRect(i).y - 44)});
    assert.ok(ops.some(op => op[0] === 'image' && op[1] === img), role.id + ': collection face');
    ops.length = 0;
    const result = view.renderFusion(vp, state);
    assert.ok(ops.some(op => op[0] === 'image' && op[1] === img), role.id + ': fusion face');
    assert.ok(ops.some(op => op[0] === 'text' && op[1] === role.name));
    const switches = result.zones.filter(z => z.id === 'fusion-select');
    assert.equal(switches.length, 2);
    assert.equal(switches[1].roleId, roles[(i + 1) % 18].id);
    assert.equal(switches[0].roleId, roles[(i + 17) % 18].id);
    assert.ok(switches.every(z => z.rect.w >= 34 && z.rect.x >= layout.PAD && z.rect.x + z.rect.w <= 375 - layout.PAD));
    assert.equal(fusion.tierOf(inventory, role.id), fusion.TIER_PLAIN, 'duplicates never auto-upgrade');
    const fused = fusion.fuse(inventory, role.id, 'holo');
    assert.ok(fused.ok);
    assert.equal(fusion.getRoleCounts(fused.inventory, role.id).holo, 1);
    assert.equal(assets.peekRole(role.id), img, 'synthesis preserves face mapping');
  }
});

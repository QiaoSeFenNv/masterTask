/** Build the real Canvas game as a self-contained static browser preview. */
const fs = require('node:fs/promises');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
const WEB = path.join(ROOT, 'web');
const OUTPUT = path.join(WEB, 'dist');
function readSourceRevision(root = ROOT) {
  const git = args => execFileSync('git', args, {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();
  try {
    const commit = git(['rev-parse', 'HEAD']);
    if (!/^[a-f0-9]{40,64}$/.test(commit)) throw new Error('Invalid Git revision');
    // Generated dist files do not make an otherwise clean source checkout dirty.
    const dirty = Boolean(git(['status', '--porcelain=v1', '--untracked-files=normal', '--',
      'game', 'shared/roles.json', 'web/main.js', 'web/index.html', 'web/style.css',
      'web/preview-api.js', 'web/wx-bridge.js', 'web/pack3d-host.js', 'web/pack3d.html',
      'web/vendor', 'tools/build-web.cjs']));
    return {commit, dirty};
  } catch (_) {
    return {commit: null, dirty: null};
  }
}
// Also supports the sample by itself in checkouts without the generated PAG/game assets.
async function copyAthenaSample(output = OUTPUT) {
  await fs.mkdir(output, {recursive: true});
  for (const name of ['athena3d.html', 'pack3d.html', 'athena-sample.jpg'])
    await fs.copyFile(path.join(WEB, name), path.join(output, name));
  // Mirror the server-hosted pack cover for both offline preview entry points.
  const cover = require('../game/js/config.js').CARD_FILES.cover;
  await fs.mkdir(path.join(output, 'cards'), {recursive: true});
  await fs.copyFile(path.join(ROOT, 'static/cards', cover), path.join(output, 'cards', cover));
  // The sample imports an ESM build of the same canonical CommonJS scene used by the game.
  const sceneSource = await fs.readFile(path.join(ROOT, 'game/js/pack3d-scene.js'), 'utf8');
  const flowSource = await fs.readFile(path.join(ROOT, 'game/js/pack-flow.js'), 'utf8');
  await fs.writeFile(path.join(output, 'pack-flow.js'), flowSource.replace('module.exports =', 'export default'));
  await fs.writeFile(path.join(output, 'pack3d-scene.js'), sceneSource.replace("const packFlow = require('./pack-flow.js');", "import packFlow from './pack-flow.js';")
    .replace('module.exports = {createPackScene, createPackArtwork};', 'export {createPackScene, createPackArtwork};'));
  await fs.cp(path.join(WEB, 'vendor'), path.join(output, 'vendor'), {recursive: true});
  // Resolve the addon locally without an inline import map in the production CSP.
  const roomFile = path.join(output, 'vendor/three/examples/jsm/environments/RoomEnvironment.js');
  await fs.writeFile(roomFile, (await fs.readFile(roomFile, 'utf8')).replace("from 'three'", "from '../../../three.module.js'"));
  return output;
}
async function build() {
  const roleData = JSON.parse(await fs.readFile(path.join(ROOT, 'shared/roles.json'), 'utf8'));
  const miniData = require('../game/data/roles.js');
  if (roleData.roles.length !== 18 || new Set(roleData.roles.map(role => role.id)).size !== 18)
    throw new Error('The Greek catalog must contain all 18 unique roles.');
  if (JSON.stringify(miniData) !== JSON.stringify({version: roleData.version, roles: roleData.roles}))
    throw new Error('Mini-game catalog is out of sync. Run node tools/sync-roles.cjs before building.');
  // Repackage the existing tear asset; generated Base64 is never required in a fresh clone.
  await require("./pack-pag-tear.cjs").packTearTemplate(
    JSON.parse(await fs.readFile(path.join(ROOT,"tools/pag/tear-template.json"),"utf8")),
    await fs.readFile(path.join(ROOT,"tools/pag/tear.pag")));
  // Delete only this generated directory; resolve its parent before any recursive operation.
  const root = await fs.realpath(ROOT);
  const parent = await fs.realpath(WEB);
  if (parent !== path.join(root, 'web') || OUTPUT !== path.join(ROOT, 'web', 'dist'))
    throw new Error('Refusing to replace an output directory outside web/dist.');
  await fs.rm(OUTPUT, {recursive: true, force: true});
  await fs.mkdir(path.join(OUTPUT, 'assets'), {recursive: true});
  await fs.mkdir(path.join(OUTPUT, 'vendor', 'pag'), {recursive: true});
  await copyAthenaSample();
  // Mirror only the static role faces; the shipping mini game fetches them remotely.
  const cardFiles = require('../game/js/config.js').CARD_FILES;
  for (const role of roleData.roles) {
    const file = cardFiles[role.id];
    if (!file) throw new Error('Missing card face: ' + role.id);
    const target = path.join(OUTPUT, 'cards', file);
    await fs.mkdir(path.dirname(target), {recursive: true});
    await fs.copyFile(path.join(ROOT, 'static/cards', file), target);
  }
  const modules = [];
  const jsRoot = path.join(ROOT, 'game/js');
  for (const name of (await fs.readdir(jsRoot)).filter(name => name.endsWith('.js')).sort()) {
    modules.push(['js/' + name, await fs.readFile(path.join(jsRoot, name), 'utf8')]);
  }
  const roles = roleData;
  modules.push(['data/roles.js', 'module.exports = ' + JSON.stringify({version: roles.version, roles: roles.roles}) + ';']);
  for (const name of ['data/reveal-pag.js', 'data/tear-pag.js', 'vendor/pag/libpag.js'])
    modules.push([name, await fs.readFile(path.join(ROOT, 'game', name), 'utf8')]);
  const loader = String.raw`
const cache = Object.create(null);
function resolve(parent, requested) {
  const address = requested.startsWith('.') ? parent.slice(0, parent.lastIndexOf('/') + 1) + requested : requested;
  const parts = [];
  for (const part of address.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (!parts.length) throw new Error('Invalid module path'); parts.pop(); }
    else parts.push(part);
  }
  let name = parts.join('/');
  if (!name.endsWith('.js')) name += '.js';
  return name;
}
export function requireGame(requested, parent = '') {
  const name = resolve(parent, requested);
  if (cache[name]) return cache[name].exports;
  const factory = factories[name];
  if (!factory) throw new Error('Preview module missing: ' + name);
  const module = {exports: {}};
  cache[name] = module;
  factory(module, module.exports, child => requireGame(child, name));
  return module.exports;
}
`;
  const bundle = '// Built from the production game modules.\nconst factories = {\n' +
    modules.map(([name, source]) => JSON.stringify(name) + ': function(module, exports, require) {\n' + source + '\n}').join(',\n') +
    '\n};\n' + loader;
  const bundleSha256 = crypto.createHash('sha256').update(bundle).digest('hex');
  const buildTag = (require('../game/js/config.js').BUILD_TAG || 'v160');
  const entrySource = await fs.readFile(path.join(WEB, 'main.js'), 'utf8');
  const indexSource = await fs.readFile(path.join(WEB, 'index.html'), 'utf8');
  const builderSource = await fs.readFile(__filename, 'utf8');
  const sourceRevision = readSourceRevision();
  const catalogSource = 'export default ' + JSON.stringify(roleData) + ';\n';
  const dependencyNames = ['preview-api.js', 'wx-bridge.js', 'pack3d-host.js', 'style.css'];
  const dependencies = await Promise.all(dependencyNames.map(async name => [name, await fs.readFile(path.join(WEB, name), 'utf8')]));
  const contentHash = crypto.createHash('sha256').update(bundle).update(entrySource).update(indexSource)
    .update(catalogSource).update(builderSource).update(JSON.stringify(sourceRevision));
  for (const [name, source] of dependencies) contentHash.update(name).update(source);
  const contentSha256 = contentHash.digest('hex');
  const buildVer = buildTag + '-' + contentSha256.slice(0, 8);
  const baseline = sourceRevision.commit
    ? sourceRevision.commit + (sourceRevision.dirty ? '（含未提交改动）' : '（工作区干净）')
    : '未提供 Git 信息';
  const buildExplanation = '构建：' + buildVer + '\n内容指纹：' + contentSha256.slice(0, 8) +
    '（预览资源 SHA-256，不是 Git commit）\n源码基线：' + baseline +
    '\n同步提交由同步仓库生成；与内容指纹属于不同标识，数值无需相同。';
  const buildIdentity = {buildTag, buildVer, contentSha256, sourceRevision, buildExplanation};
  const bundleFile = 'game.bundle.' + buildVer + '.js';
  const mainFile = 'main.' + buildVer + '.js';
  const catalogFile = 'catalog.' + buildVer + '.js';
  await fs.writeFile(path.join(OUTPUT, catalogFile), 'export default ' + JSON.stringify({...roleData, ...buildIdentity}) + ';\n');
  await fs.writeFile(path.join(OUTPUT, 'game.bundle.js'), bundle);
  await fs.writeFile(path.join(OUTPUT, bundleFile), bundle);
  const runtimeFiles = {catalog: catalogFile, bundle: bundleFile, main: mainFile};
  for (const [name, source] of dependencies) {
    const ext = path.extname(name), filename = name.slice(0, -ext.length) + '.' + buildVer + ext;
    runtimeFiles[name] = filename;
    await fs.writeFile(path.join(OUTPUT, filename), source);
    await fs.writeFile(path.join(OUTPUT, name), source);
  }
  await fs.copyFile(path.join(WEB, 'favicon.svg'), path.join(OUTPUT, 'favicon.svg'));
  // #116 给 dist/index.html 与 dist/main.js 的脚本/样式引用附加构建版本 query，避免刷新命中旧 bundle 缓存
  const indexHtml = indexSource
    .replace('__BUILD_EXPLANATION__', buildExplanation)
    .replace('./style.css', './' + runtimeFiles['style.css'] + '?v=' + buildVer)
    .replace('./main.js', './' + mainFile + '?v=' + buildVer);
  await fs.writeFile(path.join(OUTPUT, 'index.html'), indexHtml);
  const mainJs = entrySource
    .replace('./game.bundle.js', './' + bundleFile + '?v=' + buildVer)
    .replace('./catalog.js', './' + catalogFile + '?v=' + buildVer)
    .replace('./preview-api.js', './' + runtimeFiles['preview-api.js'] + '?v=' + buildVer)
    .replace('./wx-bridge.js', './' + runtimeFiles['wx-bridge.js'] + '?v=' + buildVer)
    .replace('./pack3d-host.js', './' + runtimeFiles['pack3d-host.js'] + '?v=' + buildVer);
  await fs.writeFile(path.join(OUTPUT, 'main.js'), mainJs);
  await fs.writeFile(path.join(OUTPUT, mainFile), mainJs);
  // Copy only local packaged image assets (bg/foil); role portraits are loaded from CARD_BASE_URL.
  for (const name of Object.values(require('../game/js/assets.js').FILES)) {
    if (/^https?:\/\//i.test(name)) continue;
    const target=path.join(OUTPUT,'assets',name);
    await fs.mkdir(path.dirname(target),{recursive:true});
    await fs.copyFile(path.join(ROOT,'game/assets',name),target);
  }
  for (const file of Object.values(require('../game/js/assets.js').SOUND_FILES)) {
    const target=path.join(OUTPUT,'assets',file);
    await fs.mkdir(path.dirname(target),{recursive:true});
    await fs.copyFile(path.join(ROOT,'game/assets',file),target);
  }
  await fs.writeFile(path.join(OUTPUT, 'vendor/pag/libpag.wasm'),
    zlib.brotliDecompressSync(await fs.readFile(path.join(ROOT, 'game/vendor/pag/libpag.wasm.br'))));
  for (const name of ['LICENSE.txt', 'NOTICE.txt'])
    await fs.copyFile(path.join(ROOT, 'game/vendor/pag', name), path.join(OUTPUT, 'vendor/pag', name));
  const files = {};
  for (const file of Object.values(runtimeFiles))
    files[file] = crypto.createHash('sha256').update(await fs.readFile(path.join(OUTPUT, file))).digest('hex');
  await fs.writeFile(path.join(OUTPUT, 'manifest.json'), JSON.stringify({
    version: 1, ...buildIdentity, bundleFile, mainFile, catalogFile, runtimeFiles, files, builtAt: new Date().toISOString(), roleCount: roles.roles.length,
    sdk: 'libpag-miniprogram@4.3.51', bundleSha256,
    dataMode: 'browser-local-preview',
    pages: {today:'3d-double-sided-card',calendar:'card-grid-3d-viewer',collection:'oil-painted-cards'},
    pack: 'threejs-pouch-carousel-pag-tear-with-2d-fallback',
  }, null, 2) + '\n');
  console.log('Built Web preview: web/dist (' + roles.roles.length + ' roles; production Canvas and PAG modules).');
  return OUTPUT;
}
if (require.main === module) (process.argv.includes('--athena-only') ? copyAthenaSample() : build()).then(() => {
  if (process.argv.includes('--serve')) require('./serve-web.cjs').start();
}).catch(error => { console.error(error); process.exitCode = 1; });
module.exports = {build, copyAthenaSample, readSourceRevision, OUTPUT};

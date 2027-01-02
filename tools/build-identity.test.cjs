/** #161: content fingerprints and Git revisions must be distinct and traceable. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {pathToFileURL} = require('node:url');
const {build, readSourceRevision, OUTPUT} = require('./build-web.cjs');

test('#161: Git provenance reports its baseline and local edits without inventing a sync commit', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'roles-build-identity-'));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  assert.deepEqual(readSourceRevision(root), {commit: null, dirty: null});
  const git = (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();
  git('init', '--quiet');
  await fs.mkdir(path.join(root, 'game/js'), {recursive: true});
  const file = path.join(root, 'game/js/config.js');
  await fs.writeFile(file, 'fixture');
  git('add', 'game');
  git('-c', 'user.name=Build test', '-c', 'user.email=build@example.invalid', 'commit', '--quiet', '-m', 'fixture');
  const commit = git('rev-parse', 'HEAD');
  assert.deepEqual(readSourceRevision(root), {commit, dirty: false});
  await fs.mkdir(path.join(root, 'web/dist'), {recursive: true});
  await fs.writeFile(path.join(root, 'web/dist/manifest.json'), '{}');
  assert.deepEqual(readSourceRevision(root), {commit, dirty: false}, 'generated output is not a source edit');
  await fs.writeFile(file, 'edited fixture');
  assert.deepEqual(readSourceRevision(root), {commit, dirty: true});
  git('restore', 'game');
  await fs.writeFile(path.join(root, 'game/js/new.js'), 'new source');
  assert.deepEqual(readSourceRevision(root), {commit, dirty: true}, 'untracked game modules are part of the build too');
});

test('#161: v165 entry, running badge, catalog and manifest share one explained build identity', async () => {
  await build();
  const manifest = JSON.parse(await fs.readFile(path.join(OUTPUT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.buildTag, 'v165');
  assert.match(manifest.contentSha256, /^[a-f0-9]{64}$/);
  assert.equal(manifest.buildVer, 'v165-' + manifest.contentSha256.slice(0, 8));
  assert.deepEqual(manifest.sourceRevision, readSourceRevision());
  const {default: catalog} = await import(pathToFileURL(path.join(OUTPUT, manifest.catalogFile)).href);
  for (const key of ['buildTag', 'buildVer', 'contentSha256', 'sourceRevision', 'sourceSnapshot', 'buildExplanation'])
    assert.deepEqual(catalog[key], manifest[key], key + ' comes from the same build');
  assert.match(manifest.buildExplanation, /内容指纹/);
  assert.match(manifest.buildExplanation, /源码提交/);
  assert.ok(manifest.buildExplanation.includes(manifest.sourceSnapshot.commit));
  assert.match(manifest.sourceSnapshot.commit, /^[a-f0-9]{40}$/);
  if (manifest.sourceRevision.commit) assert.ok(manifest.buildExplanation.includes(manifest.sourceRevision.commit));
  if (manifest.sourceRevision.dirty) assert.match(manifest.buildExplanation, /含未提交改动/);
  const html = await fs.readFile(path.join(OUTPUT, 'index.html'), 'utf8');
  assert.match(html, /<summary[^>]*id="build-tag"[^>]*>v165<\/summary>/);
  assert.ok(html.includes(manifest.buildExplanation), 'native badge disclosure works before the entry module runs');
  assert.ok(!html.includes('__BUILD_EXPLANATION__'));
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'roles-verify-source-'));
  try {
    execFileSync('git', ['clone', '--quiet', '--branch', 'source', path.join(OUTPUT, manifest.sourceSnapshot.bundleFile), root], {stdio: ['ignore', 'pipe', 'pipe']});
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();
    assert.equal(commit, manifest.sourceSnapshot.commit);
    for (const name of ['game/js/app.js', 'game/js/store.js', 'game/data/roles.js', 'shared/roles.json', 'web/main.js', 'web/wx-bridge.js', 'tools/build-web.cjs'])
      assert.deepEqual(await fs.readFile(path.join(root, name)), await fs.readFile(path.resolve(__dirname, '..', name)), name + ' matches the displayed source commit');
    const response = await require('./test-http.cjs').requestLocal(require('./serve-web.cjs').createServer(), '/' + manifest.sourceSnapshot.bundleFile);
    assert.equal(response.status, 200);
    assert.equal(require('node:crypto').createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex'), manifest.sourceSnapshot.bundleSha256);
    execFileSync(process.execPath, ['tools/build-web.cjs'], {cwd: root, stdio: ['ignore', 'pipe', 'pipe']});
    const rebuilt = JSON.parse(await fs.readFile(path.join(root, 'web/dist/manifest.json'), 'utf8'));
    assert.equal(rebuilt.sourceSnapshot.commit, manifest.sourceSnapshot.commit, 'cloned source reproduces the same Git snapshot');
    assert.equal(rebuilt.bundleSha256, manifest.bundleSha256, 'cloned source reproduces the exact game bundle');
    assert.equal(rebuilt.buildVer, manifest.buildVer, 'cloned source reproduces the same build identity');
  } finally { await fs.rm(root, {recursive: true, force: true}); }
  await require('./preview-catalog-check.cjs').check();
});

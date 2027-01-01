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

test('#161: v160 entry, running badge, catalog and manifest share one explained build identity', async () => {
  await build();
  const manifest = JSON.parse(await fs.readFile(path.join(OUTPUT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.buildTag, 'v160');
  assert.match(manifest.contentSha256, /^[a-f0-9]{64}$/);
  assert.equal(manifest.buildVer, 'v160-' + manifest.contentSha256.slice(0, 8));
  assert.deepEqual(manifest.sourceRevision, readSourceRevision());
  const {default: catalog} = await import(pathToFileURL(path.join(OUTPUT, manifest.catalogFile)).href);
  for (const key of ['buildTag', 'buildVer', 'contentSha256', 'sourceRevision', 'buildExplanation'])
    assert.deepEqual(catalog[key], manifest[key], key + ' comes from the same build');
  assert.match(manifest.buildExplanation, /内容指纹/);
  assert.match(manifest.buildExplanation, /不是 Git commit/);
  assert.match(manifest.buildExplanation, /同步提交/);
  if (manifest.sourceRevision.commit) assert.ok(manifest.buildExplanation.includes(manifest.sourceRevision.commit));
  if (manifest.sourceRevision.dirty) assert.match(manifest.buildExplanation, /含未提交改动/);
  const html = await fs.readFile(path.join(OUTPUT, 'index.html'), 'utf8');
  assert.match(html, /<summary[^>]*id="build-tag"[^>]*>v160<\/summary>/);
  assert.ok(html.includes(manifest.buildExplanation), 'native badge disclosure works before the entry module runs');
  assert.ok(!html.includes('__BUILD_EXPLANATION__'));
  await require('./preview-catalog-check.cjs').check();
});

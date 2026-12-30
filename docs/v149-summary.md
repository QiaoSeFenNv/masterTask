# v149 summary

Date: 2026-12-30. Based on the existing v148 working copy and the three requested items in `docs/astra-ptcgp-prompt.md`. Existing working-copy changes were preserved.

## Implemented changes

1. **Brand band: 15% to 10.5%.** Located the original hard-coded 154px band at y=14 in the 512×1024 print drawing in `game/js/pack3d-scene.js`. Introduced `BRAND_BAND_RATIO = .105` and fitted the brand lettering inside the shorter band. Reframed the existing Athena illustration without changing its proportions, keeping her plume, raised arm and feet clear of the band and main title. Only scenery below Athena blends into the title area. The existing Athena image files were retained; no new art or Pokemon assets were introduced.
2. **Main tear flash: 280ms to 115ms.** Kept the existing local seam exposure, its brief peak at about 14ms, and continuous wrapper/strip drawing. Both Canvas and PAG use the same timing. Cards start moving at the physical mouth at 125ms, within one 60Hz frame of the flash ending, with 820ms slides and 60ms staggering. Elapsed slide timing accounts for the actual completion duration. The existing seam afterglow, strip flight and reveal/quota flow remain intact.
3. **Capability-based print resolution.** Capable devices receive 1024×2048 front/back print textures and matching baked handoff surfaces. Low-end and unknown devices retain 512×1024. Selection requires GPU support for a 2048px texture plus sufficient reported memory, CPU concurrency or wx benchmark capacity; explicit low-capacity reports veto the upgrade. DPR alone never upgrades textures. Browser and wx hosts supply platform capabilities; the shared scene remains platform-neutral. Canvas drawing coordinates scale with the selected backing resolution, including lettering and seals.

BUILD_TAG and related visible/fallback labels and test assertions were bumped to v149. Regenerated the local static build: **v149-afbd7eb8**. Its manifest and bundle hash agree.

The complete 2D fallback and wx host structure are preserved. No issue 139–141 behavior was implemented or changed. The edits to SE139/SE140 tests are strictly v148-to-v149 string substitutions, verified against the starting files. No SE141 file was changed.

## Changed files

This list is relative to the starting working copy, not to the older Git baseline.

Game source:

- `game/js/config.js`
- `game/js/pack-flow.js`
- `game/js/pack3d-host-wx.js`
- `game/js/pack3d-scene.js`
- `game/js/packview.js`

Web source:

- `web/index.html`
- `web/main.js`
- `web/pack3d-host.js`
- `web/pack3d.html`

Build tooling and tests:

- `tools/build-web.cjs`
- `tools/carousel.test.cjs`
- `tools/fusion.test.cjs` — build-tag assertions/comments only.
- `tools/pack3d.test.cjs`
- `tools/se139.test.cjs` — version strings only.
- `tools/se140.test.cjs` — version strings only.

Regenerated output:

- `web/dist/game.bundle.js`
- `web/dist/index.html`
- `web/dist/main.js`
- `web/dist/manifest.json`
- `web/dist/pack3d-host.js`
- `web/dist/pack3d-scene.js`
- `web/dist/pack3d.html`

Report:

- `docs/v149-summary.md`

## Test results

| Command/check | Result |
| --- | --- |
| `node --test tools/pack3d.test.cjs tools/carousel.test.cjs tools/pag-tear.test.cjs tools/booster-pack.test.cjs` | PASS: all 4 test files. |
| `node tools/pack3d.test.cjs` | PASS: 23/23 cases, including both texture tiers, GPU limits, band/subject geometry, tier-preserving handoff, browser fallback and wx capability APIs. |
| `node tools/carousel.test.cjs` | PASS: 24/24 cases, including the 115ms flash, short peak, continued wrapper drawing, local exposure, 125ms card start, 820ms slide and Canvas/PAG handoff. |
| `node tools/build-web.cjs` | PASS; generated v149-afbd7eb8. |
| Generated files, manifest/bundle hash, whitespace checks | PASS. |
| `node --test tools/*.test.cjs` | Started on the unmodified v148 copy; stalled in the HTTP tests and was interrupted. Used the bounded full-suite command below to obtain results for every file. |
| `node --test --test-timeout=30000 tools/*.test.cjs` | Final result: 17/20 files pass; 3 pre-existing environment failures. Exit 1, approximately 32.9s. |
| Same bounded full suite on a saved pre-change v148 source tree | Same 17/20 result and same 3 failing files. |

The three failing files reproduce before these changes:

- `tools/collection.test.cjs`: its CSP HTTP test cannot listen on localhost: `listen EPERM: operation not permitted 127.0.0.1`.
- `tools/role-video.test.cjs`: the corresponding localhost CSP test fails with the same `listen EPERM`.
- `tools/draw-count.test.cjs`: the SQLite integration test cannot launch its subprocess (`spawnSync /usr/bin/node EPERM`), and the HTTP integration path stalls, requiring the 30-second file timeout. The subprocess failure and stall were reproduced on the saved v148 sources.

**Missing binary assets:** no missing-binary-asset `ENOENT` failure was observed in this run. The failures above are sandbox permission/time-out failures; they are not classified as missing assets or v149 regressions. No assets were fabricated to make tests pass.

**Validation limits:** browser screenshot validation was attempted but Chromium could not start under the VM's socket restrictions (`setsockopt: Operation not permitted`). No screenshot or physical-device validation is claimed. The functional scene/host and rendering-geometry tests pass.

I checked `modern-web-guidance` for canvas resolution, but the package was unavailable in the offline npm cache; no external guide was applied.

No commit, push, deployment or PC synchronization was performed. Work stopped after writing this report.

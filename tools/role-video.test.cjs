const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const { pathToFileURL } = require("node:url");

const sharedPath = path.join(__dirname, "../shared/roles.json");
const shared = JSON.parse(fs.readFileSync(sharedPath, "utf8"));
const roles = shared.roles;

// Fallback to shared/roles.json in memory when game/data/roles.js has not been generated yet.
const generatedRolesPath = path.resolve(__dirname, "../game/data/roles.js");
if (!fs.existsSync(generatedRolesPath)) {
  const origResolve = Module._resolveFilename;
  Module._resolveFilename = function (request, parent, isMain, options) {
    if (request === "../data/roles.js" && parent && parent.filename && parent.filename.includes(`${path.sep}game${path.sep}js${path.sep}`)) {
      return sharedPath;
    }
    return origResolve.call(this, request, parent, isMain, options);
  };
}

function reloadGameModules() {
  const names = [
    "env", "config", "draw", "layout", "theme", "animation", "assets", "glass",
    "role-lines", "role-video", "cardface", "cardback", "holo-card", "role-art", "today-card",
    "calendar-card", "pack", "pack-motion", "effects", "pag-reveal", "pag-tear",
    "packet-surface", "tear-flight", "tear-stage-layout", "packview", "sfx",
    "api", "store", "render", "app", "bg", "backdrop", "starfield",
  ];
  for (const name of names) {
    const resolved = path.resolve(__dirname, "../game/js", name + ".js");
    delete require.cache[resolved];
  }
}

function createHarness(opts = {}) {
  reloadGameModules();
  const env = require("../game/js/env.js");
  const draw = require("../game/js/draw.js");
  const storage = {};
  const createdVideos = [];
  const vibrates = [];
  const hideListeners = [];
  const ops = [];
  const stack = [];
  let mouseMoveCb = null;

  const width = opts.width || 375;
  const height = opts.height || 812;
  const win = () => ({
    windowWidth: width,
    windowHeight: height,
    screenWidth: width,
    screenHeight: height,
    pixelRatio: 2,
    safeArea: { top: 44, bottom: height - 34 },
  });

  const wxMock = {
    getWindowInfo: win,
    getSystemInfoSync: win,
    getStorageSync: (k) => (k in storage ? storage[k] : ""),
    setStorageSync: (k, v) => { storage[k] = String(v); },
    removeStorageSync: (k) => { delete storage[k]; },
    onHide: (fn) => hideListeners.push(fn),
    onShow: () => {},
    onTouchStart: () => {},
    onTouchMove: () => {},
    onTouchEnd: () => {},
    onMouseMove: (fn) => { mouseMoveCb = fn; },
    onMouseLeave: () => {},
    createCanvas: () => null,
    showToast: () => {},
  };

  if (opts.vibrate !== false) {
    wxMock.vibrateShort = (arg) => vibrates.push(arg);
  }

  if (opts.video !== false) {
    wxMock.createVideo = (options) => {
      const listeners = {
        play: [], pause: [], ended: [], error: [], timeupdate: [], tap: [],
        loadeddata: [], canplay: [],
      };
      const instance = {
        options,
        x: options.x,
        y: options.y,
        width: options.width,
        height: options.height,
        src: options.src,
        muted: Boolean(options.muted),
        played: 0,
        loaded: 0,
        paused: 0,
        stopped: 0,
        destroyed: 0,
        load() { this.loaded++; },
        play() {
          this.played++;
          return opts.playResult ? opts.playResult(this) : undefined;
        },
        pause() { this.paused++; },
        stop() { this.stopped++; },
        destroy() { this.destroyed++; },
        onPlay(fn) { listeners.play.push(fn); },
        onLoadedData(fn) { listeners.loadeddata.push(fn); },
        onCanplay(fn) { listeners.canplay.push(fn); },
        onPause(fn) { listeners.pause.push(fn); },
        onEnded(fn) { listeners.ended.push(fn); },
        onError(fn) { listeners.error.push(fn); },
        onTimeUpdate(fn) { listeners.timeupdate.push(fn); },
        onTap(fn) { listeners.tap.push(fn); },
        emit(event, payload) {
          for (const fn of (listeners[event] || []).slice()) fn(payload);
        },
      };
      createdVideos.push(instance);
      return instance;
    };
  }

  env.setWx(wxMock);
  env.refreshMetrics();

  const ctx = new Proxy({
    globalAlpha: 1,
    save() { stack.push(this.globalAlpha); },
    restore() { this.globalAlpha = stack.pop() ?? 1; },
    measureText: (s) => ({ width: Array.from(String(s)).length * 9 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    fillText: (...args) => ops.push(["text", ...args]),
    drawImage: (...args) => ops.push(["image", ...args]),
  }, { get(t, k) { return k in t ? t[k] : () => {}; } });

  const mainCanvas = { width: width * 2, height: height * 2, getContext: () => ctx };
  draw.init(mainCanvas);

  const config = require("../game/js/config.js");
  const roleLines = require("../game/js/role-lines.js");
  if (Array.isArray(opts.videoRoles)) {
    for (const id of opts.videoRoles) roleLines.VIDEO_ROLE_IDS[id] = true;
  }
  const roleVideo = require("../game/js/role-video.js");
  const store = require("../game/js/store.js");
  const view = require("../game/js/render.js");
  const todayCard = require("../game/js/today-card.js");
  const layout = require("../game/js/layout.js");
  const animation = require("../game/js/animation.js");
  const app = require("../game/js/app.js");

  app.setCanvas(mainCanvas);

  return {
    env, config, roleLines, roleVideo, store, view, todayCard, layout, animation, app,
    storage, createdVideos, vibrates, hideListeners, ops,
    triggerMouseMove: (e) => mouseMoveCb && mouseMoveCb(e),
  };
}

test("config.js centralizes VIDEO_BASE_URL and formats role-{roleId}.mp4", () => {
  const { config } = createHarness();
  assert.equal(config.VIDEO_BASE_URL, "https://roles-api.keyseek.online/videos/");
  assert.equal(config.videoUrl("alice"), "https://roles-api.keyseek.online/videos/role-alice.mp4");
  assert.equal(config.videoUrl(""), "");
  assert.equal(config.videoUrl("snowwhite", "https://cdn.example.com/v"), "https://cdn.example.com/v/role-snowwhite.mp4");
  const prev = config.VIDEO_BASE_URL;
  config.VIDEO_BASE_URL = "http://127.0.0.1:8080/videos";
  assert.equal(config.videoUrl("wolf"), "http://127.0.0.1:8080/videos/role-wolf.mp4");
  config.VIDEO_BASE_URL = prev;
});

test("role-lines.js provides pronouns for all 18 fairytale roles and hides video hints when no videos are configured", () => {
  const { roleLines, roleVideo } = createHarness();
  const expected = {
    alice: "她", snowwhite: "她", thumbelina: "她", sleepingbeauty: "她", cinderella: "她",
    peaprincess: "她", redhood: "她", mermaid: "她", swan: "它",
    rosequeen: "她", wolf: "他", seawitch: "她", evilqueen: "她", stepmother: "她",
    darkfairy: "她", towerwitch: "她", bluebeard: "他", snowqueen: "她",
  };
  assert.equal(roles.length, 18);
  for (const role of roles) {
    assert.equal(roleLines.pronounOf(role), expected[role.id], role.id);
    assert.equal(roleLines.hasVideo(role), false, role.id);
    assert.equal(roleLines.videoHintOf(role), "", role.id);
    assert.equal(roleVideo.canPlay({ ...role, owned: true }), false, role.id);
  }
  // Enabling a video id activates pronoun-specific hint cleanly.
  roleLines.VIDEO_ROLE_IDS.wolf = true;
  assert.equal(roleLines.videoHintOf("wolf"), "长按3秒，看看他动起来");
  assert.equal(roleLines.pronounOf("unknown"), "这位");
  assert.equal(roleLines.videoHintOf({ id: "unknown" }), "");
});

test("today card: 3s long-press accumulates rainbow charge, bursts then plays video with haptic, pauses holo, ignores release flip, and tap dismisses & resumes holo", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const h = createHarness({ videoRoles: ["alice"] });
  const vp = h.env.viewport();
  const alice = roles[0];

  assert.equal(h.roleVideo.LONG_PRESS_MS, 3000);
  assert.ok(h.roleVideo.CHARGE_BURST_MS > 0);
  assert.ok(h.roleVideo.CHARGE_DISSIPATE_MS > 0);

  Object.assign(h.store.state, {
    tab: "today",
    status: "ready",
    draw: { date: "2026-12-16", seed: "vid-1", role: alice, tasks: [] },
    anim: { kind: "" },
    selected: null,
  });

  h.animation.withTime(1000, () => h.app.render(1000));
  const r = h.todayCard.rect(vp);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;

  // 1) Short tap (<420ms) still flips the card and does NOT play video.
  h.animation.withTime(1000, () => h.app.onTouchStart({ touches: [{ identifier: 1, clientX: cx, clientY: cy }] }));
  t.mock.timers.tick(200);
  assert.equal(h.roleVideo.isActive(), false);
  h.animation.withTime(1200, () => h.app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 1, clientX: cx, clientY: cy }] }));
  h.animation.withTime(1200 + h.todayCard.TURN_MS, () => h.app.render(1200 + h.todayCard.TURN_MS));
  assert.equal(h.todayCard.snapshot().back, true, "short tap flips to back");
  assert.equal(h.createdVideos.length, 0);

  // Flip back to front for early-release, drag, and 3s long-press tests.
  h.animation.withTime(2000, () => {
    h.todayCard.flip();
    h.app.render(2000 + h.todayCard.TURN_MS);
  });
  assert.equal(h.todayCard.snapshot().back, false);

  // 1b) Early release at 1.5s dissipates rainbow charge cleanly, destroys preloaded video, does NOT play, and does NOT flip.
  h.animation.withTime(2600, () => h.app.onTouchStart({ touches: [{ identifier: 12, clientX: cx, clientY: cy }] }));
  assert.equal(h.roleVideo.chargeSnapshot(2600).phase, "charging");
  const chargingBusy = h.animation.withTime(4100, () => h.app.render(4100));
  assert.equal(chargingBusy, true, "charging keeps RAF loop running");
  assert.ok(Math.abs(h.roleVideo.chargeSnapshot(4100).progress - 0.5) < 0.01);
  t.mock.timers.tick(1500);
  assert.equal(h.createdVideos.length, 1, "charging preloads video in background");
  const preloadedEarly = h.createdVideos[0];
  assert.equal(preloadedEarly.options.autoplay, false);
  assert.equal(preloadedEarly.options.loop, false);
  assert.equal(preloadedEarly.options.hidden, true);
  assert.ok(preloadedEarly.options.x < 0 && preloadedEarly.options.y < 0, "preloaded video stays offscreen");
  assert.equal(preloadedEarly.played, 0, "preloaded video must not play before full 3s");
  assert.equal(h.roleVideo.preloadSnapshot().active, true);
  h.animation.withTime(4100, () => h.app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 12, clientX: cx, clientY: cy }] }));
  assert.equal(h.roleVideo.chargeSnapshot(4100).phase, "dissipating");
  assert.ok(Math.abs(h.roleVideo.chargeSnapshot(4100).fromP - 0.5) < 0.01);
  assert.equal(preloadedEarly.destroyed, 1, "early release destroys preloaded video with no residue");
  assert.equal(preloadedEarly.played, 0);
  assert.equal(h.roleVideo.preloadSnapshot().active, false);
  assert.equal(h.animation.withTime(4200, () => h.app.render(4200)), true, "dissipating keeps RAF loop running");
  assert.equal(h.roleVideo.chargeSnapshot(4100 + h.roleVideo.CHARGE_DISSIPATE_MS).phase, "idle");
  t.mock.timers.tick(3000);
  assert.equal(h.roleVideo.isActive(), false, "early release never opens video");
  assert.equal(h.createdVideos.length, 1);
  h.animation.withTime(4600, () => h.app.render(4600));
  assert.equal(h.todayCard.snapshot().back, false, "aborting a 1.5s charge does not accidentally flip card");

  // 2) Dragging > 10px cancels long press, dissipates rainbow, and destroys preloaded video, preserving holo tilt.
  h.animation.withTime(5000, () => h.app.onTouchStart({ touches: [{ identifier: 2, clientX: cx, clientY: cy }] }));
  t.mock.timers.tick(900);
  assert.equal(h.createdVideos.length, 2);
  const preloadedDrag = h.createdVideos[1];
  assert.equal(preloadedDrag.played, 0);
  h.animation.withTime(5900, () => h.app.onTouchMove({ touches: [{ identifier: 2, clientX: cx + 28, clientY: cy + 16 }] }));
  assert.equal(h.roleVideo.chargeSnapshot(5900).phase, "dissipating", "moving beyond threshold dissipates rainbow");
  assert.equal(preloadedDrag.destroyed, 1, "drag cancel destroys preloaded video");
  assert.equal(h.roleVideo.preloadSnapshot().active, false);
  t.mock.timers.tick(3500);
  h.animation.withTime(6050, () => h.app.render(6050));
  assert.equal(h.roleVideo.isActive(), false, "moving beyond threshold cancels long press");
  assert.equal(h.createdVideos.length, 2);
  assert.ok(h.todayCard.snapshot().holo.tiltY > 0, "holo tilt still works during drag");
  h.animation.withTime(6300, () => h.app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 2, clientX: cx + 28, clientY: cy + 16 }] }));
  h.animation.withTime(6800, () => h.app.render(6800));
  assert.equal(h.todayCard.snapshot().back, false, "drag release does not flip");

  // 3) Holding still for 3000ms preloads during charge, triggers haptic + rainbow climax burst, then reuses & plays video and pauses holo.
  h.animation.withTime(7000, () => h.app.onTouchStart({ touches: [{ identifier: 3, clientX: cx + 20, clientY: cy }] }));
  // Tiny sub-threshold jitter (4px) must not cancel long press.
  h.animation.withTime(7200, () => h.app.onTouchMove({ touches: [{ identifier: 3, clientX: cx + 23, clientY: cy + 2 }] }));
  t.mock.timers.tick(2999);
  assert.equal(h.roleVideo.isActive(), false);
  assert.equal(h.roleVideo.chargeSnapshot(9999).phase, "charging");
  assert.equal(h.createdVideos.length, 3, "video pre-created during 3s charge");
  const v = h.createdVideos[2];
  assert.equal(v.options.autoplay, false);
  assert.equal(v.options.loop, false);
  assert.equal(v.played, 0);
  h.animation.withTime(10000, () => t.mock.timers.tick(1));

  // Full 3s enters rainbow climax burst BEFORE opening video (preload stays ready, still unplayed).
  assert.equal(h.roleVideo.isActive(), false, "video waits for brief climax burst");
  assert.equal(h.roleVideo.chargeSnapshot(10000).phase, "bursting");
  assert.equal(h.vibrates.length, 1);
  assert.deepEqual(h.vibrates[0], { type: "light" });
  assert.equal(v.played, 0);
  assert.equal(v.destroyed, 0);
  assert.equal(h.animation.withTime(10120, () => h.app.render(10120)), true, "burst frame keeps RAF loop alive");

  // Burst completes and reuses the preloaded video without creating a new player.
  h.animation.withTime(10000 + h.roleVideo.CHARGE_BURST_MS, () => t.mock.timers.tick(h.roleVideo.CHARGE_BURST_MS));

  assert.equal(h.roleVideo.isActive(), true, "3s long press + burst opens video");
  assert.equal(h.roleVideo.chargeSnapshot(10400).phase, "idle");
  assert.equal(h.roleVideo.preloadSnapshot().active, false, "preload consumed into active session");
  assert.equal(h.createdVideos.length, 3, "reuses preloaded player instead of recreating");

  assert.equal(v.options.src, "https://roles-api.keyseek.online/videos/role-alice.mp4");
  assert.equal(v.options.controls, false);
  assert.equal(v.options.loop, false);
  assert.equal(v.options.muted, true);
  assert.equal(v.options.objectFit, "cover");
  assert.equal(v.options.showCenterPlayBtn, false);
  assert.equal(v.x, Math.round(r.x));
  assert.equal(v.y, Math.round(r.y));
  assert.equal(v.width, Math.round(r.w));
  assert.equal(v.height, Math.round(r.h));
  assert.equal(v.played, 1);

  // Render frame while playing: holo tilt is paused and flattened.
  h.animation.withTime(11100, () => h.app.render(11100));
  assert.equal(h.todayCard.snapshot().holo.enabled, false);
  assert.equal(h.todayCard.snapshot().holo.tiltY, 0);

  // Releasing the long-press finger must NOT flip the card and must NOT dismiss the video.
  h.animation.withTime(11200, () => h.app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 3, clientX: cx + 23, clientY: cy + 2 }] }));
  h.animation.withTime(11700, () => h.app.render(11700));
  assert.equal(h.roleVideo.isActive(), true, "releasing long-press finger keeps video open");
  assert.equal(h.todayCard.snapshot().back, false, "releasing long-press finger never triggers flip");

  // Video signals ready.
  v.emit("play");
  assert.equal(h.roleVideo.snapshot().ready, true);

  // Tapping anywhere closes and destroys the video, and restores holo animation.
  h.app.onTouchStart({ touches: [{ identifier: 4, clientX: 20, clientY: 20 }] });
  h.app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 4, clientX: 20, clientY: 20 }] });
  assert.equal(h.roleVideo.isActive(), false);
  assert.equal(v.paused, 1);
  assert.equal(v.stopped, 1);
  assert.equal(v.destroyed, 1);

  h.animation.withTime(12000, () => h.app.render(12000));
  assert.equal(h.todayCard.snapshot().holo.enabled, true, "holo resumes after closing video");

  // 4) Single-pass playback: video auto-closes when ended and returns cleanly to card with holo resumed.
  h.animation.withTime(13000, () => h.app.onTouchStart({ touches: [{ identifier: 5, clientX: cx, clientY: cy }] }));
  h.animation.withTime(16000, () => t.mock.timers.tick(3000));
  h.animation.withTime(16000 + h.roleVideo.CHARGE_BURST_MS, () => t.mock.timers.tick(h.roleVideo.CHARGE_BURST_MS));
  assert.equal(h.roleVideo.isActive(), true);
  const vEnd = h.createdVideos[3];
  assert.equal(vEnd.options.loop, false);
  h.animation.withTime(16500, () => h.app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 5, clientX: cx, clientY: cy }] }));
  vEnd.emit("play");
  vEnd.emit("ended");
  assert.equal(h.roleVideo.isActive(), false, "video auto-closes when playback ends");
  assert.equal(vEnd.destroyed, 1);
  h.animation.withTime(17000, () => h.app.render(17000));
  assert.equal(h.todayCard.snapshot().holo.enabled, true, "holo resumes after auto-close on ended");
});

test("collection detail sheet: unlocked role plays video on 3s long-press + burst & pauses sheetHolo; locked role cannot play or show hint", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const wolfBase = roles.find((r) => r.id === "wolf");
  const h = createHarness({ videoRoles: ["wolf", roles[3].id] });
  const vp = h.env.viewport();
  const wolf = { ...wolfBase, owned: true, times: 3 };
  const cardRect = h.layout.sheetCardRect(vp);
  const cx = cardRect.x + cardRect.w / 2;
  const cy = cardRect.y + cardRect.h / 2;

  Object.assign(h.store.state, {
    tab: "collection",
    status: "ready",
    selected: wolf,
  });

  h.ops.length = 0;
  h.animation.withTime(1000, () => h.app.render(1000));
  const texts = h.ops.filter((op) => op[0] === "text").map((op) => op[1]);
  assert.ok(texts.includes("长按3秒，看看他动起来"), "unlocked detail sheet shows gender-specific 3s long-press hint");

  // Long press on detail card charges for 3s, bursts, then opens video and pauses sheetHolo.
  h.animation.withTime(1000, () => h.app.onTouchStart({ touches: [{ identifier: 10, clientX: cx, clientY: cy }] }));
  t.mock.timers.tick(3000);
  assert.equal(h.roleVideo.chargeSnapshot(4000).phase, "bursting");
  // Releasing finger during climax burst still lets video open without flipping.
  h.animation.withTime(4050, () => h.app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 10, clientX: cx, clientY: cy }] }));
  t.mock.timers.tick(h.roleVideo.CHARGE_BURST_MS);
  assert.equal(h.roleVideo.isActive(), true);
  assert.equal(h.createdVideos[0].options.src, "https://roles-api.keyseek.online/videos/role-wolf.mp4");
  h.animation.withTime(4550, () => h.app.render(4550));
  assert.equal(h.view.sheetHolo.snapshot().nx, 0);
  assert.equal(h.view.sheetHolo.snapshot().busy, false);
  assert.equal(h.view.sheetHolo.snapshot().back, false);
  assert.equal(h.roleVideo.isActive(), true);

  // Closing the detail sheet automatically destroys the active video.
  h.store.closeSelected();
  h.animation.withTime(4800, () => h.app.render(4800));
  assert.equal(h.roleVideo.isActive(), false);
  assert.equal(h.createdVideos[0].destroyed, 1);

  // Closing sheet mid-burst cancels burst, destroys preloaded video, and never opens video.
  h.store.state.selected = wolf;
  h.animation.withTime(5000, () => h.app.render(5000));
  h.animation.withTime(5000, () => h.app.onTouchStart({ touches: [{ identifier: 15, clientX: cx, clientY: cy }] }));
  t.mock.timers.tick(3000);
  assert.equal(h.roleVideo.chargeSnapshot(8000).phase, "bursting");
  assert.equal(h.createdVideos.length, 2, "second hold preloads during charge");
  assert.equal(h.createdVideos[1].played, 0);
  h.store.closeSelected();
  h.animation.withTime(8050, () => h.app.render(8050));
  assert.equal(h.createdVideos[1].destroyed, 1, "closing sheet mid-burst destroys preloaded video");
  assert.equal(h.roleVideo.preloadSnapshot().active, false);
  t.mock.timers.tick(h.roleVideo.CHARGE_BURST_MS);
  assert.equal(h.roleVideo.isActive(), false, "closing sheet mid-burst must not open video");
  assert.equal(h.createdVideos.length, 2);

  // Locked role (owned: false) never displays hint and cannot trigger video or preload.
  const locked = { ...roles[3], owned: false, times: 0 };
  h.store.state.selected = locked;
  h.ops.length = 0;
  h.animation.withTime(8500, () => h.app.render(8500));
  const lockedTexts = h.ops.filter((op) => op[0] === "text").map((op) => op[1]);
  assert.ok(!lockedTexts.some((s) => s.includes("长按3秒")), "locked card must not display long-press video hint");
  assert.equal(h.roleVideo.canPlay(locked), false);

  h.app.onTouchStart({ touches: [{ identifier: 11, clientX: cx, clientY: cy }] });
  t.mock.timers.tick(3500);
  assert.equal(h.roleVideo.isActive(), false, "locked role cannot play video via long press");
  assert.equal(h.createdVideos.length, 2);
  h.app.onTouchEnd({ touches: [], changedTouches: [{ identifier: 11, clientX: cx, clientY: cy }] });
});

test("video load error retries once, ignores AbortError/empty-src, relaxes ready to loadeddata/canplay, and timeout retries once before failing", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const h = createHarness({ videoRoles: [roles[0].id, roles[1].id, roles[2].id] });
  const rect = { x: 47, y: 196, w: 280, h: 420, r: 18 };
  const toasts = [];

  assert.equal(h.roleVideo.LOAD_TIMEOUT_MS, 20000);

  // 1) Spurious errors (AbortError, MEDIA_ERR_ABORTED code 1, empty src) are ignored;
  //    real error retries once (load + muted play), and only fails on second real error.
  assert.equal(h.roleVideo.open({
    role: roles[0],
    source: "today",
    rect,
    onErrorToast: (msg) => toasts.push(msg),
  }), true);
  const v0 = h.createdVideos[0];
  assert.equal(h.roleVideo.isActive(), true);
  assert.equal(v0.options.muted, true);

  v0.emit("error", { name: "AbortError", errMsg: "The play() request was interrupted" });
  v0.emit("error", { code: 1, errMsg: "MEDIA_ERR_ABORTED" });
  const savedSrc = v0.src;
  v0.src = "";
  v0.emit("error", { errMsg: "empty src pseudo error" });
  v0.src = savedSrc;
  assert.equal(h.roleVideo.isActive(), true, "spurious errors must not close video");
  assert.equal(v0.loaded, 0, "spurious errors must not consume retry");
  assert.equal(toasts.length, 0);

  // First real error triggers reload + play retry without closing or toasting.
  v0.emit("error", { errMsg: "network hiccup", code: 2 });
  assert.equal(h.roleVideo.isActive(), true, "first real error retries instead of closing immediately");
  assert.equal(v0.loaded, 1);
  assert.equal(v0.played, 2);
  assert.equal(v0.muted, true);
  assert.equal(toasts.length, 0);

  // Second real error destroys video and displays exact toast.
  v0.emit("error", { errMsg: "404", code: 4 });
  assert.equal(h.roleVideo.isActive(), false);
  assert.equal(v0.destroyed, 1);
  assert.deepEqual(toasts, ["视频没加载出来，等会儿再试试"]);

  // 2) Load timeout retries once halfway through before auto-closing at full timeout.
  h.store.state.selected = { ...roles[1], owned: true };
  assert.equal(h.roleVideo.open({
    role: roles[1],
    source: "sheet",
    rect,
    timeoutMs: 3000,
    onErrorToast: (msg) => toasts.push(msg),
  }), true);
  const v1 = h.createdVideos[1];
  t.mock.timers.tick(1500);
  assert.equal(h.roleVideo.isActive(), true, "mid-timeout triggers auto-retry instead of immediate close");
  assert.equal(v1.loaded, 1);
  assert.equal(v1.played, 2);
  assert.equal(toasts.length, 1);
  t.mock.timers.tick(1500);
  assert.equal(h.roleVideo.isActive(), false, "full timeout closes cleanly after retry still not ready");
  assert.equal(v1.destroyed, 1);
  assert.deepEqual(toasts, ["视频没加载出来，等会儿再试试", "视频没加载出来，等会儿再试试"]);

  // 3) Relaxed ready: loadeddata and canplay both mark ready and clear timeout.
  h.store.state.tab = "today";
  h.store.state.status = "ready";
  h.store.state.selected = null;
  h.store.state.draw = { date: "2026-12-16", seed: "vid-ok", role: roles[2], tasks: [] };
  h.store.state.anim = { kind: "" };
  assert.equal(h.roleVideo.open({
    role: roles[2],
    source: "today",
    rect,
    timeoutMs: 3000,
    onErrorToast: (msg) => toasts.push(msg),
  }), true);
  h.createdVideos[2].emit("loadeddata");
  assert.equal(h.roleVideo.snapshot().ready, true, "loadeddata marks ready");
  t.mock.timers.tick(25000);
  assert.equal(h.roleVideo.isActive(), true);
  h.roleVideo.close();

  assert.equal(h.roleVideo.open({
    role: roles[2],
    source: "today",
    rect,
    timeoutMs: 3000,
    onErrorToast: (msg) => toasts.push(msg),
  }), true);
  t.mock.timers.tick(1500); // auto-retry fires
  assert.equal(h.createdVideos[3].loaded, 1);
  h.createdVideos[3].emit("canplay");
  assert.equal(h.roleVideo.snapshot().ready, true, "canplay after retry marks ready");
  t.mock.timers.tick(25000);
  assert.equal(h.roleVideo.isActive(), true);
  h.roleVideo.close();

  // 4) play() rejection retries muted without immediately failing.
  const hPlayReject = createHarness({
    videoRoles: [roles[0].id],
    playResult(video) {
      if (video.played === 1) {
        video.muted = false;
        const err = new Error("autoplay blocked");
        err.name = "NotAllowedError";
        return Promise.reject(err);
      }
      return Promise.resolve();
    },
  });
  const rejectToasts = [];
  assert.equal(hPlayReject.roleVideo.open({
    role: roles[0],
    source: "today",
    rect,
    onErrorToast: (msg) => rejectToasts.push(msg),
  }), true);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(hPlayReject.roleVideo.isActive(), true);
  assert.equal(hPlayReject.createdVideos[0].muted, true);
  assert.equal(hPlayReject.createdVideos[0].played, 2);
  assert.equal(rejectToasts.length, 0);
  hPlayReject.roleVideo.close();

  // 5) Runtime without wx.createVideo or wx.vibrateShort fails gracefully.
  const noVideo = createHarness({ video: false, vibrate: false, videoRoles: [roles[0].id] });
  assert.equal(noVideo.roleVideo.vibrateLight(), false);
  const fallbackToasts = [];
  assert.equal(noVideo.roleVideo.open({
    role: roles[0],
    source: "today",
    rect,
    onErrorToast: (msg) => fallbackToasts.push(msg),
  }), false);
  assert.equal(noVideo.roleVideo.isActive(), false);
  assert.deepEqual(fallbackToasts, ["视频没加载出来，等会儿再试试"]);
});

test("charge preload: buffered ready state transfers immediately on open, preload errors fail silently with fresh fallback, and onHide cleans up preload", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const h = createHarness({ videoRoles: [roles[0].id] });
  const rect = { x: 47, y: 196, w: 280, h: 420, r: 18 };
  const toasts = [];
  const alice = roles[0];

  Object.assign(h.store.state, {
    tab: "today",
    status: "ready",
    draw: { date: "2026-12-16", seed: "preload-1", role: alice, tasks: [] },
    anim: { kind: "" },
    selected: null,
  });

  // 1) Preload becomes ready during 3s hold -> open() adopts it with ready=true immediately and ended auto-closes.
  h.roleVideo.beginCharge({ role: alice, source: "today", rect }, 1000);
  t.mock.timers.tick(h.roleVideo.PRELOAD_DELAY_MS - 1);
  assert.equal(h.createdVideos.length, 0, "no preload before delay threshold");
  t.mock.timers.tick(1);
  assert.equal(h.createdVideos.length, 1);
  const pre0 = h.createdVideos[0];
  assert.equal(pre0.options.autoplay, false);
  assert.equal(pre0.options.loop, false);
  assert.equal(pre0.options.hidden, true);
  assert.equal(pre0.played, 0);

  pre0.emit("canplay");
  assert.equal(h.roleVideo.preloadSnapshot().ready, true);
  assert.equal(h.roleVideo.isActive(), false);

  h.roleVideo.burstCharge({ role: alice, source: "today", rect }, 4000);
  h.roleVideo.finishBurst();
  assert.equal(h.roleVideo.open({
    role: alice,
    source: "today",
    rect,
    onErrorToast: (msg) => toasts.push(msg),
  }), true);
  assert.equal(h.createdVideos.length, 1, "adopts preloaded instance");
  assert.equal(h.roleVideo.snapshot().ready, true, "pre-buffered video is immediately ready without waiting");
  assert.equal(pre0.x, Math.round(rect.x));
  assert.equal(pre0.y, Math.round(rect.y));
  assert.equal(pre0.played, 1);
  // Timeout does not fire because already ready.
  t.mock.timers.tick(30000);
  assert.equal(h.roleVideo.isActive(), true);
  // Playback ends -> auto-closes cleanly.
  pre0.emit("ended");
  assert.equal(h.roleVideo.isActive(), false);
  assert.equal(pre0.destroyed, 1);
  assert.equal(toasts.length, 0);

  // 2) Preload error during charge silently discards broken preload (no toast) and open() falls back to fresh player.
  h.roleVideo.beginCharge({ role: alice, source: "today", rect }, 5000);
  t.mock.timers.tick(h.roleVideo.PRELOAD_DELAY_MS);
  assert.equal(h.createdVideos.length, 2);
  const preErr = h.createdVideos[1];
  preErr.emit("error", { code: 2, errMsg: "transient preload error" });
  assert.equal(preErr.destroyed, 1, "errored preload is destroyed silently");
  assert.equal(h.roleVideo.preloadSnapshot().active, false);
  assert.equal(toasts.length, 0, "preload error never shows toast during charge");

  assert.equal(h.roleVideo.open({
    role: alice,
    source: "today",
    rect,
    onErrorToast: (msg) => toasts.push(msg),
  }), true);
  assert.equal(h.createdVideos.length, 3, "open creates fresh player when preload failed");
  assert.equal(h.createdVideos[2].options.autoplay, true);
  assert.equal(h.createdVideos[2].options.loop, false);
  assert.equal(h.createdVideos[2].played, 1);
  h.roleVideo.close();

  // 3) Mini-game onHide during charge destroys preloaded video cleanly with no residue.
  h.app.start();
  const vp = h.env.viewport();
  Object.assign(h.store.state, {
    tab: "today",
    status: "ready",
    draw: { date: "2026-12-16", seed: "hide-preload", role: alice, tasks: [] },
    anim: { kind: "" },
    selected: null,
  });
  h.animation.withTime(9000, () => h.app.render(9000));
  const cardRect = h.todayCard.rect(vp);
  h.animation.withTime(9000, () => h.app.onTouchStart({
    touches: [{ identifier: 77, clientX: cardRect.x + cardRect.w / 2, clientY: cardRect.y + cardRect.h / 2 }],
  }));
  t.mock.timers.tick(1000);
  assert.equal(h.createdVideos.length, 4);
  const preHide = h.createdVideos[3];
  assert.equal(preHide.destroyed, 0);
  for (const fn of h.hideListeners) fn();
  assert.equal(preHide.destroyed, 1, "onHide destroys preloaded video");
  assert.equal(h.roleVideo.preloadSnapshot().active, false);
  assert.equal(h.roleVideo.isActive(), false);
});

test("app.start triggers one-time unlock toast on reveal finish and onHide destroys active video", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const h = createHarness({ videoRoles: [roles[0].id, roles[2].id] });
  const rect = { x: 47, y: 196, w: 280, h: 420, r: 18 };
  const started = h.app.start();
  assert.ok(started);

  // Transition from reveal -> today card fires one-time unlock toast once.
  h.store.state.tab = "today";
  h.store.state.status = "ready";
  h.store.state.draw = { date: "2026-12-16", seed: "first", role: roles[0], tasks: [] };
  h.store.state.anim = { kind: "reveal", at: 1000, series: "joy" };
  h.store.emit();
  h.store.finishReveal();
  assert.equal(h.store.state.toast, "试试长按3秒，看看她动起来");
  assert.equal(h.storage[h.roleVideo.HINT_SEEN_KEY], "1");

  // Second unlock / selecting another card does not repeat the one-time toast.
  h.store.resetToast();
  h.store.selectCard({ ...roles[2], owned: true, times: 1 });
  assert.equal(h.store.state.toast, "");

  // Active video is destroyed when mini-game hides to background.
  assert.equal(h.roleVideo.open({
    role: roles[2],
    source: "sheet",
    rect,
  }), true);
  assert.equal(h.roleVideo.isActive(), true);
  for (const fn of h.hideListeners) fn();
  assert.equal(h.roleVideo.isActive(), false);
  assert.equal(h.createdVideos[0].destroyed, 1);
});

test("first unlock shows a one-time hint persisted in storage and does not repeat", () => {
  const h = createHarness({ videoRoles: [roles[0].id, roles[2].id, "bluebeard"] });
  const first = h.roleVideo.consumeFirstUnlockHint(roles[0]);
  assert.equal(first, "试试长按3秒，看看她动起来");
  assert.equal(h.storage[h.roleVideo.HINT_SEEN_KEY], "1");
  assert.equal(h.roleVideo.consumeFirstUnlockHint(roles[2]), "");
  assert.equal(h.roleVideo.consumeFirstUnlockHint({ id: "bluebeard", owned: false }), "");
});

test("today card renders long-press video hint on front and back without overflowing short viewports", () => {
  const h = createHarness();
  for (const height of [540, 667, 812]) {
    const vp = { width: 375, height, safeTop: 20, safeBottom: 0 };
    const bottom = h.layout.contentBottom(vp);
    for (const role of roles) {
      h.todayCard.reset();
      const state = { tab: "today", status: "ready", draw: { date: "2026-12-16", seed: role.id, role, tasks: [] }, anim: { kind: "" } };
      h.ops.length = 0;
      h.animation.withTime(1000, () => h.todayCard.render(vp, state));
      const hint = h.roleLines.videoHintOf(role);
      const hintOp = hint ? h.ops.find((op) => op[0] === "text" && op[1] === hint) : null;
      if (h.roleLines.hasVideo(role)) {
        assert.ok(hintOp, `missing front video hint for ${role.id} at h=${height}`);
        assert.ok(hintOp[3] <= bottom, `front video hint overflowed bottom for ${role.id}: ${hintOp[3]} > ${bottom}`);
      } else {
        // 无视频角色（顾北/铁牛/白日）不显示长按提示。
        assert.equal(hint, "");
        assert.ok(!h.ops.some((op) => op[0] === "text" && String(op[1]).includes("长按")), `unexpected video hint for ${role.id}`);
      }
    }
  }
});

test("web wx-bridge createVideo creates HTML video overlay, handles muted autoplay fallback, tap-to-close, and clean destroy", async () => {
  const { installWechatBridge } = await import(pathToFileURL(path.resolve(__dirname, "../web/wx-bridge.js")).href);

  function makeEl(tag) {
    const listeners = new Map();
    const attrs = new Map();
    const classes = new Set();
    const el = {
      tagName: tag.toUpperCase(),
      style: {},
      children: [],
      parentNode: null,
      clientWidth: 375,
      clientHeight: 812,
      controls: true,
      loop: false,
      muted: false,
      autoplay: false,
      playsInline: false,
      currentTime: 0,
      duration: 5,
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        has: (c) => classes.has(c),
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k),
      removeAttribute: (k) => { attrs.delete(k); if (k === "src") el.src = ""; },
      appendChild(child) { child.parentNode = el; el.children.push(child); return child; },
      removeChild(child) {
        const i = el.children.indexOf(child);
        if (i >= 0) el.children.splice(i, 1);
        child.parentNode = null;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, event = {}) {
        const ev = { preventDefault() {}, stopPropagation() {}, ...event };
        for (const fn of (listeners.get(type) || []).slice()) fn(ev);
      },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 375, height: 812 }),
      setPointerCapture() {},
      releasePointerCapture() {},
      playCalls: 0,
      pauseCalls: 0,
      loadCalls: 0,
      play() {
        el.playCalls++;
        if (el.playCalls === 1 && !el.muted) {
          const err = new Error("autoplay blocked");
          err.name = "NotAllowedError";
          return Promise.reject(err);
        }
        return Promise.resolve();
      },
      pause() { el.pauseCalls++; },
      load() { el.loadCalls++; },
    };
    return el;
  }

  const surface = makeEl("div");
  const canvas = makeEl("canvas");
  surface.appendChild(canvas);

  const prevDoc = globalThis.document;
  const prevWx = globalThis.wx;
  const prevLoc = globalThis.location;
  const prevDpr = globalThis.devicePixelRatio;
  globalThis.document = {
    hidden: false,
    addEventListener() {},
    createElement: (tag) => makeEl(tag),
  };
  globalThis.location = { href: "http://127.0.0.1:4173/" };
  globalThis.devicePixelRatio = 2;

  try {
    installWechatBridge({
      canvas,
      surface,
      api: { request: () => ({ statusCode: 200, data: {} }) },
      modal() {},
    });

    const v = globalThis.wx.createVideo({
      x: 47, y: 196, width: 280, height: 420, borderRadius: 18,
      src: "https://roles-api.keyseek.online/videos/role-shenhuo.mp4",
      controls: false, loop: true, objectFit: "cover", autoplay: true, muted: false,
    });

    const layer = surface.children.find((c) => c.className === "role-video-layer");
    assert.ok(layer, "video overlay mounted inside #screen");
    const videoEl = layer.children[0];
    assert.equal(videoEl.tagName, "VIDEO");
    assert.equal(videoEl.controls, false);
    assert.equal(videoEl.loop, true);
    assert.equal(videoEl.playsInline, true);
    assert.equal(videoEl.style.objectFit, "cover");
    assert.equal(videoEl.style.left, "47px");
    assert.equal(videoEl.style.top, "196px");
    assert.equal(videoEl.style.width, "280px");
    assert.equal(videoEl.style.height, "420px");
    assert.equal(videoEl.style.borderRadius, "18px");

    let errors = 0;
    let taps = 0;
    let plays = 0;
    let loadeddatas = 0;
    let canplays = 0;
    v.onError(() => errors++);
    v.onTap(() => taps++);
    v.onPlay(() => plays++);
    v.onLoadedData(() => loadeddatas++);
    v.onCanplay(() => canplays++);

    // NotAllowedError retries automatically with muted=true without firing onError.
    v.play();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(videoEl.muted, true);
    assert.equal(videoEl.defaultMuted, true);
    assert.equal(videoEl.getAttribute("muted"), "");
    assert.equal(videoEl.playCalls, 2);
    assert.equal(errors, 0);

    // loadeddata and canplay both reveal video and notify listeners.
    videoEl.dispatch("loadeddata");
    assert.equal(loadeddatas, 1);
    assert.equal(videoEl.classList.has("is-ready"), true);
    videoEl.dispatch("canplay");
    assert.equal(canplays, 1);

    videoEl.dispatch("playing");
    assert.equal(plays, 1);

    // Spurious errors (MEDIA_ERR_ABORTED code 1, stale null error, empty src) are ignored.
    videoEl.error = { code: 1, message: "aborted" };
    videoEl.dispatch("error");
    videoEl.error = null;
    videoEl.dispatch("error");
    const savedSrc = videoEl.src;
    videoEl.src = "";
    videoEl.error = { code: 4, message: "empty src" };
    videoEl.dispatch("error");
    videoEl.src = savedSrc;
    assert.equal(errors, 0, "spurious video errors must not trigger onError");

    // Real error fires onError; load() resets error latch so a retry failure can also report.
    videoEl.error = { code: 2, message: "network" };
    videoEl.dispatch("error");
    assert.equal(errors, 1);
    v.load();
    assert.equal(videoEl.loadCalls, 1);
    videoEl.error = { code: 4, message: "broken" };
    videoEl.dispatch("error");
    assert.equal(errors, 2);

    // A stray pointerup without pointerdown (from releasing long press) does NOT close the video.
    layer.dispatch("pointerup");
    assert.equal(taps, 0);

    // A fresh tap (pointerdown -> pointerup) fires onTap.
    layer.dispatch("pointerdown");
    layer.dispatch("pointerup");
    assert.equal(taps, 1);

    // destroy removes overlay from DOM, pauses, clears src, and ignores post-destroy error events.
    v.destroy();
    assert.equal(surface.children.includes(layer), false);
    assert.equal(videoEl.pauseCalls, 1);
    assert.equal(videoEl.src, "");
    videoEl.dispatch("error");
    assert.equal(errors, 2, "error after destroy must be ignored");

    // Default muted is true and loop is false when omitted.
    const vDefaultMuted = globalThis.wx.createVideo({
      x: 10, y: 20, width: 200, height: 300,
      src: "https://roles-api.keyseek.online/videos/role-shenhuo.mp4",
    });
    const layer2 = surface.children[surface.children.length - 1];
    assert.equal(layer2.children[0].muted, true);
    assert.equal(layer2.children[0].defaultMuted, true);
    assert.equal(layer2.children[0].loop, false);
    assert.equal(vDefaultMuted.muted, true);
    vDefaultMuted.destroy();

    // Hidden preload mode: mounts with .is-hidden, does not autoplay, ignores taps while hidden,
    // keeps video hidden even after canplay until setVisible(true), and fires onEnded.
    const vPre = globalThis.wx.createVideo({
      x: -4000, y: -4000, width: 280, height: 420, borderRadius: 18,
      src: "https://roles-api.keyseek.online/videos/role-shenhuo.mp4",
      controls: false, loop: false, autoplay: false, muted: true, hidden: true,
    });
    const preLayer = surface.children[surface.children.length - 1];
    const preVideoEl = preLayer.children[0];
    assert.equal(preLayer.classList.has("is-hidden"), true);
    assert.equal(preLayer.getAttribute("aria-hidden"), "true");
    assert.equal(preVideoEl.loop, false);
    assert.equal(preVideoEl.playCalls, 0);

    let preTaps = 0;
    let preEnded = 0;
    vPre.onTap(() => preTaps++);
    vPre.onEnded(() => preEnded++);
    preLayer.dispatch("pointerdown");
    preLayer.dispatch("pointerup");
    assert.equal(preTaps, 0, "hidden preload layer must not intercept taps");

    preVideoEl.dispatch("canplay");
    assert.equal(preVideoEl.classList.has("is-ready"), false, "buffered video stays hidden until revealed");
    assert.equal(preVideoEl.playCalls, 0, "canplay during preload does not auto-start playback");

    vPre.setRect({ x: 47, y: 196, width: 280, height: 420, radius: 18 });
    vPre.setVisible(true);
    assert.equal(preLayer.classList.has("is-hidden"), false);
    assert.equal(preLayer.getAttribute("aria-hidden"), undefined);
    assert.equal(preVideoEl.classList.has("is-ready"), true, "already-buffered video reveals immediately");
    assert.equal(preVideoEl.style.left, "47px");
    assert.equal(preVideoEl.style.top, "196px");

    vPre.play();
    assert.equal(preVideoEl.playCalls, 1);
    preVideoEl.dispatch("ended");
    assert.equal(preEnded, 1);
    vPre.destroy();
    assert.equal(surface.children.includes(preLayer), false);
  } finally {
    globalThis.document = prevDoc;
    globalThis.wx = prevWx;
    globalThis.location = prevLoc;
    globalThis.devicePixelRatio = prevDpr;
  }
});

test("web preview mouse long-press via wx-bridge pointerdown and mousedown fallback triggers Shenhuo detail card video", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { installWechatBridge } = await import(pathToFileURL(path.resolve(__dirname, "../web/wx-bridge.js")).href);

  function makeEl(tag) {
    const listeners = new Map();
    const attrs = new Map();
    const classes = new Set();
    const el = {
      tagName: tag.toUpperCase(),
      style: {},
      children: [],
      parentNode: null,
      clientWidth: 375,
      clientHeight: 812,
      width: 750,
      height: 1624,
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), has: (c) => classes.has(c) },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k),
      removeAttribute: (k) => { attrs.delete(k); if (k === "src") el.src = ""; },
      appendChild(child) { child.parentNode = el; el.children.push(child); return child; },
      removeChild(child) {
        const i = el.children.indexOf(child);
        if (i >= 0) el.children.splice(i, 1);
        child.parentNode = null;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, event = {}) {
        const ev = { preventDefault() {}, stopPropagation() {}, ...event };
        for (const fn of (listeners.get(type) || []).slice()) fn(ev);
      },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 375, height: 812 }),
      setPointerCapture() { throw new Error("NotFoundError"); },
      releasePointerCapture() {},
      play() { return Promise.resolve(); },
      pause() {},
      load() {},
    };
    return el;
  }

  const surface = makeEl("div");
  const canvas = makeEl("canvas");
  const winTarget = makeEl("window");
  const ctx = new Proxy({
    globalAlpha: 1,
    save() {},
    restore() {},
    measureText: (s) => ({ width: Array.from(String(s)).length * 9 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  }, { get(target, k) { return k in target ? target[k] : () => {}; } });
  canvas.getContext = () => ctx;
  surface.appendChild(canvas);

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevWx = globalThis.wx;
  const prevLoc = globalThis.location;
  const prevDpr = globalThis.devicePixelRatio;
  globalThis.document = { hidden: false, addEventListener() {}, createElement: (tag) => makeEl(tag) };
  globalThis.window = winTarget;
  globalThis.location = { href: "http://127.0.0.1:4173/" };
  globalThis.devicePixelRatio = 2;

  try {
    reloadGameModules();
    installWechatBridge({
      canvas,
      surface,
      api: { request: () => ({ statusCode: 200, data: {} }) },
      modal() {},
    });
    const env = require("../game/js/env.js");
    const store = require("../game/js/store.js");
    const layout = require("../game/js/layout.js");
    const roleLines = require("../game/js/role-lines.js");
    roleLines.VIDEO_ROLE_IDS[roles[0].id] = true;
    const roleVideo = require("../game/js/role-video.js");
    const animation = require("../game/js/animation.js");
    const app = require("../game/js/app.js");

    env.setWx(globalThis.wx);
    env.refreshMetrics();
    app.setCanvas(canvas);
    globalThis.wx.onTouchStart(app.onTouchStart);
    globalThis.wx.onTouchMove(app.onTouchMove);
    globalThis.wx.onTouchEnd(app.onTouchEnd);

    const alice = { ...roles[0], owned: true, times: 1 };
    Object.assign(store.state, { tab: "collection", status: "ready", selected: alice });
    animation.withTime(1000, () => app.render(1000));

    const rect = layout.sheetCardRect(env.viewport());
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;

    // Right click must NOT trigger long press.
    canvas.dispatch("pointerdown", { pointerType: "mouse", button: 2, pointerId: 9, clientX: cx, clientY: cy });
    t.mock.timers.tick(3500);
    assert.equal(roleVideo.isActive(), false);

    // 1) Left mouse pointerdown (even when setPointerCapture fails and pointerup lands on window) preloads during 3s charge, bursts -> reveals & plays video once.
    canvas.dispatch("pointerdown", { pointerType: "mouse", button: 0, pointerId: 1, clientX: cx, clientY: cy });
    t.mock.timers.tick(2999);
    assert.equal(roleVideo.isActive(), false);
    const preloadLayer = surface.children.find((c) => c.className === "role-video-layer");
    assert.ok(preloadLayer, "preload video layer mounted hidden during 3s charge");
    assert.equal(preloadLayer.classList.has("is-hidden"), true);
    assert.equal(preloadLayer.children[0].loop, false);
    preloadLayer.children[0].dispatch("canplay");
    assert.equal(preloadLayer.children[0].classList.has("is-ready"), false, "remains hidden until burst finishes");
    t.mock.timers.tick(1);
    assert.equal(roleVideo.isActive(), false, "enters burst phase before opening video");
    assert.equal(roleVideo.chargeSnapshot().phase, "bursting");
    t.mock.timers.tick(roleVideo.CHARGE_BURST_MS);
    assert.equal(roleVideo.isActive(), true, "mouse pointerdown 3s + burst opens Alice video");
    assert.equal(roleVideo.snapshot().ready, true, "preloaded video opens immediately ready");
    assert.equal(roleVideo.snapshot().src, "https://roles-api.keyseek.online/videos/role-alice.mp4");
    const layer = surface.children.find((c) => c.className === "role-video-layer");
    assert.equal(layer, preloadLayer, "reuses the exact preloaded DOM layer");
    assert.equal(layer.classList.has("is-hidden"), false);
    assert.equal(layer.children[0].classList.has("is-ready"), true);
    assert.equal(layer.children[0].muted, true);
    assert.equal(layer.children[0].loop, false);

    // Release pointer on window (simulating release over video overlay without pointer capture).
    winTarget.dispatch("pointerup", { pointerType: "mouse", button: 0, pointerId: 1, clientX: cx, clientY: cy });
    assert.equal(roleVideo.isActive(), true, "releasing long press keeps video playing");

    // Tap overlay closes video cleanly.
    layer.dispatch("pointerdown", { pointerType: "mouse", button: 0, pointerId: 2, clientX: cx, clientY: cy });
    layer.dispatch("pointerup", { pointerType: "mouse", button: 0, pointerId: 2, clientX: cx, clientY: cy });
    assert.equal(roleVideo.isActive(), false);
    assert.equal(surface.children.includes(layer), false);

    // 2) Synthetic mousedown/mouseup fallback (without pointerdown) also triggers 3s + burst long press, and ended auto-closes cleanly.
    t.mock.timers.tick(100);
    canvas.dispatch("mousedown", { button: 0, clientX: cx, clientY: cy });
    t.mock.timers.tick(3000);
    assert.equal(roleVideo.chargeSnapshot().phase, "bursting");
    t.mock.timers.tick(roleVideo.CHARGE_BURST_MS);
    assert.equal(roleVideo.isActive(), true, "mousedown fallback 3s + burst opens Shenhuo video");
    winTarget.dispatch("mouseup", { button: 0, clientX: cx, clientY: cy });
    assert.equal(roleVideo.isActive(), true);
    const layerEnd = surface.children.find((c) => c.className === "role-video-layer");
    assert.ok(layerEnd);
    layerEnd.children[0].dispatch("ended");
    assert.equal(roleVideo.isActive(), false, "ended event auto-closes Web preview video");
    assert.equal(surface.children.includes(layerEnd), false, "ended removes video overlay from DOM");
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.wx = prevWx;
    globalThis.location = prevLoc;
    globalThis.devicePixelRatio = prevDpr;
  }
});

test("serve-web CSP allows role videos and card images from https://roles-api.keyseek.online", async () => {
  const { createServer } = require("./serve-web.cjs");
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const port = server.address().port;
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    const csp = res.headers.get("content-security-policy") || "";
    assert.match(csp, /img-src[^;]*'self'[^;]*data:[^;]*https:\/\/roles-api\.keyseek\.online/);
    assert.match(csp, /media-src[^;]*'self'[^;]*https:\/\/roles-api\.keyseek\.online/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("redline constants remain untouched and resize updates active video bounds", () => {
  const h = createHarness({ width: 375, height: 812, videoRoles: [roles[0].id] });
  const pack = require("../game/js/pack.js");
  const holo = require("../game/js/holo-card.js");
  assert.equal(pack.TEAR_SWIPE, 150);
  assert.equal(pack.OPEN_MS, 480);
  assert.equal(pack.TEAR_FINISH_MS, 480);
  assert.equal(pack.FLIP_MS, 420);
  assert.equal(pack.PACK_FLIP_MS, 340);
  assert.equal(pack.REVEAL_MS, 1000);
  assert.equal(holo.MAX_TILT, 12);
  assert.equal(holo.RETURN_MS, 420);

  // Opening on today card then resizing updates the video coordinates via env.scale().
  const vp = h.env.viewport();
  const rect = h.todayCard.rect(vp);
  assert.equal(h.roleVideo.open({ role: roles[0], source: "today", rect }), true);
  assert.equal(h.roleVideo.updateRect({ x: 50, y: 180, w: 260, h: 390, r: 16 }), true);
  assert.equal(h.createdVideos[0].x, 50);
  assert.equal(h.createdVideos[0].y, 180);
  assert.equal(h.createdVideos[0].width, 260);
  assert.equal(h.createdVideos[0].height, 390);
  h.roleVideo.close();
});

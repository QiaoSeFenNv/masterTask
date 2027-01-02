/** Store/host bridge. A host owns canvas placement and input; this bridge never draws or spends chances. */
function createPack3DFlow(store, host) {
  var scene = null, loading = false, failed = false, disposed = false, ticket = 0, shown = false;
  function wanted() {
    var s = store.state;
    return !disposed && s.tab === 'today' && store.stage() === 'packPick';
  }
  function enabled() {
    var s = store.state;
    return wanted() && store.canOpenPack() && !s.confirmModal && !s.sharePreview && !s.selected && !s.fusionCelebration;
  }
  function reduced() { return Boolean(host.reduced && host.reduced()); }
  function pose(next) {
    if (!wanted() || !store.state.packCarousel) return;
    var c = store.state.packCarousel;
    c.position = next.position; c.index = next.index; c.dragging = next.dragging;
    c.auto = next.auto ? {from: next.position, at: host.now()} : null;
    c.snap = null; // The scene owns absorption; the store receives its continuous pose.
    if (host.onPose) host.onPose(next);
  }
  function remove() {
    ticket++; loading = false;
    var old = scene; scene = null;
    store.state.pack3dActive = false;
    if (old) old.dispose();
    shown = false;
    host.show(false);
    if (host.redraw) host.redraw();
  }
  function fallback(error) {
    if (disposed) return;
    failed = true;
    // Preserve the displayed slot, but stop automatic 2D movement after a 3D failure.
    var c = store.state.packCarousel;
    if (c) { c.auto = null; c.dragging = false; c.snap = null; }
    remove();
    if (host.onError) host.onError(error);
  }
  function sync() {
    if (!wanted()) { failed = false; if (scene || loading) remove(); return; }
    if (scene) {
      scene.setEnabled(enabled());
      if (reduced() || !enabled()) scene.setAuto(false);
      var hidden = Boolean(host.hidden && host.hidden());
      scene.setSuspended(hidden);
      var visible = enabled() && !hidden;
      store.state.pack3dActive = visible;
      host.show(visible);
      if (visible && !shown && scene.invalidate) scene.invalidate();
      shown = visible;
      return;
    }
    if (loading || failed || disposed) return;
    loading = true;
    var id = ++ticket;
    // Load in parallel with the existing 2D flow, so slow/failed imports cannot block selection.
    Promise.resolve().then(function () { return host.load(); }).then(function (factory) {
      if (id !== ticket || !wanted()) return;
      var c = store.state.packCarousel;
      var next = factory(Object.assign({}, host.dimensions(), {
        position: c ? c.position : 0, enabled: enabled(), autoRotate: false, confirmMs: reduced() ? 0 : 440,
        onPose: pose,
        onSelect: function (index, visual) {
          if (!enabled() || id !== ticket) return;
          // Synchronize an exact centered slot before using the selected pouch opening transition.
          pose({position: index, index: index, auto: false, dragging: false, settling: false});
          if (visual && visual.rect && store.state.packCarousel) {
            var d = host.dimensions(), scale = (d.designWidth || 375) / d.width, r = visual.rect;
            store.state.packCarousel.from3dRect = {x: r.x * scale, y: (d.top || 0) + r.y * scale, w: r.w * scale, h: r.h * scale};
          }
          store.choosePack(index);
          sync();
        },
        onError: fallback,
      }));
      if (id !== ticket || !wanted()) { next.dispose(); return; }
      scene = next; loading = false; store.state.pack3dActive = true;
      host.show(true); sync();
      if (host.redraw) host.redraw();
    }).catch(function (error) { if (id === ticket) fallback(error); });
  }
  var unsubscribe = store.subscribe(sync);
  sync();
  return {
    sync: sync, fail: fallback,
    resize: function () { if (scene) { var d = host.dimensions(); try { scene.resize(d.width, d.height, d.focusHeight); } catch (e) { fallback(e); } } },
    pointerDown: function (x, y, id) { return Boolean(scene && enabled() && scene.pointerDown(x, y, id)); },
    pointerMove: function (x, y, id) { return Boolean(scene && scene.pointerMove(x, y, id)); },
    pointerUp: function (x, y, id, cancelled) { if (scene) scene.pointerUp(x, y, id, cancelled || !enabled()); },
    step: function (direction) { if (scene && enabled()) scene.step(direction); },
    selectCurrent: function () { if (scene && enabled()) scene.selectCurrent(); },
    snapshot: function () { return {active: Boolean(scene), loading: loading, failed: failed, scene: scene ? scene.snapshot() : null}; },
    dispose: function () { if (disposed) return; disposed = true; if (typeof unsubscribe === 'function') unsubscribe(); remove(); },
  };
}
module.exports = {createPack3DFlow};

/** Browser-only host: one transparent WebGL layer inside the real game's phone screen. */
export function installPack3DHost({game, requireGame, surface}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'pack3d-layer'; canvas.hidden = true; canvas.tabIndex = 0;
  canvas.setAttribute('role', 'group');
  canvas.setAttribute('aria-label', '真3D选包：左右拖动或方向键切换，点侧包居中，点中间包或回车选中。返回按钮在下方。');
  surface.append(canvas);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const env = requireGame('js/env.js'), layout = requireGame('js/layout.js');
  let activePointer = null, lastPoint = {x: 0, y: 0}, pageHidden = false, modules = null, ended = false;
  const assets = requireGame('js/assets.js');
  const createArtwork = requireGame('js/pack3d-scene.js').createPackArtwork;
  const createCanvas = () => document.createElement('canvas');
  const artReady = assets.waitPackArt('joy');
  artReady.then(source => {
    if (ended || !source) return;
    const print = createArtwork({art: source, createCanvas});
    assets.setPackSurface('joy', print.front, print.back);
    game.render();
  }).catch(() => { /* The home screen can keep its existing cover. */ });
  const dimensions = () => {
    const vp = env.viewport(), scale = surface.clientWidth / (vp.width || 375);
    const top = (layout.packContentTop ? layout.packContentTop(vp) : layout.contentTop(vp)) + 50, height = Math.max(1, layout.contentBottom(vp) - top - 76);
    canvas.style.top = (top * scale) + 'px'; canvas.style.height = (height * scale) + 'px';
    return {width: surface.clientWidth, height: height * scale, focusHeight: vp.width >= 840 ? .96 : .8, designWidth: vp.width || 375, top};
  };
  const flow = requireGame('js/pack3d-flow.js').createPack3DFlow(game.store, {
    now: () => performance.now(), reduced: () => motion.matches, hidden: () => document.hidden || pageHidden,
    dimensions,
    redraw: () => { game.render(); },
    show(value) {
      canvas.hidden = !value;
      if (!value) {
        if (activePointer !== null && canvas.hasPointerCapture(activePointer)) canvas.releasePointerCapture(activePointer);
        activePointer = null; canvas.classList.remove('dragging');
        if (document.activeElement === canvas) game.canvas.focus({preventScroll: true});
      }
    },
    onPose(next) {
      // Keep the existing header/footer in sync without starting a second perpetual Canvas2D RAF.
      canvas.setAttribute('aria-label', `真3D选包，第 ${next.index + 1} 包，共 ${requireGame('js/pack-flow.js').PACK_COUNT} 包。左右拖动或方向键切换，点击中间包或回车选中。`);
      const key = next.index + '/' + next.auto;
      if (canvas.dataset.pose !== key) { canvas.dataset.pose = key; game.render(); }
    },
    onError(error) { console.warn('真3D选包不可用，已回退到2D轮播。', error); },
    async load() {
      const series = game.store.state.anim.series;
      const source = await assets.waitPackArt(series);
      if (!source) throw new Error('Pack cover unavailable');
      let context = null, maxTextureSize = 0;
      try {
        context = canvas.getContext('webgl2', {alpha: true, antialias: true}) || canvas.getContext('webgl', {alpha: true, antialias: true});
        if (context) maxTextureSize = context.getParameter(context.MAX_TEXTURE_SIZE);
      } catch (_) {}
      const artwork = createArtwork({
        art: source, createCanvas,
        deviceCapabilities: {deviceMemory: navigator.deviceMemory, hardwareConcurrency: navigator.hardwareConcurrency, maxTextureSize},
      });
      // Make the same print available even when WebGL or its lazy import fails.
      if (source) assets.setPackSurface(series, artwork.front, artwork.back);
      game.render();
      modules ||= Promise.all([
        import('./vendor/three/three.module.js'),
        import('./vendor/three/examples/jsm/environments/RoomEnvironment.js'),
      ]);
      const [THREE, {RoomEnvironment}] = await modules;
      return options => {
        if (!context) throw new Error('WebGL context unavailable');
        const environment = new RoomEnvironment();
        try {
          return requireGame('js/pack3d-scene.js').createPackScene(THREE, canvas, {
            ...options, context, environment, artwork,
            pixelRatio: devicePixelRatio, createCanvas,
            onSurface: source ? textures => assets.setPackSurface(series, textures.front, textures.back) : undefined,
            now: () => performance.now(), requestFrame: fn => requestAnimationFrame(fn), cancelFrame: id => cancelAnimationFrame(id),
          });
        } finally { environment.dispose(); }
      };
    },
  });
  const point = event => { const r = canvas.getBoundingClientRect(); return {x: event.clientX - r.left, y: event.clientY - r.top}; };
  const down = event => {
    if (!event.isPrimary || event.button !== 0 || activePointer !== null) return;
    const p = point(event);
    if (flow.pointerDown(p.x, p.y, event.pointerId)) {
      event.preventDefault(); activePointer = event.pointerId; lastPoint = p;
      canvas.focus({preventScroll: true}); canvas.setPointerCapture(event.pointerId);
    }
  };
  const move = event => {
    if (activePointer !== event.pointerId) return;
    const p = point(event); lastPoint = p;
    event.preventDefault(); flow.pointerMove(p.x, p.y, event.pointerId);
    canvas.classList.toggle('dragging', Boolean(flow.snapshot().scene?.dragging));
  };
  const finish = (event, cancelled = false) => {
    if (activePointer !== event.pointerId) return;
    const id = activePointer, p = cancelled ? lastPoint : point(event);
    activePointer = null; canvas.classList.remove('dragging');
    flow.pointerUp(p.x, p.y, id, cancelled);
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  };
  const up = event => finish(event), cancel = event => finish(event, true);
  const keydown = event => {
    if (canvas.hidden || !flow.snapshot().active || game.store.state.tab !== 'today' || game.store.stage() !== 'packPick') return false;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); flow.step(event.key === 'ArrowRight' ? 1 : -1); return true; }
    if ((event.key === 'Enter' || event.key === ' ') && !/^(BUTTON|A)$/.test(event.target?.tagName || '')) { event.preventDefault(); flow.selectCurrent(); return true; }
    if (event.key === 'Escape') { event.preventDefault(); game.store.backToPackPick(); return true; }
    return false;
  };
  const lost = event => { event.preventDefault(); flow.fail(new Error('WebGL context lost')); };
  const sync = () => flow.sync();
  const resize = () => { dimensions(); flow.resize(); };
  const observer = new ResizeObserver(resize); observer.observe(surface);
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('lostpointercapture', cancel);
  canvas.addEventListener('webglcontextlost', lost);
  document.addEventListener('visibilitychange', sync); motion.addEventListener('change', sync);
  const pagehide = () => { pageHidden = true; if (activePointer !== null) flow.pointerUp(lastPoint.x, lastPoint.y, activePointer, true); flow.sync(); };
  const pageshow = () => { pageHidden = false; sync(); };
  window.addEventListener('pagehide', pagehide); window.addEventListener('pageshow', pageshow);
  return {
    ...flow,
    handleKeydown: keydown,
    dispose() {
      if (ended) return; ended = true;
      observer.disconnect(); document.removeEventListener('visibilitychange', sync); motion.removeEventListener('change', sync);
      window.removeEventListener('pagehide', pagehide); window.removeEventListener('pageshow', pageshow);
      canvas.removeEventListener('webglcontextlost', lost);
      flow.dispose(); canvas.remove();
    },
  };
}

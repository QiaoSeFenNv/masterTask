/** The small wx surface used by the existing Canvas game, backed by browser APIs. */
export function installWechatBridge({canvas, surface, api, modal, persistStorage = true}) {
  const events = {start: [], move: [], end: [], hide: [], show: [], hover: [], leave: [], tilt: []};
  const transientStorage = new Map();
  let mainCreated = false;
  let activePointer = null;
  let activeKind = null;
  let lastHandledMouseMove = null;
  let lastPoint = null;
  let cachedRect = null;
  let pendingMove = null;
  let pendingHover = null;
  let moveRafId = null;
  const globalTarget = typeof window !== 'undefined' && window && typeof window.addEventListener === 'function' ? window : null;
  const assetBase = new URL('./', location.href);
  function assetURL(file) {
    return new URL(String(file).replace(/^\//, '').replace(/\.wasm\.br$/, '.wasm'), assetBase).href;
  }
  function emit(name, payload) { for (const callback of events[name]) callback(payload); }
  function pointerIdOf(event) {
    return event && event.pointerId != null ? event.pointerId : 0;
  }
  function refreshRect() {
    cachedRect = canvas.getBoundingClientRect();
    return cachedRect;
  }
  function invalidateRect() {
    cachedRect = null;
  }
  function point(event, idOverride, forceRect) {
    const rect = (forceRect || !cachedRect) ? refreshRect() : cachedRect;
    const id = idOverride != null ? idOverride : pointerIdOf(event);
    return {identifier: id, clientX: event.clientX - rect.left, clientY: event.clientY - rect.top};
  }
  function packet(touch, ending = false, canceled = false) {
    return {touches: ending ? [] : [touch], changedTouches: [touch], canceled};
  }
  function flushPendingPointer() {
    if (moveRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(moveRafId);
    }
    moveRafId = null;
    if (pendingMove) {
      const m = pendingMove;
      pendingMove = null;
      lastPoint = m;
      emit('move', packet(m));
    }
    if (pendingHover) {
      const h = pendingHover;
      pendingHover = null;
      if (activePointer === null) emit('hover', h);
    }
  }
  function schedulePointerFlush() {
    if (moveRafId !== null) return;
    if (typeof requestAnimationFrame === 'function') {
      moveRafId = requestAnimationFrame(() => {
        moveRafId = null;
        if (pendingMove) {
          const m = pendingMove;
          pendingMove = null;
          lastPoint = m;
          emit('move', packet(m));
        }
        if (pendingHover) {
          const h = pendingHover;
          pendingHover = null;
          if (activePointer === null) emit('hover', h);
        }
      });
    } else {
      flushPendingPointer();
    }
  }
  function secondaryCanvas(width = 1, height = 1) {
    const target = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(width, height) : document.createElement('canvas');
    target.width = width;
    target.height = height;
    target.isOffscreenCanvas = true;
    return target;
  }
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.addEventListener('pointerdown', event => {
    if (activePointer !== null || (event.pointerType === 'mouse' && typeof event.button === 'number' && event.button !== 0)) return;
    event.preventDefault();
    canvas.focus({preventScroll: true});
    pendingHover = null;
    pendingMove = null;
    const pid = pointerIdOf(event);
    activePointer = pid;
    activeKind = 'pointer';
    lastPoint = point(event, pid, true);
    try { if (event.pointerId != null && typeof canvas.setPointerCapture === 'function') canvas.setPointerCapture(event.pointerId); } catch (_) {}
    emit('start', packet(lastPoint));
  });
  canvas.addEventListener('pointermove', event => {
    if (activePointer === null && event.pointerType === 'mouse') {
      pendingHover = point(event, undefined, false);
      schedulePointerFlush();
      return;
    }
    if (activeKind !== 'pointer' || pointerIdOf(event) !== activePointer) return;
    event.preventDefault();
    pendingMove = point(event, activePointer, false);
    lastPoint = pendingMove;
    schedulePointerFlush();
  });
  canvas.addEventListener('pointerleave', () => {
    pendingHover = null;
    if (activePointer === null) emit('leave');
  });
  function finish(event, canceled) {
    if (activeKind !== 'pointer' || pointerIdOf(event) !== activePointer) return;
    event.preventDefault();
    if (!canceled && pendingMove) flushPendingPointer();
    else pendingMove = null;
    const pid = activePointer;
    const end = canceled ? lastPoint : point(event, pid, false);
    activePointer = null;
    activeKind = null;
    emit('end', packet(end, true, canceled));
    try { if (event.pointerId != null && typeof canvas.releasePointerCapture === 'function') canvas.releasePointerCapture(event.pointerId); } catch (_) {}
  }
  canvas.addEventListener('pointerup', event => finish(event, false));
  canvas.addEventListener('pointercancel', event => finish(event, true));
  canvas.addEventListener('lostpointercapture', event => {
    if (activeKind === 'pointer' && pointerIdOf(event) === activePointer) finish(event, true);
  });
  canvas.addEventListener('mousedown', event => {
    if (activePointer !== null || (typeof event.button === 'number' && event.button !== 0)) return;
    event.preventDefault();
    canvas.focus({preventScroll: true});
    pendingHover = null;
    pendingMove = null;
    activePointer = 'mouse';
    activeKind = 'mouse';
    lastPoint = point(event, 0, true);
    emit('start', packet(lastPoint));
  });
  function handleMouseMove(event) {
    if (activeKind !== 'mouse' || event === lastHandledMouseMove) return;
    lastHandledMouseMove = event;
    event.preventDefault();
    pendingMove = point(event, 0, false);
    lastPoint = pendingMove;
    schedulePointerFlush();
  }
  function handleMouseUp(event) {
    if (activeKind !== 'mouse') return;
    event.preventDefault();
    if (pendingMove) flushPendingPointer();
    const end = point(event, 0, false);
    activePointer = null;
    activeKind = null;
    emit('end', packet(end, true, false));
  }
  canvas.addEventListener('mousemove', handleMouseMove);
  canvas.addEventListener('mouseup', handleMouseUp);
  if (globalTarget) {
    globalTarget.addEventListener('resize', invalidateRect, {passive: true});
    globalTarget.addEventListener('scroll', invalidateRect, {passive: true});
    globalTarget.addEventListener('pointerup', event => finish(event, false));
    globalTarget.addEventListener('pointercancel', event => finish(event, true));
    globalTarget.addEventListener('mousemove', handleMouseMove);
    globalTarget.addEventListener('mouseup', handleMouseUp);
    globalTarget.addEventListener('deviceorientation', event => {
      if (!events.tilt.length || document.hidden || activePointer !== null) return;
      if (typeof event.gamma !== 'number' || typeof event.beta !== 'number') return;
      if (!isFinite(event.gamma) || !isFinite(event.beta)) return;
      const nx = Math.max(-1, Math.min(1, event.gamma / 25));
      const ny = Math.max(-1, Math.min(1, (event.beta - 45) / 25));
      emit('tilt', {nx, ny});
    }, {passive: true});
  }
  canvas.addEventListener('wheel', event => {
    if (activePointer !== null) return;
    event.preventDefault();
    pendingHover = null;
    const start = point(event, undefined, true);
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? surface.clientHeight : 1;
    const distance = Math.max(-240, Math.min(240, event.deltaY * unit));
    if (!distance) return;
    emit('start', {...packet(start), scrollOnly: true});
    emit('move', {...packet({...start, clientY: start.clientY - distance}), scrollOnly: true});
    emit('end', {...packet({...start, clientY: start.clientY - distance}, true), scrollOnly: true});
  }, {passive: false});
  let lastShowEmitAt = 0;
  function emitShowOnce() {
    const nowMs = Date.now();
    if (nowMs - lastShowEmitAt < 80) return;
    lastShowEmitAt = nowMs;
    emit('show');
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && activePointer !== null) {
      activePointer = null;
      activeKind = null;
      emit('end', packet(lastPoint, true, true));
    }
    if (document.hidden) emit('hide');
    else emitShowOnce();
  });
  if (globalTarget) {
    globalTarget.addEventListener('focus', () => {
      if (!document.hidden) emitShowOnce();
    });
    globalTarget.addEventListener('pageshow', event => {
      if (event && event.persisted && !document.hidden) emitShowOnce();
    });
  }
  const nativeWasm = globalThis.WebAssembly;
  if (nativeWasm) {
    const facade = Object.create(nativeWasm);
    facade.instantiateStreaming = undefined;
    facade.instantiate = async (source, imports) => {
      if (typeof source === 'string') {
        const response = await fetch(assetURL(source));
        if (!response.ok) throw new Error('PAG runtime file returned ' + response.status);
        source = await response.arrayBuffer();
      }
      return nativeWasm.instantiate(source, imports);
    };
    globalThis.WXWebAssembly = facade;
  }
  function windowInfo() {
    const width = surface.clientWidth, height = surface.clientHeight;
    return {windowWidth: width, windowHeight: height, screenWidth: width, screenHeight: height,
      pixelRatio: Math.max(1, Math.min(2, devicePixelRatio || 1)),
      safeArea: {top: 16, bottom: height - 12}};
  }
  globalThis.wx = {
    env: {USER_DATA_PATH: '/preview-cache'},
    getWindowInfo: windowInfo,
    getSystemInfoSync() {
      return {...windowInfo(), platform: 'web', system: navigator.platform || 'Web'};
    },
    getStorageSync(key) {
      if (!persistStorage) return transientStorage.get(key) || '';
      try { return localStorage.getItem('roles.web.wx.' + key) || ''; } catch (_) { return transientStorage.get(key) || ''; }
    },
    setStorageSync(key, value) {
      transientStorage.set(key, value);
      if (!persistStorage) return;
      try { localStorage.setItem('roles.web.wx.' + key, String(value)); } catch (_) {}
    },
    removeStorageSync(key) {
      transientStorage.delete(key);
      if (!persistStorage) return;
      try { localStorage.removeItem('roles.web.wx.' + key); } catch (_) {}
    },
    login(options) { queueMicrotask(() => options.success({code: 'web-preview'})); },
    request(options) {
      queueMicrotask(() => {
        const response = api.request(options.method || 'GET', options.url, options.data);
        options.success(response);
      });
    },
    createCanvas() { if (!mainCreated) { mainCreated = true; return canvas; } return secondaryCanvas(); },
    createOffscreenCanvas(options) { return secondaryCanvas(options.width, options.height); },
    createImage() { return new Image(); },
    createInnerAudioContext() {
      const audio=new Audio();audio.preload='auto';let alive=true;
      return {
        get src(){return audio.src;},set src(value){audio.src=assetURL(value);},
        get autoplay(){return audio.autoplay;},set autoplay(value){audio.autoplay=value;},
        get loop(){return audio.loop;},set loop(value){audio.loop=value;},
        get volume(){return audio.volume;},set volume(value){audio.volume=value;},
        play(){if(!alive)return;const playing=audio.play();if(playing)playing.catch(()=>{});},
        stop(){audio.pause();try{audio.currentTime=0;}catch(_){}},
        destroy(){if(!alive)return;alive=false;audio.pause();audio.removeAttribute('src');audio.load();},
        onCanplay(callback){audio.addEventListener('canplay',()=>{if(alive)callback();});},
        onError(callback){audio.addEventListener('error',()=>{if(alive)callback({errMsg:'Audio asset unavailable'});});},
      };
    },
    createVideo(options = {}) {
      const layer = document.createElement('div');
      layer.className = 'role-video-layer';
      layer.setAttribute('role', 'dialog');
      layer.setAttribute('aria-label', '角色小传视频，轻点任意处关闭');

      const video = document.createElement('video');
      video.className = 'role-video-player';
      video.controls = Boolean(options.controls);
      video.loop = Boolean(options.loop);
      function applyMuted(flag) {
        const next = Boolean(flag);
        video.muted = next;
        video.defaultMuted = next;
        if (next) video.setAttribute('muted', '');
        else if (typeof video.removeAttribute === 'function') video.removeAttribute('muted');
      }
      applyMuted(options.muted !== false);
      video.autoplay = false;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.preload = 'auto';
      video.style.objectFit = options.objectFit || 'cover';

      let hidden = Boolean(options.hidden);
      let mediaReady = false;
      function applyHidden(flag) {
        hidden = Boolean(flag);
        if (hidden) {
          layer.classList.add('is-hidden');
          layer.setAttribute('aria-hidden', 'true');
        } else {
          if (typeof layer.classList.remove === 'function') layer.classList.remove('is-hidden');
          if (typeof layer.removeAttribute === 'function') layer.removeAttribute('aria-hidden');
        }
      }
      applyHidden(hidden);

      function applyRect(r) {
        if (!r) return;
        if (typeof r.x === 'number') video.style.left = r.x + 'px';
        if (typeof r.y === 'number') video.style.top = r.y + 'px';
        if (typeof r.width === 'number') video.style.width = r.width + 'px';
        if (typeof r.height === 'number') video.style.height = r.height + 'px';
        if (typeof r.radius === 'number') video.style.borderRadius = r.radius + 'px';
        else if (typeof r.borderRadius === 'number') video.style.borderRadius = r.borderRadius + 'px';
      }
      applyRect(options);

      layer.appendChild(video);
      surface.appendChild(layer);

      let alive = true;
      let errored = false;
      let started = false;
      let pausedByCaller = false;
      let loadSeq = 0;
      let tapArmed = null;
      let currentSrc = options.src ? String(options.src) : '';
      const listeners = {play: [], pause: [], ended: [], error: [], timeupdate: [], tap: [], loadeddata: [], canplay: []};

      function notify(list, payload) {
        for (const fn of list.slice()) {
          try { fn(payload); } catch (_) {}
        }
      }
      function hasActiveSrc() {
        if (!currentSrc) return false;
        const attr = typeof video.getAttribute === 'function' ? video.getAttribute('src') : undefined;
        if (attr !== undefined && attr !== null) return String(attr).trim().length > 0;
        return Boolean(video.src && String(video.src).trim());
      }
      function emitError(payload) {
        if (!alive || errored) return;
        errored = true;
        notify(listeners.error, payload || {errMsg: 'Video asset unavailable'});
      }
      function revealVideo() {
        if (alive && !hidden) video.classList.add('is-ready');
      }
      function ensurePlayingIfStalled() {
        if (alive && started && !pausedByCaller && video.paused === true) {
          applyMuted(true);
          startPlay();
        }
      }

      video.addEventListener('loadeddata', () => {
        if (!alive) return;
        mediaReady = true;
        revealVideo();
        notify(listeners.loadeddata);
      });
      video.addEventListener('canplay', () => {
        if (!alive) return;
        mediaReady = true;
        revealVideo();
        notify(listeners.canplay);
        ensurePlayingIfStalled();
      });
      video.addEventListener('playing', () => {
        if (!alive) return;
        mediaReady = true;
        revealVideo();
        notify(listeners.play);
      });
      video.addEventListener('pause', () => { if (alive) notify(listeners.pause); });
      video.addEventListener('ended', () => { if (alive) notify(listeners.ended); });
      video.addEventListener('timeupdate', () => {
        if (!alive) return;
        mediaReady = true;
        revealVideo();
        notify(listeners.timeupdate, {position: video.currentTime, duration: video.duration});
      });
      video.addEventListener('error', () => {
        if (!alive || !hasActiveSrc()) return;
        const mediaErr = video.error;
        if (mediaErr === null) return;
        if (mediaErr && mediaErr.code === 1) return;
        const code = mediaErr ? mediaErr.code : 0;
        const detail = mediaErr && mediaErr.message ? mediaErr.message : 'Video asset unavailable';
        emitError({errMsg: detail, code, name: 'MediaError'});
      });

      layer.addEventListener('contextmenu', event => event.preventDefault());
      layer.addEventListener('pointerdown', event => {
        if (!alive || hidden) return;
        event.preventDefault();
        event.stopPropagation();
        tapArmed = 'pointer';
      });
      layer.addEventListener('pointerup', event => {
        if (!alive || hidden || tapArmed !== 'pointer') return;
        tapArmed = null;
        event.preventDefault();
        event.stopPropagation();
        notify(listeners.tap);
      });
      layer.addEventListener('pointercancel', () => { tapArmed = null; });
      layer.addEventListener('mousedown', event => {
        if (!alive || hidden || tapArmed) return;
        event.preventDefault();
        event.stopPropagation();
        tapArmed = 'mouse';
      });
      layer.addEventListener('mouseup', event => {
        if (!alive || hidden || tapArmed !== 'mouse') return;
        tapArmed = null;
        event.preventDefault();
        event.stopPropagation();
        notify(listeners.tap);
      });

      if (currentSrc) video.src = currentSrc;

      function handlePlayError(err, retriedMuted, seq) {
        if (!alive || seq !== loadSeq) return;
        if (err && err.name === 'AbortError') return;
        if (!retriedMuted) {
          applyMuted(true);
          let retry;
          try { retry = video.play(); } catch (err2) {
            handlePlayError(err2, true, seq);
            return;
          }
          if (retry && typeof retry.catch === 'function') {
            retry.catch(err2 => handlePlayError(err2, true, seq));
          }
          return;
        }
        if (err && err.name === 'NotAllowedError') return;
        emitError({errMsg: err ? err.message : 'Video play failed', name: err && err.name ? err.name : 'PlayError'});
      }

      function startPlay() {
        if (!alive) return;
        started = true;
        pausedByCaller = false;
        const seq = loadSeq;
        let result;
        try { result = video.play(); } catch (err) {
          handlePlayError(err, Boolean(video.muted), seq);
          return;
        }
        if (result && typeof result.catch === 'function') {
          result.catch(err => handlePlayError(err, Boolean(video.muted), seq));
        }
      }

      if (options.autoplay) {
        queueMicrotask(() => { if (alive && !started) startPlay(); });
      }

      function bindCanplay(fn) {
        if (typeof fn !== 'function') return;
        listeners.canplay.push(fn);
        if (alive && typeof video.readyState === 'number' && video.readyState >= 3) {
          mediaReady = true;
          queueMicrotask(() => { if (alive) { revealVideo(); fn(); } });
        }
      }

      return {
        get x() { return parseFloat(video.style.left) || 0; },
        set x(v) { video.style.left = v + 'px'; },
        get y() { return parseFloat(video.style.top) || 0; },
        set y(v) { video.style.top = v + 'px'; },
        get width() { return parseFloat(video.style.width) || 0; },
        set width(v) { video.style.width = v + 'px'; },
        get height() { return parseFloat(video.style.height) || 0; },
        set height(v) { video.style.height = v + 'px'; },
        get muted() { return Boolean(video.muted); },
        set muted(v) { if (alive) applyMuted(v); },
        get src() { return currentSrc; },
        set src(v) {
          currentSrc = v ? String(v) : '';
          loadSeq++;
          errored = false;
          mediaReady = false;
          if (currentSrc) video.src = currentSrc;
          else { try { video.removeAttribute('src'); } catch (_) {} }
        },
        setRect(r) { if (alive) applyRect(r); },
        setVisible(visible) {
          if (!alive) return;
          applyHidden(!visible);
          if (!hidden && (mediaReady || (typeof video.readyState === 'number' && video.readyState >= 2))) {
            revealVideo();
          }
        },
        load() {
          if (!alive) return;
          loadSeq++;
          errored = false;
          mediaReady = false;
          pausedByCaller = false;
          if (currentSrc) {
            if (!hasActiveSrc()) video.src = currentSrc;
            try { video.load(); } catch (_) {}
          }
        },
        play() { startPlay(); },
        pause() { if (alive) { pausedByCaller = true; video.pause(); } },
        stop() {
          if (!alive) return;
          pausedByCaller = true;
          video.pause();
          try { video.currentTime = 0; } catch (_) {}
        },
        destroy() {
          if (!alive) return;
          alive = false;
          tapArmed = null;
          currentSrc = '';
          try { video.pause(); } catch (_) {}
          try { video.removeAttribute('src'); video.load(); } catch (_) {}
          if (layer.parentNode) layer.parentNode.removeChild(layer);
        },
        onPlay(fn) { if (typeof fn === 'function') listeners.play.push(fn); },
        onLoadedData(fn) {
          if (typeof fn !== 'function') return;
          listeners.loadeddata.push(fn);
          if (alive && typeof video.readyState === 'number' && video.readyState >= 2) {
            mediaReady = true;
            queueMicrotask(() => { if (alive) { revealVideo(); fn(); } });
          }
        },
        onCanplay: bindCanplay,
        onCanPlay: bindCanplay,
        onPause(fn) { if (typeof fn === 'function') listeners.pause.push(fn); },
        onEnded(fn) { if (typeof fn === 'function') listeners.ended.push(fn); },
        onError(fn) { if (typeof fn === 'function') listeners.error.push(fn); },
        onTimeUpdate(fn) { if (typeof fn === 'function') listeners.timeupdate.push(fn); },
        onTap(fn) { if (typeof fn === 'function') listeners.tap.push(fn); },
      };
    },
    base64ToArrayBuffer(text) {
      const raw = atob(text), bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      return bytes.buffer;
    },
    getFileSystemManager() {
      return {accessSync() {}, mkdirSync() {}, readFile(options) {
        fetch(assetURL(options.filePath)).then(response => {
          if (!response.ok) throw new Error('Preview asset returned ' + response.status);
          return response.arrayBuffer();
        }).then(data => options.success({data}), error => options.fail({errMsg: error.message}));
      }};
    },
    onTouchStart(callback) { events.start.push(callback); },
    onTouchMove(callback) { events.move.push(callback); },
    onTouchEnd(callback) { events.end.push(callback); },
    onMouseMove(callback) { events.hover.push(callback); },
    onMouseLeave(callback) { events.leave.push(callback); },
    onDeviceTilt(callback) { events.tilt.push(callback); },
    onHide(callback) { events.hide.push(callback); },
    onShow(callback) { events.show.push(callback); },
    showModal(options) { modal(options); },
    showToast() {},
    vibrateShort() { if (typeof navigator.vibrate === 'function') navigator.vibrate(8); },
  };
}

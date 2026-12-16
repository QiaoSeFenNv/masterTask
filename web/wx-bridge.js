/** The small wx surface used by the existing Canvas game, backed by browser APIs. */
export function installWechatBridge({canvas, surface, api, modal}) {
  const events = {start: [], move: [], end: [], hide: [], show: [], hover: [], leave: []};
  const transientStorage = new Map();
  let mainCreated = false;
  let activePointer = null;
  let lastPoint = null;
  const assetBase = new URL('./', location.href);
  function assetURL(file) {
    return new URL(String(file).replace(/^\//, '').replace(/\.wasm\.br$/, '.wasm'), assetBase).href;
  }
  function emit(name, payload) { for (const callback of events[name]) callback(payload); }
  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return {identifier: event.pointerId, clientX: event.clientX - rect.left, clientY: event.clientY - rect.top};
  }
  function packet(touch, ending = false, canceled = false) {
    return {touches: ending ? [] : [touch], changedTouches: [touch], canceled};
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
    if (activePointer !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    activePointer = event.pointerId;
    lastPoint = point(event);
    try { canvas.setPointerCapture(event.pointerId); } catch (_) {}
    emit('start', packet(lastPoint));
  });
  canvas.addEventListener('pointermove', event => {
    if (activePointer === null && event.pointerType === 'mouse') {emit('hover', point(event)); return;}
    if (event.pointerId !== activePointer) return;
    event.preventDefault();
    lastPoint = point(event);
    emit('move', packet(lastPoint));
  });
  canvas.addEventListener('pointerleave', () => {if (activePointer === null) emit('leave');});
  function finish(event, canceled) {
    if (event.pointerId !== activePointer) return;
    event.preventDefault();
    const end = canceled ? lastPoint : point(event);
    activePointer = null;
    emit('end', packet(end, true, canceled));
    try { canvas.releasePointerCapture(event.pointerId); } catch (_) {}
  }
  canvas.addEventListener('pointerup', event => finish(event, false));
  canvas.addEventListener('pointercancel', event => finish(event, true));
  canvas.addEventListener('lostpointercapture', event => {
    if (activePointer === event.pointerId) finish(event, true);
  });
  canvas.addEventListener('wheel', event => {
    if (activePointer !== null) return;
    event.preventDefault();
    const start = point(event);
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? surface.clientHeight : 1;
    const distance = Math.max(-240, Math.min(240, event.deltaY * unit));
    if (!distance) return;
    emit('start', {...packet(start), scrollOnly: true});
    emit('move', {...packet({...start, clientY: start.clientY - distance}), scrollOnly: true});
    emit('end', {...packet({...start, clientY: start.clientY - distance}, true), scrollOnly: true});
  }, {passive: false});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && activePointer !== null) {
      activePointer = null;
      emit('end', packet(lastPoint, true, true));
    }
    emit(document.hidden ? 'hide' : 'show');
  });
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
      try { return localStorage.getItem('roles.web.wx.' + key) || ''; } catch (_) { return transientStorage.get(key) || ''; }
    },
    setStorageSync(key, value) {
      transientStorage.set(key, value);
      try { localStorage.setItem('roles.web.wx.' + key, String(value)); } catch (_) {}
    },
    removeStorageSync(key) {
      transientStorage.delete(key);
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
      video.loop = options.loop !== false;
      video.muted = Boolean(options.muted);
      video.autoplay = false;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.preload = 'auto';
      video.style.objectFit = options.objectFit || 'cover';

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
      let tapArmed = false;
      const listeners = {play: [], pause: [], ended: [], error: [], timeupdate: [], tap: []};

      function notify(list, payload) {
        for (const fn of list.slice()) {
          try { fn(payload); } catch (_) {}
        }
      }
      function emitError(payload) {
        if (!alive || errored) return;
        errored = true;
        notify(listeners.error, payload || {errMsg: 'Video asset unavailable'});
      }
      function revealVideo() {
        if (alive) video.classList.add('is-ready');
      }

      video.addEventListener('loadeddata', revealVideo);
      video.addEventListener('playing', () => {
        revealVideo();
        if (alive) notify(listeners.play);
      });
      video.addEventListener('pause', () => { if (alive) notify(listeners.pause); });
      video.addEventListener('ended', () => { if (alive) notify(listeners.ended); });
      video.addEventListener('timeupdate', () => {
        if (alive) notify(listeners.timeupdate, {position: video.currentTime, duration: video.duration});
      });
      video.addEventListener('error', () => emitError({errMsg: 'Video asset unavailable'}));

      layer.addEventListener('contextmenu', event => event.preventDefault());
      layer.addEventListener('pointerdown', event => {
        if (!alive) return;
        event.preventDefault();
        event.stopPropagation();
        tapArmed = true;
      });
      layer.addEventListener('pointerup', event => {
        if (!alive || !tapArmed) return;
        tapArmed = false;
        event.preventDefault();
        event.stopPropagation();
        notify(listeners.tap);
      });
      layer.addEventListener('pointercancel', () => { tapArmed = false; });

      if (options.src) video.src = options.src;

      function startPlay() {
        if (!alive) return;
        started = true;
        let result;
        try { result = video.play(); } catch (err) {
          emitError({errMsg: err ? err.message : 'Video play failed'});
          return;
        }
        if (result && typeof result.catch === 'function') {
          result.catch(err => {
            if (!alive) return;
            if (err && err.name === 'NotAllowedError' && !video.muted) {
              video.muted = true;
              const retry = video.play();
              if (retry && typeof retry.catch === 'function') {
                retry.catch(err2 => {
                  if (!alive) return;
                  if (err2 && err2.name === 'AbortError') return;
                  emitError({errMsg: err2 ? err2.message : 'Video play failed'});
                });
              }
              return;
            }
            if (err && err.name === 'AbortError') return;
            emitError({errMsg: err ? err.message : 'Video play failed'});
          });
        }
      }

      if (options.autoplay) {
        queueMicrotask(() => { if (alive && !started) startPlay(); });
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
        setRect(r) { if (alive) applyRect(r); },
        play() { startPlay(); },
        pause() { if (alive) video.pause(); },
        stop() {
          if (!alive) return;
          video.pause();
          try { video.currentTime = 0; } catch (_) {}
        },
        destroy() {
          if (!alive) return;
          alive = false;
          tapArmed = false;
          try { video.pause(); } catch (_) {}
          try { video.removeAttribute('src'); video.load(); } catch (_) {}
          if (layer.parentNode) layer.parentNode.removeChild(layer);
        },
        onPlay(fn) { if (typeof fn === 'function') listeners.play.push(fn); },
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
    onHide(callback) { events.hide.push(callback); },
    onShow(callback) { events.show.push(callback); },
    showModal(options) { modal(options); },
    showToast() {},
    vibrateShort() { if (typeof navigator.vibrate === 'function') navigator.vibrate(8); },
  };
}

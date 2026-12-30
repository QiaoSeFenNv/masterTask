/** Platform-neutral print layout shared by WebGL and its Canvas fallback. */
function createPackArtwork(opts) {
  // Keep print coordinates in the original 512 x 1024 design space.
  const PRINT_W = 512, PRINT_H = 1024, BRAND_BAND_RATIO = .105;
  const caps = opts.deviceCapabilities || {};
  const lowEnd = (caps.deviceMemory > 0 && caps.deviceMemory <= 2) ||
    (caps.hardwareConcurrency > 0 && caps.hardwareConcurrency <= 4) ||
    (caps.benchmarkLevel > 0 && caps.benchmarkLevel < 20);
  const capable = caps.deviceMemory >= 4 || caps.hardwareConcurrency >= 6 || caps.benchmarkLevel >= 20;
  // Unknown devices stay conservative; DPR alone says nothing about memory.
  const printScale = !lowEnd && capable && caps.maxTextureSize >= 2048 ? 2 : 1;
  const bandTop = 14, bandHeight = PRINT_H * BRAND_BAND_RATIO, artTop = bandTop + bandHeight;
  function surface(w, h) {
    const image = opts.createCanvas(w, h); image.width = w; image.height = h;
    return {image, c: image.getContext('2d')};
  }
  const serif = '"Songti SC", "Noto Serif CJK SC", SimSun, serif';
  const sans = '"PingFang SC", "Microsoft YaHei", sans-serif';
  function foilBands(c) {
    // A thin pressed laminate edge, with fine flutes rather than a silver bar.
    for (const y of [0, 1010]) {
      const band = c.createLinearGradient(0, y, 0, y + 14);
      band.addColorStop(0, '#d4e4e9'); band.addColorStop(.16, '#f0f7f9');
      band.addColorStop(.32, '#afc3cb'); band.addColorStop(.55, '#dcebf0');
      band.addColorStop(.82, '#a3b9c3'); band.addColorStop(1, '#c4d8e0');
      c.fillStyle = band; c.fillRect(0, y, 512, 14);
      for (let x = 0; x < 512; x += 4) {
        c.fillStyle = '#ffffff52'; c.fillRect(x, y + 2, 1, 10);
        c.fillStyle = '#627e8c38'; c.fillRect(x + 1, y + 2, 1, 10);
      }
      c.fillStyle = '#f8ffff99'; c.fillRect(0, y + 1, 512, 1);
      c.fillStyle = '#829da966'; c.fillRect(0, y + 12, 512, 1);
    }
  }
  function makeFace(back = false) {
    const {image, c} = surface(PRINT_W * printScale, PRINT_H * printScale);
    c.scale(printScale, printScale);
    const base = c.createLinearGradient(0, 0, 512, 1024);
    base.addColorStop(0, '#155669'); base.addColorStop(.48, '#26758a'); base.addColorStop(1, '#113e51');
    c.fillStyle = base; c.fillRect(0, 0, 512, 1024);
    c.textAlign = 'center';
    if (back) {
      c.strokeStyle = '#c6e0e54d'; c.lineWidth = 2; c.strokeRect(38, 86, 436, 850);
      c.fillStyle = '#f4e1af'; c.font = `bold 48px ${serif}`; c.fillText('每日角色', 256, 218);
      c.font = `24px ${sans}`; c.fillText('希腊神话 · 第一弹', 256, 266);
      c.font = `30px ${serif}`; c.fillText('选一个属于今天的故事', 256, 522);
      c.font = `22px ${sans}`; c.fillText('每天抽一张，扮演这个角色', 256, 576);
      c.font = `18px ${sans}`; c.fillText('G R E E K   M Y T H O L O G Y', 256, 862);
      // The folded fin seam is printed under the physical foil reflections.
      const fold = c.createLinearGradient(246, 0, 269, 0);
      fold.addColorStop(0, '#061f3300'); fold.addColorStop(.46, '#effcff33');
      fold.addColorStop(.51, '#061f3366'); fold.addColorStop(1, '#061f3300');
      c.fillStyle = fold; c.fillRect(246, 20, 23, 984);
    } else {
      // Full-bleed illustration, one brand band, one set title, one nameplate.
      if (opts.art) {
        const sw = opts.art.naturalWidth || opts.art.width, sh = opts.art.naturalHeight || opts.art.height;
        // Include Athena's plume, raised arm and feet. Fit this original art
        // above the title instead of magnifying a narrow crop through it.
        const cropW = sw * .78, cropH = sh * .60;
        const artScale = Math.min(PRINT_W / cropW, (732 - artTop) / (sh * .53));
        const artW = cropW * artScale, artH = cropH * artScale;
        c.drawImage(opts.art, sw * .025, sh * .17, cropW, cropH, (PRINT_W - artW) / 2, artTop, artW, artH);
        // Only the scenery below Athena blends into the title field. Reuse the
        // base gradient without Canvas filters or another offscreen surface.
        c.save(); c.fillStyle = base;
        for (let i = 0; i < 32; i++) {
          c.globalAlpha = (i + 1) / 32;
          c.fillRect((PRINT_W - artW) / 2, artTop + artH - 64 + i * 2, artW, 2);
        }
        c.restore();
      } else {
        const sky = c.createLinearGradient(0, artTop, 0, 1008);
        sky.addColorStop(0, '#d9e9e5'); sky.addColorStop(.5, '#91aca8'); sky.addColorStop(1, '#345d61');
        c.fillStyle = sky; c.fillRect(0, artTop, 512, 1008 - artTop);
        c.fillStyle = '#e8d6aa';
        for (let x = 22; x < 490; x += 74) c.fillRect(x, 486, 24, 522);
        c.fillRect(12, 466, 488, 20);
      }
      const band = c.createLinearGradient(0, bandTop, 512, artTop);
      band.addColorStop(0, '#176274'); band.addColorStop(.54, '#125567'); band.addColorStop(1, '#073646');
      c.fillStyle = band; c.fillRect(0, bandTop, 512, bandHeight);
      c.strokeStyle = '#d8e9da'; c.lineWidth = 2; c.save(); c.globalAlpha = .065;
      for (let y = 36; y < artTop - 14; y += 40) for (let x = 20; x < 512; x += 58) {
        c.beginPath(); c.moveTo(x, y - 13); c.lineTo(x + 11, y); c.lineTo(x, y + 13); c.lineTo(x - 11, y); c.closePath(); c.stroke();
      }
      c.restore();
      c.fillStyle = '#e8c886'; c.fillRect(0, artTop - 6, 512, 3);
      c.fillStyle = '#eff9f7'; c.fillRect(0, artTop - 3, 512, 3);
      c.font = `bold 44px ${serif}`; c.lineWidth = 5; c.strokeStyle = '#073646';
      c.strokeText('每日角色', 246, 77); c.fillStyle = '#f9e9c3'; c.fillText('每日角色', 246, 77);
      c.font = `15px ${sans}`; c.fillStyle = '#dbeae8'; c.fillText('D A I L Y   R O L E S', 246, 104);
      c.fillStyle = '#072632'; c.fillRect(432, 28, 58, 30);
      c.strokeStyle = '#e8ddbd'; c.lineWidth = 1.5; c.strokeRect(432, 28, 58, 30);
      c.fillStyle = '#fff9e8'; c.font = `bold 18px ${sans}`; c.fillText('01', 461, 50);
      const shade = c.createLinearGradient(0, 686, 0, 1008);
      shade.addColorStop(0, '#062d3200'); shade.addColorStop(.52, '#062d3240'); shade.addColorStop(1, '#062d32b8');
      c.fillStyle = shade; c.fillRect(0, 686, 512, 322);
      c.font = `bold 66px ${serif}`; c.lineJoin = 'round';
      for (const [label, y] of [['希腊', 808], ['神话', 868]]) {
        c.strokeStyle = '#042833'; c.lineWidth = 13; c.strokeText(label, 256, y);
        c.strokeStyle = '#d5b16e'; c.lineWidth = 3; c.strokeText(label, 256, y);
        c.fillStyle = '#fff0c6'; c.fillText(label, 256, y);
      }
      c.beginPath(); c.moveTo(62, 939); c.lineTo(133, 908); c.lineTo(379, 908);
      c.lineTo(450, 939); c.lineTo(379, 970); c.lineTo(133, 970); c.closePath();
      c.fillStyle = '#093845'; c.fill(); c.strokeStyle = '#e8c886'; c.lineWidth = 5; c.stroke();
      c.font = `bold 35px ${serif}`; c.fillStyle = '#fff0c6'; c.fillText('雅典娜', 256, 951);
    }
    const edge = c.createLinearGradient(0, 0, 512, 0);
    // Let the real rolled geometry shade the edge: painted dark lines became
    // two black vertical seams against the neighboring pouches.
    edge.addColorStop(0, '#e8f8ff38'); edge.addColorStop(.025, '#e8f8ff18');
    edge.addColorStop(.065, '#e8f8ff00'); edge.addColorStop(.935, '#e8f8ff00');
    edge.addColorStop(.975, '#d8edf518'); edge.addColorStop(1, '#d8edf538');
    c.fillStyle = edge; c.fillRect(0, 20, 512, 984);
    foilBands(c); return image;
  }
  return {front: makeFace(), back: makeFace(true)};
}
/** Shared Three.js pouch scene. All canvas, artwork, timing and context services are injected by the host. */
function createPackScene(THREE, canvas, opts) {
  opts = opts || {};
  // Leave enough physical ring space for the full-width pouches: intersecting
  // skins exposed neighboring side walls as vertical cuts through the hero.
  const COUNT = 6, STEP = Math.PI * 2 / COUNT, RADIUS = 1.48;
  const PACK_W = 1.74, PACK_H = 3.4, DEPTH = .032;
  const AUTO_SECONDS = 6.8, CONFIRM_MS = opts.confirmMs == null ? 440 : Math.max(0, opts.confirmMs);
  const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n));
  const smooth = (a, b, n) => { const t = clamp((n - a) / (b - a)); return t * t * (3 - 2 * t); };
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const renderer = new THREE.WebGLRenderer({canvas, context: opts.context, alpha: true, antialias: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(clamp(opts.pixelRatio || 1, 1, 2));
  if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
  else renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(27, 1, .1, 40);
  const textures = [], materials = [], geometries = [];
  let environment = null;
  try {
  if (opts.environment) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileCubemapShader();
    environment = pmrem.fromScene(opts.environment, .04);
    scene.environment = environment.texture;
    pmrem.dispose();
  }
  // r108 has no PMREM/scene.environment. Give native foil the same studio
  // reflections explicitly through envMap, using six small local canvas faces.
  let reflectionMap = environment && environment.texture;
  if (!reflectionMap) {
    const faces = [];
    for (let i = 0; i < 6; i++) {
      const {image, c} = surface(128, 128);
      const studio = c.createLinearGradient(0, 0, 128, 128);
      studio.addColorStop(0, '#cad5d8'); studio.addColorStop(.35, '#fafcfb');
      studio.addColorStop(.52, '#8d9b9f'); studio.addColorStop(1, '#d9e1e3');
      c.fillStyle = studio; c.fillRect(0, 0, 128, 128);
      c.fillStyle = '#ffffff'; c.fillRect(i % 2 ? 72 : 18, 8, i < 2 ? 18 : 34, 112);
      faces.push(image);
    }
    reflectionMap = new THREE.CubeTexture(faces); reflectionMap.needsUpdate = true;
    if (THREE.SRGBColorSpace) reflectionMap.colorSpace = THREE.SRGBColorSpace;
    else reflectionMap.encoding = THREE.sRGBEncoding;
    textures.push(reflectionMap); scene.environment = reflectionMap;
  }
  scene.add(new THREE.HemisphereLight(0xfaffff, 0xa6b7bc, 1.2));
  const key = new THREE.DirectionalLight(0xfffaf0, 1.65);
  key.position.set(-3.5, 5.5, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0xe8f5ff, 1.75);
  rim.position.set(4, 3, -2); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffffff, .45);
  fill.position.set(0, 1, 4); scene.add(fill);
  // Broad front-side studio fills keep both half-visible pouches readable as
  // their curved shoulders turn away from the key light.
  const leftFill = new THREE.DirectionalLight(0xe3f4ff, .45);
  leftFill.position.set(-4, 1.5, 4); scene.add(leftFill);
  const rightFill = new THREE.DirectionalLight(0xfff3dd, .55);
  rightFill.position.set(4, 2, 4); scene.add(rightFill);

  function surface(w, h) {
    const image = opts.createCanvas(w, h); image.width = w; image.height = h;
    return {image, c: image.getContext('2d')};
  }
  function texture(image, color = true) {
    const t = new THREE.CanvasTexture(image);
    if (color && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    else if (color) t.encoding = THREE.sRGBEncoding;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    textures.push(t); return t;
  }
  const artwork = opts.artwork || createPackArtwork({...opts, deviceCapabilities: {
    ...opts.deviceCapabilities, maxTextureSize: renderer.capabilities.maxTextureSize,
  }});
  const frontMap = texture(artwork.front), backMap = texture(artwork.back);
  // Green = roughness, blue = metalness. Seals expose silver laminate while
  // the illustration stays readable under its glossy clear coating.
  const {image: finishImage, c: finishC} = surface(128, 256);
  finishC.fillStyle = 'rgb(0,92,31)'; finishC.fillRect(0, 0, 128, 256);
  finishC.fillStyle = 'rgb(0,66,235)'; finishC.fillRect(0, 0, 128, 4); finishC.fillRect(0, 252, 128, 4);
  finishC.fillRect(0, 0, 1, 256); finishC.fillRect(127, 0, 1, 256);
  const finishMap = texture(finishImage, false);
  const {image: foilImage, c: foilC} = surface(128, 256);
  foilC.fillStyle = '#808080'; foilC.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 85; i++) {
    foilC.strokeStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},.055)`; foilC.lineWidth = .7;
    foilC.beginPath(); foilC.moveTo((i * 47) % 128, 0); foilC.bezierCurveTo((i * 31) % 128, 70, (i * 61) % 128, 190, (i * 43) % 128, 256); foilC.stroke();
  }
  // Embossed heat-seal ridges participate in the same physical lighting as
  // the pillow, including the cached tear face.
  for (const y of [0, 252]) for (let x = 0; x < 128; x++) {
    foilC.fillStyle = x % 2 ? '#9b9b9b' : '#666666'; foilC.fillRect(x, y, 1, 4);
  }
  const foilBump = texture(foilImage, false);
  const geometry = new (THREE.BoxBufferGeometry || THREE.BoxGeometry)(PACK_W, PACK_H, DEPTH, 64, 96, 2);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    let x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const u = x / PACK_W + .5, v = y / PACK_H + .5;
    // Both skins swell out; edges and heat seals stay pinched. Real side walls
    // connect the skins. Rounded XY corners avoid a rigid box silhouette.
    const pillow = Math.pow(Math.max(0, Math.sin(u * Math.PI) * Math.sin(v * Math.PI)), .7);
    const seal = smooth(.02, .085, v) * (1 - smooth(.915, .98, v));
    z *= .13 + pillow * seal * 2.9;
    const shoulder = Math.exp(-Math.pow((u - .06) * 21, 2)) + Math.exp(-Math.pow((u - .94) * 21, 2));
    z += Math.sign(z) * shoulder * seal * .0025 * Math.sin(y * 21 + x * 13);
    if (v < .025 || v > .975) z += Math.sign(z) * .0012 * Math.cos(x * 190);
    if (v < .008 || v > .992) y += Math.sign(y) * .0025 * Math.cos(u * Math.PI * 64);
    const r = .045, cx = Math.max(Math.abs(x) - (PACK_W / 2 - r), 0), cy = Math.max(Math.abs(y) - (PACK_H / 2 - r), 0);
    if (cx > 0 && cy > 0) {
      const length = Math.hypot(cx, cy);
      x = Math.sign(x) * (PACK_W / 2 - r + cx / length * r);
      y = Math.sign(y) * (PACK_H / 2 - r + cy / length * r);
    }
    positions.setXYZ(i, x, y, z);
  }
  geometry.computeVertexNormals();
  // Box UV/material groups duplicate edge vertices. Average their normals
  // without merging UVs so the front and thin side wall join cleanly.
  const normals = geometry.attributes.normal, seamNormals = new Map();
  const vertexKey = i => [positions.getX(i), positions.getY(i), positions.getZ(i)].map(n => Math.round(n * 1e5)).join('/');
  for (let i = 0; i < positions.count; i++) {
    const key = vertexKey(i), sum = seamNormals.get(key) || new THREE.Vector3();
    sum.x += normals.getX(i); sum.y += normals.getY(i); sum.z += normals.getZ(i); seamNormals.set(key, sum);
  }
  seamNormals.forEach(n => n.normalize());
  for (let i = 0; i < positions.count; i++) {
    const n = seamNormals.get(vertexKey(i)); normals.setXYZ(i, n.x, n.y, n.z);
  }
  geometry.computeBoundingSphere(); geometry.computeBoundingBox(); geometries.push(geometry);
  function material(options) { const m = new THREE.MeshPhysicalMaterial(options); materials.push(m); return m; }
  const packs = [];
  for (let i = 0; i < COUNT; i++) {
    const foil = material({color: 0xd4e0e4, metalness: .9, roughness: .26, clearcoat: 1, clearcoatRoughness: .16, envMap: reflectionMap, envMapIntensity: .85, bumpMap: foilBump, bumpScale: .0015, transparent: true});
    const front = material({map: frontMap, metalness: 1, roughness: 1, metalnessMap: finishMap, roughnessMap: finishMap, clearcoat: .55, clearcoatRoughness: .18, envMap: reflectionMap, envMapIntensity: .4, bumpMap: foilBump, bumpScale: .0015, transparent: true});
    const back = material({map: backMap, metalness: 1, roughness: 1, metalnessMap: finishMap, roughnessMap: finishMap, clearcoat: .55, clearcoatRoughness: .18, envMap: reflectionMap, envMapIntensity: .4, bumpMap: foilBump, bumpScale: .0015, transparent: true});
    const mesh = new THREE.Mesh(geometry, [foil, foil, foil, foil, front, back]);
    mesh.userData.index = i; scene.add(mesh); packs.push({mesh, foil, front, back});
  }
  const {image: shadowImage, c: shadowC} = surface(256, 256);
  const shadowGradient = shadowC.createRadialGradient(128, 128, 0, 128, 128, 126);
  shadowGradient.addColorStop(0, '#354f6352'); shadowGradient.addColorStop(.25, '#354f6333');
  shadowGradient.addColorStop(.6, '#354f6310'); shadowGradient.addColorStop(1, '#354f6300');
  shadowC.fillStyle = shadowGradient; shadowC.fillRect(0, 0, 256, 256);
  const shadowMap = texture(shadowImage);
  const shadowGeometry = new THREE.PlaneGeometry(2.7, 1.5); geometries.push(shadowGeometry);
  const shadowMaterial = new THREE.MeshBasicMaterial({map: shadowMap, transparent: true, depthWrite: false, toneMapped: false}); materials.push(shadowMaterial);
  const shadows = packs.map(() => {
    const mesh = new THREE.Mesh(shadowGeometry, shadowMaterial.clone()); materials.push(mesh.material);
    mesh.rotation.x = -Math.PI / 2; mesh.position.y = -1.73; scene.add(mesh); return mesh;
  });
  const {image: glowImage, c: glowC} = surface(128, 128);
  const glowGradient = glowC.createRadialGradient(64, 64, 4, 64, 64, 64);
  glowGradient.addColorStop(0, '#fff5dca6'); glowGradient.addColorStop(.48, '#fff5dc80');
  glowGradient.addColorStop(.75, '#eafaff33'); glowGradient.addColorStop(1, '#eafaff00');
  glowC.fillStyle = glowGradient; glowC.fillRect(0, 0, 128, 128);
  const glowGeometry = new THREE.PlaneGeometry(3.4, 4.9); geometries.push(glowGeometry);
  const glowMaterial = new THREE.MeshBasicMaterial({map: texture(glowImage), transparent: true, depthWrite: false, toneMapped: false}); materials.push(glowMaterial);
  const glow = new THREE.Mesh(glowGeometry, glowMaterial); glow.visible = false; scene.add(glow);
  let angle = -(opts.position || 0) * STEP, target = null, dragging = null, selected = false;
  let snapFrom = angle, snapAt = 0;
  const SNAP_MS = 340, SNAP_OMEGA = 18;
  function beginSnap(next) { target = next; snapFrom = angle; snapAt = opts.now(); requestRender(); }
  let enabled = opts.enabled !== false;
  let auto = enabled && opts.autoRotate !== false, suspended = false, disposed = false, frame = null, lastTime = null;
  let confirmAt = null, confirmFrom = angle, confirmTo = angle, confirmPending = false, suspendedAt = 0;
  let width = 1, height = 1, current = 0, lastState = '';
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  function notify() {
    const state = `${current}/${selected}/${auto}/${Boolean(dragging)}/${target !== null}`;
    if (state !== lastState) { lastState = state; opts.onState?.({index: current, selected, auto, dragging: Boolean(dragging), settling: target !== null}); }
  }
  function layout(now) {
    current = ((Math.round(-angle / STEP) % COUNT) + COUNT) % COUNT;
    const confirmation = selected ? smooth(0, 1, CONFIRM_MS ? (now - confirmAt) / CONFIRM_MS : 1) : 0;
    glow.visible = selected; glow.position.set(0, 0, RADIUS - .14);
    glow.material.opacity = confirmation * .8;
    for (let i = 0; i < COUNT; i++) {
      const pack = packs[i], a = wrap(angle + i * STEP), depth = Math.cos(a);
      // Cull the entire back semicircle, including every top edge and shadow.
      // Fade only the last sliver on the FRONT side of the depth boundary.
      const visible = depth > .025, opacity = smooth(.025, .22, depth) * (i === current ? 1 : 1 - confirmation * .85);
      pack.mesh.visible = shadows[i].visible = visible;
      if (!visible) continue;
      const scale = .86 + .14 * Math.max(0, depth) + (i === current ? confirmation * .075 : 0);
      // Lift the foremost pouch continuously and turn the approaching pair
      // enough to clear one another at a half slot. Resting neighbors still
      // tuck halfway behind the hero; no discrete depth/order switch is needed.
      const frontLift = .24 * Math.pow(Math.max(0, depth), 4);
      // Continue the same turn through the fading side sliver: stopping at one
      // slot lets its swollen shoulder cut into the nearer pouch during a drag.
      const turn = Math.sign(a) * .36 * Math.sin(Math.abs(a) * 3);
      pack.mesh.position.set(Math.sin(a) * RADIUS, -.045 * (1 - depth), depth * RADIUS + frontLift + (i === current ? confirmation * .1 : 0));
      pack.mesh.rotation.set(0, a * .52 + turn, 0); pack.mesh.scale.setScalar(scale);
      const brightness = .68 + .32 * Math.max(0, depth);
      pack.front.color.setScalar(brightness); pack.back.color.setScalar(brightness);
      pack.foil.color.setRGB(.83 * brightness, .88 * brightness, .91 * brightness);
      pack.front.opacity = pack.back.opacity = pack.foil.opacity = opacity;
      shadows[i].position.x = pack.mesh.position.x; shadows[i].position.z = pack.mesh.position.z;
      shadows[i].material.opacity = opacity * (.65 + .35 * depth); shadows[i].scale.setScalar(scale);
    }
    scene.updateMatrixWorld(true);
    opts.onPose?.({position: -angle / STEP, index: current, auto, dragging: Boolean(dragging), settling: target !== null});
    notify();
  }
  function requestRender() {
    if (frame === null && !suspended && !disposed) frame = opts.requestFrame(now => {
      try { tick(now); } catch (error) {
        dispose(); opts.onError?.(error);
      }
    });
  }
  function tick(now) {
    frame = null; if (disposed || suspended) return;
    // Use elapsed time even on a slow device; suspension resets lastTime.
    const dt = lastTime === null ? 0 : Math.max(0, (now - lastTime) / 1000); lastTime = now;
    if (auto && !dragging && target === null) angle -= STEP * dt / AUTO_SECONDS;
    if (target !== null && !dragging) {
      const elapsed = Math.max(0, now - snapAt), seconds = Math.min(elapsed, SNAP_MS) / 1000;
      const response = t => 1 - (1 + SNAP_OMEGA * t) * Math.exp(-SNAP_OMEGA * t);
      const progress = response(seconds) / response(SNAP_MS / 1000);
      angle = snapFrom + (target - snapFrom) * progress;
      if (elapsed >= SNAP_MS) { angle = target; target = null; }
    }
    if (confirmPending) angle = confirmFrom + (confirmTo - confirmFrom) * smooth(0, .5, CONFIRM_MS ? (now - confirmAt) / CONFIRM_MS : 1);
    layout(now); renderer.render(scene, camera);
    // Commit only AFTER the enlarged packet has actually been rendered. The
    // flow can now dispose WebGL and hand its exact bounds to the tear stage.
    if (confirmPending && now - confirmAt >= CONFIRM_MS) {
      confirmPending = false; opts.onSelect?.(current, {rect: projectedRect(packs[current].mesh)});
    }
    if (auto || target !== null || confirmPending) requestRender(); else lastTime = null;
  }
  function resize(w, h, focusHeight = .8) {
    if (disposed) return;
    width = Math.max(1, w); height = Math.max(1, h);
    renderer.setSize(width, height, false); camera.aspect = width / height;
    const distance = PACK_H / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * clamp(focusHeight, .6, .88));
    // Portrait fits the two half-visible neighbors, including very narrow phones.
    const fitWidth = 3.5 / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    camera.position.set(0, .24, RADIUS + Math.max(distance, fitWidth)); camera.lookAt(0, -.04, RADIUS);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    layout(opts.now()); renderer.render(scene, camera); requestRender();
  }
  function projectedRect(mesh) {
    const box = geometry.boundingBox, point = new THREE.Vector3();
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      point.set(x, y, z).applyMatrix4(mesh.matrixWorld).project(camera);
      const px = (point.x + 1) * width / 2, py = (1 - point.y) * height / 2;
      left = Math.min(left, px); top = Math.min(top, py); right = Math.max(right, px); bottom = Math.max(bottom, py);
    }
    return {x: left, y: top, w: right - left, h: bottom - top};
  }
  function stopAuto() { auto = false; notify(); }
  function hit(x, y) {
    layout(opts.now()); pointer.set(x / width * 2 - 1, 1 - y / height * 2);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(packs.filter(p => p.mesh.visible).map(p => p.mesh), false)[0];
    return hit ? hit.object.userData.index : null;
  }
  function snapToIndex(index) { beginSnap(angle - wrap(angle + index * STEP)); notify(); }
  function select() {
    if (disposed || !enabled || selected || dragging || target !== null) return;
    auto = false; selected = true; confirmAt = opts.now(); confirmFrom = angle; confirmTo = Math.round(angle / STEP) * STEP;
    confirmPending = CONFIRM_MS > 0;
    if (!confirmPending) angle = confirmTo;
    layout(opts.now()); requestRender(); notify();
    if (!confirmPending) opts.onSelect?.(current, {rect: projectedRect(packs[current].mesh)});
  }
  function pointerDown(x, y, id = 0) {
    if (disposed || suspended || !enabled || dragging || selected) return false;
    const pressed = hit(x, y), settling = target !== null;
    if (pressed === null) return false;
    stopAuto(); target = null;
    dragging = {id, x, y, angle, pressed, settling, moved: false, vertical: false, samples: [{at: opts.now(), angle}]}; notify(); requestRender(); return true;
  }
  function pointerMove(x, y, id = 0) {
    if (disposed || suspended || !enabled || !dragging || dragging.id !== id) return false;
    const dx = x - dragging.x, dy = y - dragging.y;
    if (Math.hypot(dx, dy) > 7) dragging.moved = true;
    if (dragging.moved && Math.abs(dy) > Math.abs(dx) * 1.35) dragging.vertical = true;
    if (!dragging.vertical) angle = dragging.angle + dx / Math.max(120, Math.min(width * .44, 240)) * STEP;
    if (!dragging.vertical) {
      const at = opts.now(), samples = dragging.samples, last = samples[samples.length - 1];
      if (angle !== last.angle && at > last.at) {
        samples.push({at, angle});
        while (samples.length > 2 && samples[1].at <= at - 80) samples.shift();
      }
    }
    requestRender(); return true;
  }
  function pointerUp(x, y, id = 0, cancelled = false) {
    if (disposed || !dragging || dragging.id !== id) return;
    pointerMove(x, y, id);
    const drag = dragging; dragging = null;
    const released = cancelled ? null : hit(x, y);
    if (enabled && !cancelled && !drag.settling && !drag.moved && drag.pressed !== null && released === drag.pressed) {
      if (drag.pressed === current) select(); else snapToIndex(drag.pressed);
    } else {
      const samples = drag.samples, first = samples[0], last = samples[samples.length - 1];
      const velocity = !cancelled && !drag.vertical && drag.moved && last.at > first.at && opts.now() - last.at < 100
        ? clamp((last.angle - first.angle) / ((last.at - first.at) / 1000), -STEP * 5, STEP * 5) : 0;
      const coast = clamp(velocity * .14, -STEP * .65, STEP * .65);
      beginSnap(Math.round((angle + coast) / STEP) * STEP);
    }
    notify();
  }
  function setAuto(value) {
    if (disposed) return;
    const nextAuto = enabled && Boolean(value);
    if (auto === nextAuto) return;
    auto = nextAuto; selected = false; confirmPending = false; confirmAt = null;
    if (!auto && !dragging) beginSnap(Math.round(angle / STEP) * STEP);
    lastTime = null; notify(); requestRender();
  }
  function setSuspended(value) {
    if (disposed) return;
    if (suspended === Boolean(value)) return;
    if (value && dragging) pointerUp(dragging.x, dragging.y, dragging.id, true);
    if (value) suspendedAt = opts.now();
    else { const paused = opts.now() - suspendedAt; if (confirmAt !== null) confirmAt += paused; if (target !== null) snapAt += paused; }
    suspended = Boolean(value); lastTime = null;
    if (suspended && frame !== null) { opts.cancelFrame(frame); frame = null; }
    if (!suspended) requestRender();
  }
  function setEnabled(value) {
    if (disposed || enabled === Boolean(value)) return;
    if (!value && dragging) pointerUp(dragging.x, dragging.y, dragging.id, true);
    enabled = Boolean(value);
    if (!enabled) { auto = false; target = null; selected = false; confirmPending = false; confirmAt = null; }
    lastTime = null; layout(opts.now()); requestRender();
  }
  function dispose() {
    if (disposed) return;
    disposed = true; dragging = null; confirmPending = false;
    if (frame !== null) opts.cancelFrame(frame); frame = null;
    textures.forEach(t => t.dispose()); materials.forEach(m => m.dispose()); geometries.forEach(g => g.dispose());
    environment?.dispose(); renderer.dispose();
  }
  if (opts.onSurface) {
    // Bake once from the actual pillow and studio lights. Canvas opening and
    // PAG strips/body crop this shared surface; no extra tear RAF or GPU reads.
    const bakeCamera = new THREE.OrthographicCamera(-PACK_W / 2, PACK_W / 2, PACK_H / 2, -PACK_H / 2, .1, 10);
    bakeCamera.position.set(0, 0, 6); bakeCamera.lookAt(0, 0, 0);
    const printW = artwork.front.width, printH = artwork.front.height;
    const ratio = renderer.getPixelRatio(); renderer.setPixelRatio(1); renderer.setSize(printW, printH, false);
    packs.forEach((p, i) => { p.mesh.visible = i === 0; shadows[i].visible = false; });
    function bakeFace(back) {
      const {image, c} = surface(printW, printH);
      packs[0].mesh.rotation.y = back ? Math.PI : 0;
      scene.updateMatrixWorld(true); renderer.render(scene, bakeCamera);
      c.drawImage(canvas, 0, 0, printW, printH); return image;
    }
    const front = bakeFace(false), back = bakeFace(true);
    renderer.setPixelRatio(ratio);
    opts.onSurface({front, back});
  }
  resize(opts.width, opts.height, opts.focusHeight);
  return {
    pointerDown, pointerMove, pointerUp, resize, setAuto, setSuspended, setEnabled,
    step(direction) { if (disposed || suspended || !enabled || dragging || confirmPending) return; selected = false; stopAuto(); snapToIndex((current + direction + COUNT) % COUNT); },
    selectCurrent() { if (disposed || suspended || !enabled) return; stopAuto(); select(); },
    snapshot() { return {angle, position: -angle / STEP, index: current, selected, confirming: confirmPending, auto, enabled, disposed, suspended, dragging: Boolean(dragging), settling: target !== null, scheduled: frame !== null, pixelRatio: renderer.getPixelRatio(), textures: renderer.info.memory.textures, calls: renderer.info.render.calls, parameters: {radius: RADIUS, width: PACK_W, height: PACK_H, depth: DEPTH, autoSeconds: AUTO_SECONDS, confirmMs: CONFIRM_MS, snapMs: SNAP_MS, fov: camera.fov}, packs: packs.map(p => ({index: p.mesh.userData.index, visible: p.mesh.visible, x: p.mesh.position.x, y: p.mesh.position.y, z: p.mesh.position.z, yaw: p.mesh.rotation.y, scale: p.mesh.scale.x, brightness: p.front.color.r, rect: projectedRect(p.mesh)}))}; },
    dispose
  };
  } catch (error) {
    textures.forEach(t => t.dispose()); materials.forEach(m => m.dispose()); geometries.forEach(g => g.dispose());
    environment?.dispose(); renderer.dispose(); renderer.forceContextLoss?.(); throw error;
  }
}
module.exports = {createPackScene, createPackArtwork};

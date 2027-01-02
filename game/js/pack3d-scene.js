const packFlow = require('./pack-flow.js');
const packPrint = require('./pack-print.js');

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
  const bandHeight = PRINT_H * BRAND_BAND_RATIO, bandTop = 1004 - bandHeight;
  function surface(w, h) {
    const image = opts.createCanvas(w, h); image.width = w; image.height = h;
    return {image, c: image.getContext('2d')};
  }
  const serif = '"Songti SC", "Noto Serif CJK SC", SimSun, serif';
  const sans = '"PingFang SC", "Microsoft YaHei", sans-serif';
  function foilBands(c) {
    // A thin pressed laminate edge, with fine flutes rather than a silver bar.
    for (const y of [0, 1004]) {
      const band = c.createLinearGradient(0, y, 0, y + 20);
      band.addColorStop(0, '#d4e4e9'); band.addColorStop(.16, '#f0f7f9');
      band.addColorStop(.32, '#afc3cb'); band.addColorStop(.55, '#dcebf0');
      band.addColorStop(.82, '#a3b9c3'); band.addColorStop(1, '#c4d8e0');
      c.fillStyle = band; c.fillRect(0, y, 512, 20);
      for (let x = 0; x < 512; x += 8) {
        c.fillStyle = '#ffffff52'; c.fillRect(x, y + 2, 2, 16);
        c.fillStyle = '#627e8c38'; c.fillRect(x + 2, y + 2, 2, 16);
      }
      c.fillStyle = '#f8ffff99'; c.fillRect(0, y + 1, 512, 1);
      c.fillStyle = '#829da966'; c.fillRect(0, y + 18, 512, 1);
    }
  }
  function paintPortraits(c, art) {
    // #216：原图右上大脸的下颌越过旧裁切线。限定到下方人物的
    // 左侧取景框，连右上残片一起排除；单一半身构图，只印一次。
    const sourceWidth = art.naturalWidth || art.width;
    const sourceHeight = art.naturalHeight || art.height;
    const sourceY = sourceHeight * .3125;
    const top = 57, height = bandTop - top;
    const sourceX = sourceWidth * .08;
    const cropW = Math.min(sourceWidth * .74, (sourceHeight - sourceY) * PRINT_W / height);
    const cropH = cropW * height / PRINT_W;
    c.fillStyle = '#0b1e48'; c.fillRect(0, 20, PRINT_W, bandTop - 20);
    c.drawImage(art, sourceX, sourceY, cropW, cropH, 0, top, PRINT_W, height);
    paintLaurel(c, 66, bandTop - 124);
  }
  function paintLaurel(c, left, base) {
    c.save(); c.translate(left, base); c.rotate(-.96);
    const gold = c.createLinearGradient(0, -26, 165, 28);
    gold.addColorStop(0, '#cf8f3d'); gold.addColorStop(.38, '#fff2b1');
    gold.addColorStop(.7, '#deb05d'); gold.addColorStop(1, '#fff4c9');
    c.strokeStyle = gold; c.fillStyle = gold; c.lineWidth = 3;
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(68, -31, 158, 1); c.stroke();
    for (let i = 0; i < 6; i++) {
      const x = 10 + i * 24, y = -.0025 * x * (158 - x);
      for (const sign of [-1, 1]) {
        c.save(); c.translate(x, y); c.rotate((x - 79) * .005 + sign * .72);
        c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(16, -13, 35, 0);
        c.quadraticCurveTo(16, 11, 0, 0); c.fill(); c.restore();
      }
    }
    c.restore();
  }
  function greekTrim(c) {
    c.fillStyle = '#102756'; c.fillRect(0, 20, 512, 37);
    c.fillStyle = '#f9d99a'; c.fillRect(0, 55, 512, 2);
    c.beginPath();
    for (let x = 0; x < 512; x += 32) {
      c.moveTo(x, 48); c.lineTo(x + 24, 48); c.lineTo(x + 24, 34);
      c.lineTo(x + 15, 34); c.lineTo(x + 15, 41); c.lineTo(x + 8, 41);
      c.lineTo(x + 8, 27); c.lineTo(x + 32, 27);
    }
    c.strokeStyle = '#f6d492'; c.lineWidth = 3.5; c.stroke();
  }
  // Tapered, paired highlights and shadows where the laminate bunches at
  // the corners. Baked into the print once, also visible without WebGL.
  function cornerFolds(c) {
    const folds = [[9, 71, 100, 14], [28, 90, 73, 8], [58, 120, 86, 12], [4, 42, 155, 11]];
    for (const x of [0, PRINT_W]) for (const y of [20, 1004]) {
      // Narrow the lower gathers so they never run through the brand type.
      const span = y === 20 ? 1 : .42;
      c.save(); c.translate(x, y); c.transform(x ? -span : span, 0, 0, y === 20 ? 1 : -1, 0, 0);
      for (const sign of [-1, 1]) {
        const crease = c.createLinearGradient(0, 0, 0, 110);
        crease.addColorStop(0, '#07173300'); crease.addColorStop(.34, sign > 0 ? '#fff8dd72' : '#07173370');
        crease.addColorStop(1, '#07173300'); c.fillStyle = crease;
        for (const [start, end, length, width] of folds) {
          c.beginPath(); c.moveTo(start, 0);
          c.quadraticCurveTo((start + end) / 2 + sign * width, length / 2, end, length); c.fill();
        }
      }
      c.restore();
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
      if (opts.art) paintPortraits(c, opts.art);
      greekTrim(c);
      const shade = c.createLinearGradient(0, 830, 0, 1004);
      shade.addColorStop(0, '#0b224600'); shade.addColorStop(1, '#0b2246bb');
      c.fillStyle = shade; c.fillRect(0, 830, PRINT_W, 174);
      const band = c.createLinearGradient(0, bandTop, PRINT_W, 1004);
      band.addColorStop(0, '#0d2144'); band.addColorStop(.5, '#1b4077'); band.addColorStop(1, '#0b1d40');
      c.fillStyle = band; c.fillRect(0, bandTop, PRINT_W, bandHeight);
      c.fillStyle = '#efd197'; c.fillRect(0, bandTop, PRINT_W, 3);
      c.fillRect(0, bandTop + 6, PRINT_W, 1);
      c.font = 'bold 58px Georgia, "Times New Roman", serif';
      c.fillStyle = '#fff1cd'; c.fillText('DAILY ROLE', 256, 958, 402);
      c.font = 'bold 24px Arial, sans-serif';
      c.fillStyle = '#f7f6ed'; c.fillText('GREEK MYTHOLOGY · VOL. 1', 256, 989, 406);
    }
    const edge = c.createLinearGradient(0, 0, 512, 0);
    // A narrow reflection on the raised lip and occlusion just inside the
    // fold. Keep the outer edge light where adjacent packs overlap.
    edge.addColorStop(0, '#d5eefaaa'); edge.addColorStop(.011, '#25465770');
    edge.addColorStop(.027, '#20425135'); edge.addColorStop(.045, '#fffdf385');
    edge.addColorStop(.058, '#fffdf338'); edge.addColorStop(.104, '#fffdf300');
    edge.addColorStop(.88, '#09283400'); edge.addColorStop(.94, '#09283430');
    edge.addColorStop(.969, '#12354480'); edge.addColorStop(.983, '#d8edf58c');
    edge.addColorStop(.994, '#3c596b88'); edge.addColorStop(1, '#d8edf599');
    c.fillStyle = edge; c.fillRect(0, 20, 512, 984);
    // The print sits on a broad crown. Keep the change in value near the
    // rolled shoulders so details stay legible, including on Canvas.
    const roll = c.createLinearGradient(0, 0, PRINT_W, 0);
    roll.addColorStop(0, 'rgba(12,42,53,.23)');
    roll.addColorStop(.055, 'rgba(210,239,245,.16)');
    roll.addColorStop(.18, 'rgba(255,248,224,.07)');
    roll.addColorStop(.42, 'rgba(255,248,224,0)');
    roll.addColorStop(.73, 'rgba(12,42,53,0)');
    roll.addColorStop(.93, 'rgba(12,42,53,.25)');
    roll.addColorStop(1, 'rgba(12,42,53,.14)');
    c.fillStyle = roll; c.fillRect(0, 20, PRINT_W, 984);
    // Short folds at the foot of each heat seal, underneath the crimp.
    for (const [start, end] of [[20, 76], [1004, 938]]) {
      const fold = c.createLinearGradient(0, start, 0, end);
      fold.addColorStop(0, 'rgba(6,36,48,.28)');
      fold.addColorStop(.36, 'rgba(242,251,245,.11)');
      fold.addColorStop(1, 'rgba(242,251,245,0)');
      c.fillStyle = fold; c.fillRect(0, Math.min(start, end), PRINT_W, Math.abs(end - start));
    }
    if (!back) cornerFolds(c);
    foilBands(c); return image;
  }
  return {front: makeFace(), back: makeFace(true)};
}
/** Shared Three.js pouch scene. All canvas, artwork, timing and context services are injected by the host. */
function createPackScene(THREE, canvas, opts) {
  opts = opts || {};
  // Twenty physical slots turn past a quiet front stage; the rear arc stays hidden.
  const COUNT = packFlow.PACK_COUNT, STEP = Math.PI * 2 / COUNT, RADIUS = 5.6;
  const PACK_W = 1.74, PACK_H = 3.4, TOOTH = .022;
  const SEAL_DEPTH = .012, SHOULDER_DEPTH = .065, BODY_DEPTH = .245;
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
  // Keep the contact highlight off the upper eyes when the bag turns square
  // for the tear surface, especially with the native cube-map lighting.
  const fill = new THREE.DirectionalLight(0xffffff, .38);
  fill.position.set(-2.2, 1, 4); scene.add(fill);
  // Broad studio fills define the rolled shoulder of the isolated hero.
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
  // Twenty bounded sleeve textures; the full-resolution tear print stays cached separately.
  const sleeveImages = Array.from({length: packPrint.count}, (_, index) => {
    const {image, c} = surface(256, 512);
    c.drawImage(artwork.front, 0, 0, 256, 512);
    packPrint.paint(c, {x: 0, y: 0, w: 256, h: 512}, index, {identity: false});
    return image;
  });
  const sleeveMaps = sleeveImages.map(image => texture(image));
  // Green = roughness, blue = metalness. Seals expose silver laminate while
  // the illustration stays readable under its glossy clear coating.
  const {image: finishImage, c: finishC} = surface(128, 256);
  finishC.fillStyle = 'rgb(0,112,31)'; finishC.fillRect(0, 0, 128, 256);
  finishC.fillStyle = 'rgb(0,78,103)'; finishC.fillRect(0, 0, 8, 256); finishC.fillRect(120, 0, 8, 256);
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
  const geometry = new (THREE.BoxBufferGeometry || THREE.BoxGeometry)(PACK_W, PACK_H, BODY_DEPTH, 64, 96, 2);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    let x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const u = x / PACK_W + .5, v = y / PACK_H + .5;
    // The card stack holds most of the pouch open. The laminate rolls over
    // the sides and pinches flat only where the ends are heat-sealed.
    const across = Math.max(0, Math.min(u, 1 - u)), along = Math.min(v, 1 - v);
    const seal = smooth(.02, .095 - .016 * Math.cos(u * Math.PI * 2), along);
    // Quarter ellipse: tangential to the print on the inside and to the
    // side wall on the outside. The edge catches light even straight on.
    const shoulder = Math.sqrt(1 - Math.pow(1 - clamp(across / .133), 2));
    const crown = .69 + .31 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
    const section = SHOULDER_DEPTH + (BODY_DEPTH * crown - SHOULDER_DEPTH) * shoulder;
    z *= (SEAL_DEPTH + (section - SEAL_DEPTH) * seal) / BODY_DEPTH;
    // Film drawn taut over the stack, gathering in diagonal pleats at each
    // end. Ease them out before reaching the quiet central portrait area.
    const rim = 1 - smooth(.025, .21, across);
    const ripple = Math.sin(17 * y + 6 * x) + .5 * Math.sin(39 * y - 11 * x);
    const fold = Math.sin(across * 66 - along * 87 + 2 * y) * (1 - smooth(.045, .2, along));
    const pleat = Math.sin(34 * x + 5 * y) * (1 - smooth(.035, .13, along));
    z += Math.sign(z) * seal * (rim * (.005 * ripple + .016 * fold) + .007 * pleat);
    if (v < .025 || v > .975) z += Math.sign(z) * .0012 * Math.cos(x * 190);
    // Wrapping the stack uses up film width. The flat seals flare out at
    // both ends, with a slight crinkle where they meet the side fold.
    x *= 1 - seal * (.045 + rim * (.005 * ripple + .012 * fold));
    const r = .045, cx = Math.max(Math.abs(x) - (PACK_W / 2 - r), 0), cy = Math.max(Math.abs(y) - (PACK_H / 2 - r), 0);
    if (cx > 0 && cy > 0) {
      const length = Math.hypot(cx, cy);
      x = Math.sign(x) * (PACK_W / 2 - r + cx / length * r);
      y = Math.sign(y) * (PACK_H / 2 - r + cy / length * r);
    }
    if ((v < .008 || v > .992) && u > .028 && u < .972) y += Math.sign(y) * TOOTH * (.5 + .5 * Math.cos(u * Math.PI * 64));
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
  const {image: identityImage, c: identityC} = surface(256, 128);
  identityC.fillStyle = '#fff2d1'; identityC.textAlign = 'center';
  identityC.font = '700 24px Arial, sans-serif';
  for (let i = 0; i < COUNT; i++) {
    identityC.fillText(String(i+1).padStart(2,'0'),(i%5+.5)*256/5,Math.floor(i/5)*32+25);
  }
  const identityMap = texture(identityImage);
  identityMap.generateMipmaps = false;
  identityMap.minFilter = THREE.LinearFilter;
  const patch = [], patchUV = [], uv = geometry.attributes.uv, frontGroup = geometry.groups[4];
  const u0=100/139, u1=130/139, v0=1-61/278, v1=1-40/278;
  for (let i=frontGroup.start;i<frontGroup.start+frontGroup.count;i+=3) {
    const ids=[geometry.index.getX(i),geometry.index.getX(i+1),geometry.index.getX(i+2)];
    if (!ids.every(id=>uv.getX(id)>=u0 && uv.getX(id)<=u1 && uv.getY(id)>=v0 && uv.getY(id)<=v1)) continue;
    ids.forEach(id=>{
      patch.push(positions.getX(id),positions.getY(id),positions.getZ(id)+.001);
      patchUV.push((uv.getX(id)-u0)/(u1-u0),(uv.getY(id)-v0)/(v1-v0));
    });
  }
  function identityMesh(index) {
    const g = new THREE.BufferGeometry();
    const coords = patchUV.map((n,i)=>i%2 ? (3-Math.floor(index/5)+n)/4 : (index%5+n)/5);
    const setAttribute = g.setAttribute ? 'setAttribute' : 'addAttribute';
    g[setAttribute]('position',new THREE.Float32BufferAttribute(patch,3));
    g[setAttribute]('uv',new THREE.Float32BufferAttribute(coords,2));
    geometries.push(g);
    const m = new THREE.MeshBasicMaterial({map:identityMap,transparent:true,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,toneMapped:false});
    materials.push(m);
    const mesh = new THREE.Mesh(g,m);mesh.userData.packIdentity=index;
    return mesh;
  }
  const packs = [];
  for (let i = 0; i < COUNT; i++) {
    const foil = material({color: 0xd4e0e4, metalness: .9, roughness: .26, clearcoat: 1, clearcoatRoughness: .16, envMap: reflectionMap, envMapIntensity: .85, bumpMap: foilBump, bumpScale: .004, transparent: true});
    const front = material({map: sleeveMaps[i % packPrint.count], metalness: 1, roughness: 1, metalnessMap: finishMap, roughnessMap: finishMap, clearcoat: .55, clearcoatRoughness: .18, envMap: reflectionMap, envMapIntensity: .4, bumpMap: foilBump, bumpScale: .004, transparent: true});
    const back = material({map: backMap, metalness: 1, roughness: 1, metalnessMap: finishMap, roughnessMap: finishMap, clearcoat: .55, clearcoatRoughness: .18, envMap: reflectionMap, envMapIntensity: .4, bumpMap: foilBump, bumpScale: .004, transparent: true});
    const mesh = new THREE.Mesh(geometry, [foil, foil, foil, foil, front, back]);
    mesh.userData.index = i;
    const identity = identityMesh(i);mesh.add(identity);
    scene.add(mesh); packs.push({mesh, foil, front, back, identity, pose: {}});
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
  // Bake the floor fade once. Mirrored pouch meshes share the print/geometry,
  // carry no hit targets and add no per-frame canvas work or render targets.
  function reflectionTexture(source) {
    const {image, c} = surface(256, 512);
    c.drawImage(source, 0, 0, 256, 512);
    c.globalCompositeOperation = 'destination-in';
    const fade = c.createLinearGradient(0, 512, 0, 0);
    fade.addColorStop(0, '#ffffff50'); fade.addColorStop(.14, '#ffffff22');
    fade.addColorStop(.38, '#ffffff00'); fade.addColorStop(1, '#ffffff00');
    c.fillStyle = fade; c.fillRect(0, 0, 256, 512);
    return texture(image);
  }
  const reflectedFronts = sleeveImages.map(image => reflectionTexture(image)), reflectedBack = reflectionTexture(artwork.back);
  const reflections = packs.map((pack, index) => {
    const edge = new THREE.MeshBasicMaterial({transparent: true, opacity: 0, depthWrite: false});
    const front = new THREE.MeshBasicMaterial({map: reflectedFronts[index % packPrint.count], transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide});
    const back = new THREE.MeshBasicMaterial({map: reflectedBack, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide});
    materials.push(edge, front, back);
    const mesh = new THREE.Mesh(geometry, [edge, edge, edge, edge, front, back]);
    mesh.visible = false; scene.add(mesh); return mesh;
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
  let snapFrom = angle, snapAt = 0, snapMs = packFlow.SNAP_MIN_MS, flingMs = packFlow.FLING_MIN_MS;
  function beginSnap(next) {
    target = next; snapFrom = angle; snapAt = opts.now();
    snapMs = packFlow.snapDuration((next - angle) / STEP);
    requestRender();
  }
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
      const pack = packs[i], a = wrap(angle + i * STEP), pose = packFlow.carouselPose(a / STEP, pack.pose);
      const focus = pose.focus;
      pack.mesh.visible = pose.visible;
      const scale = pose.scale + (i === current ? confirmation * .075 : 0);
      const z = Math.cos(a) * RADIUS + .24 * focus + (i === current ? confirmation * .1 : 0);
      pack.mesh.position.set(Math.sin(a) * (RADIUS + .5), 0, z);
      const facing = .17 * focus * (1 - confirmation);
      pack.mesh.rotation.set(0, pose.yaw + facing, 0, 'YXZ'); pack.mesh.scale.setScalar(scale);
      const brightness = pose.light;
      pack.front.envMapIntensity = pack.back.envMapIntensity = .06 + .49 * focus;
      pack.front.color.setScalar(brightness); pack.back.color.setScalar(brightness);
      pack.foil.color.setRGB(.83 * brightness, .88 * brightness, .91 * brightness);
      pack.front.opacity = pack.back.opacity = pack.foil.opacity = pose.opacity;
      pack.identity.material.opacity = pose.opacity;pack.identity.material.color.setScalar(brightness);
      const shadow = shadows[i]; shadow.visible = pose.visible;
      shadow.position.set(pack.mesh.position.x, -PACK_H * scale / 2 - .04, z);
      shadow.material.opacity = pose.opacity * (.15 + .65 * focus); shadow.scale.setScalar(scale);
      const reflection = reflections[i]; reflection.visible = pose.visible;
      reflection.position.set(pack.mesh.position.x, -PACK_H * scale - .10, z);
      reflection.rotation.copy(pack.mesh.rotation); reflection.scale.set(scale, -scale, scale);
      reflection.material[4].opacity = reflection.material[5].opacity = pose.opacity * (.6 + .4 * focus);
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
      const elapsed = Math.max(0, now - snapAt);
      const progress = packFlow.snapProgress(elapsed / snapMs);
      angle = snapFrom + (target - snapFrom) * progress;
      if (elapsed >= snapMs) { angle = target; target = null; }
    }
    if (confirmPending) angle = confirmFrom + (confirmTo - confirmFrom) * smooth(0, .5, CONFIRM_MS ? (now - confirmAt) / CONFIRM_MS : 1);
    layout(now); renderer.render(scene, camera);
    opts.onFrame?.();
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
    const distance = PACK_H / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * clamp(focusHeight * .95, .56, .92));
    // #215: reserve both exposed prints in portrait view, not just the hero.
    const fitWidth = 4.3 / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    camera.position.set(0, -.34, RADIUS + Math.max(distance, fitWidth)); camera.lookAt(0, -.34, RADIUS);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    layout(opts.now()); renderer.render(scene, camera); opts.onFrame?.(); requestRender();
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
    // Empty space belongs to the carousel too; a blank tap still cannot select.
    stopAuto(); target = null;
    dragging = {id, x, y, angle, pressed, settling, moved: false, vertical: false, samples: [{at: opts.now(), angle}]}; notify(); requestRender(); return true;
  }
  function pointerMove(x, y, id = 0) {
    if (disposed || suspended || !enabled || !dragging || dragging.id !== id) return false;
    const dx = x - dragging.x, dy = y - dragging.y;
    if (Math.hypot(dx, dy) > 7) dragging.moved = true;
    if (dragging.moved && Math.abs(dy) > Math.abs(dx) * 1.35) dragging.vertical = true;
    if (!dragging.vertical) {
      angle = dragging.angle + dx / (width * packFlow.DRAG_SLOT_RATIO) * STEP;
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
        ? (first.angle - last.angle) / STEP * 1000 / (last.at - first.at) : 0;
      const release = packFlow.carouselRelease(-drag.angle / STEP, -angle / STEP, velocity);
      flingMs = release.flingMs;
      beginSnap(-release.target * STEP);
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
    const bakeCamera = new THREE.OrthographicCamera(-PACK_W / 2, PACK_W / 2, PACK_H / 2 + TOOTH, -PACK_H / 2 - TOOTH, .1, 10);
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
    packs[0].front.map = frontMap;
    packs[0].identity.visible = false;
    const front = bakeFace(false), back = bakeFace(true);
    packs[0].front.map = sleeveMaps[0];
    packs[0].identity.visible = true;
    renderer.setPixelRatio(ratio);
    opts.onSurface({front, back});
  }
  resize(opts.width, opts.height, opts.focusHeight);
  return {
    pointerDown, pointerMove, pointerUp, resize, setAuto, setSuspended, setEnabled,
    invalidate: requestRender,
    step(direction) {
      if (disposed || suspended || !enabled || dragging || confirmPending) return;
      selected = false; stopAuto();
      const origin = Math.round(-(target === null ? angle : target) / STEP);
      const delta = direction > 0 ? 1 : direction < 0 ? -1 : 0;
      beginSnap(-(origin + delta) * STEP); notify();
    },
    selectCurrent() { if (disposed || suspended || !enabled) return; stopAuto(); select(); },
    snapshot() { return {angle, position: -angle / STEP, index: current, selected, confirming: confirmPending, auto, enabled, disposed, suspended, dragging: Boolean(dragging), settling: target !== null, scheduled: frame !== null, pixelRatio: renderer.getPixelRatio(), textures: renderer.info.memory.textures, calls: renderer.info.render.calls,
      parameters: {
        count: COUNT, radius: RADIUS, width: PACK_W, height: PACK_H, depth: BODY_DEPTH, autoSeconds: AUTO_SECONDS, autoRotateOnEntry: false, confirmMs: CONFIRM_MS, fov: camera.fov,
        dragSlotRatio: packFlow.DRAG_SLOT_RATIO, tearRatio: packFlow.TEAR_RATIO,
        flingMs, flingMsMin: packFlow.FLING_MIN_MS, flingMsMax: packFlow.FLING_MAX_MS,
        snapMs, snapMsMin: packFlow.SNAP_MIN_MS, snapMsMax: packFlow.SNAP_MAX_MS,
      },
      packs: packs.map(p => ({index: p.mesh.userData.index, visible: p.mesh.visible, x: p.mesh.position.x, y: p.mesh.position.y, z: p.mesh.position.z, yaw: p.mesh.rotation.y, scale: p.mesh.scale.x, brightness: p.front.color.r, reflection: reflections[p.mesh.userData.index].visible, rect: projectedRect(p.mesh)}))}; },
    dispose
  };
  } catch (error) {
    textures.forEach(t => t.dispose()); materials.forEach(m => m.dispose()); geometries.forEach(g => g.dispose());
    environment?.dispose(); renderer.dispose(); renderer.forceContextLoss?.(); throw error;
  }
}
module.exports = {createPackScene, createPackArtwork};

/* =====================================================================
   3D Exploded-View Viewer engine (v1)
   Reads product.json (or window.PRODUCT) and a .glb/.gltf model.
   You normally never edit this file: change product.json instead.
   ===================================================================== */
(function () {
'use strict';
var $ = function (s) { return document.querySelector(s); };
var V3 = function (x, y, z) { return new THREE.Vector3(x, y, z); };
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function asArr(m) { return Array.isArray(m) ? m : [m]; }

var EMBED = window.self !== window.top;
var LITE = false;
try { LITE = location.hash === '#lite' || sessionStorage.getItem('v3dlite') === '1'; } catch (e) {}

var statusEl = $('#status'), loadEl = $('#loading');
function showStatus(title, msg, offerLite) {
  statusEl.innerHTML = '<b>' + esc(title) + '</b><p>' + msg + '</p>' +
    (offerLite && !LITE ? '<button class="btn pri" id="goLite">Switch to Lite mode</button>' : '') +
    (LITE ? '<button class="btn" id="goFull">Try full quality again</button>' : '');
  statusEl.classList.remove('hide'); loadEl.classList.add('hide');
  var gl = $('#goLite'), gf = $('#goFull');
  if (gl) gl.onclick = function () { setLite(true); };
  if (gf) gf.onclick = function () { setLite(false); };
}
function setLite(on) {
  try { if (on) sessionStorage.setItem('v3dlite', '1'); else sessionStorage.removeItem('v3dlite'); } catch (e) {}
  location.hash = on ? 'lite' : ''; location.reload();
}
window.addEventListener('error', function (e) {
  if (!statusEl.classList.contains('hide')) return;
  showStatus('Something went wrong loading the 3D view', 'Error: ' + esc(e.message || 'unknown'), true);
});

/* ---------------- packages: which features each tier gets ---------------- */
var TIERS = {
  starter:  { explode: 1, drag: 1, labels: 1, partsList: 1, info: 1, specs: 0, xray: 0, wire: 0, cutaway: 0, dims: 0, compare: 0, paint: 0, animate: 0, autospin: 1, ar: 0, guide: 0, bom: 0, maxParts: 8,   scenes: ['studio', 'light'] },
  standard: { explode: 1, drag: 1, labels: 1, partsList: 1, info: 1, specs: 1, xray: 1, wire: 1, cutaway: 0, dims: 1, compare: 0, paint: 0, animate: 0, autospin: 1, ar: 1, guide: 0, bom: 0, maxParts: 20,  scenes: ['showroom', 'studio', 'light'] },
  pro:      { explode: 1, drag: 1, labels: 1, partsList: 1, info: 1, specs: 1, xray: 1, wire: 1, cutaway: 1, dims: 1, compare: 1, paint: 1, animate: 1, autospin: 1, ar: 1, guide: 1, bom: 1, maxParts: 999, scenes: ['showroom', 'blueprint', 'sunset', 'studio', 'light', 'day'] }
};
var SCENE_NAMES = { showroom: 'Showroom', blueprint: 'Blueprint', sunset: 'Sunset', studio: 'Studio', light: 'White', day: 'Outdoor', night: 'Night' };
var LOOKS = {
  showroom:  { top: 0xefeae3, bot: 0xd2cabf, floor: 0xf1ece5, key: 1.35, keyC: 0xfff1e0, hemi: 0.6, env: 1.0, exp: 1.0, rim: 0.45, rimC: 0xffe2c0, light: true, glow: 0xffffff, glowI: 0.35, pat: 'pool' },
  blueprint: { top: 0x0a2747, bot: 0x12416e, floor: 0x113b63, key: 1.5, keyC: 0xe6f1ff, hemi: 0.45, env: 0.85, exp: 1.05, rim: 0.9, rimC: 0x7fd3ff, light: false, glow: 0x3fa9ff, glowI: 0.35, pat: 'grid' },
  sunset:    { top: 0x1c1240, bot: 0x6b2b5e, floor: 0x24163f, key: 1.5, keyC: 0xffd2b0, hemi: 0.35, env: 0.8, exp: 1.05, rim: 1.4, rimC: 0xff7a59, light: false, glow: 0xff7a45, glowI: 0.9, pat: 'pool' },
  studio: { glow: 0x5a7fa8, glowI: 0.25, pat: 'pool', top: 0x1b2633, bot: 0x05080c, floor: 0x1b232d, key: 1.7, keyC: 0xffffff, hemi: 0.35, env: 0.9, exp: 1.0, rim: 0.7, rimC: 0x9cc4ff, light: false },
  light:  { glow: 0xffffff, glowI: 0.0, pat: 'none', top: 0xf5f7f9, bot: 0xd6dbe1, floor: 0xf2f4f6, key: 1.25, keyC: 0xffffff, hemi: 0.75, env: 1.0, exp: 1.0, rim: 0.3, rimC: 0xffffff, light: true },
  day:    { glow: 0xfff0d0, glowI: 0.5, pat: 'none', top: 0x5b8fd0, bot: 0xd9e5ef, floor: 0xa29e95, key: 2.2, keyC: 0xfff1dd, hemi: 0.45, env: 0.8, exp: 0.95, rim: 0.35, rimC: 0xbcd6ff, light: true },
  night:  { glow: 0xff9a5a, glowI: 0.3, pat: 'pool', top: 0x02050c, bot: 0x0e1a2b, floor: 0x0f151d, key: 0.55, keyC: 0x9fb6ff, hemi: 0.12, env: 0.3, exp: 1.15, rim: 1.6, rimC: 0xffb36b, light: false }
};
var UNIT = { m: 1, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048 };

function boot() {
  if (window.PRODUCT) { start(window.PRODUCT); return; }
  var src = document.body.getAttribute('data-config') || 'product.json';
  fetch(src, { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error(src + ' (HTTP ' + r.status + ')'); return r.json(); })
    .then(start)
    .catch(function (e) {
      showStatus('Could not load the product settings', 'Check that <b>' + esc(src) + '</b> is next to index.html and is valid JSON. ' +
        (location.protocol === 'file:' ? 'Opening the file directly from your computer blocks this: put it online (e.g. GitHub Pages) or use a local web server.' : '') +
        '<br><small>' + esc(e.message) + '</small>');
    });
}

/* ======================================================================= */
function start(cfg) {
  var tierName = String(cfg.package || 'pro').toLowerCase();
  var F = Object.assign({}, TIERS[tierName] || TIERS.pro, cfg.features || {});

  document.title = (cfg.title || '3D Product') + ' — Interactive 3D View';
  $('#title').innerHTML = esc(cfg.title || '3D Product') + '<small>' + esc(cfg.subtitle || 'Interactive exploded view · drag parts apart') + '</small>';
  if (cfg.accent) document.documentElement.style.setProperty('--acc', cfg.accent);
  if (cfg.accentText) document.documentElement.style.setProperty('--accInk', cfg.accentText);

  /* ---------------- renderer, scene, camera ---------------- */
  var canvas = $('#c');
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
  var PR = LITE ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(PR);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = !LITE;
  renderer.shadowMap.type = THREE.PCFShadowMap;   // PCF + radius below = soft, wide shadow edges
  renderer.localClippingEnabled = true;

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(34, 1, 0.01, 1000);

  // reflections: a photo-studio "room" with big softboxes, so metal and gloss get clean, product-shot highlights
  function studioEnv() {
    var s = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1), plane = new THREE.PlaneGeometry(1, 1);
    var room = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ side: THREE.BackSide }));
    room.material.color.setRGB(0.5, 0.5, 0.51); room.scale.set(22, 14, 22); room.position.y = 5; s.add(room);
    var ground = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    ground.material.color.setRGB(0.18, 0.18, 0.185); ground.scale.set(21, 21, 1); ground.rotation.x = -Math.PI / 2; ground.position.y = -1.9; s.add(ground);
    function panel(w, h, x, y, z, k, col) {
      var m = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      m.material.color.set(col || 0xffffff).multiplyScalar(k); m.scale.set(w, h, 1); m.position.set(x, y, z); m.lookAt(0, 0.4, 0); s.add(m);
    }
    panel(7, 7, 0, 8.5, 0.5, 6.0);                 // overhead softbox
    panel(1.6, 7.5, -9, 3.2, 3.5, 9.0);            // key strip, left-front
    panel(1.2, 7.5, 8.5, 3.2, -5.5, 5.5, 0xdfeaff); // rim strip, right-back (slightly cool)
    panel(15, 6, 1, 2.2, 9.8, 2.4);                // big soft front fill (bright, even metal fronts)
    panel(3.5, 3.5, 6.5, 5.5, 6, 2.2, 0xfff1e2);   // small warm card, right-front
    return s;
  }
  var pm = new THREE.PMREMGenerator(renderer);
  if (cfg.environment === 'room' && THREE.RoomEnvironment) scene.environment = pm.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
  else scene.environment = pm.fromScene(studioEnv(), 0.025).texture;
  pm.dispose();

  var hemi = new THREE.HemisphereLight(0xdfe9f5, 0x2a2620, 0.4); scene.add(hemi);
  var key = new THREE.DirectionalLight(0xffffff, 1.6); key.castShadow = !LITE;
  key.shadow.mapSize.set(LITE ? 512 : 2048, LITE ? 512 : 2048); key.shadow.radius = LITE ? 1 : 2.2;
  scene.add(key); scene.add(key.target);
  var rim = new THREE.DirectionalLight(0x9cc4ff, 0.6); scene.add(rim);

  var skyMat = new THREE.ShaderMaterial({
    uniforms: { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, glowI: { value: 0 }, gdir: { value: new THREE.Vector3(0, 0.12, -1).normalize() } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top, bot, glow, gdir; uniform float glowI; varying vec3 vP; void main(){ vec3 d = normalize(vP); float h = clamp(d.y*0.5+0.5,0.0,1.0); vec3 c = mix(bot, top, pow(h,1.4)); float g = max(dot(d, gdir), 0.0); c += glow * (pow(g, 5.0) * 0.8 + pow(g, 40.0) * 0.6) * glowI; c += glow * smoothstep(0.25, 0.0, abs(d.y - 0.02)) * 0.12 * glowI; gl_FragColor = linearToOutputTexel(vec4(c,1.0)); }',
    side: THREE.BackSide, depthWrite: false
  });
  var sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), skyMat); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  var fadeTex = (function () {
    var c = document.createElement('canvas'); c.width = c.height = 256; var x = c.getContext('2d');
    var g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, '#fff'); g.addColorStop(0.55, '#fff'); g.addColorStop(1, '#000');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c);
  })();
  function patTex(kind) {
    var c = document.createElement('canvas'); c.width = c.height = 1024; var x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 1024, 1024);
    if (kind === 'grid') {
      for (var i = 0; i <= 1024; i += 16) {
        var major = i % 128 === 0; x.strokeStyle = major ? 'rgba(170,215,255,0.95)' : 'rgba(150,200,255,0.42)'; x.lineWidth = major ? 2.2 : 1;
        x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 1024); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(1024, i); x.stroke();
      }
      x.globalCompositeOperation = 'multiply'; x.fillStyle = '#7f9cc0'; x.fillRect(0, 0, 1024, 1024); x.globalCompositeOperation = 'source-over';
      x.strokeStyle = 'rgba(210,235,255,0.9)'; x.lineWidth = 3; x.beginPath(); x.arc(512, 512, 200, 0, 7); x.stroke(); x.beginPath(); x.arc(512, 512, 330, 0, 7); x.setLineDash([14, 10]); x.stroke(); x.setLineDash([]);
    } else if (kind === 'pool') {
      var g = x.createRadialGradient(512, 512, 0, 512, 512, 512); g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, '#d9d9d9'); g.addColorStop(1, '#8a8a8a');
      x.fillStyle = g; x.fillRect(0, 0, 1024, 1024);
    }
    var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
  }
  var PATS = { grid: patTex('grid'), pool: patTex('pool'), none: null };
  var floorMat = new THREE.MeshStandardMaterial({ color: 0x1b232d, roughness: 0.9, metalness: 0, alphaMap: fadeTex, transparent: true, depthWrite: false });
  var floor = new THREE.Mesh(new THREE.CircleGeometry(1, 64), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.renderOrder = -1; scene.add(floor);
  // contact shadow: the soft dark patch right under the product that makes it sit on the floor (works in Lite mode too)
  // drawn once the model size is known: a blurred copy of the product's footprint, darkest in the middle
  function contactTexture(fx, fz) {
    var N = 256, c = document.createElement('canvas'); c.width = c.height = N; var x = c.getContext('2d');
    var w = N * fx, h = N * fz, off = N * 4, rr = Math.min(w, h) * 0.18;
    x.shadowColor = 'rgba(0,0,0,1)'; x.shadowOffsetX = off;
    [[N * 0.16, 0.7], [N * 0.05, 0.75], [N * 0.015, 0.6]].forEach(function (b) {          // wide soft halo + tighter core
      x.shadowBlur = b[0]; x.fillStyle = 'rgba(0,0,0,' + b[1] + ')';
      x.beginPath(); var x0 = (N - w) / 2 - off, y0 = (N - h) / 2;
      if (x.roundRect) x.roundRect(x0, y0, w, h, rr); else x.rect(x0, y0, w, h);
      x.fill();
    });
    var t = new THREE.CanvasTexture(c); return t;
  }
  var contactMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, color: 0xffffff });
  var contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), contactMat);
  contact.rotation.x = -Math.PI / 2; contact.renderOrder = 0; contact.visible = cfg.contactShadow !== false; scene.add(contact);

  /* ---------------- load model ---------------- */
  if (!THREE.GLTFLoader) { showStatus('3D loader missing', 'GLTFLoader.js did not load. Check your internet connection.'); return; }
  var modelUrl = cfg.model || 'model.glb';
  function onGltf(gltf) {
    try { setup(gltf.scene); }
    catch (err) { showStatus('The 3D model loaded but could not be set up', esc(err.message), false); if (window.console) console.error(err); }
  }
  if (window.MODEL_B64) {           // single-file mode: the model is packed inside the page
    try {
      var bin = atob(window.MODEL_B64), buf = new Uint8Array(bin.length);
      for (var bi = 0; bi < bin.length; bi++) buf[bi] = bin.charCodeAt(bi);
      new THREE.GLTFLoader().parse(buf.buffer, '', onGltf, function (err) { showStatus('Could not read the packed 3D model', esc(err && err.message ? err.message : err)); });
    } catch (err) { showStatus('Could not read the packed 3D model', esc(err.message)); }
    return;
  }
  new THREE.GLTFLoader().load(modelUrl, function (gltf) {
    try { setup(gltf.scene); }
    catch (err) { showStatus('The 3D model loaded but could not be set up', esc(err.message), false); if (window.console) console.error(err); }
  }, function (ev) {
    if (ev.total) $('#loadBar').style.width = Math.round(ev.loaded / ev.total * 100) + '%';
  }, function (err) {
    showStatus('Could not load the 3D model', 'Check that <b>' + esc(modelUrl) + '</b> exists next to index.html and is a .glb or .gltf file.<br><small>' + esc(err && err.message ? err.message : err) + '</small>');
  });

  /* ===================================================================== */
  function setup(root) {
    var s = cfg.scale || UNIT[cfg.units || 'm'] || 1;
    root.scale.multiplyScalar(s);
    if (cfg.rotate) root.rotation.set(cfg.rotate[0] * Math.PI / 180, (cfg.rotate[1] || 0) * Math.PI / 180, (cfg.rotate[2] || 0) * Math.PI / 180);
    scene.add(root);
    root.updateMatrixWorld(true);
    var box = new THREE.Box3().setFromObject(root), c0 = new THREE.Vector3(); box.getCenter(c0);
    root.position.x -= c0.x; root.position.z -= c0.z; root.position.y -= box.min.y;
    root.updateMatrixWorld(true);
    box.setFromObject(root);
    var SIZE = new THREE.Vector3(); box.getSize(SIZE);
    var CENTER = new THREE.Vector3(); box.getCenter(CENTER);
    var R = Math.max(SIZE.length() / 2, 1e-3);

    // scale-aware scene furniture
    camera.near = R * 0.01; camera.far = R * 400; camera.updateProjectionMatrix();
    sky.scale.setScalar(R * 150);
    floor.scale.setScalar(R * 9);
    var cpad = R * 0.45, cw = SIZE.x + cpad * 2, cd = SIZE.z + cpad * 2;
    contactMat.map = contactTexture(SIZE.x * 0.97 / cw, SIZE.z * 0.97 / cd); contactMat.needsUpdate = true;
    contact.scale.set(cw, cd, 1); contact.position.set(CENTER.x, R * 0.0015, CENTER.z);
    var sc = key.shadow.camera; sc.near = R * 0.1; sc.far = R * 12;
    key.shadow.bias = -0.0012; key.shadow.normalBias = R * (LITE ? 0.004 : 0.012);

    // materials: one copy per mesh so highlighting one part never lights another
    var allMats = [];
    root.traverse(function (o) {
      if (!o.isMesh) return;
      o.castShadow = !LITE; o.receiveShadow = !LITE;
      o.material = Array.isArray(o.material) ? o.material.map(cloneMat) : cloneMat(o.material);
    });
    function cloneMat(m) {
      var c = m.clone();
      c.userData = { baseOpacity: c.opacity, baseTransparent: c.transparent, baseDepthWrite: c.depthWrite,
        baseEmissive: c.emissive ? c.emissive.getHex() : 0, baseEI: c.emissiveIntensity || 1, name: m.name || '' };
      c.side = THREE.DoubleSide;
      allMats.push(c); return c;
    }

    /* ---------------- parts ---------------- */
    function findNode(name) {
      var n = root.getObjectByName(name);
      if (!n && THREE.PropertyBinding) n = root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
      return n;
    }
    var defs = [];
    if (cfg.parts && cfg.parts.length) {
      cfg.parts.forEach(function (d) {
        var n = findNode(d.node);
        if (!n) { if (window.console) console.warn('Part node not found in model: ' + d.node); return; }
        defs.push({ node: n, d: d });
      });
    } else {
      var st = root; while (!st.isMesh && st.children.length === 1) st = st.children[0];
      (st.isMesh ? [st] : st.children).forEach(function (n, i) { defs.push({ node: n, d: { name: n.name || ('Part ' + (i + 1)) } }); });
    }
    if (defs.length > F.maxParts) defs = defs.slice(0, F.maxParts);
    var missing = (cfg.parts || []).length - defs.length;

    var parts = [], meshPart = new Map(), tmpBox = new THREE.Box3();
    var depth = function (o) { var k = 0; while (o.parent) { k++; o = o.parent; } return k; };
    defs.sort(function (a, b) { return depth(a.node) - depth(b.node); });
    defs.forEach(function (x, i) {
      var n = x.node, d = x.d;
      tmpBox.setFromObject(n);
      var ctr = new THREE.Vector3(), sz = new THREE.Vector3(); tmpBox.getCenter(ctr); tmpBox.getSize(sz);
      var dir;
      if (d.explode) dir = V3(d.explode[0], d.explode[1], d.explode[2]).multiplyScalar((cfg.explodeScale || 1) * (cfg.explodeUnitsAreModel ? s : 1));
      else {
        dir = ctr.clone().sub(CENTER);
        if (dir.length() < R * 0.05) dir.set(0, 1, 0);
        dir.normalize().multiplyScalar(R * 0.9 * (cfg.explodeScale || 1));
      }
      var p = { id: 'p' + i, key: d.node || n.name, node: n, name: d.name || n.name || ('Part ' + (i + 1)), cat: d.category || 'Parts', desc: d.description || '', partNo: d.partNo || '', qty: d.qty || 1,
        shell: !!d.shell, dir: dir, ex: 0, exT: 0, user: new THREE.Vector3(), userT: new THREE.Vector3(),
        origWorld: n.getWorldPosition(new THREE.Vector3()), center: ctr, size: sz, mats: [], meshes: [], hidden: false, lvl: 0 };
      parts.push(p);
    });
    parts.forEach(function (p) {
      p.node.traverse(function (o) { if (o.isMesh) meshPart.set(o, p); });
    });
    meshPart.forEach(function (p, mesh) { p.meshes.push(mesh); asArr(mesh.material).forEach(function (m) { if (p.mats.indexOf(m) < 0) p.mats.push(m); }); });
    // keep only meshes that belong to the deepest part (a mesh in a nested part belongs to the inner part)
    parts.forEach(function (p) { p.meshes = p.meshes.filter(function (m) { return meshPart.get(m) === p; }); });

    /* ---------------- spin animations ---------------- */
    var spins = (cfg.spin || []).map(function (a) {
      var n = findNode(a.node); if (!n) return null;
      var c = new THREE.Box3().setFromObject(n).getCenter(new THREE.Vector3()); n.worldToLocal(c);
      if (a.pivot) c.set(a.pivot[0], a.pivot[1], a.pivot[2]);
      var piv = new THREE.Object3D(); piv.position.copy(c);
      n.children.slice().forEach(function (ch) { ch.position.sub(c); piv.add(ch); });
      n.add(piv);
      return { node: piv, axis: V3(a.axis ? a.axis[0] : 0, a.axis ? a.axis[1] : 1, a.axis ? a.axis[2] : 0).normalize(), speed: (a.speed || 1) * Math.PI * 2 };
    }).filter(Boolean);

    /* ---------------- flow particles (e.g. water through a pump) ---------------- */
    // cfg.flow = { paths: [[[x,y,z], ...], ...] in model units, color, size, speed, count, show: 'cutaway' | 'always',
    //             style: 'liquid' (default: stretched drops) | 'flakes' (tumbling chips), colors: ['#hex', ...] (flakes: mixed colours),
    //             flakes only: spread (sideways scatter, model units), splitAt (0..1 along the path where pieces get cut), sizeIn (size before the cut),
    //             pile: { center: [x,y,z], radius: [rx, rz], height, count } (a static heap where the flakes land, e.g. in a bin) }
    // Shown when the inside is visible (Cutaway or X-ray) and the product is assembled.
    var flow = null, fM = new THREE.Matrix4();
    if (cfg.flow && cfg.flow.paths && cfg.flow.paths.length) {
      var fcurves = cfg.flow.paths.map(function (pts) { return new THREE.CatmullRomCurve3(pts.map(function (q) { return V3(q[0], q[1], q[2]); })); });
      var per = cfg.flow.count || 26, fsz = cfg.flow.size || 0.006;
      var flakes = cfg.flow.style === 'flakes';
      var fmat = flakes
        ? new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0, side: THREE.DoubleSide })   // solid plastic chips, lit like the model
        : new THREE.MeshBasicMaterial({ color: new THREE.Color(cfg.flow.color || '#3fb4ff'), toneMapped: false, transparent: true, opacity: 0.92, depthWrite: false });
      var fgeo = flakes ? (function () {   // small irregular flat chip
        var sh = new THREE.Shape(), n = 6;
        for (var j = 0; j < n; j++) { var a = j / n * Math.PI * 2, r = fsz * (0.7 + 0.6 * ((j * 7919) % 10) / 10); j ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(r, 0); }
        return new THREE.ExtrudeGeometry(sh, { depth: fsz * 0.25, bevelEnabled: false });
      })() : new THREE.SphereGeometry(fsz, 10, 6);
      var fmesh = new THREE.InstancedMesh(fgeo, fmat, fcurves.length * per);
      if (flakes) {
        var pal = (cfg.flow.colors || ['#e8e8e8', '#2f80ed', '#e74c3c', '#27ae60', '#f2c94c', '#9b51e0', '#222831']).map(function (h) { return new THREE.Color(h).convertSRGBToLinear(); });
        for (var fi = 0; fi < fcurves.length * per; fi++) fmesh.setColorAt(fi, pal[(fi * 2654435761 >>> 0) % pal.length]);
      }
      fmesh.frustumCulled = false; fmesh.renderOrder = 5; fmesh.castShadow = false;
      root.add(fmesh);
      // per-chip randomness: sideways offset + size (deterministic so it doesn't flicker)
      var frnd = function (k, s) { var x = Math.sin(k * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };
      var fjit = [], fsc = [];
      for (var fj = 0; fj < fcurves.length * per; fj++) {
        var spd = cfg.flow.spread || 0;
        fjit.push(new THREE.Vector3((frnd(fj, 1) - 0.5) * 2 * spd, (frnd(fj, 2) - 0.5) * spd * 0.5, (frnd(fj, 3) - 0.5) * 2 * spd));
        fsc.push(0.65 + frnd(fj, 4) * 0.9);
      }
      var fpile = null;
      if (flakes && cfg.flow.pile) {   // static heap of flakes, e.g. in the collection bin
        var pl = cfg.flow.pile, pc = pl.count || 300, pmat = fmat.clone(), pm = new THREE.InstancedMesh(fgeo, pmat, pc), pq = new THREE.Quaternion(), pe = new THREE.Euler(), pp = new THREE.Vector3(), ps = new THREE.Vector3();
        for (var pi = 0; pi < pc; pi++) {
          var ang = frnd(pi, 5) * Math.PI * 2, rr = Math.sqrt(frnd(pi, 6)), h = (1 - rr * rr) * (pl.height || 0.05) * frnd(pi, 7);   // dome-shaped heap
          pp.set(pl.center[0] + Math.cos(ang) * rr * pl.radius[0], pl.center[1] + h, pl.center[2] + Math.sin(ang) * rr * pl.radius[1]);
          pe.set(frnd(pi, 8) * 6.3, frnd(pi, 9) * 6.3, frnd(pi, 10) * 6.3); pq.setFromEuler(pe);
          var psc = 0.65 + frnd(pi, 11) * 0.9; ps.set(psc, psc, psc);
          fM.compose(pp, pq, ps); pm.setMatrixAt(pi, fM); pm.setColorAt(pi, pal[Math.floor(frnd(pi, 12) * pal.length)]);
        }
        pm.frustumCulled = false; root.add(pm); fpile = pm; allMats.push(pmat);   // the heap is cut by Cutaway like the bin around it
      }
      flow = { mesh: fmesh, pile: fpile, jit: fjit, sc: fsc, splitAt: cfg.flow.splitAt || 0, sizeIn: cfg.flow.sizeIn || 1, flakes: flakes, curves: fcurves, per: per, t: 0, speed: cfg.flow.speed || 0.18, lens: fcurves.map(function (c) { return c.getLength(); }) };
    }
    var fQ = new THREE.Quaternion(), fP = new THREE.Vector3(), fT = new THREE.Vector3(), fS = new THREE.Vector3(), fX = new THREE.Vector3(1, 0, 0), fE = new THREE.Euler();
    function updateFlow(dt, mex) {
      if (!flow) return;
      var show = mex < 0.05 && (cfg.flow.show === 'always' || state.slice || state.xray);
      flow.mesh.visible = show; if (flow.pile) flow.pile.visible = show; if (!show) return;
      flow.t += dt * flow.speed;
      var k = 0;
      flow.curves.forEach(function (c, ci) {
        var stretch = 2.6;
        for (var i = 0; i < flow.per; i++) {
          var u = (flow.t / Math.max(flow.lens[ci], 1e-6) + i / flow.per + ci * 0.137) % 1;
          c.getPointAt(u, fP); c.getTangentAt(u, fT);
          var fade = Math.min(1, u * 8, (1 - u) * 8);
          if (flow.flakes) {   // tumble each chip on its own axis instead of stretching it along the path
            var sd = k * 1.618, sp = flow.t * 9;
            fE.set(sd + sp * (0.6 + (k % 5) * 0.2), sd * 2.3 + sp * 0.8, sd * 0.7); fQ.setFromEuler(fE);
            var cut = flow.splitAt && u < flow.splitAt;   // before the blades: bigger pieces, less scatter
            fP.addScaledVector(flow.jit[k], cut ? 0.6 : 1);
            var sz = flow.sc[k] * (cut ? flow.sizeIn : 1) * Math.min(1, u * 8);
            fS.set(sz, sz, sz);
          } else {
            fQ.setFromUnitVectors(fX, fT.normalize());
            fS.set(stretch * fade, fade, fade);
          }
          fM.compose(fP, fQ, fS); flow.mesh.setMatrixAt(k++, fM);
        }
      });
      flow.mesh.instanceMatrix.needsUpdate = true;
    }

    /* ---------------- state ---------------- */
    var state = { xray: false, wire: false, labels: false, dims: false, compare: false, slice: false, spin: false, animate: false, lock: false };
    var selected = null, hover = null, isolated = null;
    var sceneMode = (cfg.scene && F.scenes.indexOf(cfg.scene) >= 0) ? cfg.scene : F.scenes[0];
    var clipPlane = new THREE.Plane(V3(-1, 0, 0), 0), slice = { axis: 'x', pos: 0.5 };
    var tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();

    var lift = 0, lastLift = 0, contactBase = 0.6;
    function applyPositions() {
      var lo = 0;
      parts.forEach(function (p) { if (p.node.visible) lo = Math.min(lo, p.center.y - p.size.y / 2 + p.dir.y * p.ex); });
      lift = -lo + (lo < 0 ? R * 0.02 : 0);
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        tmp.copy(p.origWorld).addScaledVector(p.dir, p.ex).add(p.user); tmp.y += lift;
        p.node.parent.updateMatrixWorld(true);
        p.node.parent.worldToLocal(tmp);
        p.node.position.copy(tmp);
      }
    }
    function meanEx() { var t = 0; parts.forEach(function (p) { t += p.ex; }); return parts.length ? t / parts.length : 0; }
    function meanT() { var t = 0; parts.forEach(function (p) { t += p.exT; }); return parts.length ? t / parts.length : 0; }
    function refreshVis() { parts.forEach(function (p) { p.node.visible = !p.hidden && (!isolated || isolated === p); }); }
    function refreshHL() {
      parts.forEach(function (p) {
        var lvl = p === selected ? 2 : (p === hover ? 1 : 0);
        if (p.lvl === lvl) return; p.lvl = lvl;
        p.mats.forEach(function (m) {
          if (!m.emissive) return;
          if (lvl === 0) { m.emissive.setHex(m.userData.baseEmissive); m.emissiveIntensity = m.userData.baseEI; }
          else { m.emissive.set(cfg.accent || '#ffb020'); m.emissiveIntensity = lvl === 2 ? 0.45 : 0.22; }
        });
      });
    }
    var shellSet = parts.some(function (p) { return p.shell; });
    function applyLook() {
      parts.forEach(function (p) {
        var see = state.xray && (!shellSet || p.shell);
        p.mats.forEach(function (m) {
          var u = m.userData;
          m.transparent = see || u.baseTransparent;
          m.opacity = see ? 0.16 : u.baseOpacity;
          m.depthWrite = see ? false : u.baseDepthWrite;
        });
      });
      allMats.forEach(function (m) { m.wireframe = state.wire; m.clippingPlanes = state.slice ? [clipPlane] : []; m.clipShadows = true; m.needsUpdate = true; });
    }
    function updateClip() {
      var b = box;
      if (slice.axis === 'x') { clipPlane.normal.set(-1, 0, 0); clipPlane.constant = b.min.x + (b.max.x - b.min.x) * slice.pos; }
      else { clipPlane.normal.set(0, 0, -1); clipPlane.constant = b.min.z + (b.max.z - b.min.z) * slice.pos; }
    }

    /* ---------------- camera orbit ---------------- */
    var cam0 = cfg.camera || {};
    var cam = { theta: cam0.theta !== undefined ? cam0.theta : 0.7, phi: cam0.phi !== undefined ? cam0.phi : 1.1, r: 1, tx: 0, ty: CENTER.y, tz: 0 };
    var camT = Object.assign({}, cam);
    function fitDist() {
      var mt = meanT(), anyOut = parts.some(function (p) { return p.exT > 0.5; });
      var f = (1 + 0.9 * clamp(Math.max(mt, anyOut ? 0.8 : 0), 0, 1)) * (state.compare ? cmpFit : 1);   // frame for the full spread once any part is out
      var vfov = camera.fov * Math.PI / 180, hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
      return R * f / Math.sin(Math.min(vfov, hfov) / 2) * 1.08;
    }
    function maxPhi() { return Math.PI / 2 - 0.02; }
    function updateCamera(dt) {
      var k = 1 - Math.exp(-dt * 10);
      camT.phi = clamp(camT.phi, 0.05, maxPhi());
      for (var kk in cam) cam[kk] += (camT[kk] - cam[kk]) * k;
      var sp = Math.sin(cam.phi);
      camera.position.set(cam.tx + cam.r * sp * Math.sin(cam.theta), cam.ty + cam.r * Math.cos(cam.phi), cam.tz + cam.r * sp * Math.cos(cam.theta));
      camera.lookAt(cam.tx, cam.ty, cam.tz);
    }
    function setView(v) {
      var t = { iso: [0.7, 1.1], front: [0, Math.PI / 2 - 0.03], side: [Math.PI / 2, Math.PI / 2 - 0.03], top: [0, 0.06], back: [Math.PI, Math.PI / 2 - 0.03] }[v];
      var d = t[0] - cam.theta; d = Math.atan2(Math.sin(d), Math.cos(d));
      camT.theta = cam.theta + d; camT.phi = t[1]; camT.r = fitDist(); camT.tx = 0; camT.ty = CENTER.y; camT.tz = 0;
    }
    function ensureFit() { camT.r = Math.max(camT.r, fitDist()); }

    /* ---------------- formatting ---------------- */
    function fmtLen(m) {
      if (m >= 1) { var ft = m * 3.28084, f = Math.floor(ft), inch = Math.round((ft - f) * 12); if (inch === 12) { f++; inch = 0; } return m.toFixed(2) + ' m · ' + f + ' ft ' + inch + ' in'; }
      if (m >= 0.1) return (m * 100).toFixed(1) + ' cm · ' + (m * 39.3701).toFixed(1) + ' in';
      return (m * 1000).toFixed(0) + ' mm · ' + (m * 39.3701).toFixed(2) + ' in';
    }

    /* ---------------- UI: chips ---------------- */
    var chipRow = $('#chipRow'), html = '';
    html += '<div class="grp"><span class="lbl">View</span>' + ['iso', 'front', 'side', 'top'].map(function (v) { return '<button class="chip" data-view="' + v + '">' + { iso: '3D', front: 'Front', side: 'Side', top: 'Top' }[v] + '</button>'; }).join('') + '</div>';
    if (F.scenes.length > 1) html += '<span class="sep"></span><div class="grp"><span class="lbl">Scene</span>' + F.scenes.map(function (sc2) { return '<button class="chip" data-scene="' + sc2 + '">' + SCENE_NAMES[sc2] + '</button>'; }).join('') + '</div>';
    var toggles = [['xray', 'X-ray'], ['cutaway', 'Cutaway', 'slice'], ['labels', 'Labels'], ['dims', 'Dimensions'], ['compare', 'Compare size'], ['wire', 'Wireframe'], ['animate', 'Animate'], ['autospin', 'Auto-spin', 'spin']];
    var tg = toggles.filter(function (t) { return F[t[0]] && !(t[0] === 'animate' && !spins.length); });
    if (tg.length) html += '<span class="sep"></span><div class="grp"><span class="lbl">Show</span>' + tg.map(function (t) { return '<button class="chip" data-t="' + (t[2] || t[0]) + '" aria-pressed="false">' + t[1] + '</button>'; }).join('') + '</div>';
    if (F.paint && ((cfg.paint && cfg.paint.length) || (cfg.editions && cfg.editions.length))) html += '<span class="sep"></span><button class="btn" id="bPaint" aria-pressed="false">🎨 ' + (cfg.editions && cfg.editions.length ? 'Design' : 'Colors') + '</button>';
    var GUIDE = F.guide && cfg.guide && cfg.guide.length ? cfg.guide : null;
    if (GUIDE) html += '<span class="sep"></span><button class="btn pri" id="bGuide">&#9654; Step by step</button>';
    chipRow.innerHTML = html;
    if (!F.explode) $('#exRow').classList.add('hide');

    /* ---------------- UI: parts list + info ---------------- */
    function buildList() {
      var host = $('#parts'), cats = [], h = '<div class="plist-head"><span>' + parts.length + ' parts</span><button id="showAll">Show all</button></div>';
      parts.forEach(function (p) { if (cats.indexOf(p.cat) < 0) cats.push(p.cat); });
      cats.forEach(function (c) {
        h += '<div class="cat">' + esc(c) + '</div>';
        parts.filter(function (p) { return p.cat === c; }).forEach(function (p) {
          h += '<div class="row-p" data-id="' + p.id + '"><button class="eye" data-eye="' + p.id + '" aria-label="Show or hide ' + esc(p.name) + '"><i></i></button><span class="nm">' + esc(p.name) + '</span></div>';
        });
      });
      host.innerHTML = h;
      host.onclick = function (e) {
        var eye = e.target.closest('[data-eye]'), byId = function (id) { return parts.filter(function (x) { return x.id === id; })[0]; };
        if (eye) { var pp = byId(eye.dataset.eye); pp.hidden = !pp.hidden; eye.classList.toggle('off', pp.hidden); refreshVis(); return; }
        if (e.target.id === 'showAll') { parts.forEach(function (x) { x.hidden = false; }); isolated = null; host.querySelectorAll('.eye').forEach(function (b) { b.classList.remove('off'); }); refreshVis(); renderInfo(); return; }
        var row = e.target.closest('.row-p'); if (row) select(byId(row.dataset.id));
      };
    }
    /* ---------------- spare-parts list + enquiry (Pro) ---------------- */
    // parts get "partNo" (and optional "qty"); cfg.enquiry = { email, subject } adds Enquire links that open the visitor's email app
    function enquiryHref(list) {
      if (!cfg.enquiry || !cfg.enquiry.email) return '';
      var body = 'Hello,\n\nPlease send price and availability for:\n\n' + list.map(function (p) { return '- ' + p.partNo + '  ' + p.name + '  x' + p.qty; }).join('\n') +
        '\n\nProduct: ' + (cfg.title || '') + '\nCompany:\nName:\nPhone:\n';
      return 'mailto:' + cfg.enquiry.email + '?subject=' + encodeURIComponent((cfg.enquiry.subject || 'Spare parts enquiry') + (list.length === 1 ? ': ' + list[0].partNo : '')) + '&body=' + encodeURIComponent(body);
    }
    var bomParts = parts.filter(function (p) { return p.partNo; });
    if (F.bom && bomParts.length) {
      var bBOM = $('#bBOM'), bomBox = $('#bom');
      bBOM.classList.remove('hide');
      var sorted = bomParts.slice().sort(function (a, b) { return a.partNo < b.partNo ? -1 : 1; });
      bomBox.innerHTML = '<div class="bomH"><b>Spare parts list</b><button class="x" id="bomX" aria-label="Close">&times;</button></div>' +
        '<div class="bomS"><table class="kv bomT"><tr><th>Part no.</th><th>Part</th><th>Qty</th>' + (cfg.enquiry ? '<th></th>' : '') + '</tr>' +
        sorted.map(function (p) { return '<tr data-id="' + p.id + '"><td><b>' + esc(p.partNo) + '</b></td><td>' + esc(p.name) + '</td><td>' + p.qty + '</td>' +
          (cfg.enquiry ? '<td><a class="lnk" target="_blank" rel="noopener" href="' + esc(enquiryHref([p])) + '">Enquire</a></td>' : '') + '</tr>'; }).join('') + '</table></div>' +
        (cfg.enquiry ? '<div class="acts"><a class="btn pri" target="_blank" rel="noopener" href="' + esc(enquiryHref(sorted)) + '">Email the full list</a></div>' : '');
      bBOM.onclick = function () { var on = bomBox.classList.toggle('hide') === false; bBOM.setAttribute('aria-pressed', on ? 'true' : 'false'); };
      bomBox.onclick = function (e) {
        if (e.target.id === 'bomX') { bomBox.classList.add('hide'); bBOM.setAttribute('aria-pressed', 'false'); return; }
        if (e.target.closest('a')) return;
        var tr = e.target.closest('tr[data-id]'); if (tr) { select(parts.filter(function (x) { return x.id === tr.dataset.id; })[0]); if (window.innerWidth <= 820) { bomBox.classList.add('hide'); bBOM.setAttribute('aria-pressed', 'false'); } }
      };
    }
    function renderInfo() {
      var el = $('#sel');
      if (!selected) { el.innerHTML = '<p class="empty">Click or tap any part to see what it is. ' + (F.drag ? 'Drag it to pull it out.' : '') + '</p>'; return; }
      var p = selected;
      el.innerHTML = '<span class="tag">' + esc(p.cat) + '</span><h2>' + esc(p.name) + '</h2>' + (p.desc ? '<p>' + esc(p.desc) + '</p>' : '') +
        '<table class="kv">' + (p.partNo ? '<tr><td>Part no.</td><td><b>' + esc(p.partNo) + '</b></td></tr>' + (p.qty > 1 ? '<tr><td>Quantity</td><td>' + p.qty + '</td></tr>' : '') : '') + '<tr><td>Width</td><td>' + fmtLen(p.size.x) + '</td></tr><tr><td>Height</td><td>' + fmtLen(p.size.y) + '</td></tr><tr><td>Depth</td><td>' + fmtLen(p.size.z) + '</td></tr></table>' +
        '<div class="acts"><button class="btn" id="bPut">Put back</button><button class="btn" id="bIso">' + (isolated === p ? 'Show all' : 'Isolate') + '</button>' +
        (p.partNo && enquiryHref ? '<a class="btn pri" target="_blank" rel="noopener" href="' + esc(enquiryHref([p])) + '">Enquire</a>' : '') + '</div>';
      $('#bPut').onclick = function () { p.userT.set(0, 0, 0); p.exT = 0; };
      $('#bIso').onclick = function () { isolated = isolated === p ? null : p; refreshVis(); renderInfo(); };
    }
    function renderSpecs() {
      var h = '';
      if (F.specs && cfg.specs && cfg.specs.length) {
        h += '<h3>Specs</h3><table class="kv">' + cfg.specs.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</table>';
      }
      h += '<h3>Overall size (model)</h3><table class="kv"><tr><td>Width</td><td>' + fmtLen(SIZE.x) + '</td></tr><tr><td>Height</td><td>' + fmtLen(SIZE.y) + '</td></tr><tr><td>Depth</td><td>' + fmtLen(SIZE.z) + '</td></tr></table>';
      if (cfg.sources && cfg.sources.length) h += '<div class="src">Sources: ' + cfg.sources.map(function (x) { return '<a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.label) + '</a>'; }).join(' · ') + '</div>';
      if (cfg.note) h += '<div class="src">' + esc(cfg.note) + '</div>';
      $('#specs').innerHTML = h;
    }
    function select(p) {
      selected = p;
      document.querySelectorAll('.row-p').forEach(function (r) { r.classList.toggle('sel', !!p && r.dataset.id === p.id); });
      refreshHL(); renderInfo();
      if (p && F.info && window.innerWidth > 820 && $('#info').classList.contains('hide')) { $('#info').classList.remove('hide'); $('#tglInfo').setAttribute('aria-pressed', 'true'); resize(); }
    }

    /* ---------------- labels ---------------- */
    var labelsHost = $('#labels'), leaders = $('#leaders'), labelEls = [];
    if (F.labels) parts.forEach(function (p) {
      var d = document.createElement('div'); d.textContent = p.name; d.style.display = 'none'; labelsHost.appendChild(d);
      var ln = document.createElementNS('http://www.w3.org/2000/svg', 'line'); ln.setAttribute('stroke', getComputedStyle(document.documentElement).getPropertyValue('--acc') || '#ffb020'); ln.setAttribute('stroke-width', '1.2'); ln.style.display = 'none'; leaders.appendChild(ln);
      labelEls.push({ p: p, el: d, ln: ln });
    });
    function updateLabels() {
      if (!labelEls.length) return;
      var W = window.innerWidth, Hh = window.innerHeight;
      tmp2.copy(CENTER).project(camera); var cx = (tmp2.x + 1) / 2 * W, cy = (1 - tmp2.y) / 2 * Hh;
      labelEls.forEach(function (L) {
        var p = L.p, show = state.labels && p.node.visible && (p.ex > 0.25 || p.user.length() > R * 0.1 || isolated === p);
        if (show) { tmp.copy(p.center).addScaledVector(p.dir, p.ex).add(p.user); tmp.y += lift; tmp.project(camera); if (tmp.z > 1) show = false; }
        if (!show) { if (L.el.style.display !== 'none') { L.el.style.display = 'none'; L.ln.style.display = 'none'; } return; }
        var sx = (tmp.x + 1) / 2 * W, sy = (1 - tmp.y) / 2 * Hh, dx = sx - cx, dy = sy - cy, dl = Math.hypot(dx, dy) || 1;
        var lx = sx + dx / dl * 40, ly = sy + dy / dl * 40 - 8;
        L.el.style.display = 'block'; L.ln.style.display = 'block';
        var ox = dx >= 0 ? lx : lx - L.el.offsetWidth;
        L.el.style.transform = 'translate(' + ox.toFixed(1) + 'px,' + (ly - 10).toFixed(1) + 'px)';
        L.ln.setAttribute('x1', sx.toFixed(1)); L.ln.setAttribute('y1', sy.toFixed(1)); L.ln.setAttribute('x2', lx.toFixed(1)); L.ln.setAttribute('y2', ly.toFixed(1));
      });
    }

    /* ---------------- dimension overlay + size comparison ---------------- */
    function textSprite(text, h) {
      var cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128; var x = cv.getContext('2d');
      x.font = '600 52px system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
      var tw = Math.min(1000, x.measureText(text).width + 56), rx = (1024 - tw) / 2;
      x.fillStyle = 'rgba(8,12,18,0.88)'; x.strokeStyle = cfg.accent || '#ffb020'; x.lineWidth = 4;
      x.beginPath(); x.moveTo(rx + 22, 14); x.arcTo(rx + tw, 14, rx + tw, 114, 22); x.arcTo(rx + tw, 114, rx, 114, 22); x.arcTo(rx, 114, rx, 14, 22); x.arcTo(rx, 14, rx + tw, 14, 22); x.closePath(); x.fill(); x.stroke();
      x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 512, 66);
      var t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding;
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); sp.scale.set(h * 8, h, 1); sp.renderOrder = 20; return sp;
    }
    var dimGroup = new THREE.Group(); dimGroup.visible = false; scene.add(dimGroup);
    (function () {
      var lm = new THREE.LineBasicMaterial({ color: cfg.accent || '#ffb020', depthTest: false, transparent: true }), b = box, y = 0.002 * R, th = R * 0.09, o = R * 0.25;
      function line(a, c, tick, text, off) {
        var t = tick.clone().multiplyScalar(R * 0.05);
        var g = new THREE.BufferGeometry().setFromPoints([a, c, a.clone().sub(t), a.clone().add(t), c.clone().sub(t), c.clone().add(t)]);
        var l = new THREE.LineSegments(g, lm); l.renderOrder = 19; dimGroup.add(l);
        var sp = textSprite(text, th); sp.position.copy(a).add(c).multiplyScalar(0.5).add(off); dimGroup.add(sp);
      }
      line(V3(b.min.x, y, b.max.z + o), V3(b.max.x, y, b.max.z + o), V3(0, 0, 1), 'Width ' + fmtLen(SIZE.x), V3(0, th * 0.8, 0));
      line(V3(b.max.x + o, y, b.min.z), V3(b.max.x + o, y, b.max.z), V3(1, 0, 0), 'Depth ' + fmtLen(SIZE.z), V3(0, th * 0.8, 0));
      line(V3(b.min.x - o, 0, b.max.z), V3(b.min.x - o, b.max.y, b.max.z), V3(1, 0, 0), 'Height ' + fmtLen(SIZE.y), V3(-th * 2.5, 0, 0));
    })();
    var cmpGroup = new THREE.Group(); cmpGroup.visible = false; scene.add(cmpGroup);
    var cmpFit = 1;
    (function () {
      var cc = cfg.compare || {}, items = (cc.items || []).slice(), maxDim = Math.max(SIZE.x, SIZE.y, SIZE.z);
      var usePerson = cc.person !== undefined ? cc.person : maxDim >= 0.6;
      if (!items.length && !usePerson) items.push({ label: 'Smartphone', size: [0.0715, 0.147, 0.008] });
      var gap = Math.max(maxDim * 0.25, 0.15), x = box.min.x - gap, ext = SIZE.x;
      var gm = new THREE.MeshStandardMaterial({ color: 0x6fb4ff, roughness: 0.5, transparent: true, opacity: 0.55 });
      if (usePerson) {
        var pg = new THREE.Group(), pmat = new THREE.MeshStandardMaterial({ color: 0xff9a3c, roughness: 0.6 });
        var add = function (geo, px, py) { var m = new THREE.Mesh(geo, pmat); m.position.set(px, py, 0); m.castShadow = true; pg.add(m); };
        add(new THREE.CylinderGeometry(0.2, 0.17, 0.72, 14), 0, 1.13); add(new THREE.SphereGeometry(0.12, 16, 12), 0, 1.66);
        [-0.1, 0.1].forEach(function (lx) { add(new THREE.CylinderGeometry(0.07, 0.06, 0.8, 10), lx, 0.4); add(new THREE.CylinderGeometry(0.05, 0.045, 0.68, 10), lx * 2.6, 1.12); });
        pg.position.set(x - 0.3, 0, 0); cmpGroup.add(pg);
        var l1 = textSprite('Person · 1.8 m', 0.16); l1.position.set(x - 0.3, 2.05, 0); cmpGroup.add(l1);
        x -= 0.6 + gap; ext += 0.6 + gap;
      }
      items.forEach(function (it) {
        var w = it.size[0], h = it.size[1], d = it.size[2];
        var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), gm.clone()); if (it.color) m.material.color.set(it.color);
        m.position.set(x - w / 2, h / 2, 0); m.castShadow = true; cmpGroup.add(m);
        var t = textSprite(it.label + ' · ' + fmtLen(Math.max(w, h)), Math.max(h, maxDim) * 0.09); t.position.set(x - w / 2, h + Math.max(h, maxDim) * 0.12, 0); cmpGroup.add(t);
        x -= w + gap; ext += w + gap;
      });
      cmpGroup.position.x = 0;
      var tb = new THREE.Box3().setFromObject(cmpGroup).union(box);
      cmpFit = Math.max(1, tb.getSize(new THREE.Vector3()).length() / 2 / R * 1.15);
    })();

    /* ---------------- paint + editions ---------------- */
    if (F.paint && ((cfg.paint && cfg.paint.length) || (cfg.editions && cfg.editions.length))) {
      var paints = cfg.paint || [], eds = cfg.editions || [];
      var ph = '';
      if (eds.length) {
        // cfg.baseEditionLast: list the model's own look after the editions (use with startEdition to make an edition the main design)
        var baseChip = '<button class="chip" data-ed="-1" aria-pressed="true">' + esc(cfg.baseEditionName || 'Classic') + '</button>';
        var edChips = eds.map(function (ed, i) { return '<button class="chip" data-ed="' + i + '" aria-pressed="false">' + esc(ed.label) + '</button>'; }).join('');
        ph += '<span class="lbl">Edition</span><div class="grp">' + (cfg.baseEditionLast ? edChips + baseChip : baseChip + edChips) + '</div>';
        if (paints.length) ph += '<span class="sep"></span>';
      }
      if (paints.length) {
        ph += '<span class="lbl">Colors</span>';
        paints.forEach(function (pt, i) { ph += '<label class="sw">' + esc(pt.label) + ' <input type="color" data-paint="' + i + '"></label>'; });
        ph += '<span class="sep"></span><div class="grp"><button class="chip" data-fin="matte">Matte</button><button class="chip" data-fin="satin">Satin</button><button class="chip" data-fin="gloss">Gloss</button></div>';
      }
      ph += '<button class="btn" id="bPaintReset">Reset</button>';
      $('#paintRow').innerHTML = ph;
      var byName = function (n) { return allMats.filter(function (m) { return m.userData.name === n; }); };
      var paintMats = paints.map(function (pt) { return allMats.filter(function (m) { return (pt.materials || []).indexOf(m.userData.name) >= 0; }); });
      // remember every material's original look so Reset / Classic can restore it
      allMats.forEach(function (m) { m.userData.orig = { color: m.color ? m.color.clone() : null, map: m.map, rough: m.roughness, metal: m.metalness, emissive: m.emissive ? m.emissive.clone() : null, ei: m.emissiveIntensity }; });
      var restoreAll = function () { allMats.forEach(function (m) { var o = m.userData.orig; if (o.color) m.color.copy(o.color); m.map = o.map; m.roughness = o.rough; m.metalness = o.metal; if (o.emissive) { m.emissive.copy(o.emissive); m.emissiveIntensity = o.ei; } m.needsUpdate = true; }); };
      var toHex = function (c) { return '#' + c.clone().convertLinearToSRGB().getHexString(); };
      var syncPaint = function () { document.querySelectorAll('[data-paint]').forEach(function (inp) { var l = paintMats[+inp.dataset.paint]; if (l.length) inp.value = toHex(l[0].color); }); };
      var texCache = {}, texLoader = new THREE.TextureLoader();
      var getTex = function (src, rep) {
        var key = src + '|' + (rep || ''); if (texCache[key]) return texCache[key];
        var t = texLoader.load((window.EDITION_IMAGES && window.EDITION_IMAGES[src]) || src);
        t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
        if (rep) t.repeat.set(rep[0], rep[1]); t.flipY = false; texCache[key] = t; return t;
      };
      // re-wrap a design evenly around any shape: each face takes the texture from the side it faces
      var boxDone = new Set();
      var boxUV = function (mat, tile) {
        root.traverse(function (o) {
          if (!o.isMesh || asArr(o.material).indexOf(mat) < 0 || boxDone.has(o.geometry)) return;
          boxDone.add(o.geometry);
          var g = o.geometry; if (g.index) { g = g.toNonIndexed(); o.geometry = g; boxDone.add(g); }
          var P = g.attributes.position, uv = new Float32Array(P.count * 2), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
          o.updateMatrixWorld(true);
          for (var t = 0; t < P.count; t += 3) {
            a.fromBufferAttribute(P, t).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(P, t + 1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(P, t + 2).applyMatrix4(o.matrixWorld);
            n.subVectors(b, a).cross(c.clone().sub(a)); var ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
            [a, b, c].forEach(function (v, k) {
              var u, w;
              if (ay >= ax && ay >= az) { u = v.x; w = v.z; } else if (ax >= az) { u = v.z; w = v.y; } else { u = v.x; w = v.y; }
              uv[(t + k) * 2] = u / tile; uv[(t + k) * 2 + 1] = w / tile;
            });
          }
          g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        });
      };
      var applyEdition = function (i) {
        restoreAll();
        if (i >= 0) {
          var ed = eds[i];
          Object.keys(ed.materials || {}).forEach(function (n) {
            var o = ed.materials[n];
            byName(n).forEach(function (m) {
              if (o.color) m.color.set(o.color).convertSRGBToLinear();
              if (o.map) { m.map = getTex(o.map, o.project === 'box' ? null : o.repeat); if (!o.color) m.color.set(0xffffff); }
              if (o.project === 'box') boxUV(m, o.tile || 0.25);
              if (o.roughness !== undefined) m.roughness = o.roughness;
              if (o.metalness !== undefined) m.metalness = o.metalness;
              if (o.emissive && m.emissive) { m.emissive.set(o.emissive).convertSRGBToLinear(); m.emissiveIntensity = o.emissiveIntensity !== undefined ? o.emissiveIntensity : 1; }   // glow, e.g. RGB backlight
              m.needsUpdate = true;
            });
          });
        }
        document.querySelectorAll('[data-ed]').forEach(function (b) { b.setAttribute('aria-pressed', +b.dataset.ed === i ? 'true' : 'false'); });
        // the edition's glow becomes the part's resting look, so hover/selection highlight returns to it
        allMats.forEach(function (m) { if (m.emissive) { m.userData.baseEmissive = m.emissive.getHex(); m.userData.baseEI = m.emissiveIntensity; } });
        parts.forEach(function (p) { p.lvl = -1; }); if (typeof refreshHL === 'function') refreshHL();
        if (window.__checkGlow) window.__checkGlow();
        syncPaint();
      };
      document.querySelectorAll('[data-ed]').forEach(function (b) { b.onclick = function () { applyEdition(+b.dataset.ed); }; });
      document.querySelectorAll('[data-paint]').forEach(function (inp) {
        inp.addEventListener('input', function () { paintMats[+inp.dataset.paint].forEach(function (m) { m.color.set(inp.value).convertSRGBToLinear(); }); });
      });
      document.querySelectorAll('[data-fin]').forEach(function (b) {
        b.onclick = function () {
          var r = { matte: 0.85, satin: 0.5, gloss: 0.15 }[b.dataset.fin];
          paintMats.forEach(function (l) { l.forEach(function (m) { m.roughness = r; }); });
          document.querySelectorAll('[data-fin]').forEach(function (x2) { x2.setAttribute('aria-pressed', x2 === b ? 'true' : 'false'); });
        };
      });
      $('#bPaintReset').onclick = function () { applyEdition(cfg.startEdition !== undefined ? cfg.startEdition : -1); document.querySelectorAll('[data-fin]').forEach(function (x2) { x2.setAttribute('aria-pressed', 'false'); }); };
      paints.forEach(function (pt, i) { if (pt.default) paintMats[i].forEach(function (m) { m.color.set(pt.default).convertSRGBToLinear(); }); });
      allMats.forEach(function (m) { if (m.color) m.userData.orig.color = m.color.clone(); });
      syncPaint();
      if (cfg.startEdition !== undefined) applyEdition(cfg.startEdition);
      $('#bPaint').onclick = function () { var on = $('#paintRow').classList.toggle('hide') === false; this.setAttribute('aria-pressed', on ? 'true' : 'false'); measureDock(); };
      window.__applyEdition = applyEdition;
    }

    /* ---------------- scenes ---------------- */
    function setScene(m) {
      sceneMode = m; var L = LOOKS[m];
      skyMat.uniforms.top.value.set(L.top).convertSRGBToLinear(); skyMat.uniforms.bot.value.set(L.bot).convertSRGBToLinear();
      skyMat.uniforms.glow.value.set(L.glow || 0).convertSRGBToLinear(); skyMat.uniforms.glowI.value = L.glowI || 0;
      floorMat.map = PATS[L.pat || 'none'] || null; floorMat.needsUpdate = true;
      floorMat.color.set(L.floor).convertSRGBToLinear(); floorMat.envMapIntensity = L.light ? 0.5 : 0.04;
      hemi.intensity = L.hemi; key.intensity = L.key; key.color.set(L.keyC); rim.intensity = L.rim; rim.color.set(L.rimC);
      renderer.toneMappingExposure = L.exp;
      allMats.forEach(function (mm) { if (mm.envMapIntensity !== undefined) mm.envMapIntensity = L.env; });
      document.body.classList.toggle('lightui', L.light);
      contactBase = (L.light ? 0.75 : 0.9) * (cfg.contactShadowStrength || 1);
      document.querySelectorAll('[data-scene]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.scene === m ? 'true' : 'false'); });
    }

    /* ---------------- interaction ---------------- */
    var ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    var pointers = new Map(), mode = null, drag = null, moved = 0, pinch = null, lastTap = 0, holdTimer = 0, hintedHold = false, HOLD_MS = 280;
    var tip = $('#tip'), hint = $('#hint');
    var cX = new THREE.Vector3(), cY = new THREE.Vector3(), cZ = new THREE.Vector3();
    function setRay(e) { var r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); }
    function pick(e) {
      setRay(e);
      var objs = []; parts.forEach(function (p) { if (p.node.visible) p.meshes.forEach(function (m) { objs.push(m); }); });
      var hits = ray.intersectObjects(objs, false);
      for (var i = 0; i < hits.length; i++) {
        if (state.slice && clipPlane.distanceToPoint(hits[i].point) < 0) continue;
        var p = meshPart.get(hits[i].object);
        if (state.xray && p.shell && hits.some(function (h) { var q = meshPart.get(h.object); return q && !q.shell; })) continue;
        return { part: p, point: hits[i].point };
      }
      return null;
    }
    function flash(msg, t) { hint.textContent = msg; hint.classList.remove('gone'); flashT = t || 2.5; }
    var flashT = 0;
    function stopSpin() { if (state.spin) { state.spin = false; syncChips(); } }
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    canvas.addEventListener('pointerdown', function (e) {
      canvas.focus({ preventScroll: true });
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); stopSpin(); moved = 0; hint.classList.add('gone');
      if (pointers.size === 2) {
        clearTimeout(holdTimer); drag = null; canvas.classList.remove('grabbing');
        var a = Array.from(pointers.values());
        pinch = { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), mx: (a[0].x + a[1].x) / 2, my: (a[0].y + a[1].y) / 2 }; mode = 'pinch'; return;
      }
      var wantPan = e.button === 2 || e.button === 1 || e.shiftKey;
      var hit = (!wantPan && e.button === 0) ? pick(e) : null;
      if (hit) {
        select(hit.part);
        if (F.drag && !state.lock) {
          var n = new THREE.Vector3(); camera.getWorldDirection(n);
          drag = { part: hit.part, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, hit.point), start: hit.point.clone(), su: hit.part.user.clone(), t0: e.timeStamp };
          mode = 'pending';
          holdTimer = setTimeout(function () { if (mode === 'pending' && drag) { canvas.classList.add('grabbing'); flash('Now drag to move: ' + drag.part.name, 1.5); } }, HOLD_MS);
        } else mode = 'orbit';
      } else mode = wantPan ? 'pan' : 'orbit';
    });
    canvas.addEventListener('pointermove', function (e) {
      var prev = pointers.get(e.pointerId);
      if (!prev) {
        if (e.pointerType === 'mouse') {
          var h = pick(e), hp = h ? h.part : null;
          if (hp !== hover) { hover = hp; refreshHL(); }
          canvas.classList.toggle('over', !!hp);
          if (hp) { tip.textContent = hp.name; tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; tip.style.opacity = 1; } else tip.style.opacity = 0;
        }
        return;
      }
      var dx = e.clientX - prev.x, dy = e.clientY - prev.y; prev.x = e.clientX; prev.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (mode === 'pending' && moved > 4) {
        clearTimeout(holdTimer);
        // in an exploded view a drag on a part moves it; when assembled a quick drag rotates the view
        if (meanEx() > 0.15 || e.timeStamp - drag.t0 > HOLD_MS) { mode = 'part'; canvas.classList.add('grabbing'); }
        else { mode = 'orbit'; drag = null; canvas.classList.remove('grabbing'); if (!hintedHold) { hintedHold = true; flash('Tip: press and hold a part, then drag, to pull it out', 3.5); } }
      }
      if (mode === 'part' && drag) {
        setRay(e); var out = new THREE.Vector3();
        if (ray.ray.intersectPlane(drag.plane, out)) {
          var dp = drag.part; dp.user.copy(drag.su).add(out.sub(drag.start)).clampLength(0, R * 6);
          var floorY = -(dp.center.y - dp.size.y / 2 + dp.dir.y * dp.ex + lift) + R * 0.01;
          if (dp.user.y < floorY) dp.user.y = floorY;
          dp.userT.copy(dp.user);
        }
      } else if (mode === 'orbit') { camT.theta -= dx * 0.0065; camT.phi = clamp(camT.phi - dy * 0.0065, 0.05, maxPhi()); }
      else if (mode === 'pan') panBy(dx, dy);
      else if (mode === 'pinch' && pinch && pointers.size >= 2) {
        var a = Array.from(pointers.values()), d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), mx = (a[0].x + a[1].x) / 2, my = (a[0].y + a[1].y) / 2;
        if (pinch.d > 0 && d > 0) camT.r = clamp(camT.r * pinch.d / d, R * 0.8, R * 30);
        panBy(mx - pinch.mx, my - pinch.my); pinch.d = d; pinch.mx = mx; pinch.my = my;
      }
    });
    function panBy(dx, dy) {
      camera.matrixWorld.extractBasis(cX, cY, cZ);
      var k = 2 * camT.r * Math.tan(camera.fov * Math.PI / 360) / window.innerHeight;
      camT.tx += (-dx * cX.x + dy * cY.x) * k; camT.ty += (-dx * cX.y + dy * cY.y) * k; camT.tz += (-dx * cX.z + dy * cY.z) * k;
    }
    function endPointer(e) {
      clearTimeout(holdTimer);
      pointers.delete(e.pointerId); if (pointers.size < 2) pinch = null;
      if (pointers.size === 0) {
        if (mode === 'orbit' && moved < 5) {
          var now = performance.now();
          if (now - lastTap < 300) setView('iso'); else select(null);
          lastTap = now;
        }
        mode = null; drag = null; canvas.classList.remove('grabbing'); tip.style.opacity = 0;
      } else if (pointers.size === 1) mode = 'orbit';
    }
    canvas.addEventListener('pointerup', endPointer); canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('pointerleave', function () { if (!pointers.size) { hover = null; refreshHL(); tip.style.opacity = 0; canvas.classList.remove('over'); } });
    canvas.addEventListener('wheel', function (e) {
      // inside someone else's page, only zoom after the visitor has clicked the model (so page scrolling still works)
      if (EMBED && document.activeElement !== canvas) { flash('Click the model first to zoom with the scroll wheel'); return; }
      e.preventDefault(); stopSpin();
      camT.r = clamp(camT.r * Math.exp(e.deltaY * 0.0012), R * 0.8, R * 30);
    }, { passive: false });
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape') { select(null); isolated = null; refreshVis(); } });

    /* ---------------- controls wiring ---------------- */
    var slider = $('#ex'), pct = $('#pct');
    slider.addEventListener('input', function () { var v = slider.value / 100; staggerT.forEach(clearTimeout); parts.forEach(function (p) { p.exT = v; }); ensureFit(); });
    // explode in layers: outer / top parts lift first, inner parts follow; assembling runs the other way round
    var staggerT = [];
    var layerOrder = parts.map(function (p) {
      var c = p.center.clone().add(p.dir); return { p: p, k: p.dir.lengthSq() < 1e-12 ? -1e9 : c.y * 2 + c.distanceTo(CENTER) };
    }).sort(function (a, b) { return b.k - a.k; }).map(function (x) { return x.p; });
    function staggered(target, reverse) {
      staggerT.forEach(clearTimeout); staggerT = [];
      var list = reverse ? layerOrder.slice().reverse() : layerOrder, step = cfg.explodeStagger !== undefined ? cfg.explodeStagger : Math.min(90, 900 / Math.max(list.length, 1));
      list.forEach(function (p, i) {
        if (!step || !i) { p.exT = target; return; }
        staggerT.push(setTimeout(function () { p.exT = target; }, i * step));
      });
    }
    // aim at the middle of the exploded stack, not the assembled product, so lifted layers stay in frame
    function explodedMidY() {
      var lo = Infinity, hi = -Infinity;
      parts.forEach(function (p) { if (!p.node.visible) return; lo = Math.min(lo, p.center.y - p.size.y / 2 + p.dir.y); hi = Math.max(hi, p.center.y + p.size.y / 2 + p.dir.y); });
      return isFinite(lo) ? (lo + hi) / 2 : CENTER.y;
    }
    $('#bExplode').onclick = function () {
      staggered(1, false); slider.value = 100; ensureFit(); setTimeout(ensureFit, 1000);
      camT.ty = Math.max(camT.ty, CENTER.y + (explodedMidY() - CENTER.y) * 0.85 + lift * 0.6);
    };
    $('#bAssemble').onclick = function () { parts.forEach(function (p) { p.userT.set(0, 0, 0); }); staggered(0, true); slider.value = 0; camT.ty = CENTER.y; };
    document.querySelectorAll('[data-view]').forEach(function (b) { b.onclick = function () { setView(b.dataset.view); stopSpin(); }; });
    document.querySelectorAll('[data-scene]').forEach(function (b) { b.onclick = function () { setScene(b.dataset.scene); }; });
    function syncChips() { document.querySelectorAll('[data-t]').forEach(function (b) { b.setAttribute('aria-pressed', state[b.dataset.t] ? 'true' : 'false'); }); }
    document.querySelectorAll('[data-t]').forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.t; state[k] = !state[k];
        if (k === 'dims') dimGroup.visible = state.dims;
        if (k === 'compare') { cmpGroup.visible = state.compare; camT.r = fitDist(); }
        if (k === 'slice') { $('#sliceRow').classList.toggle('hide', !state.slice); updateClip(); measureDock(); }
        syncChips(); applyLook();
      };
    });
    document.querySelectorAll('[data-axis]').forEach(function (b) {
      b.onclick = function () { slice.axis = b.dataset.axis; document.querySelectorAll('[data-axis]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); updateClip(); };
    });
    $('#slicePos').addEventListener('input', function () { slice.pos = this.value / 100; updateClip(); });
    // cfg.cutaway = { axis: 'x' | 'z', pos: 0..1 } sets the starting cut (e.g. 'z' to slice a pump front-to-back through its casing)
    if (cfg.cutaway) {
      if (cfg.cutaway.axis === 'x' || cfg.cutaway.axis === 'z') slice.axis = cfg.cutaway.axis;
      if (typeof cfg.cutaway.pos === 'number') slice.pos = clamp(cfg.cutaway.pos, 0, 1);
      document.querySelectorAll('[data-axis]').forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.axis === slice.axis ? 'true' : 'false'); });
      $('#slicePos').value = Math.round(slice.pos * 100); updateClip();
    }

    function togglePanel(btn, panel, other, otherBtn, allowed) {
      if (!allowed) { btn.classList.add('hide'); panel.classList.add('hide'); return; }
      btn.onclick = function () {
        var show = panel.classList.contains('hide');
        panel.classList.toggle('hide', !show); btn.setAttribute('aria-pressed', show ? 'true' : 'false');
        if (show && window.innerWidth <= 820) { other.classList.add('hide'); otherBtn.setAttribute('aria-pressed', 'false'); }
        resize();
      };
    }
    togglePanel($('#tglParts'), $('#parts'), $('#info'), $('#tglInfo'), F.partsList);
    togglePanel($('#tglInfo'), $('#info'), $('#parts'), $('#tglParts'), F.info);
    var startCompact = window.innerWidth <= 820 || (EMBED && window.innerWidth < 1100) || cfg.panels === 'closed';
    if (startCompact) { ['#parts', '#info'].forEach(function (q) { $(q).classList.add('hide'); }); $('#tglParts').setAttribute('aria-pressed', 'false'); $('#tglInfo').setAttribute('aria-pressed', 'false'); }
    $('#tglLite').setAttribute('aria-pressed', LITE ? 'true' : 'false');
    $('#tglLite').onclick = function () { setLite(!LITE); };

    /* ---------------- layout ---------------- */
    function measureDock() { document.documentElement.style.setProperty('--dockH', (($('#dock').offsetHeight) || 140) + 'px'); resize(); }
    function resize() {
      var w = window.innerWidth, h = window.innerHeight;
      renderer.setSize(w, h, false); camera.aspect = w / h;
      var desk = w > 820, lw = desk && !$('#parts').classList.contains('hide') ? 252 : 0, rw = desk && !$('#info').classList.contains('hide') ? 302 : 0;
      var dockH = ($('#dock').offsetHeight || 140) + 12;
      camera.setViewOffset(w, h, -(lw - rw) / 2, (dockH - 56) / 2, w, h); camera.updateProjectionMatrix();
    }
    window.addEventListener('resize', measureDock);

    /* ---------------- go ---------------- */
    buildList(); renderInfo(); renderSpecs(); setScene(sceneMode); applyLook(); refreshVis(); syncChips(); updateClip(); measureDock();
    cam.r = camT.r = fitDist();
    if (F.autospin && cfg.autoSpin) { state.spin = true; syncChips(); }
    if (missing > 0) flash(missing + ' part name(s) in product.json were not found in the model', 6);
    else flash(EMBED ? 'Drag to rotate · hold a part to pull it out · click, then scroll to zoom' : 'Drag to rotate · press and hold a part to pull it out · scroll / pinch to zoom', 5);

    var last = performance.now(), frames = 0, failures = 0, lost = false, lastPct = -1;
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; showStatus('Your device ran out of graphics memory', 'Lite mode lowers the quality so the 3D view runs smoothly.', true); });
    function frame(now) {
      requestAnimationFrame(frame);
      if (lost) return;
      try { step(now); frames++; if (frames === 2) loadEl.classList.add('hide'); }
      catch (err) { failures++; if (window.console) console.error(err); if (failures > 3) { lost = true; showStatus('Something went wrong drawing the 3D view', esc(err.message), true); } }
    }
    function step(now) {
      var dt = clamp((now - last) / 1000, 0, 0.05); last = now;
      var k = 1 - Math.exp(-dt * 8);
      parts.forEach(function (p) {
        p.ex += (p.exT - p.ex) * k; if (Math.abs(p.exT - p.ex) < 1e-4) p.ex = p.exT;
        if (!(drag && drag.part === p)) p.user.lerp(p.userT, k);
      });
      if (state.animate) spins.forEach(function (s2) { s2.node.rotateOnAxis(s2.axis, s2.speed * dt); });
      updateFlow(dt, meanEx());
      if (state.spin) camT.theta += dt * 0.35;
      applyPositions();
      camT.ty = CENTER.y + lift * 0.6 + (camT.ty - CENTER.y - lastLift * 0.6); lastLift = lift;
      updateCamera(dt);
      var mex = meanEx(), ext = 1 + mex * 1.2 + (state.compare ? cmpFit - 1 : 0);
      key.position.set(CENTER.x - R * 3, R * 5, CENTER.z - R * 2.5); key.target.position.copy(CENTER);
      sc.left = -R * 2 * ext; sc.right = R * 2 * ext; sc.top = R * 2 * ext; sc.bottom = -R * 2 * ext; sc.updateProjectionMatrix();
      rim.position.set(R * 3, R * 1.5, R * 4);
      sky.position.copy(camera.position);
      if (dimGroup.visible) dimGroup.children.forEach(function (c) { c.visible = mex < 0.15; });
      if (flashT > 0) { flashT -= dt; if (flashT <= 0) hint.classList.add('gone'); }
      var pc = Math.round(mex * 100); if (pc !== lastPct) { pct.textContent = pc + '%'; lastPct = pc; }
      updateLabels();
      contactMat.opacity = contactBase * (1 - 0.35 * mex);
      draw();
      watchPost(dt);
    }
    requestAnimationFrame(frame);
    setTimeout(function () { if (frames < 2 && !lost) showStatus('The 3D view is taking too long to start', 'Your device may be struggling. Lite mode should fix it.', true); }, 15000);

    // test / integration hook
    /* ---------------- step-by-step guide ---------------- */
    // cfg.guide = [{ title, text, parts: [node names taken out at this step], focus: node, view: 'iso'|'front'|'side'|'top' }]
    if (GUIDE) {
      var byKey = {}; parts.forEach(function (p) { byKey[p.key] = p; });
      var gBox = $('#guide'), gi = -1;
      var showStep = function (i) {
        gi = Math.max(0, Math.min(GUIDE.length - 1, i));
        var out = {};
        for (var k = 0; k <= gi; k++) (GUIDE[k].parts || []).forEach(function (n) { out[n] = 1; });
        parts.forEach(function (p) { p.exT = out[p.key] ? 1 : 0; p.userT.set(0, 0, 0); });
        isolated = null; refreshVis();
        slider.value = Math.round(meanT() * 100);
        var st = GUIDE[gi];
        if (st.view) setView(st.view); else ensureFit();
        var up = 0; parts.forEach(function (p) { if (p.exT > 0.5) up = Math.max(up, p.dir.y); });
        camT.ty = CENTER.y + up * 0.4;            // keep lifted parts in frame
        [500, 1100, 1800].forEach(function (t) { setTimeout(function () { if (gi >= 0) ensureFit(); }, t); });   // re-fit while parts fly out
        select(st.focus && byKey[st.focus] ? byKey[st.focus] : null);
        $('#gStep').textContent = 'Step ' + (gi + 1) + ' of ' + GUIDE.length;
        $('#gTitle').textContent = st.title || '';
        $('#gText').textContent = st.text || '';
        $('#gPrev').disabled = gi === 0;
        $('#gNext').textContent = gi === GUIDE.length - 1 ? 'Finish' : 'Next';
        if (gBox.classList.contains('hide') && window.innerWidth > 820) {   // on desktop the guide takes the parts-list spot
          partsWasOpen = !$('#parts').classList.contains('hide');
          $('#parts').classList.add('hide'); $('#tglParts').setAttribute('aria-pressed', 'false'); resize();
        }
        gBox.classList.remove('hide'); hint.classList.add('gone'); stopSpin();
      };
      var partsWasOpen = false;
      var exitGuide = function () {
        gi = -1; gBox.classList.add('hide');
        if (partsWasOpen) { $('#parts').classList.remove('hide'); $('#tglParts').setAttribute('aria-pressed', 'true'); partsWasOpen = false; resize(); }
      };
      $('#bGuide').onclick = function () { showStep(0); };
      $('#gPrev').onclick = function () { showStep(gi - 1); };
      $('#gNext').onclick = function () { if (gi >= GUIDE.length - 1) exitGuide(); else showStep(gi + 1); };
      $('#gExit').onclick = exitGuide;
      window.addEventListener('keydown', function (e) {
        if (gi < 0) return;
        if (e.key === 'ArrowRight') $('#gNext').click();
        else if (e.key === 'ArrowLeft' && gi > 0) showStep(gi - 1);
        else if (e.key === 'Escape') exitGuide();
      });
      window.__guide = { show: showStep, exit: exitGuide, steps: GUIDE.length };
    }

    /* ---------------- AR: view it in your room (phones and tablets) ---------------- */
    // Uses Google's <model-viewer>: WebXR or Scene Viewer on Android, Quick Look on iPhone/iPad.
    // The model must be in real-world scale; non-metre models skip Scene Viewer (it ignores scaling).
    var bAR = $('#bAR');
    var mobileAR = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (F.ar && bAR && (mobileAR || /[#&]ar\b/.test(location.hash))) {
      var arUnit = cfg.scale || UNIT[cfg.units || 'm'] || 1, mv = null, modelURL = null;
      var prepAR = function () {
        if (mv) return;
        if (window.MODEL_B64) {
          var bin = atob(window.MODEL_B64), u8 = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          modelURL = URL.createObjectURL(new Blob([u8], { type: 'model/gltf-binary' }));
        } else modelURL = new URL(cfg.model, location.href).href;
        mv = document.createElement('model-viewer');
        mv.setAttribute('src', modelURL);
        mv.setAttribute('ar', '');
        mv.setAttribute('ar-scale', 'fixed');
        mv.setAttribute('loading', 'eager');
        mv.setAttribute('ar-modes', (arUnit === 1 && !window.MODEL_B64) ? 'webxr scene-viewer quick-look' : 'webxr quick-look');
        if (arUnit !== 1) mv.setAttribute('scale', arUnit + ' ' + arUnit + ' ' + arUnit);
        mv.setAttribute('aria-hidden', 'true');
        mv.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
        document.body.appendChild(mv);
        if (!(window.customElements && customElements.get('model-viewer'))) {
          var sc = document.createElement('script'); sc.type = 'module';
          sc.src = 'https://cdn.jsdelivr.net/npm/@google/model-viewer@3.5.0/dist/model-viewer.min.js';
          document.head.appendChild(sc);
        }
      };
      bAR.classList.remove('hide');
      setTimeout(prepAR, 1500);            // load in the background so the tap can open AR straight away
      bAR.onclick = function () {
        prepAR();
        if (mv && mv.canActivateAR) mv.activateAR();
        else flash(mv && mv.loaded === false ? 'Getting AR ready, tap again in a moment' : 'AR is not available on this device or browser', 3);
      };
    }

    /* ---------------- desktop post-processing: ambient occlusion, glow, depth of field ---------------- */
    // Loaded only on desktop, after the model is up. If anything fails or the computer is too slow, it quietly
    // falls back to the normal render. cfg.post = false turns it off; cfg.ao / cfg.bloom tune strength (0 = off).
    var post = null, postDead = false, postSlow = false;
    var touchy = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var glowOn = false;
    function checkGlow() {
      glowOn = allMats.some(function (m) { return m.emissive && m.userData.baseEI * Math.max(m.emissive.r, m.emissive.g, m.emissive.b) > 0.25 && m.userData.baseEmissive === m.emissive.getHex(); });
    }
    window.__checkGlow = checkGlow;
    function exBase() {
      var sc0 = document.querySelector('script[src*="examples/js/loaders/GLTFLoader"]');
      return sc0 ? sc0.getAttribute('src').replace(/loaders\/GLTFLoader\.js.*$/, '') : 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/';
    }
    function loadSeq(urls, done) {
      var i = 0;
      (function next() {
        if (i >= urls.length) return done(true);
        var el = document.createElement('script'); el.src = urls[i++]; el.onload = next; el.onerror = function () { done(false); };
        document.head.appendChild(el);
      })();
    }
    function initPost() {
      if (!renderer.capabilities.isWebGL2 || !THREE.SSAOPass || !THREE.UnrealBloomPass || !THREE.WebGLMultisampleRenderTarget) return;
      var sz = renderer.getDrawingBufferSize(new THREE.Vector2()), W = sz.x, H = sz.y;
      var rt = new THREE.WebGLMultisampleRenderTarget(W, H, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, stencilBuffer: true });   // stencil => 24-bit depth (16-bit z-fights)
      rt.samples = 4;
      var ssao = new THREE.SSAOPass(scene, camera, Math.ceil(W / 2), Math.ceil(H / 2));
      ssao.normalRenderTarget.depthTexture.type = THREE.UnsignedIntType;   // 24-bit depth: no banding on big scenes
      ssao.kernelRadius = R * 0.07;
      var span = camera.far - camera.near; ssao.minDistance = R * 0.003 / span; ssao.maxDistance = R * 0.22 / span;
      var bloom = new THREE.UnrealBloomPass(new THREE.Vector2(Math.ceil(W / 2), Math.ceil(H / 2)), 0.9, 0.5, 0.0);
      try { bloom.compositeMaterial.uniforms.bloomFactors.value = [1.0, 0.85, 0.5, 0.0, 0.0]; } catch (e) {}   // tight glow; the widest blur levels make a blocky haze
      // selective glow: only glowing materials are drawn into this target (everything else black), then blurred
      var glowRT = new THREE.WebGLRenderTarget(Math.ceil(W / 2), Math.ceil(H / 2), { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      var comp = new THREE.ShaderMaterial({
        uniforms: { tColor: { value: rt.texture }, tBloom: { value: bloom.renderTargetsHorizontal[0].texture }, bloomAmt: { value: 0 }, tAO: { value: ssao.blurRenderTarget.texture }, tDepth: { value: ssao.normalRenderTarget.depthTexture },
          aoAmt: { value: 0 }, dof: { value: 0 }, focus: { value: 1 }, keep: { value: 0 }, near: { value: camera.near }, far: { value: camera.far }, px: { value: new THREE.Vector2(1 / W, 1 / H) } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: [
          '#include <packing>',
          'uniform sampler2D tColor, tAO, tDepth, tBloom; uniform float bloomAmt, aoAmt, dof, focus, keep, near, far; uniform vec2 px; varying vec2 vUv;',
          'vec3 col(vec2 uv){ return texture2D(tColor, uv).rgb * mix(1.0, texture2D(tAO, uv).r, aoAmt); }',
          'float dist(vec2 uv){ return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, near, far); }',
          'float blurAt(vec2 uv){ return clamp(max(abs(dist(uv) - focus) - keep, 0.0) / focus * 2.5, 0.0, 1.0) * dof * 8.0; }',
          'void main(){',
          '  vec3 c = col(vUv);',
          '  if (dof > 0.0) {',
          '    float coc = blurAt(vUv);',
          '    if (coc > 0.6) { vec3 acc = c; float n = 1.0;',
          '      for (int i = 1; i < 24; i++) { float a = float(i) * 2.39996; float r = sqrt(float(i) / 24.0) * coc;',
          '        vec2 uv = vUv + vec2(cos(a), sin(a)) * r * px; float w = step(coc - 2.0, blurAt(uv)) + 0.05; acc += col(uv) * w; n += w; }',
          '      c = acc / n; }',
          '  }',
          '  c += max(texture2D(tBloom, vUv).rgb - 0.012, 0.0) * bloomAmt;',   // drop the faint 8-bit tail (shows as blocky haze on dark backgrounds)
          '  gl_FragColor = linearToOutputTexel(vec4(c, 1.0));',
          '}'].join('\n'),
        depthTest: false, depthWrite: false, toneMapped: false
      });
      var qScene = new THREE.Scene(), qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), comp);
      q.frustumCulled = false; qScene.add(q);
      post = { rt: rt, glowRT: glowRT, black: new THREE.MeshBasicMaterial({ color: 0x000000 }), ssao: ssao, bloom: bloom, comp: comp, qScene: qScene, qCam: qCam, W: W, H: H, slow: 0, n: 0, t0: performance.now() };
      checkGlow();
    }
    function postResize() {
      if (!post) return;
      var sz = renderer.getDrawingBufferSize(new THREE.Vector2());
      if (sz.x === post.W && sz.y === post.H) return;
      post.W = sz.x; post.H = sz.y; post.rt.setSize(sz.x, sz.y); post.ssao.setSize(Math.ceil(sz.x / 2), Math.ceil(sz.y / 2));
      post.bloom.setSize(Math.ceil(sz.x / 2), Math.ceil(sz.y / 2)); post.glowRT.setSize(Math.ceil(sz.x / 2), Math.ceil(sz.y / 2)); post.comp.uniforms.px.value.set(1 / sz.x, 1 / sz.y);
    }
    function draw(o) {
      o = o || {};
      if (!post || postDead || (postSlow && !o.still)) { renderer.render(scene, camera); return; }
      try {
        postResize();
        var aoOn = (cfg.ao !== 0) && !state.xray && !state.wire && !state.slice, dof = meanEx() > 0.2 ? 0 : (o.dof || 0);   // blur only suits assembled hero shots
        var bloomOn = glowOn && cfg.bloom !== 0 && !LOOKS[sceneMode].light;   // glow reads best (and only makes sense) in the dark scenes
        renderer.setRenderTarget(post.rt); renderer.clear(); renderer.render(scene, camera);
        if (aoOn || dof) {
          var u = post.ssao.ssaoMaterial.uniforms;
          u.cameraProjectionMatrix.value.copy(camera.projectionMatrix); u.cameraInverseProjectionMatrix.value.copy(camera.projectionMatrixInverse);
          u.cameraNear.value = camera.near; u.cameraFar.value = camera.far;
          post.ssao.overrideVisibility(); post.ssao.renderOverride(renderer, post.ssao.normalMaterial, post.ssao.normalRenderTarget, 0x7777ff, 1.0); post.ssao.restoreVisibility();
        }
        if (aoOn) {
          var su = post.ssao.ssaoMaterial.uniforms; su.kernelRadius.value = post.ssao.kernelRadius; su.minDistance.value = post.ssao.minDistance; su.maxDistance.value = post.ssao.maxDistance;
          post.ssao.renderPass(renderer, post.ssao.ssaoMaterial, post.ssao.ssaoRenderTarget);
          post.ssao.renderPass(renderer, post.ssao.blurMaterial, post.ssao.blurRenderTarget);
        }
        if (bloomOn) {
          // draw only the glowing materials (others in black so they still hide what's behind them), blur that, add it on top
          var swapped = [], hid = [];
          scene.traverse(function (o) {
            if (o === sky || o === floor || o === contact) { if (o.visible) { o.visible = false; hid.push(o); } return; }
            if (!o.isMesh || o.isInstancedMesh) return;
            var glows = asArr(o.material).some(function (m) { return m.emissive && m.userData && m.userData.baseEI !== undefined && m.userData.baseEI * Math.max(m.emissive.r, m.emissive.g, m.emissive.b) > 0.25 && m.userData.baseEmissive === m.emissive.getHex(); });
            if (!glows) { swapped.push([o, o.material]); o.material = post.black; }
          });
          var bg = scene.background; scene.background = null;
          var cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
          renderer.setRenderTarget(post.glowRT); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera); renderer.setClearColor(cc, ca);
          scene.background = bg;
          swapped.forEach(function (x) { x[0].material = x[1]; }); hid.forEach(function (o) { o.visible = true; });
          post.bloom.render(renderer, null, post.glowRT, 0, false);
        }
        var cu = post.comp.uniforms;
        cu.aoAmt.value = aoOn ? 0.75 * (cfg.ao || 1) : 0; cu.bloomAmt.value = bloomOn ? 1.1 * (cfg.bloom || 1) : 0; cu.dof.value = dof; cu.near.value = camera.near; cu.far.value = camera.far;
        var fp = selected ? selected.node.getWorldPosition(new THREE.Vector3()) : null;
        cu.focus.value = fp ? camera.position.distanceTo(fp) : cam.r; cu.keep.value = R * 0.55;
        renderer.setRenderTarget(null); renderer.render(post.qScene, post.qCam);
      } catch (err) {
        postDead = true; renderer.setRenderTarget(null); renderer.render(scene, camera);
        if (window.console) console.warn('Post-processing switched off:', err);
      }
    }
    // if the extra effects make this computer drop below ~30 fps, turn them off for good
    function watchPost() {
      if (!post || postDead || postSlow || document.hidden) return;
      var now = performance.now(), d = now - (post.last || now); post.last = now;
      if (d > 250) return;                       // tab was in the background
      post.n++; post.slow += d > 34 ? 1 : 0;
      if (post.n >= 120) { if (post.slow > 70) { postSlow = true; if (window.console) console.info('Live effects off: frame rate too low (still images keep them)'); } post.n = 0; post.slow = 0; }
    }
    if (!LITE && !touchy && cfg.post !== false && window.innerWidth > 820) {
      setTimeout(function () {
        var b = exBase();
        loadSeq([b + 'postprocessing/Pass.js', b + 'shaders/CopyShader.js', b + 'math/SimplexNoise.js', b + 'shaders/SSAOShader.js', b + 'postprocessing/SSAOPass.js',
          b + 'shaders/LuminosityHighPassShader.js', b + 'postprocessing/UnrealBloomPass.js'], function (ok) {
          if (!ok) return;
          try { initPost(); } catch (err) { post = null; if (window.console) console.warn('Post-processing unavailable:', err); }
        });
      }, 600);
    }
    window.__post = function () { return { on: !!post && !postDead, live: !!post && !postDead && !postSlow, glow: glowOn }; };

    // still image: render one frame and grab it (used for client renders). Shift+P downloads a PNG.
    // opts.dof: soft background/foreground blur for hero stills (0 = off, 1 = normal, 2 = strong); focus = selected part or product centre
    function snapshot(opts) { opts = opts || {}; draw({ dof: opts.dof || 0, still: true }); return renderer.domElement.toDataURL('image/png'); }
    window.addEventListener('keydown', function (e) {
      if (e.shiftKey && (e.key === 'P' || e.key === 'p') && !/INPUT|TEXTAREA/.test((e.target && e.target.tagName) || '')) {
        var a = document.createElement('a'); a.href = snapshot();
        a.download = String(cfg.title || 'product').replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '-' + Date.now() + '.png';
        document.body.appendChild(a); a.click(); a.remove();
      }
    });
    window.__viewer = { parts: parts, state: state, camT: camT, select: select, setScene: setScene, setView: setView, size: SIZE, config: cfg, features: F, snapshot: snapshot };
  }
}

boot();
})();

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
  starter:  { explode: 1, drag: 1, labels: 1, partsList: 1, info: 1, specs: 0, xray: 0, wire: 0, cutaway: 0, dims: 0, compare: 0, paint: 0, animate: 0, autospin: 1, ar: 0, guide: 0, bom: 0, share: 0, maxParts: 8,   scenes: ['studio', 'light'] },
  standard: { explode: 1, drag: 1, labels: 1, partsList: 1, info: 1, specs: 1, xray: 1, wire: 1, cutaway: 0, dims: 1, compare: 0, paint: 0, animate: 0, autospin: 1, ar: 1, guide: 0, bom: 1, share: 1, maxParts: 20,  scenes: ['showroom', 'studio', 'light'] },
  pro:      { explode: 1, drag: 1, labels: 1, partsList: 1, info: 1, specs: 1, xray: 1, wire: 1, cutaway: 1, dims: 1, compare: 1, paint: 1, animate: 1, autospin: 1, ar: 1, guide: 1, bom: 1, share: 1, maxParts: 999, scenes: ['showroom', 'blueprint', 'sunset', 'studio', 'light', 'day'] }
};
var SCENE_NAMES = { showroom: 'Showroom', blueprint: 'Blueprint', sunset: 'Sunset', studio: 'Studio', light: 'White', day: 'Outdoor', night: 'Night' };
var LOOKS = {
  showroom:  { top: 0xeceded, bot: 0xcfd1d4, floor: 0xe4e5e7, key: 1.35, keyC: 0xfffaf4, hemi: 0.6, env: 1.0, exp: 1.0, rim: 0.45, rimC: 0xfff0e0, light: true, glow: 0xffffff, glowI: 0.12, pat: 'pool' },
  blueprint: { top: 0x0a2747, bot: 0x12416e, floor: 0x113b63, key: 1.5, keyC: 0xe6f1ff, hemi: 0.45, env: 0.85, exp: 1.05, rim: 0.9, rimC: 0x7fd3ff, light: false, glow: 0x3fa9ff, glowI: 0.35, pat: 'grid' },
  sunset:    { top: 0x1c1240, bot: 0x6b2b5e, floor: 0x24163f, key: 1.5, keyC: 0xffd2b0, hemi: 0.35, env: 0.8, exp: 1.05, rim: 1.4, rimC: 0xff7a59, light: false, glow: 0xff7a45, glowI: 0.9, pat: 'pool' },
  studio: { glow: 0x5a7fa8, glowI: 0.25, pat: 'pool', top: 0x1b2633, bot: 0x05080c, floor: 0x1b232d, key: 1.7, keyC: 0xffffff, hemi: 0.35, env: 0.9, exp: 1.0, rim: 0.7, rimC: 0x9cc4ff, light: false },
  light:  { glow: 0xffffff, glowI: 0.0, pat: 'none', top: 0xf5f7f9, bot: 0xd6dbe1, floor: 0xf2f4f6, key: 1.25, keyC: 0xffffff, hemi: 0.75, env: 1.0, exp: 1.0, rim: 0.3, rimC: 0xffffff, light: true },
  day:    { glow: 0xfff0d0, glowI: 0.5, pat: 'none', top: 0x5b8fd0, bot: 0xd9e5ef, floor: 0x9b9d9e, key: 2.2, keyC: 0xfffaf2, hemi: 0.45, env: 0.8, exp: 0.95, rim: 0.35, rimC: 0xbcd6ff, light: true },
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
  // button text: "accentText", else white or near-black, whichever reads better on the accent colour (21 Dec 2026)
  (function () {
    var ink = cfg.accentText, m = /^#([0-9a-f]{6})$/i.exec(cfg.accent || '');
    if (!ink && m) { var c = [0, 2, 4].map(function (i) { var v = parseInt(m[1].substr(i, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
      ink = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 0.26 ? '#1b1200' : '#ffffff'; }
    if (ink) document.documentElement.style.setProperty('--accInk', ink);
    // small accent-coloured words on the dark panels (28 Dec 2026): lightened step by step until they read well (contrast 4.6 or more), whatever the client's colour is
    if (m) { var L = function (a) { return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; }, lin = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      var rgb = [0, 2, 4].map(function (i) { return parseInt(m[1].substr(i, 2), 16); }), bgL = L([lin(56), lin(61), lin(68)]);
      for (var k = 0; k < 40 && (L(rgb.map(lin)) + 0.05) / (bgL + 0.05) < 4.6; k++) rgb = rgb.map(function (v) { return v + (255 - v) * 0.06; });
      document.documentElement.style.setProperty('--accTxt', 'rgb(' + rgb.map(Math.round).join(',') + ')'); }
  })();

  // the ready-made parts enquiry (28 Dec 2026: also asks for the machine's serial number and how many are needed; pump and machine makers need the serial number to find the right version)
  var ORD = (cfg.enquiry && cfg.enquiry.orderRef) || '';
  var ENQ = (cfg.enquiry && cfg.enquiry.label) || 'Enquire';   // enquiry.label: e.g. "Get a quote" for US makers (29 Dec 2026)
  function mailto(subject, body) { return 'mailto:' + cfg.enquiry.email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body); }
  function enquiryHref(list) {
    if (!cfg.enquiry || !cfg.enquiry.email) return '';
    var one = list.length === 1, nm = function (p) { return (p.partNo ? p.partNo + '  ' : '') + (p.kit && p.listName ? p.listName : p.name) + (p.partNo ? '' : ' (for ' + ORD + ')'); };
    var body = 'Hello,\n\nPlease send price and availability for:\n\n' + list.map(function (p) { return '- ' + nm(p) + (p.qty > 1 ? '  (' + p.qty + ' in this machine)' : '') + (one ? '' : '   How many: '); }).join('\n') +
      (one ? '\n\nHow many do you need: ' : '\n') + '\n\nMachine: ' + (cfg.title || '') + '\nSerial number (on the nameplate, if you have it): \n\nCompany: \nName: \nPhone: \n';
    return mailto((cfg.enquiry.subject || 'Spare parts enquiry') + (one ? ': ' + (list[0].partNo || list[0].name) : ''), body);
  }

  /* ---------------- renderer, scene, camera ---------------- */
  var canvas = $('#c'), renderer = null;
  try { renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' }); } catch (e) {}
  if (!renderer) { no3D(); return; }
  // this computer or browser can't show 3D (28 Dec 2026): say so in plain words and still offer the parts list and the enquiry
  function no3D() {
    loadEl.classList.add('hide'); ['#dock', '#parts', '#info', '#guide', '.tb'].forEach(function (q) { var o = $(q); if (o) o.classList.add('hide'); });
    var rows = [], seen = {};
    if (F.bom) (cfg.parts || []).forEach(function (d) { if (!d.partNo && (!ORD || d.example)) return; var name = d.listName || String(d.name || d.node).replace(/\s*\((left|right)\)\s*$/i, ''), k = (d.partNo || name);
      if (seen[k]) { if (!d.kit) seen[k].qty += d.qty || 1; return; } rows.push(seen[k] = { partNo: d.partNo || '', name: name, qty: d.qty || 1 }); });
    statusEl.className = 'no3d'; statusEl.innerHTML = '<b>This browser can\u2019t show the 3D view</b><p>3D graphics are switched off or not supported here. Try Chrome, Edge or Safari, or open this page on a phone.' + (rows.length ? ' The parts list still works:' : '') + '</p>' +
      (rows.length ? '<div class="n3l"><table class="kv">' + rows.map(function (p) { return '<tr><td>' + (p.partNo ? '<b>' + esc(p.partNo) + '</b>' : 'for ' + esc(ORD)) + '</td><td>' + esc(p.name) + '</td><td>' + (cfg.enquiry && cfg.enquiry.email ? '<a class="lnk" target="_blank" rel="noopener" href="' + esc(enquiryHref([p])) + '">' + esc(ENQ) + '</a>' : '') + '</td></tr>'; }).join('') + '</table></div>' : '');
    window.__no3d = true;
  }
  var PR = LITE ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(PR);
  renderer.outputEncoding = THREE.sRGBEncoding;
  // colour (22 Dec 2026): Khronos PBR Neutral keeps a product's real base and brand colours (the ACES film curve used before washed them out).
  // Because it does, backgrounds must be neutral themselves: a warm floor + warm light turns peachy.
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',
    'vec3 CustomToneMapping( vec3 color ) { color *= toneMappingExposure; float x = min(color.r, min(color.g, color.b)); float o = x < 0.08 ? x - 6.25 * x * x : 0.04; color -= o;' +
    ' float p = max(color.r, max(color.g, color.b)); if (p < 0.76) return color; float d = 0.24; float np = 1.0 - d * d / (p + d - 0.76); color *= np / p;' +
    ' float g = 1.0 - 1.0 / (0.15 * (p - np) + 1.0); return mix(color, vec3(np), g); }');
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.shadowMap.enabled = !LITE;
  renderer.shadowMap.type = THREE.PCFShadowMap;   // PCF + radius below = soft, wide shadow edges
  renderer.localClippingEnabled = true;

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(24 /* about a 55 mm lens; was 34 until 22 Dec 2026 */, 1, 0.01, 1000);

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
  key.shadow.mapSize.set(LITE ? 512 : 2048, LITE ? 512 : 2048); key.shadow.radius = LITE ? 1 : 3;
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
    key.shadow.bias = -0.0012; key.shadow.normalBias = R * 0.004;

    // materials: one copy per mesh so highlighting one part never lights another
    var allMats = [];
    root.traverse(function (o) {
      if (!o.isMesh) return;
      o.castShadow = !LITE; o.receiveShadow = !LITE && cfg.selfShadow !== false;   // selfShadow: false for shiny metal: a hard shadow edge across a bright highlight looks torn
      o.material = Array.isArray(o.material) ? o.material.map(cloneMat) : cloneMat(o.material);
    });
    function cloneMat(m) {
      var c = m.clone();
      c.userData = { baseOpacity: c.opacity, baseTransparent: c.transparent, baseDepthWrite: c.depthWrite,
        baseEmissive: c.emissive ? c.emissive.getHex() : 0, baseEI: c.emissiveIntensity || 1, name: m.name || '' };
      c.side = THREE.DoubleSide;
      if (c.isMeshStandardMaterial) {
        c.userData.hl = { value: 0 }; c.userData.hlC = { value: new THREE.Color() }; c.userData.hlF = { value: 0.13 }; c.userData.hlR = { value: 1.3 };
        c.onBeforeCompile = function (sh) { sh.uniforms.hlAmt = c.userData.hl; sh.uniforms.hlCol = c.userData.hlC; sh.uniforms.hlFlat = c.userData.hlF; sh.uniforms.hlRim = c.userData.hlR;
          sh.fragmentShader = 'uniform float hlAmt, hlFlat, hlRim; uniform vec3 hlCol;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>\n float hlF = 1.0 - abs(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += hlCol * hlAmt * (hlFlat + hlRim * hlF * hlF * (hlRim > 1.0 ? 1.0 : hlF));'); };
      }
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
      var p = { id: 'p' + i, key: d.node || n.name, node: n, name: d.name || n.name || ('Part ' + (i + 1)), cat: d.category || 'Parts', desc: d.description || '', partNo: d.partNo || '', qty: d.qty || 1, listName: d.listName || '', words: d.words || '', sold: d.sold || '', orderQty: d.orderQty || 0, details: d.details || [], hideSize: !!d.hideSize, example: !!d.example, noCap: d.sectionCap === false || d.noCut === true, noCut: d.noCut || false, wholeMats: d.wholeMaterials || null, metal: !!d.sectionMetal, kit: !!d.kit,
        shell: !!d.shell, dir: dir, ex: 0, exT: 0, user: new THREE.Vector3(), userT: new THREE.Vector3(), gh: 0, ghT: 0,
        origWorld: n.getWorldPosition(new THREE.Vector3()), center: ctr, size: sz, mats: [], meshes: [], hidden: false, lvl: 0 };
      parts.push(p);
    });
    parts.forEach(function (p) {
      p.node.traverse(function (o) { if (o.isMesh) meshPart.set(o, p); });
    });
    meshPart.forEach(function (p, mesh) { p.meshes.push(mesh); asArr(mesh.material).forEach(function (m) { if (p.mats.indexOf(m) < 0) p.mats.push(m); }); });
    // keep only meshes that belong to the deepest part (a mesh in a nested part belongs to the inner part)
    parts.forEach(function (p) { p.meshes = p.meshes.filter(function (m) { return meshPart.get(m) === p; }); });

    // cfg.sizeLabel = another heading for that size. noCut on a part = it stays whole in Cutaway (e.g. a rod): true = always, "z" or "x" = only in that cut direction (a shaft: whole along its length, cut across); sectionMetal: true = painted metal, cut face in steel grey
    // size shown in Info and Dimensions: parts with "example": true (added only to show how it works) are not measured
    var MBOX = box, MSIZE = SIZE;
    if ((cfg.parts || []).some(function (q) { return q.example; })) {
      MBOX = new THREE.Box3(); cfg.parts.forEach(function (q) { var n = !q.example && findNode(q.node); if (n) MBOX.union(new THREE.Box3().setFromObject(n)); });
      MSIZE = MBOX.getSize(new THREE.Vector3());
    }

    /* ---------------- spin animations ---------------- */
    var spins = (cfg.spin || []).map(function (a) {
      var n = findNode(a.node); if (!n) return null;
      var c = new THREE.Box3().setFromObject(n).getCenter(new THREE.Vector3()); n.worldToLocal(c);
      if (a.pivot) c.set(a.pivot[0], a.pivot[1], a.pivot[2]);
      var piv = new THREE.Object3D(); piv.position.copy(c);
      n.children.slice().forEach(function (ch) { ch.position.sub(c); piv.add(ch); });
      n.add(piv);
      return { node: piv, axis: V3(a.axis ? a.axis[0] : 0, a.axis ? a.axis[1] : 1, a.axis ? a.axis[2] : 0).normalize(), speed: (a.speed || 1) * Math.PI * 2,
        swing: a.swing ? a.swing * Math.PI / 180 : 0, move: a.move ? V3(a.move[0], a.move[1], a.move[2]) : null, base: piv.position.clone(),
        wave: a.wave || null, stretch: a.stretch ? V3(a.stretch[0], a.stretch[1], a.stretch[2]) : null, phase: (a.phase || 0) * Math.PI / 180, period: a.period || 0 };
    }).filter(Boolean);
    // Open/close cycle for valves and other back-and-forth motion (Animate): spin entries with "swing" (degrees) turn by that angle
    // and back, entries with "move" [x,y,z] slide by that offset and back. cfg.cycle = { period: seconds (default 6) }.
    // The cycle: open, close, stay closed, open again. cycClosed (0 = open, 1 = closed) also gates a flow with "gate".
    // cfg.cycle.button = { close: 'Close valve', open: 'Open valve', closedText, openText } adds a button that opens/closes it by hand
    // (a quarter turn in about 1 s) with a status line; Animate still loops on its own.
    // Pump strokes (added 15 Dec 2026, diaphragm pump demo): a spin entry with "wave": "sine" moves ("move") or turns ("swing") back and forth
    // around its rest position (offset = move * sin), "wave": "pulse" only on the positive half (offset = move * max(0, sin)), e.g. check
    // balls that lift on one stroke and sit on the other. "phase" in degrees shifts it, "period" in seconds (default cfg.cycle.period).
    // "stretch": [sx,sy,sz] scales the part around its "pivot" by 1 + stretch * wave (a dished diaphragm flexing while its rim stays clamped).
    // Runs only with Animate; with Animate off the parts ease back to rest. Entries without "wave" work as before.
    var wvT = 0, wvA = 0, wvShown = -1;
    var cycVel = 0, extWait = 0, cycT = 0, cycClosed = 0, cycLin = 0, cycManual = null, cycP = (cfg.cycle && cfg.cycle.period) || 6, CB = cfg.cycle && cfg.cycle.button, cycShown = -1;
    function invSmooth(y) { var a = 0, b = 1; for (var i = 0; i < 20; i++) { var m = (a + b) / 2; if (smooth(m) < y) a = m; else b = m; } return a; }
    function smooth(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
    var TRAVEL = (cfg.cycle && cfg.cycle.travel) || 0, EXT = cfg.cycle && cfg.cycle.extend ? V3(cfg.cycle.extend[0], cfg.cycle.extend[1], cfg.cycle.extend[2]).multiplyScalar(s) : null, cycDir = 0, cycPrev = 0;
    if (TRAVEL) cycP = Math.max(cycP, 2 * TRAVEL + 1);
    // Long strokes, e.g. a hydraulic cylinder (template since 26 Dec 2026, first in the Prince sample): cfg.cycle.travel = seconds for one stroke;
    // cfg.cycle.extend = [x,y,z] (model units, like "move") how much longer the product gets: the camera follows. Taken apart, the stroke goes back to 0.
    function cycleTarget() { if (TRAVEL) { var t9 = cycT % cycP, h9 = (cycP - 2 * TRAVEL) / 2; return t9 < TRAVEL ? smooth(t9 / TRAVEL) : t9 < TRAVEL + h9 ? 1 : t9 < 2 * TRAVEL + h9 ? smooth(1 - (t9 - TRAVEL - h9) / TRAVEL) : 0; }
      var q = (cycT % cycP) / cycP; return q < 0.3 ? 0 : q < 0.45 ? smooth((q - 0.3) / 0.15) : q < 0.8 ? 1 : smooth(1 - (q - 0.8) / 0.15); }

    /* ---------------- flow particles (e.g. water through a pump) ---------------- */
    // cfg.flow = { paths: [[[x,y,z], ...], ...] in model units, color, size, speed, count, show: 'cutaway' | 'always' | 'animate' (only while Animate is on),
    //             style: 'liquid' (default: stretched drops) | 'flakes' (tumbling chips) | 'drops' (round see-through droplets, use with spread), colors: ['#hex', ...] (flakes: mixed colours),
    //             opacity (default 0.92), rest (0..1: how visible a 'wave' path stays while its side rests; e.g. 0.25), per path: size and spread multipliers,
    //             flakes only: spread (sideways scatter, model units), splitAt (0..1 along the path where pieces get cut), sizeIn (size before the cut),
    //             pile: { center: [x,y,z], radius: [rx, rz], height, count } (a static heap where the flakes land, e.g. in a bin),
    //             gate: 0..1 (where along the paths a valve sits): past that point the flow shrinks away as the valve closes (see cfg.cycle) }
    // Shown when the inside is visible (Cutaway or X-ray) and the product is assembled.
    // A path can also be an object (added 15 Dec 2026, diaphragm pump): { points: [[x,y,z], ...], color: '#hex' (e.g. air vs liquid),
    //   wave: 'pulse', phase: degrees (it only moves on its stroke while Animate runs, in step with the "wave" spins), still: false (hidden unless Animate) }.
    var flow = null, fM = new THREE.Matrix4();
    if (cfg.flow && cfg.flow.paths && cfg.flow.paths.length) {
      var fdefs = cfg.flow.paths.map(function (q) { return Array.isArray(q) ? { points: q } : q; });
      var fcurves = fdefs.map(function (d) { return new THREE.CatmullRomCurve3(d.points.map(function (q) { return V3(q[0], q[1], q[2]); })); });
      var per = cfg.flow.count || 26, fsz = cfg.flow.size || 0.006;
      var flakes = cfg.flow.style === 'flakes', drops = cfg.flow.style === 'drops';   // 'drops' (added 15 Dec 2026, diaphragm pump): round, see-through droplets with size and sideways scatter, short stretch
      var fmat = flakes
        ? new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0, side: THREE.DoubleSide })   // solid plastic chips, lit like the model
        : new THREE.MeshBasicMaterial({ color: new THREE.Color(cfg.flow.color || '#3fb4ff'), toneMapped: false, transparent: true, opacity: cfg.flow.opacity || 0.92, depthWrite: false });
      var fgeo = flakes ? (function () {   // small irregular flat chip
        var sh = new THREE.Shape(), n = 6;
        for (var j = 0; j < n; j++) { var a = j / n * Math.PI * 2, r = fsz * (0.7 + 0.6 * ((j * 7919) % 10) / 10); j ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(r, 0); }
        return new THREE.ExtrudeGeometry(sh, { depth: fsz * 0.25, bevelEnabled: false });
      })() : new THREE.SphereGeometry(fsz, drops ? 14 : 10, drops ? 10 : 6);
      var fmesh = new THREE.InstancedMesh(fgeo, fmat, fcurves.length * per);
      if (flakes) {
        var pal = (cfg.flow.colors || ['#e8e8e8', '#2f80ed', '#e74c3c', '#27ae60', '#f2c94c', '#9b51e0', '#222831']).map(function (h) { return new THREE.Color(h).convertSRGBToLinear(); });
        for (var fi = 0; fi < fcurves.length * per; fi++) fmesh.setColorAt(fi, pal[(fi * 2654435761 >>> 0) % pal.length]);
      }
      if (!flakes && fdefs.some(function (d) { return d.color; })) {   // colour per path (liquid + air)
        fmat.color.set(0xffffff);
        for (var fc = 0; fc < fcurves.length * per; fc++) fmesh.setColorAt(fc, new THREE.Color(fdefs[Math.floor(fc / per)].color || cfg.flow.color || '#3fb4ff'));
      }
      fmesh.frustumCulled = false; fmesh.renderOrder = 5; fmesh.castShadow = false;
      root.add(fmesh); allMats.push(fmat);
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
      flow = { mesh: fmesh, pile: fpile, jit: fjit, sc: fsc, splitAt: cfg.flow.splitAt || 0, sizeIn: cfg.flow.sizeIn || 1, flakes: flakes, drops: drops, curves: fcurves, defs: fdefs, tc: fcurves.map(function () { return 0; }), per: per, t: 0, speed: cfg.flow.speed || 0.18, lens: fcurves.map(function (c) { return c.getLength(); }) };
    }
    var fQ = new THREE.Quaternion(), fP = new THREE.Vector3(), fT = new THREE.Vector3(), fS = new THREE.Vector3(), fX = new THREE.Vector3(1, 0, 0), fE = new THREE.Euler();
    function updateFlow(dt, mex) {
      if (!flow) return;
      var show = mex < 0.05 && (cfg.flow.show === 'always' || (cfg.flow.show === 'animate' ? state.animate : (state.slice || state.xray)));
      flow.mesh.visible = show; if (flow.pile) flow.pile.visible = show; if (!show) return;
      flow.t += dt * flow.speed;
      var k = 0;
      flow.curves.forEach(function (c, ci) {
        var stretch = 2.6, fd = flow.defs[ci], pm = 1, pv = 1;
        if (fd.wave) { pv = Math.max(0, Math.sin(Math.PI * 2 * wvT / (fd.period || cycP) + (fd.phase || 0) * Math.PI / 180)); pm = (1 - wvA) + wvA * 2.4 * pv; }   // surges on its stroke, stands still on the other
        flow.tc[ci] += dt * flow.speed * pm;
        for (var i = 0; i < flow.per; i++) {
          var u = (flow.tc[ci] / Math.max(flow.lens[ci], 1e-6) + i / flow.per + ci * 0.137) % 1;
          c.getPointAt(u, fP); c.getTangentAt(u, fT);
          var fade = Math.min(1, u * 8, (1 - u) * 8);
          if (fd.still === false) fade *= wvA * (fd.wave ? Math.min(1, pv * 3) : 1);   // e.g. air: only while it pumps, and only on its own stroke
          if (cfg.flow.gate !== undefined && u > cfg.flow.gate) fade *= 1 - cycClosed;   // valve closed: nothing flows past it
          if (fd.wave && cfg.flow.rest !== undefined) fade *= (1 - wvA) + wvA * (cfg.flow.rest + (1 - cfg.flow.rest) * Math.min(1, pv * 3));   // the resting side goes faint
          if (flow.flakes) {   // tumble each chip on its own axis instead of stretching it along the path
            var sd = k * 1.618, sp = flow.t * 9;
            fE.set(sd + sp * (0.6 + (k % 5) * 0.2), sd * 2.3 + sp * 0.8, sd * 0.7); fQ.setFromEuler(fE);
            var cut = flow.splitAt && u < flow.splitAt;   // before the blades: bigger pieces, less scatter
            fP.addScaledVector(flow.jit[k], cut ? 0.6 : 1);
            var sz = flow.sc[k] * (cut ? flow.sizeIn : 1) * Math.min(1, u * 8);
            fS.set(sz, sz, sz);
          } else if (flow.drops) {   // droplets: scattered across the stream, a little wobble, longer when they move fast
            fQ.setFromUnitVectors(fX, fT.normalize());
            fP.addScaledVector(flow.jit[k], (fd.spread || 1) * (1 + 0.3 * Math.sin(flow.t * 7 + k * 1.7)));
            var dz = flow.sc[k] * (fd.size || 1) * fade, dst = 1.1 + 0.45 * Math.min(pm, 2.2);
            fS.set(dz * dst, dz, dz);
          } else {
            fQ.setFromUnitVectors(fX, fT.normalize());
            fS.set(stretch * fade, fade, fade);
          }
          fM.compose(fP, fQ, fS); flow.mesh.setMatrixAt(k++, fM);
        }
      });
      flow.mesh.instanceMatrix.needsUpdate = true;
    }

    /* ---------------- oil in a hydraulic cylinder (template since 26 Dec 2026, first in the Prince sample 23 Dec) ----------------
       cfg.oil = { move: stroke along +x, piston: [x of its base side, x of its rod side] with the rod in, pressure: '#hex', back: '#hex', rest: '#hex',
                   sides: [{ solids: [...], lanes: [...] }, {...}] }   side 0 pushes the rod out, side 1 pushes it back in.
       solid: { from: [x,y,z], to: [x,y,z], r, ri (hole), grow: 1 (the "to" end follows the piston) | -1 (the "from" end follows it) } or { pipe: [[x,y,z],...], r }
       lane: [[x,y] | ['p'+offset, y], ...] = a line the bubbles run along, port first; 'p' = the piston face.
       All in model units, cylinder along x, no "rotate". Goes with cfg.cycle.travel + extend and "move" spins for the rod and piston. Bubbles scale with the stroke.
       Shown in Cutaway / X-ray while assembled. In Cutaway the cut face is filled like the parts (stencil caps). */
    var oil = null;
    if (cfg.oil && cfg.oil.sides) (function () {
      var O = cfg.oil, X = new THREE.Vector3(1, 0, 0), grp = new THREE.Group(); root.add(grp); grp.visible = false;
      oil = { sides: [], grp: grp, col: { hi: new THREE.Color(O.pressure || '#ff8a1f').convertSRGBToLinear(), lo: new THREE.Color(O.back || '#4fa8e8').convertSRGBToLinear(), mid: new THREE.Color(O.rest || '#d9a441').convertSRGBToLinear() }, mix: 0, vis: false };
      O.sides.forEach(function (sd, si) {
        var mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
        allMats.push(mat); mat.userData = { baseOpacity: 0.34, baseTransparent: true, baseDepthWrite: false };
        var g = new THREE.Group(), ms = []; grp.add(g);
        sd.solids.forEach(function (q) {
          var m;
          if (q.pipe) m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q.pipe.map(function (v) { return V3(v[0], v[1], v[2]); })), 40, q.r, 20, false), mat);
          else {
            var pr = q.ri ? [[q.ri, 0], [q.r, 0], [q.r, 1], [q.ri, 1], [q.ri, 0]] : [[0, 0], [q.r, 0], [q.r, 1], [0, 1]];
            var geo = new THREE.LatheGeometry(pr.map(function (v) { return new THREE.Vector2(v[0], v[1]); }), 48);   // along +y, length 1
            m = new THREE.Mesh(geo, mat); m.userData.q = q;
          }
          m.renderOrder = 3; m.raycast = function () {}; g.add(m); ms.push(m);
        });
        oil.sides.push({ oil: true, node: g, meshes: ms, shell: false, col: new THREE.Color(), mat: mat, lanes: sd.lanes || [] });
      });
      // bubbles: small light streaks that show which way the oil runs (only while the piston moves)
      var per = 12, n = 0; oil.sides.forEach(function (s) { n += s.lanes.length * per; });
      var bm = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }), n);
      bm.frustumCulled = false; bm.renderOrder = 200; bm.raycast = function () {}; grp.add(bm); oil.bub = bm; oil.per = per; oil.phase = [0, 0];
      var a = V3(0, 0, 0), b = V3(0, 0, 0), KB = O.move / 0.2032, LOOP = 0.32 * KB, Y = V3(0, 1, 0), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V3(0, 0, 0), T = V3(0, 0, 0), amt = 0;
      updateOil = function (dt, mex) {
        var vis = mex < 0.02 && (state.slice || state.xray) && !state.wire && !isolated;
        if (vis !== oil.vis) { oil.vis = vis; grp.visible = vis; oil.sides.forEach(function (s) { s.node.visible = vis; }); syncCaps(); }
        if (!vis) return;
        var d = O.move * cycClosed, moving = Math.min(1, Math.abs(cycVel) * 3);
        if (moving > 0.02) oil.mix += clamp(cycDir - oil.mix, -dt * 3.5, dt * 3.5); else if (cycClosed < 0.001 && !state.animate) oil.mix *= Math.exp(-dt * 1.2);
        amt += clamp((moving > 0.05 ? 1 : 0) - amt, -dt * 3, dt * 5);
        oil.sides.forEach(function (s, si) {
          var w = si ? -oil.mix : oil.mix; s.col.copy(oil.col.mid).lerp(w > 0 ? oil.col.hi : oil.col.lo, Math.abs(w)); s.mat.color.copy(s.col);
          s.meshes.forEach(function (m) {
            var q = m.userData.q; if (!q) return;
            a.set(q.from[0], q.from[1], q.from[2]); b.set(q.to[0], q.to[1], q.to[2]); if (q.grow > 0) b.x += d; if (q.grow < 0) a.x += d;
            var L = Math.max(b.distanceTo(a), 1e-5); m.position.copy(a); m.quaternion.setFromUnitVectors(Y, b.sub(a).normalize()); m.scale.set(1, L, 1);
          });
        });
        var k = 0, z = state.slice && slice.axis === 'z' ? (clipPlane.constant - root.position.z) / s + 0.0004 * KB : 0;
        oil.sides.forEach(function (s, si) {
          var inward = si ? cycDir < 0 : cycDir > 0;            // pressure side: from the port to the piston
          oil.phase[si] += dt * O.move / (TRAVEL || 1) * 1.25 * moving * (inward ? 1 : -1);
          s.lanes.forEach(function (ln, li) {
            var pts = ln.map(function (v) { return [typeof v[0] === 'string' ? O.piston[si] + d + parseFloat(v[0].slice(1)) : v[0], v[1]]; }), len = 0, seg = [];
            for (var i = 1; i < pts.length; i++) { var l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); len += l; }
            for (var j = 0; j < oil.per; j++) {
              var u = ((oil.phase[si] / LOOP + (j + li * 0.37) / oil.per) % 1 + 1) % 1, at = u * LOOP, on = at < len, f = 0;
              if (on) { var i2 = 0; while (i2 < seg.length - 1 && at > seg[i2]) { at -= seg[i2]; i2++; } f = clamp(at / Math.max(seg[i2], 1e-6), 0, 1);
                T.set(pts[i2 + 1][0] - pts[i2][0], pts[i2 + 1][1] - pts[i2][1], 0).normalize(); a.set(pts[i2][0] + (pts[i2 + 1][0] - pts[i2][0]) * f, pts[i2][1] + (pts[i2 + 1][1] - pts[i2][1]) * f, z);
                Q.setFromUnitVectors(X, T); var e = amt * KB * Math.min(1, u * LOOP / (0.012 * KB), (len - u * LOOP) / (0.012 * KB)); S.set(0.0042 * e, 0.0011 * e, 0.0006 * e); }
              else { S.set(0, 0, 0); a.set(0, 0, 0); }
              M.compose(a, Q, S); bm.setMatrixAt(k++, M);
            }
          });
        });
        bm.instanceMatrix.needsUpdate = true;
      };
    })();
    var updateOil;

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
    function refreshVis() { parts.forEach(function (p) { p.node.visible = !p.hidden && (!isolated || isolated === p); }); syncCaps(); }
    // glow colour = the accent; when the part itself is (nearly) that colour, a much lighter tint, so green still shows on green
    var hlA = new THREE.Color(cfg.accent || '#ffb020'), hlH = {}, hlM = {}, hlT0 = 0;
    function hlTint(m) {
      hlA.getHSL(hlH); m.color.getHSL(hlM);
      var dh = Math.abs(hlH.h - hlM.h); dh = Math.min(dh, 1 - dh);
      m.userData.hlC.value.copy(hlA); var lum = (m.color.r + m.color.g + m.color.b) / 3, dark = lum < 0.3;   // dark parts: thin edge glow only, or an orange accent turns them gold
      m.userData.hlF.value = dark ? Math.max(0.018, lum * 0.13) : clamp(lum * 0.4, 0.06, 0.13); m.userData.hlR.value = lum < 0.03 ? 0.38 : dark ? 0.9 : 1.3; if (lum < 0.03) m.userData.hlF.value = 0.006;   // black paint: a thinner glow, or a yellow accent turns it gold
      if (dh < 0.09 && hlM.s > 0.25 && hlH.s > 0.25) { m.userData.hlC.value.lerp(new THREE.Color(1, 1, 1), 0.4); m.userData.hlF.value = 0.045; m.userData.hlR.value = 1.56; }
    }
    function hlPulse(now) {   // half a second brighter when a part is chosen
      if (!selected || !hlT0) return;
      var t = (now - hlT0) / 600, v = t >= 1 ? 1 : 1 + 1.3 * Math.sin(Math.PI * t);
      selected.mats.forEach(function (m) { if (m.userData.hl) m.userData.hl.value = v; }); if (t >= 1) hlT0 = 0;
    }
    function refreshHL() {
      parts.forEach(function (p) {
        var lvl = p === selected ? 2 : (p === hover || p.found ? 1 : 0);
        if (p.lvl === lvl) return; p.lvl = lvl;
        p.mats.forEach(function (m) {
          if (!m.userData.hl) return;
          hlTint(m); m.userData.hl.value = lvl === 2 ? 1 : lvl === 1 ? 0.4 : 0;
        });
      });
    }
    var shellSet = parts.some(function (p) { return p.shell; });
    function applyOpacity() {
      parts.forEach(function (p) {
        var see = state.xray && (!shellSet || p.shell);
        p.mats.forEach(function (m) {
          var u = m.userData, o0 = see ? 0.16 : u.baseOpacity;
          m.transparent = see || p.gh > 0 || u.baseTransparent;
          m.opacity = p.gh > 0 ? Math.min(o0, o0 + (0.07 - o0) * p.gh) : o0;
          m.depthWrite = see || p.gh > 0.4 ? false : u.baseDepthWrite;
        });
      });
    }
    function keepWhole(p) { return p.noCut === true || p.noCut === slice.axis; }
    function applyLook() {
      applyOpacity();
      var whole = []; parts.forEach(function (p) { if (keepWhole(p)) whole = whole.concat(p.mats); else if (p.wholeMats && slice.axis === p.wholeMats.axis) whole = whole.concat(p.mats.filter(function (m) { return p.wholeMats.names.indexOf(m.userData.name) >= 0; })); });
      allMats.forEach(function (m) { m.wireframe = state.wire; m.clippingPlanes = state.slice && whole.indexOf(m) < 0 ? [clipPlane] : []; m.clipShadows = true; m.needsUpdate = true; });
      syncCaps();
    }
    function updateClip() {
      var b = box;
      if (slice.axis === 'x') { clipPlane.normal.set(-1, 0, 0); clipPlane.constant = b.min.x + (b.max.x - b.min.x) * slice.pos; }
      else { clipPlane.normal.set(0, 0, -1); clipPlane.constant = b.min.z + (b.max.z - b.min.z) * slice.pos; }
      syncCaps();
    }
    /* ---- solid cut faces in Cutaway (21 Dec 2026) ----
       Each part's cross-section is filled with a flat cap (stencil method) instead of showing the hollow inside of its surface.
       Metal: steel grey ("sectionColor", default #8c949c) in three close tones so neighbouring parts stay readable; other materials: their own colour.
       "sectionCaps": false in product.json turns it off; "sectionCap": false on a part skips that part (open, non-watertight meshes).
       Built the first time Cutaway is used, so it costs nothing before. Off in wireframe and for see-through parts in X-ray. */
    var capList = null, capP = new THREE.Vector3(), capQ = new THREE.Vector3();
    function buildCaps() {
      capList = [];
      var geo = new THREE.PlaneGeometry(R * 8, R * 8), tones = [1, 0.86, 1.12];
      // biggest part first: a small part sitting inside a bigger solid one (shaft in a housing) is then drawn on top, not covered
      // (real solid volume, not the outer box: a long shaft with plates has a big box but little material)
      var va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
      var vols = parts.map(function (p) { return p.meshes.reduce(function (sum, m) {
        var g = m.geometry, P = g.attributes.position, I = g.index, n = I ? I.count : P.count, v = 0; m.updateWorldMatrix(true, false);
        for (var k = 0; k < n; k += 3) {
          va.fromBufferAttribute(P, I ? I.getX(k) : k); vb.fromBufferAttribute(P, I ? I.getX(k + 1) : k + 1); vc.fromBufferAttribute(P, I ? I.getX(k + 2) : k + 2);
          v += va.dot(vb.cross(vc)); }
        return sum + Math.abs(v * m.matrixWorld.determinant()); }, 0); });
      (oil ? oil.sides : []).concat(parts.slice().sort(function (a, b) { return vols[parts.indexOf(b)] - vols[parts.indexOf(a)]; })).forEach(function (p, i) {   // oil first: every part is drawn over it
        if (p.noCap) return;
        var ro = 10 + i * 2, base = null, most = -1, stencils = [];
        p.meshes.forEach(function (m) {   // the part's main material = the one on its biggest mesh
          var g = m.geometry, n = g.index ? g.index.count : g.attributes.position.count; if (n > most) { most = n; base = asArr(m.material)[0]; } });
        var sm = function (side, op) { return new THREE.MeshBasicMaterial({ side: side, colorWrite: false, depthWrite: false, depthTest: false,
          stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op, clippingPlanes: [clipPlane] }); };
        var back = sm(THREE.BackSide, THREE.IncrementWrapStencilOp), front = sm(THREE.FrontSide, THREE.DecrementWrapStencilOp);
        p.meshes.forEach(function (m) {
          if (m.isInstancedMesh) return;
          if (asArr(m.material)[0].alphaTest > 0) return;   // stickers are single sheets, not solids: they left stray patches
          [back, front].forEach(function (mat) { var c = new THREE.Mesh(m.geometry, mat); c.renderOrder = ro; c.userData.capStuff = true; c.raycast = function () {}; m.add(c); stencils.push(c); });
        });
        // unlit and not tone-mapped: an even section face (a lit one washes out to white in the bright showroom)
        var cap = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ toneMapped: false, stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc,
          stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
        cap.renderOrder = ro + 1; cap.userData.capStuff = true; cap.raycast = function () {};
        cap.onBeforeRender = function () { if (p.oil) { cap.material.color.copy(p.col); return; }   // read each frame, so the colour picker and editions are followed
          if (!base || !base.color || base.metalness > 0.5 || p.metal) cap.material.color.set(cfg.sectionColor || '#8c949c').multiplyScalar(tones[i % 3]);
          else cap.material.color.copy(base.color).multiplyScalar(0.92); };
        cap.onAfterRender = function (r) { r.clearStencil(); };
        scene.add(cap); capList.push({ p: p, cap: cap, stencils: stencils });
      });
    }
    function syncCaps() {
      if (cfg.sectionCaps === false || (!capList && !state.slice)) return;
      if (!capList) buildCaps();
      clipPlane.coplanarPoint(capP); capQ.copy(capP).sub(clipPlane.normal);
      capList.forEach(function (c) {
        var on = state.slice && !keepWhole(c.p) && !state.wire && !(state.xray && (!shellSet || c.p.shell)) && !c.p.ghT && c.p.node.visible;
        c.cap.visible = on; c.stencils.forEach(function (x) { x.visible = on; });
        if (on) { c.cap.position.copy(capP); c.cap.lookAt(capQ); }
      });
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
    var EXT_K = EXT ? V3(SIZE.x + Math.abs(EXT.x), SIZE.y + Math.abs(EXT.y), SIZE.z + Math.abs(EXT.z)).length() / SIZE.length() - 1 : 0;
    function maxPhi() { return Math.PI / 2 - 0.02; }
    var camK = 10;
    ['pointerdown', 'wheel'].forEach(function (e9) { canvas.addEventListener(e9, function () { camK = 10; }, { passive: true }); });
    function updateCamera(dt) {
      var k = 1 - Math.exp(-dt * camK);   // 10 = follows the hand; slower while the guide glides
      camT.phi = clamp(camT.phi, 0.05, maxPhi());
      for (var kk in cam) cam[kk] += (camT[kk] - cam[kk]) * k;
      var sp = Math.sin(cam.phi);
      var g9 = EXT ? cycClosed : 0, ox = g9 && EXT.x / 2 * g9, oy = g9 && EXT.y / 2 * g9, oz = g9 && EXT.z / 2 * g9, rr = cam.r * (1 + (g9 ? g9 * EXT_K : 0));
      camera.position.set(cam.tx + ox + rr * sp * Math.sin(cam.theta), cam.ty + oy + rr * Math.cos(cam.phi), cam.tz + oz + rr * sp * Math.cos(cam.theta));
      camera.lookAt(cam.tx + ox, cam.ty + oy, cam.tz + oz);
    }
    function setView(v) {
      var t = { iso: cfg.camera && cfg.camera.theta !== undefined ? [cfg.camera.theta, cfg.camera.phi || 1.1] : [0.7, 1.1], front: [0, Math.PI / 2 - 0.03], side: [Math.PI / 2, Math.PI / 2 - 0.03], top: [0, 0.06], back: [Math.PI, Math.PI / 2 - 0.03] }[v];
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
    // order (28 Dec 2026): on phones the Show buttons and Step by step come first, the views last (CSS "order"). Rarely used buttons sit behind "More".
    var chipRow = $('#chipRow'), html = '';
    html += '<div class="grp gView"><span class="lbl">View</span>' + ['iso', 'front', 'side', 'top'].map(function (v) { return '<button class="chip" data-view="' + v + '">' + { iso: '3D', front: 'Front', side: 'Side', top: 'Top' }[v] + '</button>'; }).join('') + '</div>';
    if (F.scenes.length > 1) html += '<span class="sep s1"></span><div class="grp gScene"><span class="lbl">Scene</span>' + F.scenes.map(function (sc2) { return '<button class="chip" data-scene="' + sc2 + '">' + SCENE_NAMES[sc2] + '</button>'; }).join('') + '</div>';
    var toggles = [['xray', 'X-ray'], ['cutaway', 'Cutaway', 'slice'], ['animate', 'Animate'], ['labels', 'Labels'], ['dims', 'Dimensions']], more = [['compare', 'Compare size'], ['wire', 'Wireframe'], ['autospin', 'Auto-spin', 'spin']];
    var has = function (t) { return F[t[0]] && !(t[0] === 'animate' && !spins.length); }, chip = function (t) { return '<button class="chip" data-t="' + (t[2] || t[0]) + '" aria-pressed="false">' + t[1] + '</button>'; };
    var tg = toggles.filter(has), mg = more.filter(has);
    html += '<span class="brk"></span><div class="grp gShow"><span class="lbl">Show</span>' + tg.map(chip).join('') + '</div>';
    if (F.paint && ((cfg.paint && cfg.paint.length) || (cfg.editions && cfg.editions.length))) html += '<span class="sep s3"></span><button class="btn" id="bPaint" aria-pressed="false">' + (cfg.editions && cfg.editions.length ? 'Design' : 'Colors') + '</button>';
    var GUIDE = F.guide && cfg.guide && cfg.guide.length ? cfg.guide : null;
    if (CB && spins.length) html += '<span class="sep s4"></span><button class="btn" id="bCycle" aria-pressed="false">' + esc(CB.close || 'Close') + '</button>';
    if (GUIDE) html += '<span class="sep s5"></span><button class="btn pri" id="bGuide">&#9654; Step by step</button>';
    html += '<div class="grp gMore"><button class="chip" id="bMore" aria-expanded="false">More</button><span class="grp hide" id="moreBox">' + mg.map(chip).join('') + '</span></div>';
    chipRow.innerHTML = html;
    (function () { var lb = $('#tglLite'), mb = $('#moreBox'), bm = $('#bMore'); if (!lb || !mb) return;
      lb.className = 'chip'; lb.textContent = 'Faster mode'; mb.appendChild(lb);
      bm.onclick = function () { var on = mb.classList.toggle('hide') === false; bm.setAttribute('aria-expanded', on ? 'true' : 'false'); bm.textContent = on ? 'Less' : 'More'; measureDock(); if (on && window.innerWidth <= 820) bm.scrollIntoView({ inline: 'start', block: 'nearest', behavior: 'smooth' }); }; })();
    if (!F.explode) $('#exRow').classList.add('hide');

    /* ---------------- UI: parts list + info ---------------- */
    // search (28 Dec 2026): name, part number or group; the matching parts glow in the model too
    function findText(p) { return (p.name + ' ' + p.partNo + ' ' + p.partNo.replace(/[^a-z0-9]/gi, '') + ' ' + p.cat + ' ' + (p.listName || '') + ' ' + (p.inKit ? p.inKit.name + ' ' + p.inKit.partNo : '') + ' ' + p.words).toLowerCase(); }
    // "words" on a part (29 Dec 2026): other names dealers use ("flail blade knife"). A plural finds the singular too.
    function hasWord(t, x) { return t.indexOf(x) >= 0 || (x.length > 3 && /s$/.test(x) && (t.indexOf(x.slice(0, -1)) >= 0 || (/es$/.test(x) && t.indexOf(x.slice(0, -2)) >= 0))); }
    function findParts(q) {
      var w = q.toLowerCase().trim().split(/\s+/).filter(Boolean), n = 0, host = $('#parts');
      parts.forEach(function (p) { var t = findText(p); p.found = w.length > 0 && w.every(function (x) { return hasWord(t, x); }); if (p.found) n++; });
      host.classList.toggle('finding', w.length > 0);
      host.querySelectorAll('.row-p').forEach(function (r) { r.classList.toggle('hide', w.length > 0 && !parts.some(function (p) { return p.id === r.dataset.id && p.found; })); });
      host.querySelectorAll('.cat').forEach(function (c) { var e = c.nextElementSibling, any = false; while (e && !e.classList.contains('cat')) { if (!e.classList.contains('hide')) any = true; e = e.nextElementSibling; } c.classList.toggle('hide', !any); });
      $('#pCount').textContent = w.length ? (n ? n + ' of ' + parts.length + ' parts' : 'No part found. Try another word.') : parts.length + ' parts';
      refreshHL();
    }
    function buildList() {
      var host = $('#parts'), cats = [], h = '<div class="plist-top"><div class="plist-head"><span id="pCount">' + parts.length + ' parts</span><button id="showAll">Show all</button></div>' +
        (cfg.search === false || parts.length < 8 ? '' : '<input id="pFind" class="find" type="search" autocomplete="off" spellcheck="false" placeholder="' + (F.bom && parts.some(function (p) { return p.partNo; }) ? 'Find a part or number' : 'Find a part') + '" aria-label="Find a part">') + '</div>';
      parts.forEach(function (p) { if (cats.indexOf(p.cat) < 0) cats.push(p.cat); });
      cats.forEach(function (c) {
        h += '<div class="cat">' + esc(c) + '</div>';
        parts.filter(function (p) { return p.cat === c; }).forEach(function (p) {
          h += '<div class="row-p" data-id="' + p.id + '"><button class="eye" data-eye="' + p.id + '" aria-label="Show or hide ' + esc(p.name) + '"><i></i></button><span class="nm">' + esc(p.name) + (F.bom && p.partNo ? '<small>' + esc(p.partNo) + '</small>' : '') + '</span></div>';
        });
      });
      host.innerHTML = h;
      var fi = $('#pFind');
      if (fi) { fi.addEventListener('input', function () { findParts(fi.value); }); fi.addEventListener('keydown', function (e) { e.stopPropagation();
        if (e.key === 'Enter') { var f = parts.filter(function (p) { return p.found; })[0]; if (f) { select(f); showPart(f); fi.blur(); } } else if (e.key === 'Escape') { fi.value = ''; findParts(''); fi.blur(); } }); }
      host.onclick = function (e) {
        var eye = e.target.closest('[data-eye]'), byId = function (id) { return parts.filter(function (x) { return x.id === id; })[0]; };
        if (eye) { var pp = byId(eye.dataset.eye); pp.hidden = !pp.hidden; eye.classList.toggle('off', pp.hidden); refreshVis(); return; }
        if (e.target.id === 'showAll') { parts.forEach(function (x) { x.hidden = false; }); if (isolated) backCam(); isolated = null; host.querySelectorAll('.eye').forEach(function (b) { b.classList.remove('off'); }); refreshVis(); renderInfo(); return; }
        var row = e.target.closest('.row-p'); if (row) { select(byId(row.dataset.id)); showPart(selected); }
      };
    }
    /* ---------------- spare-parts list + enquiry (Standard and Pro; Standard since 18 Dec 2026) ---------------- */
    // parts get "partNo" (and optional "qty"); cfg.enquiry = { email, subject } adds Enquire links that open the visitor's email app
    // enquiry.orderRef (21 Dec 2026): the product's own number. Parts without a part number then get an Enquire button and a list row too
    // ("Body, for 601-628"), so we never invent part numbers for a real maker's product.
    // cfg.kits = [{ partNo, name, parts: [node, ...] }]: a repair kit as its own row on top of the spare parts list, and a line in the info of each part that is in it
    var KITS = (cfg.kits || []).map(function (k) { var ins = parts.filter(function (p) { return k.parts.indexOf(p.key) >= 0; }); var o = { id: ins.length ? ins[0].id : '', partNo: k.partNo, name: k.name, qty: 1, sold: k.sold || 'set' }; ins.forEach(function (p) { p.inKit = o; }); return o; });
    var bomParts = parts.filter(function (p) { return p.partNo || (ORD && !p.example); });
    var rows = [], order = {}, ORDER = F.bom && bomParts.length > 0 && !!(cfg.enquiry && cfg.enquiry.email) && cfg.orderList !== false;
    if (F.bom && bomParts.length) {
      var bBOM = $('#bBOM'), bomBox = $('#bom');
      bBOM.classList.remove('hide');
      var sorted = bomParts.slice().sort(function (a, b) { if (!a.partNo !== !b.partNo) return a.partNo ? -1 : 1; return a.partNo === b.partNo ? 0 : a.partNo < b.partNo ? -1 : 1; });
      if (cfg.bomMerge) {   // (added 15 Dec 2026) one row per part number, quantities added up, named by "listName" (else the name without "(left)/(right)")
        var bm = {}, merged = [];
        sorted.forEach(function (p) { var key = p.partNo || p.listName || p.name.replace(/\s*\((left|right)\)\s*$/i, ''), g = bm[key];
          if (!g) { g = bm[key] = { id: p.id, ids: [], partNo: p.partNo, sold: p.sold, orderQty: p.orderQty, qty: 0, name: p.listName || p.name.replace(/\s*\((left|right)\)\s*$/i, '') }; merged.push(g); }
          g.ids.push(p.id); if (p.kit) g.qty = 1; else g.qty += p.qty; });   // (21 Dec 2026) "kit": parts sold together as one kit count once
        sorted = merged;
      }
      sorted = KITS.concat(sorted);
      rows = sorted; rows.forEach(function (g, i) { g.k = i; });
      parts.forEach(function (p) { p.row = null; }); rows.forEach(function (g) { (g.ids || [g.id]).forEach(function (id) { var q = parts.filter(function (x) { return x.id === id; })[0]; if (q && KITS.indexOf(g) < 0) q.row = g; }); });
      bomBox.innerHTML = '<div class="bomH"><b>Spare parts list</b><button class="x" id="bomX" aria-label="Close">&times;</button></div>' + (rows.length >= 8 && cfg.search !== false ? '<input id="bFind" class="find" type="search" autocomplete="off" spellcheck="false" placeholder="Find a part or number" aria-label="Find a spare part">' : '') +
        '<div class="bomS"><table class="kv bomT"><tr><th>Part no.</th><th>Part</th><th>In machine</th>' + (ORDER ? '<th>Order</th>' : cfg.enquiry ? '<th></th>' : '') + '</tr>' +
        rows.map(function (p) { return '<tr data-id="' + p.id + '" data-row="' + p.k + '"><td>' + (p.partNo ? '<b>' + esc(p.partNo) + '</b>' : '<span class="ref">for ' + esc(ORD) + '</span>') + '</td><td>' + '<b class="pn">' + esc(p.partNo) + '</b>' + esc(p.name) + '<small>' + (KITS.indexOf(p) >= 0 ? '' : '<i>' + p.qty + ' in machine' + (p.sold ? ' \u00b7 ' : '') + '</i>') + esc(p.sold ? soldAs(p) : '') + '</small></td><td>' + (KITS.indexOf(p) >= 0 ? '' : p.qty) + '</td>' +
          (ORDER ? '<td class="oc" data-oc="' + p.k + '"></td>' : cfg.enquiry ? '<td><a class="lnk" target="_blank" rel="noopener" href="' + esc(enquiryHref([p])) + '">' + esc(ENQ) + '</a></td>' : '') + '</tr>'; }).join('') + '</table><p class="none hide">No part found. Try another word.</p></div>' +
        (ORDER ? '<div class="ordB hide"><label>Serial number <input id="oSer" type="text" autocomplete="off" maxlength="40" placeholder="on the nameplate"></label><div class="acts"><a class="btn pri" id="oMail" target="_blank" rel="noopener">Email the order</a><button class="btn" id="oCopy">Copy</button><button class="btn" id="oClear">Clear</button></div></div>' : '') +
        (cfg.enquiry ? '<div class="acts" id="oAll"><a class="btn' + (ORDER ? '' : ' pri') + '" target="_blank" rel="noopener" href="' + esc(enquiryHref(rows)) + '">Email the full list</a></div>' : '');
      if ($('#bFind')) { $('#bFind').addEventListener('keydown', function (e) { e.stopPropagation(); });
        $('#bFind').addEventListener('input', function () { var w = this.value.toLowerCase().trim().split(/\s+/).filter(Boolean), n = 0;
          rows.forEach(function (g) { var t = (g.name + ' ' + g.partNo).toLowerCase(); t += ' ' + t.replace(/[^a-z0-9]/g, ''); parts.forEach(function (q) { if (KITS.indexOf(g) >= 0 ? q.inKit === g : q.row === g) t += ' ' + findText(q); });
            var ok = w.every(function (x) { return hasWord(t, x); }); if (ok) n++; bomBox.querySelector('tr[data-row="' + g.k + '"]').classList.toggle('hide', !ok); });
          bomBox.querySelector('.none').classList.toggle('hide', n > 0); }); }
      bBOM.onclick = function () { var on = bomBox.classList.toggle('hide') === false; bBOM.setAttribute('aria-pressed', on ? 'true' : 'false'); if (on) sheetOpened(bomBox, 'half'); syncSheets(); };
      bomBox.onclick = function (e) {
        if (e.target.id === 'bomX') { bomBox.classList.add('hide'); bBOM.setAttribute('aria-pressed', 'false'); syncSheets(); return; }
        if (e.target.closest('a,button,input,label,.oc')) return;
        var tr = e.target.closest('tr[data-id]'); if (tr) { bomBox.classList.add('hide'); bBOM.setAttribute('aria-pressed', 'false'); syncSheets(); select(parts.filter(function (x) { return x.id === tr.dataset.id; })[0]); showPart(selected); }   // the list closes, so the part can be seen (28 Dec 2026)
      };
    }
    /* ---------------- order list (29 Dec 2026; Standard and Pro, wherever the spare list and an enquiry address are) ----------------
       Add parts from the part card or the spare list, change the quantities, type the serial number once, send one email.
       On a part: "sold": "each" / "set" / "set of 3", "orderQty": how many to start with (default 1). cfg.orderList: false goes back to one Enquire link per part. */
    function soldAs(p) { return p.sold === 'each' ? 'Sold each' : /^set/i.test(p.sold) ? 'Sold as a ' + p.sold : p.sold; }
    function ordCount() { return Object.keys(order).length; }
    function ordCtl(g) { var n = order[g.k]; return n ? '<span class="stp"><button type="button" data-ord="-1" data-k="' + g.k + '" aria-label="One less">&minus;</button><input type="number" inputmode="numeric" min="0" max="9999" value="' + n + '" data-k="' + g.k + '" aria-label="How many"><button type="button" data-ord="1" data-k="' + g.k + '" aria-label="One more">+</button></span>' : '<button type="button" class="btn sm" data-ord="add" data-k="' + g.k + '">Add</button>'; }
    function ordText() { var ser = $('#oSer') ? $('#oSer').value.trim() : '';
      return 'Hello,\n\nPlease send price and availability for:\n\n' + rows.filter(function (g) { return order[g.k]; }).map(function (g) { return '- ' + order[g.k] + ' x ' + (g.partNo ? g.partNo + '  ' : '') + g.name + (g.partNo ? '' : ' (for ' + ORD + ')') + (g.sold ? '  (' + soldAs(g).toLowerCase() + ')' : ''); }).join('\n') +
        '\n\nMachine: ' + (cfg.title || '') + '\nSerial number: ' + ser + (ser ? '' : '(on the nameplate, if you have it)') + '\n\nCompany: \nName: \nPhone: \n'; }
    function setOrder(k, n) { n = clamp(Math.round(n) || 0, 0, 9999); if (n) order[k] = n; else delete order[k]; syncOrder(); renderInfo(); }
    function syncOrder(keep) {
      if (!ORDER || !rows.length) return; var c = ordCount(), box = $('#bom');
      box.querySelectorAll('.oc').forEach(function (td) { var g = rows[+td.dataset.oc]; if (keep !== undefined && g.k === keep) return; td.innerHTML = ordCtl(g); td.parentNode.classList.toggle('inO', !!order[g.k]); });
      box.querySelector('.ordB').classList.toggle('hide', !c); $('#oAll').classList.toggle('hide', c > 0); $('#oMail').textContent = 'Email the order (' + c + (c === 1 ? ' part)' : ' parts)');
      $('#oMail').href = mailto((cfg.enquiry.subject || 'Spare parts enquiry') + ($('#oSer').value.trim() ? ', serial no. ' + $('#oSer').value.trim() : ''), ordText());
      $('#bBOM').innerHTML = 'Spare parts' + (c ? ' <span class="cnt">' + c + '</span>' : '');
    }
    if (ORDER) {
      document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-ord]'); if (!b) return; var g = rows[+b.dataset.k], a = b.dataset.ord; setOrder(g.k, a === 'add' ? (g.orderQty || 1) : (order[g.k] || 0) + (+a)); });
      document.addEventListener('change', function (e) { if (e.target.matches && e.target.matches('.stp input')) setOrder(+e.target.dataset.k, +e.target.value); });
      document.addEventListener('keydown', function (e) { if (e.target.matches && e.target.matches('.stp input,#oSer')) { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); } }, true);
      $('#oSer').addEventListener('input', function () { syncOrder(); });
      $('#oClear').onclick = function () { order = {}; syncOrder(); renderInfo(); };
      $('#oCopy').onclick = function () { var b = this, done = function (t) { b.textContent = t; setTimeout(function () { b.textContent = 'Copy'; }, 1800); }, old = function () { var a = document.createElement('textarea'); a.value = ordText(); document.body.appendChild(a); a.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (x) {} a.remove(); done(ok ? 'Copied' : 'Not possible here'); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ordText()).then(function () { done('Copied'); }, old); else old(); };
      syncOrder();
    }

    /* ---------------- share this part (Standard and Pro) ----------------
       Makes a link that opens this viewer on one exact part: <viewer address>#part-<node name>.
       Phones open their own share menu (WhatsApp, email...); computers copy the link.
       cfg.shareUrl = the address to share, if it isn't the viewer's own. "features": {"share": false} turns it off.
       No link when the viewer is opened as a file on a laptop: nobody else could open it. */
    parts.forEach(function (p) {
      var sl = 'part-' + String(p.key).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''), n = 2, s0 = sl;
      while (parts.some(function (q) { return q !== p && q.slug === sl; })) sl = s0 + '-' + n++;
      p.slug = sl;
    });
    function partLink(p) {
      if (!F.share) return '';
      var base = cfg.shareUrl || (/^https?:$/.test(location.protocol) ? location.href : '');
      return base ? base.replace(/#.*$/, '') + '#' + p.slug : '';
    }
    function sharePart(p) {
      var url = partLink(p), text = p.name + (p.partNo ? ' (part no. ' + p.partNo + ')' : '') + ', ' + (cfg.title || '');
      var showLink = function () {   // copying blocked: show the link so it can be copied by hand
        var bx = $('#shareBox'); if (!bx) return;
        bx.innerHTML = '<input readonly aria-label="Link to this part">'; bx.classList.remove('hide');
        var i = bx.firstChild; i.value = url; i.focus(); i.select(); };
      var copy = function () {
        if (!navigator.clipboard || !navigator.clipboard.writeText) return showLink();
        navigator.clipboard.writeText(url).then(function () {
          var b = $('#bShare'); if (!b) return; b.textContent = 'Link copied'; setTimeout(function () { if (b.isConnected) b.textContent = 'Share this part'; }, 2500); }, showLink); };
      var phone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      if (phone && navigator.share) navigator.share({ title: cfg.title || '', text: text, url: url }).catch(function (e) { if (!e || e.name !== 'AbortError') copy(); });
      else copy();
    }
    var shared = null;   // the part a link opened: it carries its name tag until another part is chosen
    // the clearest side to look at one part from, as things stand now (12 directions, always at a slant): used by shared links and the guide
    function clearView(p, k1, k2, stay) {
      var bb = new THREE.Box3(), c = V3(0, 0, 0), sz = V3(0, 0, 0), from = V3(0, 0, 0), rc = new THREE.Raycaster(), meshes = [];
      p.meshes.forEach(function (m) { bb.expandByObject(m); }); bb.getCenter(c); bb.getSize(sz);
      parts.forEach(function (q) { if (q.node.visible) meshes = meshes.concat(q.meshes); });
      var lens = Math.tan(17 * Math.PI / 180) / Math.tan(camera.fov * Math.PI / 360), dist = clamp(sz.length() * k1 * lens, R * k2 * lens, fitDist()), best = -1, th = camT.theta, ph = camT.phi;
      // 12 directions around the product, always at a slant (never straight on, that hides what's behind), nearest to the current view first
      var turns = []; for (var q4 = 0; q4 < 4; q4++) [0.44, 0.785, 1.13].forEach(function (a) { var d = q4 * Math.PI / 2 + a - camT.theta; turns.push(Math.atan2(Math.sin(d), Math.cos(d))); });
      turns.sort(function (a, b) { return Math.abs(a) - Math.abs(b); });
      turns.forEach(function (d) { [ph, 0.75].forEach(function (f) {
        var t = camT.theta + d, seen = 0;
        from.set(c.x + dist * Math.sin(f) * Math.sin(t), c.y + dist * Math.cos(f), c.z + dist * Math.sin(f) * Math.cos(t));
        [[0, 0, 0], [0.35, 0, 0], [-0.35, 0, 0], [0, 0.35, 0], [0, -0.35, 0], [0, 0, 0.35], [0, 0, -0.35]].forEach(function (o) {
          tmp.set(c.x + o[0] * sz.x, c.y + o[1] * sz.y, c.z + o[2] * sz.z).sub(from).normalize(); rc.set(from, tmp);
          var h = rc.intersectObjects(meshes, false)[0]; if (h && meshPart.get(h.object) === p) seen++; });
        // how big the part looks from here (a thin disc seen edge-on is nearly invisible), times how much of it is in the clear
        var area = sz.y * sz.z * Math.abs(Math.sin(f) * Math.sin(t)) + sz.x * sz.z * Math.abs(Math.cos(f)) + sz.x * sz.y * Math.abs(Math.sin(f) * Math.cos(t));
        seen *= area * (1 - (stay || 0) * Math.abs(d) / Math.PI); if (seen > best * 1.05) { best = seen; th = t; ph = f; } }); });
      return { c: c, dist: dist, th: th, ph: ph };
    }
    /* ---------------- show a hidden part (28 Dec 2026) ----------------
       A part picked in a list can sit inside the machine, where nothing would seem to happen. If it can't be seen from here:
       1. it is only on the far side: the camera glides round to it; 2. it is covered on every side: whatever covers it fades to a faint shell,
       the part stays solid with its glow, the camera moves closer, and a small line offers the normal view again.
       Turning the machine updates which parts are faded. cfg.reveal: false switches it off. */
    var peek = null, peekEl = $('#peek');
    function partBox(p) { var b = new THREE.Box3(); p.meshes.forEach(function (m) { b.expandByObject(m); }); return b; }
    var PK = [[0, 0, 0], [0.4, 0, 0], [-0.4, 0, 0], [0, 0.4, 0], [0, -0.4, 0], [0, 0, 0.4], [0, 0, -0.4], [0.3, 0.3, 0.3], [-0.3, 0.3, -0.3], [0.3, -0.3, -0.3], [-0.3, -0.3, 0.3]];
    function sights(p, from, bb, add) {   // how many of the sample points on the part can be seen from a place; "add" collects what stands in the way
      var c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3()), rc = new THREE.Raycaster(), own = p.meshes, oth = [], seen = 0, tried = 0;
      parts.forEach(function (q) { if (q !== p && q.node.visible) oth = oth.concat(q.meshes); });
      var ax = sz.x > sz.y && sz.x > sz.z ? 0 : sz.y > sz.z ? 1 : 2, along = [-0.45, -0.34, -0.23, -0.12, 0.12, 0.23, 0.34, 0.45].map(function (t) { var o = [0, 0, 0]; o[ax] = t; return o; });   // more points along the longest side, for shafts and tubes
      PK.concat(along).forEach(function (o) {
        tmp.set(c.x + o[0] * sz.x, c.y + o[1] * sz.y, c.z + o[2] * sz.z).sub(from).normalize(); rc.set(from, tmp); rc.far = Infinity;
        var h = rc.intersectObjects(own, false)[0]; if (!h) return; tried++; rc.far = h.distance - R * 0.002;
        var b = rc.intersectObjects(oth, false).filter(function (x) { var q9 = meshPart.get(x.object); return !(state.slice && !(q9 && keepWhole(q9)) && clipPlane.distanceToPoint(x.point) < 0); });
        if (!b.length) seen++; if (add) b.forEach(function (x) { var q = meshPart.get(x.object); if (q) add[q.id] = (add[q.id] || 0) + 1; });
      });
      if (add) add._n = (add._n || 0) + tried;
      return tried ? seen / tried : 1;
    }
    function camPos(c) { var sp = Math.sin(c.phi); return V3(c.tx + c.r * sp * Math.sin(c.theta), c.ty + c.r * Math.cos(c.phi), c.tz + c.r * sp * Math.cos(c.theta)); }
    function peekCovers() {   // what covers the part around the present direction, a little to each side, so small turns need no change
      var bb = partBox(peek.p), cov = {}, c = bb.getCenter(new THREE.Vector3()), d = Math.max(camT.r, R * 1.2);
      [[0, 0], [0.28, 0], [-0.28, 0], [0, -0.22], [0, 0.16]].forEach(function (o) { var ph = clamp(camT.phi + o[1], 0.1, 1.5), th = camT.theta + o[0];
        sights(peek.p, V3(c.x + d * Math.sin(ph) * Math.sin(th), c.y + d * Math.cos(ph), c.z + d * Math.sin(ph) * Math.cos(th)), bb, cov); });
      // only what really covers it: a part that hides less than a fifth of it stays solid, unless the part would still be hidden then
      var few = {}, own = {}; parts.forEach(function (q) { if (cov[q.id] >= cov._n * 0.2) few[q.id] = 1; });
      sights(peek.p, camPos(camT), bb, own); var left = 0; parts.forEach(function (q) { if (own[q.id] && !few[q.id]) left = Math.max(left, own[q.id]); }); if (left > own._n * 0.4) few = cov;
      parts.forEach(function (q) { q.ghT = q !== peek.p && few[q.id] ? 1 : 0; }); peek.th = camT.theta; peek.ph = camT.phi; syncCaps();
    }
    function endPeek(back) {
      if (!peek) return; var was = peek; peek = null; parts.forEach(function (q) { q.ghT = 0; }); syncCaps(); if (peekEl) peekEl.classList.add('gone');
      if (back && was.cam) { camK = 4; camT.r = was.cam.r; camT.tx = was.cam.tx; camT.ty = was.cam.ty; camT.tz = was.cam.tz; }
    }
    function showPart(p) {   // called for parts picked in a list
      endPeek(true); if (!p || cfg.reveal === false || state.xray || isolated || !p.node.visible) return;
      root.updateMatrixWorld(true);
      var bb = partBox(p); if (bb.isEmpty() || sights(p, camPos(camT), bb) >= 0.34) return;
      var keep = { r: camT.r, tx: camT.tx, ty: camT.ty, tz: camT.tz }, v = clearView(p, 4.2, 1.7, 0.35), at = { theta: v.th, phi: v.ph, r: v.dist, tx: v.c.x, ty: v.c.y, tz: v.c.z }, d = v.th - cam.theta; d = Math.atan2(Math.sin(d), Math.cos(d));
      stopSpin(); camK = 4;
      if (sights(p, camPos(at), bb) >= 0.5) { camT.theta = cam.theta + d; camT.phi = v.ph; camT.r = v.dist; camT.tx = v.c.x; camT.ty = v.c.y; camT.tz = v.c.z; return; }   // it was only on the far side
      peek = { p: p, cam: keep }; camT.r = clamp(v.dist * 1.15, R * 1.5, keep.r); camT.tx = v.c.x * 0.8; camT.ty = keep.ty + (v.c.y - keep.ty) * 0.8; camT.tz = v.c.z * 0.8;
      peekCovers(); if (peekEl) { peekEl.querySelector('span').textContent = isPhone() ? 'Inside the machine' : p.name + ': inside the machine'; peekEl.classList.remove('gone'); hint.classList.add('gone'); }
    }
    if (peekEl) peekEl.querySelector('button').onclick = function () { endPeek(true); };
    var peekT = 0;
    function stepPeek(dt) {
      if (peek) { peekT += dt; if (peekT > 0.3 && (Math.abs(camT.theta - peek.th) > 0.28 || Math.abs(camT.phi - peek.ph) > 0.2)) { peekT = 0; peekCovers(); }
        if (state.xray || isolated || selected !== peek.p || peek.p.ex > 0.2) endPeek(false); }
      var ch = false; parts.forEach(function (q) { if (q.gh === q.ghT) return; ch = true; q.gh = q.ghT > q.gh ? Math.min(q.ghT, q.gh + dt * 3) : Math.max(q.ghT, q.gh - dt * 3); if (!LITE) q.meshes.forEach(function (m) { m.castShadow = q.gh < 0.5; }); });
      if (ch) applyOpacity();
    }

    function openShared() {   // arriving through a shared link: taken apart, that part lit up, camera glides to it from its clearest side
      var id = location.hash.slice(1).toLowerCase(), p = F.share && parts.filter(function (q) { return q.slug === id; })[0];
      if (!p) return false;
      staggerT.forEach(clearTimeout); stopSpin(); isolated = null; p.hidden = false; refreshVis();
      parts.forEach(function (q) { q.user.set(0, 0, 0); q.userT.set(0, 0, 0); q.ex = q.exT = 1; });
      slider.value = 100; applyPositions(); root.updateMatrixWorld(true);
      var v9 = clearView(p, 3.2, 2), c = v9.c, dist = v9.dist, th = v9.th, ph = v9.ph;
      select(p); shared = p;
      var row = document.querySelector('.row-p.sel'), host = $('#parts'); if (row) host.scrollTop = Math.max(0, row.offsetTop - host.clientHeight / 2);
      cam.r = camT.r = fitDist(); cam.ty = camT.ty = CENTER.y + (explodedMidY() - CENTER.y) * 0.85 + lift * 0.6; lastLift = lift;
      setTimeout(function () { camT.tx = c.x; camT.ty = c.y; camT.tz = c.z; camT.r = dist; camT.theta = th; camT.phi = ph; }, 700);
      return true;
    }
    var isoCam = null; function backCam() { if (!isoCam) return; camT.r = isoCam.r; camT.tx = isoCam.tx; camT.ty = isoCam.ty; camT.tz = isoCam.tz; isoCam = null; }   // Isolate moves the camera to the part and back (29 Dec 2026)
    function isOut(p) { return p.exT > 0.02 || p.userT.lengthSq() > R * R * 1e-5; }
    function syncPut() { var b = $('#bPut'); if (b && selected) b.classList.toggle('hide', !isOut(selected)); }   // "Put back" only while the part is out
    function renderInfo() {
      var el = $('#sel');
      if (!selected) { el.innerHTML = '<p class="empty">Click or tap any part to see what it is. ' + (F.drag ? 'Drag it to pull it out.' : '') + '</p>'; return; }
      var p = selected;
      el.innerHTML = '<span class="tag">' + esc(p.cat) + '</span><h2>' + esc(p.name) + '</h2>' + (p.desc ? '<p>' + esc(p.desc) + '</p>' : '') +
        '<table class="kv">' + (p.partNo ? '<tr><td>Part no.</td><td><b>' + esc(p.partNo) + '</b></td></tr>' + (p.qty > 1 ? '<tr><td>In machine</td><td>' + p.qty + '</td></tr>' : '') + (p.sold ? '<tr><td>Sold</td><td>' + esc(soldAs(p).replace(/^Sold /, '')) + '</td></tr>' : '') : '') + p.details.map(function (d) { return '<tr><td>' + esc(d[0]) + '</td><td>' + esc(d[1]) + '</td></tr>'; }).join('') + (p.inKit ? '<tr><td>Also in kit</td><td><b>' + esc(p.inKit.partNo) + '</b>' + (ORDER ? ' <button type="button" class="lnk" data-ord="add" data-k="' + p.inKit.k + '"' + (order[p.inKit.k] ? ' disabled>In your order' : '>Add kit') + '</button>' : cfg.enquiry ? ' <a class="lnk" target="_blank" rel="noopener" href="' + esc(enquiryHref([p.inKit])) + '">' + esc(ENQ) + '</a>' : '') + '</td></tr>' : '') + (p.hideSize ? '' : '<tr><td>Width</td><td>' + fmtLen(p.size.x) + '</td></tr><tr><td>Height</td><td>' + fmtLen(p.size.y) + '</td></tr><tr><td>Depth</td><td>' + fmtLen(p.size.z) + '</td></tr>') + '</table>' +   // hideSize: a part made of separate pieces (e.g. 2 seats), whose overall box would mislead
        '<div class="acts"><button class="btn' + (isOut(p) ? '' : ' hide') + '" id="bPut">Put back</button><button class="btn" id="bIso">' + (isolated === p ? 'Show all' : 'Isolate') + '</button>' +
        (ORDER && p.row ? (order[p.row.k] ? ordCtl(p.row) + '<button type="button" class="btn pri" id="bOrd">See order (' + ordCount() + ')</button>' : '<button type="button" class="btn pri" data-ord="add" data-k="' + p.row.k + '">Add to order</button>') : (p.partNo || (ORD && !p.example)) && cfg.enquiry ? '<a class="btn pri" target="_blank" rel="noopener" href="' + esc(enquiryHref([p])) + '">' + esc(ENQ) + '</a>' : '') +
        (partLink(p) ? '<button class="btn" id="bShare">Share this part</button>' : '') + '</div><div id="shareBox" class="hide"></div>';
      if ($('#bShare')) $('#bShare').onclick = function () { sharePart(p); };
      if ($('#bOrd')) $('#bOrd').onclick = function () { if ($('#bom').classList.contains('hide')) $('#bBOM').click(); var t = $('#bom').querySelector('tr[data-row="' + p.row.k + '"]'); if (t) t.scrollIntoView({ block: 'nearest' }); };
      $('#bPut').onclick = function () { p.userT.set(0, 0, 0); p.exT = 0; };
      $('#bIso').onclick = function () { endPeek(false); isolated = isolated === p ? null : p; refreshVis(); renderInfo();
        if (isolated) { isoCam = { r: camT.r, tx: camT.tx, ty: camT.ty, tz: camT.tz }; root.updateMatrixWorld(true); var b = partBox(p), c = b.getCenter(new THREE.Vector3()), v = camera.fov * Math.PI / 360, h = Math.atan(Math.tan(v) * camera.aspect); stopSpin(); camK = 5; camT.r = Math.max(b.getSize(new THREE.Vector3()).length() / 2 / Math.sin(Math.min(v, h)) * (isPhone() ? 1.25 : 1.6), R * 0.12); camT.tx = c.x; camT.ty = c.y; camT.tz = c.z; }
        else backCam(); };
    }
    function renderSpecs() {
      var h = '';
      if (F.specs && cfg.specs && cfg.specs.length) {
        h += '<h3>Specs</h3><table class="kv">' + cfg.specs.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</table>';
      }
      h += '<h3>' + esc(cfg.sizeLabel || 'Overall size (model)') + '</h3><table class="kv"><tr><td>Width</td><td>' + fmtLen(MSIZE.x) + '</td></tr><tr><td>Height</td><td>' + fmtLen(MSIZE.y) + '</td></tr><tr><td>Depth</td><td>' + fmtLen(MSIZE.z) + '</td></tr></table>';
      if (cfg.sources && cfg.sources.length) h += '<div class="src">Sources: ' + cfg.sources.map(function (x) { return '<a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.label) + '</a>'; }).join(' · ') + '</div>';
      if (cfg.note) h += '<div class="src">' + esc(cfg.note) + '</div>';
      $('#specs').innerHTML = h;
    }
    function select(p, quiet) {   // quiet: chosen by the guide. On phones no part card then, or it covers the step text and its Next button (fixed 23 Dec 2026)
      if (p && p !== selected) hlT0 = performance.now();
      selected = p;
      document.querySelectorAll('.row-p').forEach(function (r) { r.classList.toggle('sel', !!p && r.dataset.id === p.id); });
      refreshHL(); renderInfo();
      if (p && F.info && window.innerWidth > 820 && $('#info').classList.contains('hide')) { $('#info').classList.remove('hide'); $('#tglInfo').setAttribute('aria-pressed', 'true'); resize(); }
      if (quiet && SHEETS && isPhone()) { ['#parts', '#info', '#bom'].forEach(function (q) { var o = $(q); if (o && !o.classList.contains('hide')) { o.classList.add('hide'); var b = sheetBtn(o); if (b) b.setAttribute('aria-pressed', 'false'); } }); syncSheets(); }
      else if (SHEETS && isPhone() && F.info) {   // phones: tapping a part opens a small part card; tapping empty space closes it again
        if (p) { $('#info').classList.remove('hide'); $('#tglInfo').setAttribute('aria-pressed', 'true'); sheetOpened($('#info'), $('#info').dataset.sheet === 'full' ? 'full' : 'peek'); }
        else if ($('#info').dataset.sheet === 'peek' && !$('#info').classList.contains('hide')) { $('#info').classList.add('hide'); $('#tglInfo').setAttribute('aria-pressed', 'false'); }
        syncSheets();
      }
    }

    /* ---------------- phone panels as bottom sheets (added 15 Dec 2026) ----------------
       On screens up to 820 px the parts list, part info and spare-parts list slide up from the bottom and stop halfway,
       so the product stays visible above them (the view shifts up and zooms out to fit). The grab bar at the top:
       drag up = taller, drag down = smaller / close, tap = half <-> full. Tapping a part opens a small "peek" card.
       cfg.mobileSheets: false keeps the old full-height phone panels. */
    var SHEETS = cfg.mobileSheets !== false;
    function isPhone() { return window.innerWidth <= 820; }
    var SHEET_H = { peek: 0.36, half: 0.52, full: 1 };
    function sheetPx(mode) { var h = window.innerHeight; return mode === 'full' ? h - 64 : Math.round(h * SHEET_H[mode]); }
    function sheetOpened(panel, mode) {
      if (!SHEETS || !isPhone()) return;
      ['#parts', '#info', '#bom'].forEach(function (q) { var o = $(q); if (o && o !== panel && !o.classList.contains('hide')) { o.classList.add('hide'); var b = sheetBtn(o); if (b) b.setAttribute('aria-pressed', 'false'); } });
      panel.dataset.sheet = mode; panel.style.height = sheetPx(mode) + 'px';
    }
    function sheetBtn(panel) { return panel.id === 'parts' ? $('#tglParts') : panel.id === 'info' ? $('#tglInfo') : $('#bBOM'); }
    function openSheet() { if (!SHEETS || !isPhone()) return null; var r = null; ['#parts', '#info', '#bom'].forEach(function (q) { var o = $(q); if (o && !o.classList.contains('hide')) r = o; }); return r; }
    var sheetTimer = 0;
    function syncSheets() {
      if (!isPhone()) ['#parts', '#info', '#bom'].forEach(function (q) { var o = $(q); if (o) { o.style.height = ''; delete o.dataset.sheet; } });   // a sheet height set while the window was narrow must not stay on a wide one (28 Dec 2026)
      if (SHEETS) ['#parts', '#info', '#bom'].forEach(function (q) { ensureGrab($(q)); });
      document.body.classList.toggle('sheets', SHEETS && isPhone());
      document.body.classList.toggle('sheet-open', !!openSheet());
      resize(); clearTimeout(sheetTimer); sheetTimer = setTimeout(resize, 300);   // again after the height animation
    }
    function ensureGrab(panel) {   // the parts list and spare list rebuild their HTML, so put the grab bar back when it's gone
      if (!SHEETS || !panel || (panel.firstChild && panel.firstChild.className === 'grab')) return;
      var g = document.createElement('div'); g.className = 'grab'; g.setAttribute('aria-hidden', 'true'); panel.insertBefore(g, panel.firstChild);
      var y0 = null, h0 = 0, moved = false;
      g.addEventListener('pointerdown', function (e) { y0 = e.clientY; h0 = panel.getBoundingClientRect().height; moved = false; panel.classList.add('dragging'); g.setPointerCapture(e.pointerId); });
      g.addEventListener('pointermove', function (e) { if (y0 === null) return; var dy = e.clientY - y0; if (Math.abs(dy) > 6) moved = true;
        panel.style.height = clamp(h0 - dy, 80, window.innerHeight - 64) + 'px'; resize(); });
      function end(e) { if (y0 === null) return; var dy = e.clientY - y0; y0 = null; panel.classList.remove('dragging');
        var mode = panel.dataset.sheet || 'half';
        if (!moved) mode = mode === 'full' ? 'half' : 'full';
        else { var hh = h0 - dy, best = 'peek', bd = 1e9;
          if (hh < sheetPx('peek') * 0.6) { panel.classList.add('hide'); var b = sheetBtn(panel); if (b) b.setAttribute('aria-pressed', 'false'); syncSheets(); return; }
          ['peek', 'half', 'full'].forEach(function (m) { var d = Math.abs(sheetPx(m) - hh); if (d < bd) { bd = d; best = m; } }); mode = best; }
        panel.dataset.sheet = mode; panel.style.height = sheetPx(mode) + 'px'; syncSheets(); }
      g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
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
      tmp2.copy(CENTER).project(camera); var cx = (tmp2.x + 1) / 2 * W, cy = (1 - tmp2.y) / 2 * Hh, shown = [], pl = $('#parts'), pr = $('#info'), maxX = W > 820 && pr && !pr.classList.contains('hide') ? pr.getBoundingClientRect().left - 4 : W - 4, minX = W > 820 && pl && !pl.classList.contains('hide') ? pl.getBoundingClientRect().right + 6 : 4;
      var few = null; if (W <= 820 && parts.length > 10) few = labelEls.filter(function (L) { return L.p.node.visible; }).sort(function (a, b) { return (b.p === selected) - (a.p === selected) || (b.p.found ? 1 : 0) - (a.p.found ? 1 : 0) || b.p.size.length() - a.p.size.length(); }).slice(0, 9);   // phones: the biggest parts and the chosen one, not all of them (29 Dec 2026)
      labelEls.forEach(function (L) {
        var p = L.p, show = (state.labels || (p === shared && p === selected)) && p.node.visible && (!few || few.indexOf(L) >= 0) && (p.ex > 0.25 || p.user.length() > R * 0.1 || isolated === p);
        if (show) { tmp.copy(p.center).addScaledVector(p.dir, p.ex).add(p.user); tmp.y += lift; tmp.project(camera); if (tmp.z > 1) show = false; }
        if (!show) { if (L.el.style.display !== 'none') { L.el.style.display = 'none'; L.ln.style.display = 'none'; } return; }
        var sx = (tmp.x + 1) / 2 * W, sy = (1 - tmp.y) / 2 * Hh, dx = sx - cx, dy = sy - cy, dl = Math.hypot(dx, dy) || 1;
        var lx = sx + dx / dl * 40, ly = sy + dy / dl * 40 - 8;
        L.el.style.display = 'block'; L.ln.style.display = 'block';
        var lw = L.el.offsetWidth, lh = L.el.offsetHeight || 20;
        shown.push({ L: L, sx: sx, sy: sy, lx: lx, ly: ly, right: dx >= 0, x0: clamp(dx >= 0 ? lx : lx - lw, minX, Math.max(minX, maxX - lw)), w: lw, h: lh });   // never past the screen edge
      });
      // keep labels from sitting on top of each other (added 18 Dec 2026): per side, top to bottom, push a label down
      // when it overlaps one already placed; the leader line still points at the part.
      shown.sort(function (a, b) { return a.ly - b.ly; });
      for (var i = 0; i < shown.length; i++) { var A = shown[i];
        for (var j = 0, tries = 0; j < i; j++) { var B = shown[j];
          if (A.x0 < B.x0 + B.w + 4 && B.x0 < A.x0 + A.w + 4 && A.ly < B.ly + B.h + 3 && B.ly < A.ly + A.h + 3) { A.ly = B.ly + B.h + 3; if (tries++ < 60) j = -1; } } }
      shown.forEach(function (A) { var L = A.L;
        L.el.style.transform = 'translate(' + A.x0.toFixed(1) + 'px,' + (A.ly - 10).toFixed(1) + 'px)';
        L.ln.setAttribute('x1', A.sx.toFixed(1)); L.ln.setAttribute('y1', A.sy.toFixed(1)); L.ln.setAttribute('x2', A.lx.toFixed(1)); L.ln.setAttribute('y2', A.ly.toFixed(1));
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
      var lm = new THREE.LineBasicMaterial({ color: cfg.accent || '#ffb020', depthTest: false, transparent: true }), b = MBOX, y = b.min.y + 0.002 * R, th = R * 0.09, o = R * 0.25;
      function line(a, c, tick, text, off) {
        var t = tick.clone().multiplyScalar(R * 0.05);
        var g = new THREE.BufferGeometry().setFromPoints([a, c, a.clone().sub(t), a.clone().add(t), c.clone().sub(t), c.clone().add(t)]);
        var l = new THREE.LineSegments(g, lm); l.renderOrder = 19; dimGroup.add(l);
        var sp = textSprite(text, th); sp.position.copy(a).add(c).multiplyScalar(0.5).add(off); dimGroup.add(sp);
      }
      line(V3(b.min.x, y, b.max.z + o), V3(b.max.x, y, b.max.z + o), V3(0, 0, 1), 'Width ' + fmtLen(MSIZE.x), V3(0, th * 0.8, 0));
      line(V3(b.max.x + o, y, b.min.z), V3(b.max.x + o, y, b.max.z), V3(1, 0, 0), 'Depth ' + fmtLen(MSIZE.z), V3(0, th * 0.8, 0));
      line(V3(b.min.x - o, b.min.y, b.max.z), V3(b.min.x - o, b.max.y, b.max.z), V3(1, 0, 0), 'Height ' + fmtLen(MSIZE.y), V3(-th * 2.5, 0, 0));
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
      renderer.toneMappingExposure = L.exp * 0.92;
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
      var objs = []; parts.forEach(function (p) { if (p.node.visible && !p.ghT) p.meshes.forEach(function (m) { objs.push(m); }); });
      var hits = ray.intersectObjects(objs, false);
      for (var i = 0; i < hits.length; i++) {
        var p = meshPart.get(hits[i].object);
        if (state.slice && !(p && keepWhole(p)) && clipPlane.distanceToPoint(hits[i].point) < 0) continue;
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
        if (pinch.d > 0 && d > 0) camT.r = clamp(camT.r * pinch.d / d, R * (isolated ? 0.1 : 1.1), R * 45);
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
      camT.r = clamp(camT.r * Math.exp(e.deltaY * 0.0012), R * (isolated ? 0.1 : 1.1), R * 45);
    }, { passive: false });
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape') { select(null); if (isolated) backCam(); isolated = null; refreshVis(); } });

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
      endPeek(false); camK = 10;
      staggered(1, false); slider.value = 100; ensureFit(); setTimeout(ensureFit, 1000);
      camT.ty = Math.max(camT.ty, CENTER.y + (explodedMidY() - CENTER.y) * 0.85 + lift * 0.6);
    };
    $('#bAssemble').onclick = function () { endPeek(false); parts.forEach(function (p) { p.userT.set(0, 0, 0); }); staggered(0, true); slider.value = 0; camT.ty = CENTER.y; if (isolated) { isolated = null; isoCam = null; refreshVis(); renderInfo(); }
      camK = 5; clearTimeout(asmT); asmT = setTimeout(function () { if (meanT() > 0.01) return; camT.r = fitDist(); camT.tx = 0; camT.tz = 0; }, 1050); };   // and back to the normal distance (29 Dec 2026)
    var asmT;
    document.querySelectorAll('[data-view]').forEach(function (b) { b.onclick = function () { endPeek(false); setView(b.dataset.view); stopSpin(); }; });
    document.querySelectorAll('[data-scene]').forEach(function (b) { b.onclick = function () { setScene(b.dataset.scene); }; });
    function syncChips() { document.querySelectorAll('[data-t]').forEach(function (b) { b.setAttribute('aria-pressed', state[b.dataset.t] ? 'true' : 'false'); }); }
    document.querySelectorAll('[data-t]').forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.t; state[k] = !state[k];
        if (k === 'dims') { dimGroup.visible = state.dims; camT.r = fitDist() * (state.dims && window.innerWidth > 820 ? 1.35 : 1); }   // room for the size labels beside the panels
        if (k === 'compare') { cmpGroup.visible = state.compare; camT.r = fitDist(); }
        if (k === 'slice') { $('#sliceRow').classList.toggle('hide', !state.slice); updateClip(); measureDock(); }
        syncChips(); applyLook();
      };
    });
    // wide screens: the valve button sits with Explode/Assemble so the Show row keeps one line (phones keep it in the scrolling chip row)
    if ($('#bCycle') && window.innerWidth > 820) { var bcy = $('#bCycle'), sepB = bcy.previousElementSibling; if (sepB && sepB.classList.contains('sep')) sepB.remove(); $('#exRow').appendChild(bcy); }
    if ($('#bCycle')) $('#bCycle').onclick = function () {
      if (state.animate) { state.animate = false; syncChips(); cycManual = cycDir > 0 ? 1 : 0; if (!TRAVEL) cycManual = null; cycLin = TRAVEL ? invSmooth(cycClosed) : cycClosed; }
      if (EXT && (meanT() > 0.01 || meanEx() > 0.05)) {   // taken apart: put it back together first, then move
        $('#bAssemble').click(); setView('iso'); clearInterval(extWait); extWait = setInterval(function () { if (meanT() > 0.001 || meanEx() > 0.02) return; clearInterval(extWait); setView('iso'); $('#bCycle').click(); }, 150); return; }
      cycManual = (cycManual === null ? cycClosed > 0.5 : cycManual === 1) ? 0 : 1;
      if (!state.slice && !state.xray && (cfg.flow || cfg.oil)) { var sb = document.querySelector('[data-t="slice"]'); if (sb) sb.click(); }   // show the inside so the flow can be seen
    };
    document.querySelectorAll('[data-axis]').forEach(function (b) {
      b.onclick = function () {
        var cw = cfg.cutaway || {};
        if (typeof cw.otherPos === 'number' && b.dataset.axis !== slice.axis) {   // each cut direction starts at its own place
          slice.pos = clamp(b.dataset.axis === (cw.axis || 'x') ? (typeof cw.pos === 'number' ? cw.pos : 0.5) : cw.otherPos, 0, 1); $('#slicePos').value = Math.round(slice.pos * 100); }
        slice.axis = b.dataset.axis; document.querySelectorAll('[data-axis]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); updateClip(); applyLook(); };   // applyLook: "noCut" parts can differ per direction
    });
    $('#slicePos').addEventListener('input', function () { slice.pos = this.value / 100; updateClip(); });
    // cfg.cutaway = { axis: 'x' | 'z', pos: 0..1 } sets the starting cut (e.g. 'z' to slice a pump front-to-back through its casing);
    //   otherPos: 0..1 = where the other direction starts (when a handle or motor shifts the middle away from the interesting part)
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
        if (show) sheetOpened(panel, 'half');
        syncSheets();
      };
    }
    togglePanel($('#tglParts'), $('#parts'), $('#info'), $('#tglInfo'), F.partsList);
    togglePanel($('#tglInfo'), $('#info'), $('#parts'), $('#tglParts'), F.info);
    var startCompact = window.innerWidth <= 820 || (EMBED && window.innerWidth < 1100) || cfg.panels === 'closed';
    if (startCompact) { ['#parts', '#info'].forEach(function (q) { $(q).classList.add('hide'); }); $('#tglParts').setAttribute('aria-pressed', 'false'); $('#tglInfo').setAttribute('aria-pressed', 'false'); }
    $('#tglLite').setAttribute('aria-pressed', LITE ? 'true' : 'false');
    $('#tglLite').onclick = function () { setLite(!LITE); };

    /* ---------------- layout ---------------- */
    function measureDock() { document.documentElement.style.setProperty('--dockH', (($('#dock').offsetHeight) || 140) + 'px'); if (typeof syncSheets === 'function') syncSheets(); else resize(); }
    function resize() {
      var w = window.innerWidth, h = window.innerHeight;
      renderer.setSize(w, h, false); camera.aspect = w / h;
      var desk = w > 820, gOn = !$('#guide').classList.contains('hide'), lw = desk && (gOn || !$('#parts').classList.contains('hide')) ? 252 : 0, rw = desk && !$('#info').classList.contains('hide') ? 302 : 0;
      var dockH = ($('#dock').offsetHeight || 140) + 12;
      var sh = typeof openSheet === 'function' ? openSheet() : null;
      if (!sh && gOn && !desk) sh = $('#guide');   // phone guide: same, above the step text
      if (sh) {   // phone sheet open: centre the product in the space between the top bar and the sheet, zoomed out to fit
        var topH = ($('.top') ? $('.top').getBoundingClientRect().bottom : 60) + 6, sheetTop = sh.getBoundingClientRect().top, vis = Math.max(80, sheetTop - topH);
        camera.zoom = clamp(1.3 * vis / Math.max(1, h - dockH - topH), 0.35, 1);
        camera.setViewOffset(w, h, 0, h / 2 - (topH + sheetTop) / 2, w, h);
      } else { camera.zoom = 1; camera.setViewOffset(w, h, -(lw - rw) / 2, (dockH - 56) / 2, w, h); }
      camera.updateProjectionMatrix();
    }
    window.addEventListener('resize', measureDock);

    /* ---------------- go ---------------- */
    buildList(); renderInfo(); renderSpecs(); setScene(sceneMode); applyLook(); refreshVis(); syncChips(); updateClip(); measureDock();
    cam.r = camT.r = fitDist();
    if (F.autospin && cfg.autoSpin) { state.spin = true; syncChips(); }
    if (missing > 0) flash(missing + ' part name(s) in product.json were not found in the model', 6);
    else flash(isPhone() ? 'Drag to turn \u00b7 hold a part to pull it out' : EMBED ? 'Drag to rotate · hold a part to pull it out · click, then scroll to zoom' : 'Drag to rotate · press and hold a part to pull it out · scroll / pinch to zoom', 5);
    if (openShared()) flash('Shared part: ' + selected.name, 6);
    window.addEventListener('hashchange', function () { if (openShared()) flash('Shared part: ' + selected.name, 6); });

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
      if (state.animate) { cycT += dt; cycManual = null; cycClosed = cycleTarget(); cycLin = cycClosed; }
      else { var cTo = cycManual === null ? 0 : cycManual; cycLin += clamp(cTo - cycLin, -dt / (TRAVEL || 0.9), dt / (TRAVEL || 0.9)); cycClosed = smooth(cycLin); }   // by hand (or Animate off): ~1 s quarter turn
      if (TRAVEL && cycManual === 0 && cycLin <= 0) cycManual = null;   // fully back in: the status line goes away
      if (EXT) { var mx9 = 0; parts.forEach(function (p) { mx9 = Math.max(mx9, p.ex, p.exT); }); cycClosed *= 1 - mx9; if (mx9 > 0.5 && !state.animate) { cycManual = null; cycLin = 0; } }
      if (dt > 0) { var dv = (cycClosed - cycPrev) / dt; cycPrev = cycClosed; if (Math.abs(dv) > 1e-3) cycDir = dv > 0 ? 1 : -1; cycVel = dv; }
      if (CB) { var cs = ((TRAVEL ? (state.animate ? cycDir > 0 : cycManual === 1) : cycClosed > 0.5) ? 1 : 0) + (state.animate || cycManual !== null ? 2 : 0); if (cs !== cycShown) { cycShown = cs; var bc = $('#bCycle'), tc = $('#cycPill'), cl = cs & 1;
        if (bc) { bc.textContent = cl ? (CB.open || 'Open') : (CB.close || 'Close'); bc.setAttribute('aria-pressed', cl ? 'true' : 'false'); }
        if (tc) { tc.textContent = cl ? (CB.closedText || 'Closed') : (CB.openText || 'Open'); tc.classList.toggle('gone', !(cs & 2)); if (cs & 2) { var hn = $('#hint'); if (hn) hn.classList.add('gone'); } } } }   // status pill while the valve is being worked
      wvA += clamp((state.animate ? 1 : 0) - wvA, -dt * 2, dt * 2); if (state.animate) wvT += dt;
      if (cfg.cycle && cfg.cycle.status) {   // pump status line: cfg.cycle.status = { up: text while the stroke moves +, down: text while it moves - }
        var wsS = state.animate ? (Math.cos(Math.PI * 2 * wvT / cycP) >= 0 ? 1 : 2) : 0;
        if (wsS !== wvShown) { wvShown = wsS; var tp = $('#cycPill'); if (tp) { if (wsS) tp.textContent = wsS === 1 ? cfg.cycle.status.up : cfg.cycle.status.down; tp.classList.toggle('gone', !wsS); if (wsS) { var hn2 = $('#hint'); if (hn2) hn2.classList.add('gone'); } } } }
      spins.forEach(function (s2) {
        if (s2.wave) { var wth = Math.PI * 2 * wvT / (s2.period || cycP) + s2.phase, wsn = Math.sin(wth), wv = wvA * (s2.wave === 'pulse' ? Math.max(0, wsn) : wsn);
          if (s2.move) s2.node.position.copy(s2.base).addScaledVector(s2.move, wv); if (s2.swing) s2.node.quaternion.setFromAxisAngle(s2.axis, s2.swing * wv);
          if (s2.stretch) s2.node.scale.set(1 + s2.stretch.x * wv, 1 + s2.stretch.y * wv, 1 + s2.stretch.z * wv); return; }
        if (s2.swing) s2.node.quaternion.setFromAxisAngle(s2.axis, s2.swing * cycClosed);
        else if (s2.move) s2.node.position.copy(s2.base).addScaledVector(s2.move, cycClosed);
        else if (state.animate) s2.node.rotateOnAxis(s2.axis, s2.speed * dt);
      });
      hlPulse(now); stepPeek(dt); syncPut();
      updateFlow(dt, meanEx()); if (oil) updateOil(dt, meanEx());
      if (state.spin) camT.theta += dt * 0.35;
      applyPositions();
      camT.ty = CENTER.y + lift * 0.6 + (camT.ty - CENTER.y - lastLift * 0.6); lastLift = lift;
      updateCamera(dt);
      var mex = meanEx(), sx = R * 1.25 * (state.compare ? cmpFit : 1), far9 = EXT ? EXT.length() * cycClosed : 0;
      key.position.set(CENTER.x - R * 3, R * 5, CENTER.z - R * 2.5); key.target.position.copy(CENTER);
      // shadow area: tight around the product (finer shadow edges), but always as far as the part that is furthest out, so no shadow is cut off
      parts.forEach(function (p) { tmp.copy(p.center).addScaledVector(p.dir, p.ex).add(p.user).sub(CENTER); tmp.y += lift; sx = Math.max(sx, (tmp.length() + p.size.length() / 2 + far9) * 1.03); });
      sc.left = -sx; sc.right = sx; sc.top = sx; sc.bottom = -sx; sc.updateProjectionMatrix(); key.shadow.normalBias = sx * 0.0032;   // grows with the area, or big exploded views get dark specks
      rim.position.set(R * 3, R * 1.5, R * 4);
      sky.position.copy(camera.position);
      if (dimGroup.visible) dimGroup.children.forEach(function (c) { c.visible = mex < 0.15; });
      if (flashT > 0) { flashT -= dt; if (flashT <= 0) hint.classList.add('gone'); }
      var pc = Math.round(mex * 100); if (pc !== lastPct) { pct.textContent = pc + '%'; lastPct = pc; }
      updateLabels();
      if (EXT) { contact.scale.x = cw + Math.abs(EXT.x) * cycClosed; contact.scale.y = cd + Math.abs(EXT.z) * cycClosed; contact.position.x = CENTER.x + EXT.x / 2 * cycClosed; contact.position.z = CENTER.z + EXT.z / 2 * cycClosed; }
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
      var gBox = $('#guide'), gi = -1, glideT = 0;
      var showStep = function (i) {
        endPeek(false);
        gi = Math.max(0, Math.min(GUIDE.length - 1, i));
        staggerT.forEach(clearTimeout);   // an Assemble still running would put parts back during the guide
        var out = {};
        for (var k = 0; k <= gi; k++) (GUIDE[k].parts || []).forEach(function (n) { out[n] = 1; });
        parts.forEach(function (p) { p.exT = out[p.key] ? 1 : 0; p.userT.set(0, 0, 0); });
        isolated = null; refreshVis();
        slider.value = Math.round(meanT() * 100);
        var st = GUIDE[gi];
        if (st.view) setView(st.view); else ensureFit();
        var up = 0; parts.forEach(function (p) { if (p.exT > 0.5) up = Math.max(up, p.dir.y); });
        camT.ty = CENTER.y + up * 0.4;            // keep lifted parts in frame
        var fp = st.focus && byKey[st.focus], g0 = gi;
        if (cycManual !== null || state.animate || cycClosed > 0) { state.animate = false; cycManual = null; cycLin = cycClosed = 0; syncChips();   // back to rest now, or the camera aims at where a moved part was
          spins.forEach(function (s2) { if (s2.wave) return; if (s2.move) s2.node.position.copy(s2.base); if (s2.swing) s2.node.quaternion.setFromAxisAngle(s2.axis, 0); }); }
        if (gBox.classList.contains('hide') && state.slice) document.querySelector('[data-t="slice"]').click();   // the guide starts with whole parts (Extend / Close valve open the Cutaway); it can be switched on again
        clearTimeout(glideT);
        if (fp && !st.view) {   // camera glide (23 Dec 2026): see where everything ends up, find the clearest side, then move there. Whole machine when a step has no focus or sets its own view.
          var was = parts.map(function (p) { return p.ex; }), l0 = lift; parts.forEach(function (p) { p.ex = p.exT; p.user.set(0, 0, 0); });
          applyPositions(); root.updateMatrixWorld(true); var v8 = clearView(fp, st.zoom ? 5.2 / st.zoom : 5.2, st.zoom ? 1.8 / st.zoom : 1.8, 0.62), l1 = lift;
          parts.forEach(function (p, i) { p.ex = was[i]; }); applyPositions(); lift = l0; root.updateMatrixWorld(true);
          var go = function () { if (gi !== g0) return; var d = v8.th - cam.theta; d = Math.atan2(Math.sin(d), Math.cos(d)); camT.theta = cam.theta + d; camT.phi = v8.ph; camT.r = v8.dist; camT.tx = v8.c.x; camT.ty = v8.c.y - (l1 - lift) * 0.6; camT.tz = v8.c.z; };
          camK = 3.2; glideT = setTimeout(go, was.some(function (x, i) { return Math.abs(x - parts[i].exT) > 0.05; }) ? 650 : 60);
        } else { camK = 10; if (!st.view) { setView('iso'); camT.ty = CENTER.y + up * 0.4; } [500, 1100, 1800].forEach(function (t) { setTimeout(function () { if (gi === g0) ensureFit(); }, t); }); }
        select(fp || null, true);
        $('#gStep').textContent = 'Step ' + (gi + 1) + ' of ' + GUIDE.length;
        $('#gTitle').textContent = st.title || '';
        $('#gText').textContent = st.text || '';
        $('#gPrev').disabled = gi === 0;
        $('#gNext').textContent = gi === GUIDE.length - 1 ? 'Finish' : 'Next';
        if (gBox.classList.contains('hide') && window.innerWidth > 820) {   // on desktop the guide takes the parts-list spot
          partsWasOpen = !$('#parts').classList.contains('hide');
          $('#parts').classList.add('hide'); $('#tglParts').setAttribute('aria-pressed', 'false'); resize();
        }
        gBox.classList.remove('hide'); hint.classList.add('gone'); stopSpin(); resize();
      };
      var partsWasOpen = false;
      var exitGuide = function () {
        gi = -1; clearTimeout(glideT); camK = 10; setView('iso'); gBox.classList.add('hide');
        if (partsWasOpen) { $('#parts').classList.remove('hide'); $('#tglParts').setAttribute('aria-pressed', 'true'); partsWasOpen = false; }
        resize();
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
      var sc0 = document.querySelector('script[src*="js/loaders/GLTFLoader"]');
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
        var aoOn = (cfg.ao !== 0) && !peek && !state.xray && !state.wire && !state.slice, dof = meanEx() > 0.2 ? 0 : (o.dof || 0);   // blur only suits assembled hero shots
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
            if (o === sky || o === floor || o === contact || o.userData.capStuff) { if (o.visible) { o.visible = false; hid.push(o); } return; }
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
        if (THREE.SSAOPass && THREE.UnrealBloomPass) { try { initPost(); } catch (err) { post = null; } return; }   // already packed in (single file)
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
    window.__viewer = { parts: parts, state: state, camT: camT, select: select, setScene: setScene, setView: setView, showPart: function (p) { select(p); showPart(p); }, peek: function () { return peek ? parts.filter(function (q) { return q.ghT; }).map(function (q) { return q.name; }) : null; }, size: SIZE, config: cfg, features: F, snapshot: snapshot };
  }
}

boot();
})();

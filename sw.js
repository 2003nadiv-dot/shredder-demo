/* Offline viewer: made by tools-offline.py, re-run it after changes. */
var V = "v3d-plastic-shredder-4eb37e4728", FILES = ["./", "index.html", "viewer.js", "product.json", "manifest.webmanifest", "icon-192.png", "icon-512.png", "vendor/three.min.js", "vendor/js/math/SimplexNoise.js", "vendor/js/postprocessing/Pass.js", "vendor/js/postprocessing/SSAOPass.js", "vendor/js/postprocessing/UnrealBloomPass.js", "vendor/js/loaders/GLTFLoader.js", "vendor/js/environments/RoomEnvironment.js", "vendor/js/shaders/LuminosityHighPassShader.js", "vendor/js/shaders/CopyShader.js", "vendor/js/shaders/SSAOShader.js", "models/shredder.glb"];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf(V.slice(0, -10)) === 0 && k !== V; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Same-site files: try the network (fresh files when online), fall back to the saved copy when offline
// or when the network is too slow (4 s) and a saved copy exists. Other sites (AR library) pass through.
self.addEventListener('fetch', function (e) {
  var r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.open(V).then(function (c) {
    return c.match(r, { ignoreSearch: true }).then(function (saved) {
      var net = fetch(r).then(function (res) {
        if (res && res.ok && res.type === 'basic') c.put(r, res.clone());
        return res;
      });
      if (!saved) return net.catch(function () { return r.mode === 'navigate' ? c.match('index.html') : Response.error(); });
      var slow = new Promise(function (ok) { setTimeout(function () { ok(saved); }, 4000); });
      return Promise.race([net.catch(function () { return saved; }), slow]);
    });
  }));
});

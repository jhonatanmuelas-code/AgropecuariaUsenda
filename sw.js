/*
 * Guarda los archivos de la app de ventas en el celular para que abra sin internet.
 * La app abre con lo guardado y, si hay internet, revisa por detrás si en GitHub hay
 * una versión nueva. Si la hay, la guarda y le avisa a la app, que muestra "Actualizar".
 * Solo toca los archivos de la app de ventas; la página de pedidos (pedido.html) pasa directo.
 * Si cambia la lista de archivos, suba el número de VERSION.
 */
var VERSION = 'usenda-3';
var ARCHIVOS = ['./', './index.html', './config.js', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
var RUTAS = ARCHIVOS.map(function (a) { return new URL(a, self.location.href).pathname; });
var INDEX = new URL('./index.html', self.location.href).href;

function avisarVersionNueva() {
  return self.clients.matchAll({ type: 'window' }).then(function (cs) {
    cs.forEach(function (c) { c.postMessage({ tipo: 'nueva-version' }); });
  });
}

/** Baja un archivo sin pasar por la memoria del navegador (GitHub la deja 10 minutos). */
function bajar(url) {
  return fetch(url, { cache: 'no-store', credentials: 'same-origin' });
}

/** Compara index.html y config.js con lo guardado; si cambiaron, los guarda y avisa. */
function revisarVersion() {
  return caches.open(VERSION).then(function (cache) {
    var urls = [INDEX, new URL('./config.js', self.location.href).href];
    return Promise.all(urls.map(function (u) {
      return Promise.all([cache.match(u), bajar(u)]).then(function (par) {
        var viejo = par[0], nuevo = par[1];
        if (!nuevo || !nuevo.ok) return false;
        return Promise.all([viejo ? viejo.clone().text() : Promise.resolve(null), nuevo.clone().text()]).then(function (t) {
          if (t[0] === t[1]) return false;
          return cache.put(u, nuevo).then(function () { return t[0] !== null; });
        });
      }).catch(function () { return false; });
    })).then(function (cambios) {
      if (cambios.some(Boolean)) return avisarVersionNueva();
    });
  });
}

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return c.addAll(ARCHIVOS.map(function (a) { return new Request(a, { cache: 'reload' }); }));
  }));
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (claves) {
      var viejas = claves.filter(function (k) { return k !== VERSION; });
      return Promise.all(viejas.map(function (k) { return caches.delete(k); })).then(function () {
        return self.clients.claim().then(function () {
          if (viejas.length) return avisarVersionNueva(); // venía de una versión anterior
        });
      });
    })
  );
});

self.addEventListener('message', function (e) {
  if (e.data === 'revisar') e.waitUntil(revisarVersion());
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  var url = new URL(req.url);
  // Lo que va a la hoja (Apps Script), las fuentes y cualquier otra página pasan directo.
  if (req.method !== 'GET' || url.origin !== self.location.origin || RUTAS.indexOf(url.pathname) < 0) return;
  var esIndex = url.pathname === RUTAS[0] || url.pathname === RUTAS[1];
  var clave = esIndex ? INDEX : url.href;
  e.respondWith(
    caches.open(VERSION).then(function (cache) {
      return cache.match(clave, { ignoreSearch: true }).then(function (guardado) {
        if (guardado) {
          if (esIndex) e.waitUntil(revisarVersion());
          return guardado;
        }
        return bajar(clave).then(function (resp) {
          if (resp && resp.ok) cache.put(clave, resp.clone());
          return resp;
        });
      });
    })
  );
});

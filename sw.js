const CACHE = "cesta-v14";
const SHELL = [
  "./",
  "./index.html",
  "./css/app.css",
  "./css/fonts/source-sans-3-400.woff2",
  "./css/fonts/source-sans-3-600.woff2",
  "./css/fonts/source-sans-3-700.woff2",
  "./css/fonts/source-serif-4-600.woff2",
  "./css/fonts/source-serif-4-700.woff2",
  "./js/app.js",
  "./js/busca.js",
  "./js/formato.js",
  "./js/lista.js",
  "./js/lojas.js",
  "./js/sefaz.js",
  "./js/amazon.js",
  "./js/nfce.js",
  "./js/cupons.js",
  "./js/favoritos.js",
  "./js/historico.js",
  "./js/composicao.js",
  "./js/emblema.js",
  "./js/frescor.js",
  "./vendor/fuse.min.js",
  "./vendor/html5-qrcode.min.js",
  "./manifest.webmanifest",
  "./icons/favicon-32.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./data/precos.json",
  "./data/lojas.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((chaves) => Promise.all(chaves.filter((chave) => chave !== CACHE).map((chave) => caches.delete(chave)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname.includes("/data/")) {
    event.respondWith(
      fetch(event.request)
        .then((resposta) => {
          const copia = resposta.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copia));
          return resposta;
        })
        .catch(() => caches.match(event.request)),
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((emCache) => emCache || fetch(event.request)),
  );
});

const CACHE = "cesta-v22";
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
  "./js/acoes_topo.js",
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
  "./js/assai.js",
  "./js/assai_casar.js",
  "./js/otimizador.js",
  "./js/radar.js",
  "./js/semana_ui.js",
  "./js/sefaz_aberto.js",
  "./js/dedup.js",
  "./js/palavras_coladas.js",
  "./js/cesta_basica.js",
  "./js/filiais.js",
  "./vendor/fuse.min.js",
  "./manifest.webmanifest",
  "./icons/favicon-32.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./data/lojas.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        SHELL.map((url) =>
          fetch(new Request(url, { cache: "reload" }))
            .then((res) => (res.ok ? cache.put(url, res) : null))
            .catch(() => null),
        ),
      ),
    ),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((chaves) => Promise.all(chaves.filter((chave) => chave !== CACHE).map((chave) => caches.delete(chave)))),
  );
  self.clients.claim();
});

function fetchComTimeout(request, ms = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(request, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;

  // Network-first com timeout para dados e shell (HTML/JS/CSS): nunca prende o usuário em versão antiga
  // e nunca grava resposta 404/5xx por cima de uma cópia boa.
  if (
    url.pathname.includes("/data/") ||
    event.request.mode === "navigate" ||
    /\.(html|js|css)$/.test(url.pathname)
  ) {
    event.respondWith(
      fetchComTimeout(event.request, 5000)
        .then((resposta) => {
          if (resposta && resposta.ok) {
            const copia = resposta.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copia));
          }
          return resposta;
        })
        .catch(() => caches.match(event.request)),
    );
    return;
  }

  // Fontes e ícones: stale-while-revalidate
  event.respondWith(
    caches.match(event.request).then((emCache) => {
      const atualizacao = fetch(event.request)
        .then((resposta) => {
          if (resposta && resposta.ok) {
            const copia = resposta.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copia));
          }
          return resposta;
        })
        .catch(() => emCache);
      return emCache || atualizacao;
    }),
  );
});

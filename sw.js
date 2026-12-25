// Service worker do Cesta v3.
// Página e dados: rede primeiro (preço sempre o mais novo), cache só se estiver offline/lento.
// Código e ícones: cache primeiro com atualização em segundo plano.
const CACHE = "cesta-v3.0-2026-12-25";
const SHELL = ["./", "./index.html", "./css/v3.css", "./js/v3/app.js", "./js/v3/nucleo.js", "./js/v3/worker.js", "./manifest.webmanifest", "./icons/favicon-32.png", "./icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => fetch(new Request(u, { cache: "reload" })).then((r) => (r.ok ? c.put(u, r) : null)).catch(() => null)))));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

function redePrimeiro(req, limiteMs) {
  return new Promise((resolve) => {
    let feito = false;
    const doCache = () => caches.match(req).then((r) => r || caches.match("./index.html"));
    const timer = limiteMs ? setTimeout(() => doCache().then((r) => { if (r && !feito) { feito = true; resolve(r); } }), limiteMs) : 0;
    fetch(req).then((res) => {
      if (res.ok) { const copia = res.clone(); caches.open(CACHE).then((c) => c.put(req, copia)); }
      if (!feito) { feito = true; clearTimeout(timer); resolve(res); }
    }).catch(() => doCache().then((r) => { if (!feito) { feito = true; clearTimeout(timer); resolve(r || Response.error()); } }));
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === "navigate" || url.pathname.endsWith(".html")) { event.respondWith(redePrimeiro(req, 2500)); return; }
  if (url.pathname.includes("/data/")) { event.respondWith(redePrimeiro(req, url.pathname.includes("/data/v3/") ? 4000 : 0)); return; }
  event.respondWith(caches.match(req).then((hit) => {
    const rede = fetch(req).then((res) => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then((k) => k.put(req, c)); } return res; }).catch(() => hit);
    return hit || rede;
  }));
});

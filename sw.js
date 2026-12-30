// Service worker do Cesta v3.
// Código: cache próprio desta versão, instalado inteiro ou não instalado. Enquanto a versão
//   nova não termina de instalar, a anterior continua funcionando.
// Dados: rede primeiro, em cache separado que sobrevive à troca de versão. Um pedido a /data/
//   nunca recebe HTML.
// __BUILD__ (resumo do código) e __VERSAO__ (versao.json) são trocados em scripts/build_app.mjs.
const BUILD = "__BUILD__";
const CACHE = "cesta-v__VERSAO__-" + BUILD;
const DADOS = "cesta-dados";
const ESSENCIAIS = [
  "./index.html", "./css/v3.css", "./js/v3/app.js", "./js/v3/nucleo.js", "./js/v3/tela.js", "./js/v3/worker.js", "./js/v3/mercado-lista.js",
  "./js/v3/aparelho.js", "./js/v3/telas.js", "./js/v3/ficha.js", "./js/comum/regras.js", "./js/comum/emblema.js", "./js/comum/medida.js",
  "./js/comum/lojas.js", "./js/comum/composicao.js", "./js/comum/historico.js", "./js/comum/encartes.js", "./manifest.webmanifest", "./icons/favicon-32.png", "./icons/icon-192.png",
];
const DADOS_V3 = ["./data/v3/indice.json", "./data/v3/inicio.json", "./data/v3/ofertas.json"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      await Promise.all(ESSENCIAIS.map(async (u) => {
        const r = await fetch(new Request(u, { cache: "reload" }));
        if (!r.ok) throw new Error(u + ": " + r.status);
        await cache.put(u, r);
      }));
    } catch (e) {
      await caches.delete(CACHE); // sobra de instalação interrompida não fica no aparelho
      throw e;
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("cesta-") && k !== CACHE && k !== DADOS) await caches.delete(k);
    await self.clients.claim();
  })());
});

// A página avisa quando o catálogo abriu: guarda o índice para usar sem rede já na próxima vez.
self.addEventListener("message", (event) => {
  if (event.data?.t !== "guardar") return;
  event.waitUntil((async () => {
    const cache = await caches.open(DADOS);
    await Promise.all(DADOS_V3.map(async (u) => {
      try {
        const r = await fetch(u);
        if (r.ok && ehJson(r)) await cache.put(u, r);
      } catch { /* sem rede: fica o que já havia */ }
    }));
  })());
});

const ehJson = (r) => (r.headers.get("content-type") || "").includes("json");
const semRede = (texto, tipo) => new Response(texto, { status: 503, headers: { "content-type": tipo + "; charset=utf-8" } });

/** Rede primeiro; passado o limite, usa o cache do próprio arquivo, se houver. `reserva` só para navegação. */
function redePrimeiro(event, { cache, limite, serve = () => true, reserva }) {
  const req = event.request;
  const guardado = async () => (await caches.open(cache)).match(req, { ignoreSearch: true });
  const rede = fetch(req).then(async (r) => {
    if (r.ok && serve(r)) {
      const copia = r.clone();
      event.waitUntil(caches.open(cache).then((c) => c.put(req.url.split("?")[0], copia)).catch(() => {}));
    }
    return r;
  });
  event.waitUntil(rede.catch(() => {}));
  return new Promise((resolve) => {
    const relogio = setTimeout(async () => { const r = await guardado(); if (r) resolve(r); }, limite);
    rede.then((r) => { clearTimeout(relogio); resolve(r); }, async () => { clearTimeout(relogio); resolve((await guardado()) || reserva()); });
  });
}

const PAGINA_SEM_REDE = '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cesta sem internet</title><body style="font:18px/1.5 system-ui;margin:0;padding:32px 20px;background:#f3f8f5;color:#16201b"><h1 style="font-size:24px">Sem internet</h1><p>Esta página ainda não foi guardada neste aparelho. Abra uma vez com internet para usar sem rede.</p><p><a style="color:#1f6fb2" href="./">Ir para o Cesta</a></p>';

/**
 * Página principal: rede primeiro, mas só a página feita para este código. Se o site já tem
 * outra versão, a guardada abre agora e a nova entra assim que terminar de instalar.
 */
async function paginaPrincipal(req) {
  const guardada = async () => (await caches.open(CACHE)).match("./index.html");
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), 2500);
  try {
    const r = await fetch(req.url, { signal: controle.signal, cache: "no-cache" });
    if (!r.ok) return (await guardada()) || r;
    const html = await r.text();
    if (!html.includes('content="' + BUILD + '"')) return (await guardada()) || new Response(html, { headers: r.headers });
    const nova = new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
    await (await caches.open(CACHE)).put("./index.html", nova.clone());
    return nova;
  } catch {
    return (await guardada()) || fetch(req).catch(() => semRede(PAGINA_SEM_REDE, "text/html"));
  } finally { clearTimeout(relogio); }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const base = new URL("./", location.href).pathname;
  if (url.pathname.includes("/data/")) {
    event.respondWith(redePrimeiro(event, { cache: DADOS, limite: 4000, serve: ehJson, reserva: () => semRede('{"erro":"sem rede"}', "application/json") }));
  } else if (req.mode === "navigate") {
    event.respondWith(url.pathname === base || url.pathname === base + "index.html"
      ? paginaPrincipal(req)
      : redePrimeiro(event, { cache: CACHE, limite: 2500, reserva: () => semRede(PAGINA_SEM_REDE, "text/html") }));
  } else {
    // Código e ícones: o conjunto desta versão, todo junto. O que não é essencial entra no cache ao ser usado.
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) event.waitUntil(cache.put(req, r.clone()).catch(() => {}));
      return r;
    })());
  }
});

// Service worker ligado, com servidor próprio que cai, falha ou muda de versão quando o teste manda.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { test, expect } = require("./base");

const SITE = path.join(__dirname, "..", "_site_teste");
const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2" };

test.use({ serviceWorkers: "allow" });
test.skip(({ viewport }) => viewport.width !== 390, "o comportamento não depende da largura");

let servidor, url, regras;
test.beforeEach(async () => {
  regras = { fora: false, quebrar: null, trocar: (_, corpo) => corpo };
  servidor = http.createServer((req, res) => {
    if (regras.fora) { req.socket.destroy(); return; }
    const caminho = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const arq = path.join(SITE, caminho === "/" ? "index.html" : caminho);
    if (regras.quebrar?.test(caminho) || !arq.startsWith(SITE) || !fs.existsSync(arq)) { res.writeHead(regras.quebrar?.test(caminho) ? 500 : 404, { "content-type": "text/html" }); res.end("<h1>erro</h1>"); return; }
    let corpo = fs.readFileSync(arq);
    if (/\.(js|html|css)$/.test(arq)) corpo = regras.trocar(caminho, corpo.toString());
    res.writeHead(200, { "content-type": TIPOS[path.extname(arq)] || "application/octet-stream", "cache-control": "no-cache" });
    res.end(corpo);
  });
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  url = `http://127.0.0.1:${servidor.address().port}/?sw=1`;
});
test.afterEach(async () => {
  if (!servidor) return;
  servidor.closeAllConnections();
  await new Promise((ok) => servidor.close(ok));
});

async function primeiraVisita(page) {
  await page.goto(url);
  await page.waitForFunction(() => window.__cestaPronto === true);
  await expect.poll(() => page.evaluate(async () => Boolean(navigator.serviceWorker.controller) && Boolean(await (await caches.open("cesta-dados")).match("./data/v3/indice.json")))).toBe(true);
}

test("depois da primeira visita, a busca e a Lista funcionam sem rede e /data/ nunca vira HTML", async ({ page }) => {
  await primeiraVisita(page);
  regras.fora = true;
  await page.goto(url);
  await page.waitForFunction(() => window.__cestaPronto === true);
  await page.locator("#q").fill("arroz 5kg");
  await expect(page.locator("#resultados .produto-card").first()).toBeVisible();
  await page.locator("#resultados [data-add]").first().click();
  await page.locator('[data-aba="lista"]').click();
  await expect(page.locator("#total-lista")).toBeVisible();
  await page.locator('[data-aba="ofertas"]').click();
  await expect(page.locator("#ofertas .oferta, #ofertas .vazio").first()).toBeVisible();
  const r = await page.evaluate(async () => { const x = await fetch("data/nao-guardado.json"); return [x.status, x.headers.get("content-type"), await x.text()]; });
  expect(r[0]).toBe(503);
  expect(r[1]).toContain("json");
  expect(r[2]).not.toContain("<");
});

test("atualização interrompida mantém a versão anterior; completa, oferece a nova", async ({ page }) => {
  await primeiraVisita(page);
  const caches1 = await page.evaluate(() => caches.keys());
  const nova = (c, corpo) => (c === "/sw.js" ? corpo.replace(/const BUILD = "[^"]*"/, 'const BUILD = "nova"') : c === "/" || c === "/index.html" ? corpo.replace(/(name="[^"]*" )?content="[0-9a-f]{10}"/, '$1content="nova"').replace("Cesta básica", "Cesta NOVA") : corpo);
  regras.trocar = nova;
  regras.quebrar = /worker\.js$/;
  await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {}); await new Promise((ok) => setTimeout(ok, 1200)); });
  expect(await page.evaluate(() => caches.keys())).toEqual(caches1);
  await page.goto(url);
  await page.waitForFunction(() => window.__cestaPronto === true);
  await page.locator("#q").fill("arroz");
  await expect(page.locator("#resultados .produto-card").first()).toBeVisible();

  regras.quebrar = null;
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
  await expect(page.locator("#aviso")).toContainText("Versão nova pronta");
  expect((await page.evaluate(() => caches.keys())).some((k) => k.endsWith("-nova"))).toBe(true);
});

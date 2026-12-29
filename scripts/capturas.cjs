// Refaz capturas/ com o site montado: bash scripts/montar_site.sh && node scripts/capturas.cjs
// PW_CHANNEL=chrome usa o navegador da máquina.
const { chromium } = require("@playwright/test");
const { spawn } = require("node:child_process");
const { join } = require("node:path");

const raiz = join(__dirname, "..");
const URL_SITE = "http://127.0.0.1:4193/";

async function sessao(navegador, largura, tema, fazer) {
  const c = await navegador.newContext({ viewport: { width: largura, height: largura < 500 ? 844 : 900 }, colorScheme: tema, reducedMotion: "reduce", serviceWorkers: "block" });
  const p = await c.newPage();
  await fazer(p, (nome) => p.screenshot({ path: join(raiz, "capturas", `${nome}-${largura}.png`) }));
  await c.close();
}
const pronta = async (p, caminho = "") => { await p.goto(URL_SITE + caminho); await p.waitForFunction(() => window.__cestaPronto === true); };
const cesta = async (p) => { await p.click('[data-aba="lista"]'); await p.click("text=Montar cesta básica"); await p.waitForSelector("#comparativo"); await p.waitForTimeout(400); };
const noTopo = (p, sel) => p.locator(sel).evaluate((n) => window.scrollTo(0, n.getBoundingClientRect().top + scrollY - document.querySelector(".topo").offsetHeight - 8));

(async () => {
  const servidor = spawn("python3", ["-m", "http.server", "4193", "--bind", "127.0.0.1", "-d", join(raiz, "_site")], { stdio: "ignore" });
  await new Promise((ok) => setTimeout(ok, 800));
  const navegador = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined, args: ["--no-sandbox"] });
  try {
    // Uma página por vez: a máquina não aguenta várias.
    for (const w of [390, 1440]) {
      await sessao(navegador, w, "light", async (p, foto) => {
        await pronta(p);
        await foto("inicio");
        await p.fill("#q", "leite integral");
        await p.waitForSelector("#resultados .produto-card");
        await foto("busca");
        await p.click("#abrir-lojas");
        await p.waitForSelector("#dlg-lojas .opcao-loja");
        await foto("filtro");
        await p.keyboard.press("Escape");
        await p.click("#abrir-filtros");
        await foto("filtros");
        await p.keyboard.press("Escape");
        await p.fill("#q", "leite condensado moça");
        await p.waitForTimeout(500);
        await p.locator("#resultados .detalhes").first().click();
        await p.waitForSelector("#ficha svg.grafico, #ficha .ficha-parte >> nth=2");
        await p.waitForTimeout(500);
        await foto("ficha");
        await p.keyboard.press("Escape");
        await p.fill("#q", "");
        await p.waitForTimeout(300);
        await p.click('[data-aba="ofertas"]');
        await p.waitForSelector("#ofertas .oferta");
        await foto("ofertas");
        await p.click('[data-aba="mercados"]');
        await p.waitForSelector("#mercados .card:not(.esqueleto)");
        await foto("mercados");
        await p.click('[data-aba="lista"]');
        await foto("lista-vazia");
        await cesta(p);
        await foto("lista");
        await p.click("#modo-compra");
        await p.locator(".marcar input").first().check();
        await p.waitForTimeout(300);
        await foto("compra");
        await p.click("#modo-compra");
        await p.waitForSelector("#ranking-lojas");
        await noTopo(p, "#ranking-lojas");
        await foto("ranking");
        await noTopo(p, "#comparativo");
        await foto("comparativo");
        await p.evaluate(() => scrollTo(0, document.body.scrollHeight));
        await foto("rodape");
        await p.click("#abrir-fontes");
        await p.locator("#fontes .versao").scrollIntoViewIfNeeded();
        await foto("fontes");
      });
      await sessao(navegador, w, "dark", async (p, foto) => { await pronta(p); await foto("escuro"); await cesta(p); await noTopo(p, "#ranking-lojas"); await foto("escuro-ranking"); });
      await sessao(navegador, w, "light", async (p, foto) => {
        await p.route("**/indice.json*", (r) => r.fulfill({ status: 500, body: "" }));
        await p.goto(URL_SITE);
        await p.fill("#q", "arroz");
        await p.waitForSelector("text=Tentar de novo");
        await foto("erro");
      });
    }
  } finally { await navegador.close(); servidor.kill(); }
})();

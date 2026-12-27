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
    await Promise.all([390, 1440].flatMap((w) => [
      sessao(navegador, w, "light", async (p, foto) => {
        await pronta(p);
        await foto("inicio");
        await p.fill("#q", "leite integral");
        await p.waitForSelector("#resultados .produto-card");
        await foto("busca");
        await p.click("#abrir-lojas");
        await p.waitForSelector("#dlg-lojas .opcao-loja");
        await foto("filtro");
        await p.keyboard.press("Escape");
        await p.click('[data-aba="lista"]');
        await foto("lista-vazia");
        await cesta(p);
        await foto("lista");
        await noTopo(p, "#ranking-lojas");
        await foto("ranking");
        await noTopo(p, "#comparativo");
        await foto("comparativo");
        await p.click("#abrir-fontes");
        await foto("fontes");
      }),
      sessao(navegador, w, "dark", async (p, foto) => { await pronta(p); await foto("escuro"); await cesta(p); await noTopo(p, "#ranking-lojas"); await foto("escuro-ranking"); }),
      sessao(navegador, w, "light", async (p, foto) => {
        await p.route("**/indice.json*", (r) => r.fulfill({ status: 500, body: "" }));
        await p.goto(URL_SITE);
        await p.fill("#q", "arroz");
        await p.waitForSelector("text=Tentar de novo");
        await foto("erro");
      }),
      sessao(navegador, w, "light", async (p, foto) => {
        await pronta(p, "classico.html");
        await p.waitForTimeout(500);
        await foto("classica");
        await p.fill("#q", "biscoff");
        await p.click("#abrir-filtros");
        await p.click("text=Rótulo não cita leite");
        await p.waitForTimeout(500);
        await foto("classica-rotulo");
      }),
    ]));
  } finally { await navegador.close(); servidor.kill(); }
})();

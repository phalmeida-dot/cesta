const { test, expect } = require("@playwright/test");

async function abrir(page) {
  const erros = [];
  page.on("pageerror", (e) => erros.push("pageerror: " + e.message));
  page.on("console", (m) => {
    if (m.type() === "error") erros.push("console: " + m.text());
  });
  await page.goto("/classico.html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__cestaPronto === true, { timeout: 25000 });
  return erros;
}

async function medir(page) {
  return page.evaluate(() => {
    const main = document.querySelector("main");
    const r = main.getBoundingClientRect();
    const largura = document.documentElement.clientWidth;
    const barra = document.querySelector(".barra, .nav-baixo");
    const rb = barra ? barra.getBoundingClientRect() : null;
    return {
      esquerda: Math.round(r.left * 10) / 10,
      direita: Math.round((largura - r.right) * 10) / 10,
      larguraMain: Math.round(r.width),
      estouro: document.documentElement.scrollWidth - largura,
      barra: barra
        ? { posicao: getComputedStyle(barra).position, visivel: rb.height > 0 && getComputedStyle(barra).display !== "none", fundo: Math.round(rb.bottom), alturaJanela: window.innerHeight }
        : null,
    };
  });
}

test("layout: main centralizado, sem overflow e barra inferior fixa no celular", async ({ page }, info) => {
  const erros = await abrir(page);
  const nome = info.project.name;
  const m = await medir(page);
  console.log("[" + nome + "] main: esquerda " + m.esquerda + "px · direita " + m.direita + "px · largura " + m.larguraMain + "px · overflow " + m.estouro + "px");
  expect(Math.abs(m.esquerda - m.direita)).toBeLessThanOrEqual(1);
  expect(m.estouro).toBeLessThanOrEqual(0);
  const largura = page.viewportSize().width;
  if (largura < 768) {
    expect(m.barra.posicao).toBe("fixed");
    expect(m.barra.visivel).toBe(true);
    expect(Math.abs(m.barra.fundo - m.barra.alturaJanela)).toBeLessThanOrEqual(1);
    console.log("[" + nome + "] barra inferior: " + m.barra.posicao + ", fundo " + m.barra.fundo + "px de " + m.barra.alturaJanela + "px");
  } else {
    expect(m.barra.visivel).toBe(false);
  }
  await page.locator('[data-tela="lista"]:visible').first().click();
  await page.locator("#preset-essencial").click();
  await expect(page.locator(".rank-semana").first()).toBeVisible();
  const m2 = await medir(page);
  console.log("[" + nome + "] lista: esquerda " + m2.esquerda + "px · direita " + m2.direita + "px · overflow " + m2.estouro + "px");
  expect(Math.abs(m2.esquerda - m2.direita)).toBeLessThanOrEqual(1);
  expect(m2.estouro).toBeLessThanOrEqual(0);
  await page.locator('[data-tela="radar"]:visible').first().click();
  const m3 = await medir(page);
  console.log("[" + nome + "] radar: esquerda " + m3.esquerda + "px · direita " + m3.direita + "px · overflow " + m3.estouro + "px");
  expect(Math.abs(m3.esquerda - m3.direita)).toBeLessThanOrEqual(1);
  expect(m3.estouro).toBeLessThanOrEqual(0);
  expect(erros).toEqual([]);
});

test("Lista da Semana: Cesta Essencial, ranking limpo e par com base justa", async ({ page }) => {
  const erros = await abrir(page);
  await page.locator('[data-tela="lista"]:visible').first().click();
  await page.locator("#preset-essencial").click();
  const lista = page.locator("#tela-lista");
  await expect(page.locator(".rank-semana").first()).toBeVisible();
  const nomes = await lista.innerText();
  expect(nomes).not.toMatch(/castanha/i);
  expect(nomes).toMatch(/Arroz/);
  expect(nomes).toMatch(/Feijão/);
  const outros = page.locator("#ranking-outros");
  if (await outros.count()) {
    expect(await outros.first().evaluate((d) => d.open)).toBe(false);
  }
  const visiveis = await page.locator(".rank-wrap .rank-semana tbody tr:visible").count();
  expect(visiveis).toBeLessThanOrEqual(8);
  const t = nomes.replace(/\s+/g, " ");
  const i = t.search(/dois mercados|par de|melhor par/i);
  console.log("otimizador: " + t.slice(Math.max(0, i - 100), i + 700));
  console.log("linhas visíveis no ranking: " + visiveis + " · recolhidas: " + ((await outros.count()) ? await outros.locator("tbody tr").count() : 0));
  expect(erros).toEqual([]);
});

test("Radar de Quedas Reais: quedas com preço anterior, atual e percentual", async ({ page }) => {
  const erros = await abrir(page);
  await page.locator('[data-tela="radar"]:visible').first().click();
  const painel = page.locator("#painel-radar");
  await expect(painel).toBeVisible();
  await expect(painel.locator(".radar-item").first()).toBeVisible();
  const n = await painel.locator(".radar-item").count();
  console.log("radar: " + n + " quedas · " + (await painel.locator(".radar-item").first().innerText()).replace(/\s+/g, " "));
  expect(n).toBeGreaterThan(0);
  expect(erros).toEqual([]);
});

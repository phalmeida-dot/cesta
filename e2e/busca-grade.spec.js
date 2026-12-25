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

async function grade(page, sel) {
  return page.evaluate((s) => {
    const g = document.querySelector(s);
    const main = document.querySelector("main");
    const gr = g.getBoundingClientRect();
    const mr = main.getBoundingClientRect();
    const cs = getComputedStyle(main);
    const conteudoL = mr.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
    const conteudoR = mr.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
    const colunas = getComputedStyle(g).display === "grid" ? getComputedStyle(g).gridTemplateColumns.split(" ").length : 1;
    return {
      colunas,
      folgaEsq: Math.round(gr.left - conteudoL),
      folgaDir: Math.round(conteudoR - gr.right),
      estouro: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  }, sel);
}

test("Busca: cards ocupam toda a largura do main, 3 colunas em PC/tablet largo", async ({ page }, info) => {
  const erros = await abrir(page);
  const w = page.viewportSize().width;
  const esperado = w >= 1024 ? 3 : w >= 640 ? 2 : 1;
  await page.waitForSelector("#inicio-extras .grade-destaques .card");
  const a = await grade(page, "#inicio-extras .grade-destaques");
  console.log("[" + info.project.name + "] destaques: " + a.colunas + " colunas · folga esquerda " + a.folgaEsq + "px · folga direita " + a.folgaDir + "px · overflow " + a.estouro + "px");
  expect(a.colunas).toBe(esperado);
  expect(Math.abs(a.folgaEsq)).toBeLessThanOrEqual(1);
  expect(Math.abs(a.folgaDir)).toBeLessThanOrEqual(1);
  expect(a.estouro).toBeLessThanOrEqual(0);

  await page.locator("#q").fill("leite integral");
  await page.waitForSelector("#resultados .card");
  await page.waitForTimeout(600);
  const b = await grade(page, "#resultados");
  console.log("[" + info.project.name + "] resultados: " + b.colunas + " colunas · folga esquerda " + b.folgaEsq + "px · folga direita " + b.folgaDir + "px · overflow " + b.estouro + "px");
  expect(b.colunas).toBe(esperado);
  expect(Math.abs(b.folgaEsq)).toBeLessThanOrEqual(1);
  expect(Math.abs(b.folgaDir)).toBeLessThanOrEqual(1);
  expect(b.estouro).toBeLessThanOrEqual(0);
  expect(erros).toEqual([]);
});

const { test, expect } = require("@playwright/test");

async function abrir(page) {
  const erros = [];
  page.on("pageerror", (e) => erros.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") erros.push(m.text());
  });
  await page.goto("/classico.html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__cestaPronto === true, { timeout: 25000 });
  return erros;
}

async function semEstouro(page) {
  const estouro = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(estouro).toBeLessThanOrEqual(1);
}

test("Assaí: selo do encarte na busca, sem erro de console e sem overflow", async ({ page }) => {
  const erros = await abrir(page);
  await page.locator("#q").fill("feijao carioca kaldinho");
  await expect(page.locator("#resultados .card").first()).toBeVisible();
  const selos = page.locator("#resultados .selo-assai");
  await expect(selos.first()).toBeVisible();
  const textos = await selos.allInnerTexts();
  expect(textos.some((t) => t.includes("Assaí · Site/Encarte"))).toBeTruthy();
  const origens = await page.locator("#resultados .meta.origem").allInnerTexts();
  expect(origens.some((t) => t.includes("Assaí · Site/Encarte") && t.includes("válido"))).toBeTruthy();
  await semEstouro(page);
  expect(erros).toEqual([]);
});

test("Assaí: mercados mostra encartes, selos e a nota do app; SEFAZ aparece como nota fiscal", async ({ page }) => {
  const erros = await abrir(page);
  await page.locator('[data-tela="mercados"]:visible').first().click();
  const bloco = page.locator(".assai-bloco");
  await expect(bloco).toBeVisible();
  await expect(bloco).toContainText("Assaí · Site/Encarte");
  await expect(bloco).toContainText("Assaí · App Meu Assaí");
  await expect(bloco).toContainText("cadastro");
  await expect(bloco).toContainText("CPF");
  const seloNota = page.locator(".pill.nota").first();
  if (await seloNota.count()) await expect(seloNota).toHaveText("SEFAZ (nota fiscal)");
  await semEstouro(page);
  expect(erros).toEqual([]);
});

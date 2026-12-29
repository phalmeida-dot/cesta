// Site montado com os dados que vão ao ar e com o relógio de verdade.
const { test, expect } = require("@playwright/test");
const { abrir, semEstouro } = require("./base");

test.use({ baseURL: process.env.PW_ATUAL });
test.skip(({ viewport }) => ![390, 1440].includes(viewport.width), "basta um celular e um computador");

test("início, busca e Lista abrem com os dados atuais", async ({ page }) => {
  const erros = await abrir(page);
  await expect(page.locator("#essenciais .essencial").first()).toBeVisible();
  await page.locator("#q").fill("arroz");
  await expect(page.locator("#resultados .produto-card").first()).toBeVisible();
  await page.locator('[data-aba="lista"]').click();
  await page.getByRole("button", { name: "Montar cesta básica" }).click();
  await expect(page.locator("#total-lista")).toBeVisible();
  await semEstouro(page);
  expect(erros).toEqual([]);
});

test("Ofertas, Mercados e ficha abrem com os dados atuais", async ({ page }) => {
  const erros = await abrir(page);
  await page.locator('[data-aba="ofertas"]').click();
  await page.locator('[data-oferta="promocoes"]').click();
  await expect(page.locator("#ofertas .oferta").first()).toBeVisible();
  await page.locator("#ofertas .nome-link").first().click();
  await expect(page.locator("#ficha .ofertas li").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator('[data-aba="mercados"]').click();
  await expect(page.locator("#mercados .mercados-grade .card")).not.toHaveCount(0);
  await semEstouro(page);
  expect(erros).toEqual([]);
});

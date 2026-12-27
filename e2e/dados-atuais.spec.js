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

test("a clássica abre com os dados atuais", async ({ page }) => {
  const erros = await abrir(page, "/classico.html");
  await page.locator("#q").fill("arroz 5kg");
  await expect(page.locator("#resultados .card").first()).toBeVisible();
  await semEstouro(page);
  expect(erros).toEqual([]);
});

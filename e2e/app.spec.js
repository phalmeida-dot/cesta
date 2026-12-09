const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => window.__cestaPronto === true);
});

test("busca, compara e cabe na tela", async ({ page }, testInfo) => {
  await expect(page.getByText("Os preços vêm do site de cada mercado e podem diferir da loja física.")).toBeVisible();
  await expect(page.locator("#atualizado")).toContainText(/Atualizado/);

  const campo = page.getByRole("searchbox", { name: "Buscar produtos" });
  for (const termo of ["arroz 5kg", "oleo de soja", "leite integral"]) {
    await campo.fill(termo);
    await expect(page.locator("#resultados .card").first()).toBeVisible();
    await expect(page.locator("#resultados .card").first()).toContainText("menor preço");
    await expect(page.locator("#resultados .card").first()).toContainText(/R\$/);
  }

  await campo.fill("arroz 5kg");
  await expect(page.locator("#resultados .card").first()).toContainText("5 kg");
  const estouro = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(estouro).toBeFalsy();

  await page.evaluate(() => window.scrollTo(0, 0));
  if (testInfo.project.name === "mobile") {
    await page.screenshot({ path: "capturas/busca-390.png" });
  }
  if (testInfo.project.name === "desktop") {
    await page.screenshot({ path: "capturas/busca-1440.png" });
  }
});

test("lista mostra o total e o mercado mais barato", async ({ page }, testInfo) => {
  await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("arroz");
  await page.getByRole("button", { name: "Adicionar à lista" }).first().click();
  await page.getByRole("button", { name: /^Lista/ }).click();
  await expect(page.getByRole("heading", { name: "Lista de compras" })).toBeVisible();
  await expect(page.locator("#resumo-lista")).toContainText(/R\$/);
  const estouro = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(estouro).toBeFalsy();
  if (testInfo.project.name === "mobile") {
    await page.screenshot({ path: "capturas/lista-390.png" });
  }
});

test("mercados cobertos e os que ainda não têm fonte", async ({ page }, testInfo) => {
  await page.getByRole("button", { name: "Mercados", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Super Nova Era" })).toBeVisible();
  await expect(page.getByText(/comprou o Atack/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pátio Gourmet" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Atacadão Japiim" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Atacadão Cidade Nova" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Super Veneza" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Conferir no Busca Preço AM (SEFAZ)" })).toBeVisible();
  await expect(page.getByText(/Ofertas Manaus proíbem/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Carrefour" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Assaí" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "DB Supermercados" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Coema" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Baratão da Carne" })).toBeVisible();
  await expect(page.getByText("Sem coleta").first()).toBeVisible();
  const estouro = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(estouro).toBeFalsy();
  await page.getByRole("link", { name: "Conferir no Busca Preço AM (SEFAZ)" }).scrollIntoViewIfNeeded();
  if (testInfo.project.name === "desktop") {
    await page.screenshot({ path: "capturas/mercados-1440.png" });
  }
  if (testInfo.project.name === "tablet") {
    await page.screenshot({ path: "capturas/mercados-768.png" });
  }
});

test("cupom de exemplo aparece na busca como preço pago", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "um viewport basta");
  const html = require("fs").readFileSync("tests/fixtures/nfce_exemplo.html", "utf8");
  await page.route("https://sistemas.sefaz.am.gov.br/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: html }),
  );
  await page.getByRole("button", { name: "Escanear cupom" }).click();
  await page.getByLabel("Link do QR").fill("https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=exemplo-de-teste");
  await page.getByRole("button", { name: "Ler link" }).click();
  await expect(page.getByRole("status")).toContainText(/guardados/);
  await page.getByRole("button", { name: "Fechar" }).click();
  await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("oleo de soja");
  await expect(page.getByText(/preço pago em MERCADO EXEMPLO LTDA em 09\/12\/2026/)).toBeVisible();
});

test("funciona offline com o catálogo já aberto", async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "um viewport basta");
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller);
  await page.evaluate(async () => {
    const resposta = await fetch("data/precos.json");
    const doc = await resposta.json();
    if (Array.isArray(doc.partes)) {
      for (const nome of doc.partes) await fetch(`data/partes/${nome}`);
    }
  });
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => window.__cestaPronto === true);
  await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("arroz");
  await expect(page.locator("#resultados .card").first()).toBeVisible();
});

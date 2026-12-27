const { test, expect } = require("./base");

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

function botaoAba(page, nome) {
  return page.locator(`[data-tela="${nome}"]:visible`).first();
}

test("navegação em 3 abas, sem Histórico separado e sem overflow horizontal", async ({ page }) => {
  const erros = await abrir(page);
  await expect(page.locator('[data-tela="historico"]')).toHaveCount(0);
  for (const aba of ["busca", "lista", "mercados"]) {
    await botaoAba(page, aba).click();
    await page.waitForTimeout(200);
    const estouro = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(estouro).toBeLessThanOrEqual(1);
  }
  expect(erros).toEqual([]);
});

test("precisão dos dados: feijão preto, quiabo kg, bacalhau e filtro de rótulo", async ({ page }) => {
  const erros = await abrir(page);
  const campo = page.locator("#q");

  // Feijão preto não pode mostrar nota de feijão carioca R$ 6,50
  await campo.fill("feijao preto tio joao 1kg");
  await expect(page.locator("#resultados .card").first()).toBeVisible();
  const txtFeijao = await page.locator("#resultados .card").first().innerText();
  expect(txtFeijao).not.toContain("6,50");
  expect(txtFeijao).not.toContain("caiu 35%");

  // Quiabo kg: R$ 28,99/kg, nunca R$ 144,95/kg
  await campo.fill("quiabo");
  await expect(page.locator("#resultados")).toContainText("Quiabo");
  const txtQuiabo = await page.locator("#resultados").innerText();
  expect(txtQuiabo).not.toContain("144,95");
  expect(txtQuiabo).toContain("28,99/kg");

  // Bacalhau não pode mostrar nota de sal a R$ 1,50
  await campo.fill("bacalhau riberalves mohua");
  await expect(page.locator("#resultados")).toContainText("Bacalhau");
  const txtBacalhau = await page.locator("#resultados .card").first().innerText();
  expect(txtBacalhau).not.toContain("1,50");

  // Filtro "Rótulo não cita glúten" (na gaveta Filtros) rejeita Pirulin (sem ingredientes)
  await page.locator("#abrir-filtros").click();
  await expect(page.locator("#gaveta-filtros")).toBeVisible();
  await page.getByRole("button", { name: "Rótulo não cita glúten" }).click();
  await expect(page.locator("#aviso-dieta")).toBeVisible();
  await campo.fill("pirulin");
  await expect(page.locator("#resultados .estado-titulo")).toBeVisible();
  expect(await page.locator("#resultados").innerText()).not.toContain("Pirulin Chocolate");

  expect(erros).toEqual([]);
});

test("card enxuto com destaque único e histórico inline em dd/mm sob demanda", async ({ page }) => {
  const erros = await abrir(page);
  await page.locator("#q").fill("arroz 5kg");
  const card = page.locator("#resultados .card").first();
  await expect(card).toBeVisible();
  await expect(card.locator(".destaque-menor")).toBeVisible();

  // Abre Histórico de preços inline dentro do produto
  await card.getByRole("button", { name: /Histórico de preços/i }).click();
  const painelHist = card.locator(".painel-historico-inline");
  await expect(painelHist).toBeVisible();
  await expect(painelHist.locator("svg.grafico, .composicao-vazia").first()).toBeVisible();
  const txtHist = await painelHist.innerText();
  // Nunca data ISO
  expect(txtHist).not.toMatch(/2026-d{2}-d{2}/);
  expect(erros).toEqual([]);
});

test("lista de compras: estado vazio útil, cesta básica, economia em R$ e Modo Supermercado", async ({ page }) => {
  const erros = await abrir(page);
  await botaoAba(page, "lista").click();
  await expect(page.getByRole("button", { name: "Buscar produtos" })).toBeVisible();
  await page.getByRole("button", { name: "Montar cesta básica" }).click();

  await expect(page.locator(".comparacao")).toBeVisible();
  await expect(page.locator(".item-lista").first()).toBeVisible();

  // Ativa Modo Supermercado e marca primeiro item
  await page.locator("#modo-mercado").click();
  await expect(page.locator(".mercado-progresso")).toBeVisible();
  const primeiroCheck = page.locator(".check-item").first();
  await primeiroCheck.click();
  await expect(page.locator(".mercado-progresso")).toContainText("1 de");
  expect(erros).toEqual([]);
});

test("mercados em linguagem simples com filtro por bairro e detalhes recolhidos", async ({ page }) => {
  const erros = await abrir(page);
  await botaoAba(page, "mercados").click();
  await expect(page.getByRole("heading", { name: "Onde comprar em Manaus" })).toBeVisible();
  await expect(page.locator(".busca-mercados-tela")).toBeVisible();
  await expect(page.locator("details.sobre-dados")).toBeVisible();
  await page.locator(".busca-mercados-tela").fill("Nova Era");
  await expect(page.locator(".mercados-container")).toContainText("Super Nova Era");
  expect(erros).toEqual([]);
});

test("desktop mostra sidebar lateral fixa e celular mantém botão Perto de mim em uma linha", async ({ page }, info) => {
  const erros = await abrir(page);
  if (info.project.name === "desktop") {
    await expect(page.locator("#resumo-lateral")).toBeVisible();
  }
  if (info.project.name === "mobile" || info.project.name === "estreito") {
    const altura = await page.locator("#usar-local").evaluate((n) => n.getBoundingClientRect().height);
    expect(altura).toBeLessThanOrEqual(48);
  }
  expect(erros).toEqual([]);
});

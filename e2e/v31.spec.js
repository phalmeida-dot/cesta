const { test, expect } = require("./base");

// A v3 é montada em _site pelo scripts/montar_site.sh (índice pré-calculado).
async function abrir(page) {
  const erros = [];
  page.on("pageerror", (e) => erros.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") erros.push(m.text()); });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__cestaPronto === true, null, { timeout: 30000 });
  return erros;
}

test("v3.1: filtro por supermercado (rede e unidade) e volta para todos", async ({ page }) => {
  const erros = await abrir(page);
  await page.locator("#abrir-lojas").click();
  await expect(page.locator("#dlg-lojas .opcao-loja").first()).toBeVisible();
  await page.locator("#busca-loja").fill("db");
  await page.locator("#dlg-lojas .opcao-loja", { hasText: /^DB/ }).first().click();
  await expect(page.locator("#rotulo-filtro")).toContainText("DB");
  await expect(page.locator("#limpar-loja")).toBeVisible();
  await page.locator("#q").fill("leite");
  await expect(page.locator("#busca-status")).toContainText("em DB");
  const card = page.locator("#resultados .produto-card").first();
  await expect(card.locator(".rotulo-aqui")).toContainText("Preço em DB");
  await expect(card.locator(".dif-menor, .dif-igual").first()).toBeVisible();

  // unidade específica com bairro
  await page.locator("#abrir-lojas").click();
  await page.locator('[data-modo="loja"]').click();
  await page.locator("#busca-loja").fill("atacadao cidade nova");
  await page.locator("#dlg-lojas .opcao-loja").first().click();
  await expect(page.locator("#rotulo-filtro")).toContainText("Cidade Nova");
  await expect(page.locator("#resultados .produto-card").first().locator(".rotulo-aqui")).toContainText("Cidade Nova");

  await page.locator("#limpar-loja").click();
  await expect(page.locator("#rotulo-filtro")).toHaveText("Supermercado: todos");
  await expect(page.locator("#limpar-loja")).toBeHidden();
  await expect(page.locator("#busca-status")).not.toContainText("em Atacadão");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect(erros).toEqual([]);
});

test("v3.1: lista com ranking de loja única e comparativo A x B x cesta mista", async ({ page }) => {
  const erros = await abrir(page);
  await page.locator('[data-aba="lista"]').click();
  await page.locator("text=Montar cesta básica").click();
  await expect(page.locator("#ranking-lojas")).toBeVisible();
  await expect(page.locator("#ranking-lojas")).toContainText("Onde sua lista sai mais barata");
  // Selo só com disputa; sem ele, a tela diz por quê.
  await expect(page.locator("#ranking-lojas")).toContainText(/Mais barato na média|Preços parecidos|Sem selo de mais barato/);
  await expect(page.locator("#ranking-lojas .rank-total b").first()).toHaveText(/^\d+ de \d+$/);
  for (const t of await page.locator("#ranking-lojas .rank-corpo").allInnerTexts()) expect(t).toMatch(/Na loja .+|Preços do site da rede/);
  // cada valor da tabela é de uma loja só, com a data
  for (const l of ["2", "3"]) {
    const origens = await page.locator(`#comparativo tbody td:nth-child(${l}) small`).allInnerTexts();
    expect(origens.length).toBeGreaterThan(0);
    for (const o of origens) expect(o).toMatch(/ · \d\d\/\d\d$/);
    expect(new Set(origens.map((o) => o.replace(/ · \d\d\/\d\d$/, ""))).size).toBe(1);
  }
  await expect(page.locator("#comparativo")).toContainText("Cesta mista");
  await expect(page.locator("#comparativo .cmp-tab tbody tr").first()).toBeVisible();
  const antes = await page.locator("#sel-b").inputValue();
  // escolhe o 3º do ranking como A: B padrão passa a ser outro supermercado
  const terceiro = page.locator("#ranking-lojas .rank-btn").nth(2);
  await terceiro.click();
  // o 1º do ranking já vem marcado "Escolhido" por padrão, então esperar só a contagem
  // do selo não garante que o clique no 3º já foi aplicado (renderização assíncrona).
  await expect(terceiro).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#ranking-lojas .selo-sel")).toHaveCount(1);
  await expect(page.locator("#sel-a")).not.toHaveValue(await page.locator("#sel-b").inputValue());
  const a = await page.locator("#sel-a").inputValue();
  expect(await page.locator("#sel-b").inputValue()).not.toBe(a);
  // troca B manualmente
  const opcoes = await page.locator("#sel-b option").evaluateAll((os) => os.map((o) => o.value));
  const outra = opcoes.find((v) => v !== a && v !== (antes || ""));
  expect(outra, "há outra opção para a loja B").toBeTruthy();
  await page.locator("#sel-b").selectOption(outra);
  await expect(page.locator("#comparativo .frase").first()).toContainText(/Economia de R\$|mais barato que|custam o mesmo|não têm itens em comum/);
  await page.locator("#ranking-lojas").getByRole("button", { name: /Por loja/ }).click();
  await expect(page.locator("#ranking-lojas .rank-linha").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect(erros).toEqual([]);
});

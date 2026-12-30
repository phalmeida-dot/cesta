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

test("v3.4.1: lista mostra a compra em um mercado e compara com todos os outros", async ({ page }) => {
  const erros = await abrir(page);
  await page.locator('[data-aba="lista"]').click();
  await page.locator("text=Montar cesta básica").click();
  await expect(page.locator("#comparativo")).toBeVisible();
  await expect(page.locator("#comparativo h2")).toHaveText("Quanto custa comprar tudo em um mercado");
  await page.locator("#ir-comparativo").click();
  await expect(page.locator("#mc-total")).toBeVisible();
  await expect(page.locator("#mc-total")).toHaveText(/^R\$\s[\d.]+,\d{2}$/);
  await expect(page.locator("#mc-cobertura")).toHaveText(/^\d+ de \d+ ite(m|ns) encontrados?$/);
  await expect(page.locator("#mc-dividido")).toContainText("Dividindo nos mais baratos");
  await expect(page.locator("#ranking-lojas .mc-outro").first()).toContainText(/mais caro|mais barato|Mesmo preço|Nenhum item em comum/);

  const inicial = await page.locator("#sel-a").inputValue();
  const outro = page.locator("#ranking-lojas .mc-outro").first();
  const escolhido = await outro.getAttribute("data-mercado");
  const total = await outro.getAttribute("data-total");
  await outro.click();
  await expect(page.locator("#sel-a")).toHaveValue(escolhido);
  expect(escolhido).not.toBe(inicial);
  await expect(page.locator("#mc-total")).toHaveAttribute("data-total", total);

  // Qualquer unidade pode ser escolhida diretamente.
  const unidades = await page.locator('#sel-a optgroup[label="Lojas (unidades)"] option').evaluateAll((os) => os.map((o) => o.value));
  assertUnidades(unidades);
  const ultima = unidades[unidades.length - 1];
  await page.locator("#sel-a").selectOption(ultima);
  await expect(page.locator("#sel-a")).toHaveValue(ultima);
  await expect(page.locator("#ranking-lojas").getByRole("button", { name: /Por loja/ })).toHaveAttribute("aria-pressed", "true");

  const ver = page.locator("#mc-ver-todos");
  if (await ver.count()) {
    await ver.click();
    await expect(ver).toHaveAttribute("aria-expanded", "true");
    await page.locator("#mc-busca").fill("zzzzzz");
    await expect(page.locator("#mc-vazio")).toBeVisible();
    await page.locator("#mc-busca").fill("");
  }
  await page.locator("#mc-itens > summary").click();
  await expect(page.locator("#comparativo .cmp-tab tbody tr").first()).toBeVisible();
  await page.locator("#ranking-lojas").getByRole("button", { name: /Por rede/ }).click();
  await expect(page.locator("#ranking-lojas").getByRole("button", { name: /Por rede/ })).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect(erros).toEqual([]);
});

function assertUnidades(unidades) {
  expect(unidades.length).toBeGreaterThan(0);
}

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
    await expect(page.locator("#resultados .card").first()).toContainText(/R\$/);
    await expect(page.locator("#resultados")).toContainText("menor preço");
  }

  await campo.fill("arroz 5kg");
  await expect(page.locator("#resultados .card").first()).toContainText("5 kg");
  const estouro = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(estouro).toBeLessThanOrEqual(1);

  await page.evaluate(() => window.scrollTo(0, 0));
  if (testInfo.project.name === "mobile") await page.screenshot({ path: "capturas/busca-390.png" });
  if (testInfo.project.name === "tablet") await page.screenshot({ path: "capturas/busca-768.png" });
  if (testInfo.project.name === "desktop") await page.screenshot({ path: "capturas/busca-1440.png" });
});

test("lista mostra o total e o mercado mais barato", async ({ page }, testInfo) => {
  await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("arroz");
  await page.getByRole("button", { name: "Adicionar à lista" }).first().click();
  await page.getByRole("button", { name: /^Lista/ }).click();
  await expect(page.getByRole("heading", { name: "Lista de compras" })).toBeVisible();
  await expect(page.locator("#resumo-lista")).toContainText(/R\$/);
  await expect(page.locator("#resumo-lista")).toContainText("Item a item");
  await expect(page.locator("#resumo-lista")).toContainText(/de \d+ ite(m|ns)/);
  const estouro = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(estouro).toBeLessThanOrEqual(1);
  if (testInfo.project.name === "mobile") await page.screenshot({ path: "capturas/lista-390.png" });
  if (testInfo.project.name === "tablet") await page.screenshot({ path: "capturas/lista-768.png" });
  if (testInfo.project.name === "desktop") await page.screenshot({ path: "capturas/lista-1440.png" });
});

test("mercados cobertos e os que ainda não têm fonte", async ({ page }, testInfo) => {
  await page.getByRole("button", { name: "Mercados", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Super Nova Era", exact: true })).toBeVisible();
  await expect(page.getByText(/comprou o Atack/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pátio Gourmet" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Atacadão Japiim" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Atacadão Cidade Nova" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Super Veneza", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Conferir no Busca Preço AM (SEFAZ)" })).toBeVisible();
  await expect(page.getByText(/Ofertas Manaus proíbem/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Preço de nota fiscal (SEFAZ)" })).toBeVisible();
  await expect(page.getByText("preço de nota fiscal (Sefaz)").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Assaí/ }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /^DB ·/ }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Coema/ }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Baratão da Carne/ }).first()).toBeVisible();
  await expect(page.locator("#mercados-nota ~ .mercado.nota .rota").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Carrefour" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "iFood Mercado" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "DB Supermercados" })).toHaveCount(0);
  await expect(page.getByText("Sem coleta").first()).toBeVisible();
  const estouro = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(estouro).toBeLessThanOrEqual(1);
  await page.getByRole("link", { name: "Conferir no Busca Preço AM (SEFAZ)" }).scrollIntoViewIfNeeded();
  await page.locator("#mercados-nota").scrollIntoViewIfNeeded();
  if (testInfo.project.name === "estreito") await page.screenshot({ path: "capturas/mercados-360.png" });
  if (testInfo.project.name === "mobile") await page.screenshot({ path: "capturas/mercados-390.png" });
  if (testInfo.project.name === "tablet") await page.screenshot({ path: "capturas/mercados-768.png" });
  if (testInfo.project.name === "desktop") await page.screenshot({ path: "capturas/mercados-1440.png" });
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

test("histórico abre sem estourar a tela", async ({ page }, testInfo) => {
  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Histórico" })).toBeVisible();
  const estouro = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(estouro).toBeLessThanOrEqual(1);
  const nome = testInfo.project.name;
  if (nome === "mobile") await page.screenshot({ path: "capturas/historico-390.png" });
  if (nome === "tablet") await page.screenshot({ path: "capturas/historico-768.png" });
  if (nome === "desktop") await page.screenshot({ path: "capturas/historico-1440.png" });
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

async function nomesDosResultados(page) {
  const mais = page.locator("#resultados button.mais");
  for (let i = 0; i < 30 && (await mais.count()); i += 1) {
    await mais.first().click();
    await page.waitForTimeout(150);
  }
  return page.locator("#resultados .card h2.nome").allInnerTexts();
}

test("relevância: óleo primeiro, sardinha com óleo de soja depois", async ({ page }) => {
  await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("óleo de soja");
  await expect(page.locator("#resultados .card").first()).toBeVisible();
  const nomes = await nomesDosResultados(page);
  expect(nomes[0]).toMatch(/^óleo de soja/i);
  const sardinha = nomes.findIndex((nome) => /sardinha/i.test(nome));
  if (sardinha >= 0) {
    const ultimoOleo = nomes.map((nome) => /^óleo de soja/i.test(nome) && !/\bpet\b/i.test(nome)).lastIndexOf(true);
    expect(sardinha).toBeGreaterThan(ultimoOleo);
  }
});

test("relevância: arroz para cães não fica no topo de arroz 5kg", async ({ page }) => {
  await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("arroz 5kg");
  await expect(page.locator("#resultados .card").first()).toBeVisible();
  const nomes = await nomesDosResultados(page);
  expect(nomes[0]).toMatch(/^arroz/i);
  expect(nomes[0]).not.toMatch(/cães|cachorro|gato|pet|ração/i);
  expect(nomes.some((nome) => /cães/i.test(nome))).toBeTruthy();
});

test("relevância: leite integral começa por leite líquido", async ({ page }) => {
  await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("leite integral");
  await expect(page.locator("#resultados .card").first()).toBeVisible();
  const nomes = await nomesDosResultados(page);
  expect(nomes[0]).toMatch(/^leite/i);
  expect(nomes[0]).not.toMatch(/em pó|condensado|fermentado/i);
  const resumo = await page.locator("#resumo").innerText();
  expect(Number(resumo.match(/\d+/)[0])).toBe(nomes.length);
});

test("celular: data curta em uma linha e fade nos filtros de mercado", async ({ page }, testInfo) => {
  const quando = page.locator("#atualizado");
  await expect(quando).toContainText(/Atualizado/);
  const linhas = await quando.evaluate((el) => {
    const estilo = getComputedStyle(el);
    return Math.round(el.getBoundingClientRect().height / parseFloat(estilo.lineHeight));
  });
  expect(linhas).toBe(1);
  const texto = (await quando.innerText()).trim();
  await expect(page.locator("#abrir-mercado")).toBeVisible();
  await expect(page.locator("#filtros .chip").filter({ hasText: "Assaí" })).toHaveCount(0);
  if (testInfo.project.name === "mobile") {
    expect(texto).toMatch(/^Atualizado \d{2}\/\d{2} \d{2}:\d{2}$/);
  } else if (testInfo.project.name === "desktop") {
    expect(texto).toMatch(/^Atualizado \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}$/);
  }
  const estouro = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(estouro).toBeLessThanOrEqual(1);
  const caixa = await page.locator("#abrir-mercado").boundingBox();
  expect(caixa.width).toBeGreaterThan(240);
});

test("emblemas e status da atualização", async ({ page }) => {
  await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("arroz 5kg");
  await expect(page.locator("#resultados .card").first().locator(".emblema-loja").first()).toBeVisible();
  await page.locator("#atualizado").click();
  const painel = page.locator("#painel-status");
  await expect(painel).toBeVisible();
  await expect(painel).toContainText("Sites dos mercados");
  await expect(painel).toContainText("Busca Preço AM / SEFAZ");
  await expect(painel).toContainText("Amazon");
  await expect(painel).toContainText(/produtos/);
  await expect(painel).toContainText(/ofertas/);
  await expect(painel).toContainText(/mercados/);
  await expect(painel).toContainText(/Desatualizado|Dado mantido|Atualizado em/);
  await expect(page.locator("#resultados .origem").first()).toContainText(/Nota fiscal|Site|Amazon/);
  await page.locator('[data-tela="mercados"]:visible').click();
  await expect(page.locator("#status-mercados")).toContainText("Atualização da base");
  await expect(page.locator("#painel-mercados .emblema-loja").first()).toBeVisible();
});

const CENTRO = { latitude: -3.1316, longitude: -60.0233 };

test.describe("localização e distância", () => {
  test.use({ geolocation: CENTRO, permissions: ["geolocation"] });

  test("usar minha localização mostra distância em linha reta e Como chegar", async ({ page }) => {
    await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("óleo de soja soya");
    await expect(page.locator("#resultados .card").first()).toBeVisible();
    await expect(page.locator("#resultados").getByText("em linha reta")).toHaveCount(0);
    await page.getByRole("button", { name: "Usar minha localização" }).click();
    await expect(page.locator("#usar-local")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#local-status")).toContainText("linha reta");
    const distancias = await page.locator("#resultados .local-oferta .distancia").allInnerTexts();
    expect(distancias.length).toBeGreaterThan(0);
    for (const d of distancias) expect(d).toMatch(/\d+(,\d)? (km|m) em linha reta/);
    const rotas = page.locator("#resultados .local-oferta .rota");
    expect(await rotas.count()).toBeGreaterThan(0);
    for (const href of await rotas.evaluateAll((as) => as.map((a) => a.href))) {
      expect(href).toMatch(/^https:\/\/www\.google\.com\/maps\/(dir|search)\/\?api=1/);
    }
    await expect(page.getByRole("option", { name: "Mais perto" })).toHaveCount(1);
    const estouro = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    expect(estouro).toBeFalsy();
  });

  test("lista mostra a distância do mercado mais barato e Mercados lista as lojas", async ({ page }) => {
    await page.getByRole("button", { name: "Usar minha localização" }).click();
    await expect(page.locator("#usar-local")).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("óleo de soja soya");
    const card = page.locator("#resultados .card").filter({ hasText: "Óleo de Soja SOYA" }).first();
    await card.getByRole("button", { name: "Adicionar à lista" }).click();
    await page.locator("[data-tela=lista]:visible").first().click();
    await expect(page.locator(".vencedor")).toBeVisible();
    await expect(page.locator(".vencedor .rota")).toBeVisible();
    await page.locator("[data-tela=mercados]:visible").first().click();
    await expect(page.locator("#painel-mercados .loja-item")).toHaveCount(10);
    await expect(page.locator("#painel-mercados .loja-item .distancia:not(.sem-dist)")).toHaveCount(8);
    const semCoord = page.locator("#painel-mercados .loja-item").filter({ hasText: "Djalma Batista" });
    await expect(semCoord.locator(".rota")).toHaveAttribute("href", /maps\/search/);
  });

  test("ordenar por mais perto coloca a loja mais próxima primeiro", async ({ page }) => {
    await page.getByRole("button", { name: "Usar minha localização" }).click();
    await expect(page.locator("#usar-local")).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("leite");
    await expect(page.locator("#resultados .card").first()).toBeVisible();
    await page.getByLabel("Ordenar").selectOption("perto");
    await page.waitForTimeout(300);
    const textos = await page.locator("#resultados .card").evaluateAll((cards) =>
      cards.map((c) => {
        const ds = [...c.querySelectorAll(".local-oferta .distancia")]
          .map((d) => d.textContent.match(/(\d+(?:,\d+)?) (km|m)/))
          .filter(Boolean)
          .map((m) => (m[2] === "m" ? Number(m[1].replace(",", ".")) / 1000 : Number(m[1].replace(",", "."))));
        return ds.length ? Math.min(...ds) : null;
      }),
    );
    const comDist = textos.filter((d) => d != null);
    for (let i = 1; i < comDist.length; i += 1) expect(comDist[i]).toBeGreaterThanOrEqual(comDist[i - 1] - 0.05);
  });
});

test("localização negada não quebra o app", async ({ browser }, testInfo) => {
  const ctx = await browser.newContext({ permissions: [], viewport: testInfo.project.use.viewport });
  const page = await ctx.newPage();
  const erros = [];
  page.on("pageerror", (e) => erros.push(e.message));
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_ok, falha) => falha && falha({ code: 1, message: "negada" });
  });
  await page.goto("/");
  await page.waitForFunction(() => window.__cestaPronto === true);
  await page.getByRole("button", { name: "Usar minha localização" }).click();
  await expect(page.locator("#local-status")).toContainText("não autorizada");
  await expect(page.locator("#usar-local")).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("arroz");
  await expect(page.locator("#resultados .card").first()).toBeVisible();
  await expect(page.locator("#resultados .rota").first()).toBeVisible();
  expect(erros).toEqual([]);
  await ctx.close();
});

test.describe("notas fiscais (SEFAZ)", () => {
  const exemplo = require("fs").readFileSync("tests/fixtures/buscapreco_exemplo.json", "utf8");
  test.use({ serviceWorkers: "block" });

  test("busca mostra os resultados da SEFAZ ordenados por preço", async ({ page }) => {
    await page.context().route("**/data/buscapreco.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: exemplo }),
    );
    await page.reload();
    await page.waitForFunction(() => window.__cestaPronto === true);
    await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("oleo soja exemplo");
    await expect(page.locator(".sefaz-bloco")).toHaveCount(0);
    const card = page.locator("#resultados .card", { hasText: "Exemplo A" }).first();
    await expect(card).toBeVisible();
    await expect(card).toContainText("Nota fiscal");
    await expect(card).toContainText("há 4 h");
    await expect(card).toContainText("R$ 7,19");
    await expect(card.locator(".rota").first()).toHaveAttribute("href", /google\.com\/maps\/search/);
    await expect(page.getByText("R$ 8,49").first()).toBeVisible();
  });

  test("sem o arquivo, o app segue normal e a tela Mercados não mostra a seção", async ({ page }) => {
    await page.context().route("**/data/buscapreco.json", (route) => route.fulfill({ status: 404, body: "" }));
    const erros = [];
    page.on("pageerror", (e) => erros.push(e.message));
    await page.reload();
    await page.waitForFunction(() => window.__cestaPronto === true);
    await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("óleo de soja");
    await expect(page.locator("#resultados .card").first()).toBeVisible();
    await expect(page.locator('.sefaz-bloco:not(.amazon-bloco)')).toHaveCount(0);
    await page.locator("[data-tela=mercados]:visible").first().click();
    await expect(page.locator('#painel-mercados .sefaz-bloco:not(.amazon-bloco)')).toHaveCount(0);
    expect(erros).toEqual([]);
  });

  test("tela Mercados lista a cesta da SEFAZ quando o arquivo existe", async ({ page }) => {
    await page.context().route("**/data/buscapreco.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: exemplo }),
    );
    await page.reload();
    await page.waitForFunction(() => window.__cestaPronto === true);
    await page.locator("[data-tela=mercados]:visible").first().click();
    await expect(page.locator(".sefaz-bloco")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /Mercado Exemplo A/ })).toBeVisible();
    await expect(page.getByText("preço de nota fiscal (Sefaz)").first()).toBeVisible();
  });
  test("arquivo vazio publicado (gerado_em nulo, itens vazio) esconde a seção SEFAZ", async ({ page }) => {
    const falhas = [];
    page.on("response", (r) => {
      if (r.status() >= 400) falhas.push(`${r.status()} ${r.url()}`);
    });
    await page.context().route("**/data/buscapreco.json", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ gerado_em: null, fonte: "Busca Preço AM (SEFAZ-AM)", url: "https://buscapreco.sefaz.am.gov.br/home", itens: [] }),
      }),
    );
    await page.reload();
    await page.waitForFunction(() => window.__cestaPronto === true);
    await page.waitForTimeout(500);
    await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("óleo de soja");
    await expect(page.locator("#resultados .card").first()).toBeVisible();
    await expect(page.locator('.sefaz-bloco:not(.amazon-bloco)')).toHaveCount(0);
    await page.locator("[data-tela=mercados]:visible").first().click();
    await expect(page.locator("#painel-mercados")).toBeVisible();
    await expect(page.locator('.sefaz-bloco:not(.amazon-bloco)')).toHaveCount(0);
    expect(falhas).toEqual([]);
  });
});

test.describe("comparativo Amazon", () => {
  const exemploAmazon = require("fs").readFileSync("tests/fixtures/amazon_exemplo.json", "utf8");
  test.use({ serviceWorkers: "block" });

  test("cada produto tem o link Buscar na Amazon, mesmo sem dados", async ({ page }) => {
    await page.context().route("**/data/amazon.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ gerado_em: null, fonte: "Amazon Brasil", url: "https://www.amazon.com.br/", itens: [] }) }),
    );
    await page.reload();
    await page.waitForFunction(() => window.__cestaPronto === true);
    await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("óleo de soja");
    const link = page.locator("#resultados .card .amazon-link").first();
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", /^https:\/\/www\.amazon\.com\.br\/s\?k=/);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(page.locator(".amazon-bloco")).toHaveCount(0);
    const largura = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(largura).toBeLessThanOrEqual(0);
  });

  test("com data/amazon.json mostra preço, Prime, Frete grátis, Similar e link direto", async ({ page }) => {
    await page.context().route("**/data/amazon.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: exemploAmazon }),
    );
    await page.reload();
    await page.waitForFunction(() => window.__cestaPronto === true);
    await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("oleo soja exemplo");
    await expect(page.locator(".amazon-bloco")).toHaveCount(0);
    const card = page.locator("#resultados .card", { hasText: "EXEMPLO A" }).first();
    await expect(card).toBeVisible();
    await expect(card).toContainText("Amazon · Prime");
    await expect(card).toContainText("R$ 7,50");
    await expect(card.locator("a.ver").first()).toHaveAttribute("href", "https://www.amazon.com.br/dp/B000000001");
    await expect(page.getByText("Amazon · frete grátis · similar").first()).toBeVisible();
    await expect(page.getByText("R$ 8,90").first()).toBeVisible();
  });

  test("arquivo ausente não gera erro de página", async ({ page }) => {
    await page.context().route("**/data/amazon.json", (route) => route.fulfill({ status: 404, body: "" }));
    const erros = [];
    page.on("pageerror", (e) => erros.push(e.message));
    await page.reload();
    await page.waitForFunction(() => window.__cestaPronto === true);
    await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("arroz 5kg");
    await expect(page.locator("#resultados .card").first()).toBeVisible();
    expect(erros).toEqual([]);
  });
});

test("site, nota fiscal e Amazon no mesmo card", async ({ page }, testInfo) => {
  await page.getByRole("searchbox", { name: "Buscar produtos" }).fill("arroz parboilizado meu biju 5kg");
  const card = page.locator("#resultados .card", { hasText: "MEU BIJU" }).first();
  await expect(card).toBeVisible();
  await expect(card).toContainText("Site");
  await expect(card).toContainText("Nota fiscal");
  await expect(card).toContainText("Amazon");
  await expect(page.locator(".sefaz-bloco, .amazon-bloco")).toHaveCount(0);
  const estouro = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(estouro).toBeLessThanOrEqual(1);
  if (testInfo.project.name === "estreito") await card.screenshot({ path: "capturas/ofertas-360.png" });
  if (testInfo.project.name === "mobile") await card.screenshot({ path: "capturas/ofertas-390.png" });
  if (testInfo.project.name === "desktop") await card.screenshot({ path: "capturas/ofertas-1440.png" });
});

test("composição mostra a ficha ou um aviso discreto", async ({ page }, testInfo) => {
  const fs = require("fs");
  const cache = JSON.parse(fs.readFileSync("data/composicao.json", "utf8"));
  const catalogo = JSON.parse(fs.readFileSync("data/precos.json", "utf8"));
  const comFicha = Object.entries(cache.itens || {}).find(([, ficha]) => ficha && ficha.alergenos && ficha.alergenos.length);
  const semEan = catalogo.produtos.find((produto) => !produto.ean && produto.nome);
  expect(comFicha, "cache sem ficha de alérgeno").toBeTruthy();
  const [ean, ficha] = comFicha;
  const produto = catalogo.produtos.find((item) => String(item.ean) === ean);
  const erros = [];
  page.on("pageerror", (erro) => erros.push(erro.message));

  await page.getByRole("searchbox", { name: "Buscar produtos" }).fill(ean);
  const card = page.locator("#resultados .card").first();
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Composição" }).click();
  await expect(card.locator(".alergeno").first()).toHaveText(ficha.alergenos[0]);
  await expect(card.getByText("Open Food Facts")).toBeVisible();
  await expect(card.getByText("ODbL")).toBeVisible();

  if (semEan) {
    await page.getByRole("searchbox", { name: "Buscar produtos" }).fill(semEan.nome);
    const titulo = page.getByRole("heading", { name: semEan.nome, exact: true });
    await expect(titulo).toBeVisible();
    const outro = page.locator("#resultados .card", { has: titulo });
    await outro.getByRole("button", { name: "Composição" }).click();
    await expect(outro.locator(".composicao-vazia")).toContainText("Sem código de barras");
  }

  await page.getByRole("searchbox", { name: "Buscar produtos" }).fill(ean);
  const tituloFicha = page.getByRole("heading", { name: produto.nome, exact: true });
  await expect(tituloFicha).toBeVisible();
  await page.locator("#resultados .card", { has: tituloFicha }).getByRole("button", { name: "Composição", exact: true }).click();
  await expect(page.locator(".alergeno").first()).toBeVisible();
  const estouro = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(estouro).toBeLessThanOrEqual(1);
  expect(erros).toEqual([]);
  const painel = page.locator("#resultados .card", { has: tituloFicha });
  if (testInfo.project.name === "mobile") await painel.screenshot({ path: "capturas/composicao-390.png" });
  if (testInfo.project.name === "desktop") await painel.screenshot({ path: "capturas/composicao-1440.png" });

  const semGluten = page.getByRole("button", { name: "Sem glúten", exact: true });
  if (await semGluten.count()) {
    await semGluten.click();
    await expect(page.locator("#resumo, .estado-titulo").first()).toBeVisible();
    expect(erros).toEqual([]);
  }
});

test("biscoito, ficha boa e item sem ficha cabem na tela", async ({ page }, testInfo) => {
  const fs = require("fs");
  const catalogo = JSON.parse(fs.readFileSync("data/precos.json", "utf8"));
  const semEan = catalogo.produtos.find((produto) => !produto.ean && produto.nome);
  const erros = [];
  page.on("pageerror", (erro) => erros.push(erro.message));
  const campo = page.getByRole("searchbox", { name: "Buscar produtos" });

  await campo.fill("7622300830151");
  const oreo = page.locator("#resultados .card", { has: page.getByRole("heading", { name: /OREO/ }) });
  await expect(oreo).toBeVisible();
  await oreo.getByRole("button", { name: "Composição", exact: true }).click();
  await expect(oreo.getByText("Ingredientes indisponíveis em boa qualidade.")).toBeVisible();
  await expect(oreo.getByText("Nenhum alérgeno informado")).toHaveCount(0);
  await expect(oreo.locator(".alergeno", { hasText: "glúten" })).toBeVisible();
  await expect(oreo.getByText("Segundo o texto do rótulo.")).toBeVisible();
  await expect(oreo.getByRole("cell", { name: "453 kcal" })).toBeVisible();
  await expect(oreo.getByText("Valor energético")).toBeVisible();
  await expect(oreo.getByText("ALTO EM")).toBeVisible();
  await expect(oreo.getByText("ANUTRICIONAL")).toHaveCount(0);
  const altura = await oreo.locator(".composicao-botao").evaluate((node) => node.getBoundingClientRect().height);
  const favorito = await oreo.locator(".estrela").evaluate((node) => node.getBoundingClientRect().height);
  expect(altura).toBeGreaterThanOrEqual(44);
  expect(favorito).toBeGreaterThanOrEqual(44);
  let estouro = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(estouro).toBeLessThanOrEqual(1);
  if (testInfo.project.name === "estreito") await oreo.locator(".composicao").screenshot({ path: "capturas/composicao-360.png" });
  if (testInfo.project.name === "mobile") await oreo.locator(".composicao").screenshot({ path: "capturas/composicao-390.png" });
  if (testInfo.project.name === "desktop") await oreo.locator(".composicao").screenshot({ path: "capturas/composicao-1440.png" });

  await campo.fill("034000442652");
  const boa = page.locator("#resultados .card", { has: page.getByRole("heading", { name: /Reese/ }) });
  await expect(boa).toBeVisible();
  await boa.getByRole("button", { name: "Composição", exact: true }).click();
  await boa.locator("summary").click();
  await expect(boa.locator(".ingredientes")).toContainText(/milk chocolate/i);
  await expect(boa.locator(".alergeno", { hasText: "leite" })).toBeVisible();
  estouro = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(estouro).toBeLessThanOrEqual(1);

  await campo.fill(semEan.nome);
  const titulo = page.getByRole("heading", { name: semEan.nome, exact: true });
  await expect(titulo).toBeVisible();
  const vazio = page.locator("#resultados .card", { has: titulo });
  await vazio.getByRole("button", { name: "Composição", exact: true }).click();
  await expect(vazio.locator(".composicao-vazia")).toContainText("Sem código de barras");
  estouro = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(estouro).toBeLessThanOrEqual(1);
  expect(erros).toEqual([]);
});

// Interface única: os recursos que só a versão clássica tinha, e o que a v3.3 corrigiu na tela.
const { test, expect, abrir, semEstouro } = require("./base");

const FAV = "cesta.v3.favoritos";
const ir = (page, aba) => page.locator(`[data-aba="${aba}"]`).click();
/** Muda o índice antes de o app ler: devolve o que a função puser em d. */
const comIndice = (page, mudar) => page.route("**/data/v3/indice.json*", async (r) => { const d = await (await r.fetch()).json(); mudar(d); await r.fulfill({ json: d }); });

test("classico.html abre a interface única, sem link de volta", async ({ page }) => {
  await page.goto("/classico.html");
  await page.waitForURL(/\/index\.html$/);
  await page.waitForFunction(() => window.__cestaPronto === true);
  await expect(page.locator("#essenciais .essencial").first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/versão clássica/i);
});

test("navegação: quatro seções, barra embaixo no celular e em cima no computador", async ({ page }, info) => {
  const erros = await abrir(page);
  await expect(page.locator(".abas button")).toHaveText([/Início/, /Ofertas/, /Mercados/, /Lista/]);
  for (const [aba, titulo] of [["ofertas", "Ofertas de hoje"], ["mercados", "Mercados de Manaus"], ["lista", "Minha lista"], ["inicio", "Onde está mais barato agora"]]) {
    await ir(page, aba);
    await expect(page.locator("h1:visible")).toHaveText(titulo);
    await expect(page.locator(`[data-aba="${aba}"]`)).toHaveAttribute("aria-current", "page");
    await semEstouro(page);
  }
  const caixa = await page.locator(".abas").boundingBox();
  if (info.project.use.viewport.width < 720) expect(caixa.y + caixa.height).toBeGreaterThan(info.project.use.viewport.height - 2);
  else expect(caixa.y).toBeLessThan(80);
  expect(erros).toEqual([]);
});

test("busca em grade: uma coluna no celular, três no computador", async ({ page }, info) => {
  await abrir(page);
  await page.locator("#q").fill("leite");
  await expect(page.locator("#resultados .produto-card").nth(3)).toBeVisible();
  const colunas = await page.locator("#resultados").evaluate((n) => getComputedStyle(n).gridTemplateColumns.split(" ").length);
  const largura = info.project.use.viewport.width;
  expect(colunas).toBe(largura < 720 ? 1 : largura < 1000 ? 2 : 3);
});

test("ficha: preços, histórico, rótulo e link do site", async ({ page }) => {
  const erros = await abrir(page);
  await ir(page, "ofertas");
  await page.locator('[data-oferta="promocoes"]').click();
  await page.locator("#ofertas .nome-link").first().click();
  const ficha = page.locator("#ficha");
  await expect(ficha.getByRole("link", { name: /Ver no site de/ }).first()).toHaveAttribute("href", /^https:\/\//);
  await expect(ficha.locator("svg.grafico, .ficha-parte:has-text('Ainda não há histórico')").first()).toBeVisible();
  await expect(ficha).toContainText("Rótulo e nutrição");
  await expect(ficha.getByRole("link", { name: "Buscar na Amazon" })).toHaveAttribute("href", /amazon\.com\.br\/s\?k=/);
  await ficha.getByRole("button", { name: "Fechar" }).click();
  await expect(ficha).toBeHidden();
  expect(erros).toEqual([]);
});

test("ficha: rótulo guardado mostra alérgenos e tabela, sem consultar outro site", async ({ page }) => {
  const fora = [];
  page.on("request", (r) => { if (!r.url().startsWith("http://127.0.0.1")) fora.push(r.url()); });
  await abrir(page);
  await page.locator("#q").fill("biscoff");
  await page.locator("#resultados .detalhes").first().click();
  await expect(page.locator("#ficha")).toContainText("Open Food Facts");
  await expect(page.locator("#ficha")).toContainText("Confira sempre a embalagem");
  expect(fora).toEqual([]);
});

test("filtros: rótulo com aviso, promoção, ordem por preço e limpar", async ({ page }) => {
  const erros = await abrir(page);
  await page.locator("#abrir-filtros").click();
  await expect(page.locator("#dlg-filtros")).toContainText("Não citar não é garantia");
  await page.getByLabel("Rótulo não cita leite").check();
  await page.getByRole("button", { name: "Ver produtos" }).click();
  await expect(page.locator("#busca-status")).toContainText("1 filtro ligado");
  await expect(page.locator("#abrir-filtros")).toHaveText("Filtros · 1");

  await page.locator("#abrir-filtros").click();
  await page.getByLabel("Rótulo não cita leite").uncheck();
  await page.getByLabel("Em promoção no site").check();
  await page.locator("#ordem").selectOption("preco");
  await page.getByRole("button", { name: "Ver produtos" }).click();
  await expect(page.locator("#resultados .produto-card s").first()).toBeVisible();
  const precos = (await page.locator("#resultados .produto-card > .preco").evaluateAll((ns) => ns.map((n) => Number(n.firstChild.data.replace(/[^\d]/g, "")))));
  expect(precos.length).toBeGreaterThan(3);
  expect(precos).toEqual([...precos].sort((a, b) => a - b));

  await page.locator("#abrir-filtros").click();
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(page.locator("#abrir-filtros")).toHaveText("Filtros");
  await expect(page.locator("#v-inicio")).toBeVisible();
  expect(erros).toEqual([]);
});

test("favoritos: estrela, queda desde que marcou e os da versão antiga", async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem("cesta.v3.favoritos")) { localStorage.setItem("cesta.favoritos.v1", JSON.stringify(["ean:7893500024682"])); localStorage.setItem("cesta.favoritos.precos.v1", "{}"); } });
  await abrir(page);
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).map((f) => f.k), FAV)).toEqual(["ean:7893500024682"]);
  await page.locator("#q").fill("leite integral");
  const estrela = page.locator("#resultados .estrela").first();
  await estrela.click();
  await expect(estrela).toHaveAttribute("aria-pressed", "true");
  // como se tivesse marcado quando custava o dobro
  await page.evaluate((k) => { const l = JSON.parse(localStorage.getItem(k)); l[1].preco *= 2; localStorage.setItem(k, JSON.stringify(l)); }, FAV);
  await ir(page, "ofertas");
  await page.locator('[data-oferta="favoritos"]').click();
  await expect(page.locator("#ofertas .oferta")).toHaveCount(2);
  await expect(page.locator("#ofertas .oferta").first().locator(".selo-queda")).toHaveText("−50,0%");
  await page.locator("#ofertas .estrela").first().click();
  await expect(page.locator("#ofertas .oferta")).toHaveCount(1);
});

test("ofertas: quedas e promoções com preço anterior, e só itens da minha lista", async ({ page }) => {
  const erros = await abrir(page);
  await ir(page, "ofertas");
  await page.locator('[data-oferta="promocoes"]').click();
  const cartao = page.locator("#ofertas .oferta").first();
  await expect(cartao.locator("s")).toHaveText(/R\$/);
  await expect(cartao.locator(".selo-queda")).toHaveText(/^−\d+,\d%$/);
  await expect(cartao.locator(".loja")).toContainText("site");
  await cartao.locator("[data-add]").click();
  await page.locator("#so-lista").check();
  await expect(page.locator("#ofertas .oferta")).toHaveCount(1);
  await page.locator('[data-oferta="diferencas"]').click();
  await page.locator("#so-lista").uncheck();
  await expect(page.locator("#ofertas .oferta").first()).toContainText("a menos que em");
  await semEstouro(page);
  expect(erros).toEqual([]);
});

test("mercados: como chegar, Assaí, produtos do mercado e localização permitida, apagada e negada", async ({ page, context }) => {
  const erros = await abrir(page);
  await ir(page, "mercados");
  await expect(page.getByRole("link", { name: /Como chegar em/ }).first()).toHaveAttribute("href", /google\.com\/maps/);
  await expect(page.locator("#assai")).toContainText("CPF");
  const perto = page.locator("#perto");
  await perto.click();
  await expect(page.locator("#status-local")).toContainText(/não autorizada|Não consegui/);
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: -3.1, longitude: -60.02 });
  await perto.click();
  await expect(perto).toHaveAttribute("aria-pressed", "true");
  const kms = (await page.locator("#mercados .km").allInnerTexts()).map((t) => Number(t.replace(/[^\d,]/g, "").replace(",", ".")) * (/ m$/.test(t) ? 0.001 : 1));
  expect(kms.length).toBeGreaterThan(3);
  expect(kms).toEqual([...kms].sort((a, b) => a - b));
  await page.locator("#mercados").getByRole("button", { name: "Ver produtos" }).first().click();
  await expect(page.locator("#limpar-loja")).toBeVisible();
  await expect(page.locator("#resultados .produto-card").first()).toBeVisible();
  await ir(page, "mercados");
  await perto.click();
  await expect(page.locator("#status-local")).toContainText("apagada");
  await expect(page.locator("#mercados .km")).toHaveCount(0);
  await semEstouro(page);
  expect(erros).toEqual([]);
});

test("modo compra: marcar, progresso guardado, retirar comprados e desfazer", async ({ page }) => {
  await abrir(page);
  await ir(page, "lista");
  await page.getByRole("button", { name: "Montar cesta básica" }).click();
  await page.locator("#modo-compra").click();
  await expect(page.locator("#lista .marcar").first()).toBeVisible();
  const n = await page.locator("#lista .marcar").count();
  await page.locator("#lista .marcar input").first().check();
  await expect(page.locator(".progresso")).toHaveText("1 de " + n + " itens no carrinho");
  await expect(page.locator("#lista .item").last()).toHaveClass(/comprado/);
  await page.reload();
  await page.waitForFunction(() => window.__cestaPronto === true);
  await ir(page, "lista");
  await page.locator("#modo-compra").click();
  await expect(page.locator(".progresso")).toHaveText("1 de " + n + " itens no carrinho");
  await page.getByRole("button", { name: "Retirar comprados" }).click();
  await expect(page.locator("#lista .marcar")).toHaveCount(n - 1);
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.locator("#lista .marcar")).toHaveCount(n);
});

test("copiar lista", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await abrir(page);
  await page.locator("#essenciais [data-add]").first().click();
  await ir(page, "lista");
  await page.getByRole("button", { name: "Copiar lista" }).click();
  await expect(page.locator("#aviso")).toContainText("Lista copiada");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("Minha lista (Cesta");
});

test("tema: automático, claro e escuro, guardado no aparelho", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await abrir(page);
  const fundo = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const claro = await fundo();
  await page.locator("#tema").click();
  await expect(page.locator("#tema")).toHaveText("Tema: claro");
  await page.locator("#tema").click();
  await expect(page.locator("#tema")).toHaveText("Tema: escuro");
  const escuro = await fundo();
  expect(escuro).not.toBe(claro);
  await page.reload();
  expect(await fundo()).toBe(escuro);
  await page.locator("#tema").click();
  await expect(page.locator("#tema")).toHaveText("Tema: automático");
  expect(await fundo()).toBe(claro);
});

test("vendido por kg, preços em dúvida e lojas com nota aparecem na busca, na ficha e na Lista", async ({ page }) => {
  await comIndice(page, (d) => {
    const dia = d.dias.length - 1;
    d.semanais.push(d.dias.length);
    d.dias.push("2026-12-19");
    d.l.push(["Mercado Teste", "Centro", "nota", "", ""]);
    d.p.push(["Presunto Teste kg", "Sadia", 1, "kg", "", [0, 3899, dia], "", { g: 3.5 }], ["Gengibre Teste", "", 0, "", "", [0, 1699, dia, 1, 5199, dia], "", { d: 1 }], ["Sagu Teste 500g", "", 0.5, "kg", "", [d.l.length - 1, 500, d.dias.length - 1], "", { n: 12 }]);
  });
  await abrir(page);
  await page.locator("#q").fill("presunto teste");
  const cartao = page.locator("#resultados .produto-card").first();
  await expect(cartao.locator(".preco")).toHaveText("R$ 38,99 o kg");
  await expect(cartao).toContainText("vendido por kg, peça de cerca de 3,5 kg");
  await cartao.locator("[data-add]").click();
  await page.locator("#q").fill("sagu teste");
  await expect(cartao).toContainText("Menor entre 12 lojas com nota na semana");
  await page.locator("#q").fill("gengibre teste");
  await expect(cartao).toContainText("16,99");
  await expect(cartao).toContainText("51,99");
  await expect(cartao.locator(".duvida")).toContainText("confira a embalagem");
  await cartao.locator("[data-add]").click();
  await ir(page, "lista");
  await expect(page.locator("#lista .item", { hasText: "Presunto Teste" })).toContainText("cada unidade da lista conta 1 kg");
  await expect(page.locator("#lista .item", { hasText: "Gengibre Teste" }).locator(".duvida")).toBeVisible();
  await expect(page.locator("#lista .resumo .duvida").first()).toContainText("1 item tem preços muito diferentes");
});

test("fonte sem preços: aviso no início, cor de atraso e descartes por motivo", async ({ page }) => {
  await page.route("**/", async (r) => {
    const x = await r.fetch();
    const html = (await x.text()).replace(/(<script id="inicio-dados"[^>]*>)([\s\S]*?)<\/script>/, (_, a, json) => {
      const d = JSON.parse(json);
      const f = d.fontes.find((y) => y.nome.startsWith("Assaí"));
      Object.assign(f, { dia: null, itens: 0, vazia: true });
      d.totais.descartes = { abaixo: 3, acima: 2, online: 0, vencido: 0, busca_faixa: 1, busca_pet: 0 };
      return a + JSON.stringify(d).replace(/</g, "\\u003c") + "</script>";
    });
    await r.fulfill({ response: x, body: html });
  });
  await abrir(page);
  await expect(page.locator("#fonte-atrasada")).toHaveText("Assaí (encartes): sem preços nesta coleta.");
  await page.locator("#abrir-fontes").click();
  const linha = page.locator("#fontes li", { hasText: "Assaí" }).first();
  await expect(linha).toContainText("Sem preços nesta coleta");
  await expect(linha.locator(".ponto")).toHaveClass(/f-velho/);
  await page.locator("#fontes summary").click();
  await expect(page.locator("#fontes .descartes")).toContainText("fora nesta coleta: 6");
  await expect(page.locator("#fontes .descartes li")).toHaveCount(3);
});

test("lista salva na v3.2.1 abre com os mesmos itens", async ({ page }) => {
  // Chaves gravadas pela v3.2.1 sobre este mesmo recorte.
  const antigas = require("../tests/fixtures/lista_v321.json");
  await page.addInitScript((l) => { if (!localStorage.getItem("cesta.v3.lista")) localStorage.setItem("cesta.v3.lista", JSON.stringify(l)); }, antigas);
  const erros = await abrir(page);
  await ir(page, "lista");
  await expect(page.locator("#total-lista")).toBeVisible();
  await expect(page.locator("#lista")).not.toContainText(/Não encontramos este item|Qual é a sua|É esta\?/);
  // Dois temperos ("60 g" e "12 x 60 g") e um leite em pó ("300ml" e "300g") estavam divididos por erro de medida: cada par vira uma linha, com a soma.
  await expect(page.locator("#lista .item")).toHaveCount(antigas.length - 3);
  const qtds = await page.locator("#lista .item .qtd span").allInnerTexts();
  expect(qtds.reduce((t, q) => t + Number(q), 0)).toBe(antigas.reduce((t, i) => t + i.qtd, 0));
  expect(erros).toEqual([]);
});

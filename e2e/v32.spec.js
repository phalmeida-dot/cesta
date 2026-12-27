const { test, expect, abrir, semEstouro } = require("./base");

const LISTA = "cesta.v3.lista";
const irLista = (page) => page.locator('[data-aba="lista"]').click();
const centavos = (texto) => Number(texto.replace(/[^\d]/g, ""));
const somar = (loc) => loc.evaluateAll((ns) => ns.reduce((s, n) => s + Number(n.dataset.total), 0));

test("lista: a soma das linhas é o total nos dois modos e o WhatsApp leva loja e data", async ({ page }) => {
  const erros = await abrir(page);
  await irLista(page);
  await page.getByRole("button", { name: "Montar cesta básica" }).click();
  await expect(page.locator("#total-lista")).toBeVisible();
  await expect(page.locator("#total-lista[data-animando]")).toHaveCount(0);
  const soma = await somar(page.locator("#lista .item-conta"));
  expect(soma).toBeGreaterThan(0);
  await expect.poll(async () => centavos(await page.locator("#total-lista").innerText())).toBe(soma);
  await expect(page.locator(".resumo .periodo").first()).toContainText(/Preços de \d\d\/\d\d/);
  const dois = page.locator("#dois-mercados");
  await expect.poll(async () => centavos(await dois.locator(".preco").innerText())).toBe(await somar(dois.locator("[data-total]")));

  const texto = new URL(await page.locator("#enviar-whatsapp").getAttribute("href")).searchParams.get("text");
  const linhas = texto.split("\n").filter((l) => l.startsWith("•"));
  expect(linhas.length).toBe(await page.locator("#lista .item").count());
  for (const l of linhas) expect(l).toMatch(/ · .+(\d\d\/\d\d|hoje|ontem)|fora do total/);
  expect(texto).toMatch(/Preços de \d\d\/\d\d/);
  await semEstouro(page);
  expect(erros).toEqual([]);
});

test("lista: preço além do limite fica fora do total, à vista como preço antigo", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-01-12T16:00:00Z")); // além dos 21 dias das notas semanais
  await page.addInitScript((k) => localStorage.setItem(k, JSON.stringify([{ k: "nome:x", nome: "Quiabo 1kg", qtd: 1 }])), LISTA);
  await abrir(page);
  await page.locator("#q").fill("arroz 5kg");
  await page.locator("#resultados [data-add]").first().click();
  await irLista(page);
  await expect(page.locator("#lista")).toContainText("Preço antigo, fora do total");
  await expect(page.locator("#total-lista")).toHaveText(/0,00/);
  await expect(page.locator("#lista")).toContainText("Nenhum item com preço dos últimos 10 dias (21 nas notas semanais da SEFAZ)");
});

test("depois de 10 dias só as notas semanais da SEFAZ seguem nas contas, com a data real", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-01-04T16:00:00Z"));
  const erros = await abrir(page);
  await expect(page.locator("#sub-inicio")).toContainText("10 dias (21 nas notas semanais da SEFAZ)");
  const cartoes = page.locator("#essenciais .essencial .preco");
  // A página foi montada em 21/12 e guarda 3 preços por item: só sobram os que tinham nota semanal entre eles.
  expect(await cartoes.count()).toBeGreaterThan(0);
  await expect(page.locator("#essenciais .origem.o-site")).toHaveCount(0);
  await expect(page.locator("#essenciais .quando").first()).toContainText(/nota fiscal (1[4-9]|20)\/12/);
  await expect(page.locator("#essenciais")).not.toContainText("preço antigo");

  for (const q of ["leite", "cafe"]) {
    await page.locator("#q").fill(q);
    const atuais = page.locator("#resultados .produto-card").filter({ has: page.locator(".preco:not(.antigo)") });
    await expect(atuais.first().locator(".loja .o-nota")).toBeVisible();
    await expect(atuais.first().locator(".loja .velho")).toHaveCount(0);
    for (const n of [0, 1]) await atuais.nth(n).locator("[data-add]").click();
  }

  await irLista(page);
  await expect(page.locator("#ranking-lojas .rank-linha").first()).toBeVisible();
  await expect(page.locator("#comparativo")).toBeVisible();
  const contas = page.locator("#lista .item:has(.item-conta) .item-loja, #dois-mercados .onde");
  expect(await contas.count()).toBeGreaterThanOrEqual(4);
  for (const t of await contas.allInnerTexts()) expect(t).toMatch(/nota fiscal (1[4-9]|20)\/12$/);
  const texto = new URL(await page.locator("#enviar-whatsapp").getAttribute("href")).searchParams.get("text");
  expect(texto).toMatch(/ — R\$.+ · (1[4-9]|20)\/12/);
  expect(texto).toMatch(/Preços de (1[4-9]|20)\/12/);
  await semEstouro(page);
  expect(erros).toEqual([]);
});

test("lista só com teclado: o foco continua no botão e Desfazer devolve o item", async ({ page }) => {
  await abrir(page);
  await page.locator("#q").focus();
  await page.keyboard.type("arroz 5kg");
  const mais = page.locator("#resultados [data-add]").first();
  await mais.focus();
  await page.keyboard.press("Enter");
  await expect(mais).toHaveText("✓ Na lista · 1");
  await expect(mais).toBeFocused();
  await page.locator('[data-aba="lista"]').focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-aba="lista"]')).toHaveAttribute("aria-current", "page");
  const aumentar = page.locator("#lista .item .qtd button").last();
  await aumentar.focus();
  for (let i = 2; i <= 4; i += 1) {
    await page.keyboard.press("Enter");
    await expect(page.locator("#lista .item .qtd span")).toHaveText(String(i));
    await expect(aumentar).toBeFocused();
  }
  const menos = page.locator("#lista .item .qtd button").first();
  await menos.focus();
  for (let i = 0; i < 4; i += 1) await page.keyboard.press("Enter");
  await expect(page.locator("#lista")).toContainText("Sua lista está vazia");
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.locator("#lista .item")).toHaveCount(1);
});

test("o botão + Lista muda do mesmo jeito no início e na busca", async ({ page }) => {
  await abrir(page);
  const doInicio = page.locator("#essenciais [data-add]").first();
  await expect(doInicio).toHaveText("+ Lista");
  await doInicio.click();
  await expect(doInicio).toHaveText("✓ Na lista · 1");
  const k = await doInicio.getAttribute("data-add");
  await page.locator("#q").fill(await doInicio.getAttribute("data-nome"));
  await expect(page.locator(`#resultados [data-add="${k}"]`)).toHaveText("✓ Na lista · 1");
});

test("reduzir movimento: nada se anima", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await abrir(page);
  await irLista(page);
  await page.getByRole("button", { name: "Montar cesta básica" }).click();
  await expect(page.locator("#total-lista")).toBeVisible();
  const duracoes = await page.evaluate(() => [...document.querySelectorAll("*")].flatMap((n) => { const c = getComputedStyle(n); return [c.animationName !== "none" ? c.animationDuration : "0s", c.transitionDuration]; }).flatMap((t) => t.split(",")).map(parseFloat).filter((v) => v > 0.01));
  expect(duracoes).toEqual([]);
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
});

test("alvos de toque com 44 px e nenhum texto abaixo de 14 px", async ({ page }) => {
  await abrir(page);
  const medir = () => page.evaluate(() => {
    const visivel = (n) => n.offsetParent !== null && !n.disabled;
    const baixos = [...document.querySelectorAll("button, select, .btn, .link")].filter(visivel).filter((n) => n.getBoundingClientRect().height < 43.5).map((n) => n.outerHTML.slice(0, 90));
    const miudos = [...document.querySelectorAll("body *")].filter((n) => visivel(n) && [...n.childNodes].some((c) => c.nodeType === 3 && c.data.trim()) && parseFloat(getComputedStyle(n).fontSize) < 14).map((n) => n.outerHTML.slice(0, 90));
    return { baixos, miudos };
  });
  expect(await medir()).toEqual({ baixos: [], miudos: [] });
  await irLista(page);
  await page.getByRole("button", { name: "Montar cesta básica" }).click();
  await expect(page.locator("#comparativo")).toBeVisible();
  expect(await medir()).toEqual({ baixos: [], miudos: [] });
  await semEstouro(page);
});

test("versão legível no rodapé e em Fontes e datas", async ({ page }) => {
  await abrir(page);
  const selo = page.locator("#versao");
  await expect(selo).toHaveText("v3.2.1 · 27/12/2026");
  expect(await selo.evaluate((n) => { const c = getComputedStyle(n); return [parseFloat(c.fontSize) >= 14, c.opacity]; })).toEqual([true, "1"]);
  await page.locator("#abrir-fontes").click();
  await expect(page.locator("#fontes")).toContainText("App v3.2.1 · 27/12/2026");
});

test("índice com erro 500: Tentar de novo na busca e na Lista, e a segunda tentativa abre", async ({ page }) => {
  let falhar = true;
  await page.route("**/data/v3/indice.json*", (r) => (falhar ? r.fulfill({ status: 500, body: "erro" }) : r.continue()));
  await page.addInitScript((k) => localStorage.setItem(k, JSON.stringify([{ k: "nome:quiabo", nome: "Meu quiabo", qtd: 2 }])), LISTA);
  await page.goto("/");
  await page.locator("#q").fill("arroz");
  await expect(page.locator("#resultados").getByRole("button", { name: "Tentar de novo" })).toBeVisible();
  await irLista(page);
  await expect(page.locator("#lista").getByRole("button", { name: "Tentar de novo" })).toBeVisible();
  await expect(page.locator("#lista")).toContainText("Meu quiabo");
  falhar = false;
  await page.locator("#lista").getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page.locator("#total-lista")).toBeVisible();
});

test("início sem os dados embutidos e com erro 500 mostra Tentar de novo", async ({ page }) => {
  let falhar = true;
  await page.route("**/data/v3/inicio.json*", (r) => (falhar ? r.fulfill({ status: 500, body: "erro" }) : r.continue()));
  await page.route("**/", async (r) => { const x = await r.fetch(); await r.fulfill({ response: x, body: (await x.text()).replace(/(<script id="inicio-dados"[^>]*>)[\s\S]*?<\/script>/, "$1null</script>") }); });
  await page.goto("/");
  const botao = page.locator("#essenciais").getByRole("button", { name: "Tentar de novo" });
  await expect(botao).toBeVisible();
  falhar = false;
  await botao.click();
  await expect(page.locator("#essenciais .essencial").first()).toBeVisible();
});

test("filtro por unidade: preço do site da rede é dito como da rede", async ({ page }) => {
  await abrir(page);
  await page.locator("#abrir-lojas").click();
  await page.locator('[data-modo="loja"]').click();
  await page.locator("#busca-loja").fill("nova era");
  const unidade = page.locator("#dlg-lojas .opcao-loja").filter({ hasNotText: "site da rede" }).first();
  await unidade.click();
  await page.locator("#q").fill("arroz");
  const doSite = page.locator("#resultados .rotulo-aqui", { hasText: "Preço do site da rede" }).first();
  await expect(doSite).toBeVisible();
  await expect(page.locator("#resultados .confirme").first()).toContainText("Confirme na unidade");
});

test("busca por código de barras e correção de digitação", async ({ page }) => {
  await abrir(page);
  await page.locator("#q").fill("arroz 5kg");
  const k = await page.locator('#resultados [data-add^="ean:"]').first().getAttribute("data-add");
  await page.locator("#q").fill(k.split(":")[1].padStart(13, "0"));
  await expect(page.locator(`#resultados [data-add="${k}"]`)).toBeVisible();
  await page.locator("#q").fill("feijaum");
  await expect(page.locator("#busca-status")).toContainText("Nada encontrado");
});

test("lista da clássica: itens com e sem código entram uma vez e o que foi retirado não volta", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("semeada")) return;
    localStorage.setItem("semeada", "1");
    localStorage.setItem("cesta.lista.v1", JSON.stringify([{ id: "ean:7893500024682", nome: "Arroz Tio João 5kg", qtd: 2 }, { id: "nome:quiabo-kg", nome: "Quiabo kg", qtd: 1 }, { id: "zzz", nome: "Produto que não existe mais", qtd: 3 }]));
  });
  await abrir(page);
  await expect(page.locator("#aviso")).toContainText("3 itens trazidos da versão clássica");
  await irLista(page);
  await expect(page.locator("#lista .item")).toHaveCount(3);
  await expect(page.locator("#lista")).toContainText("Produto que não existe mais");
  await page.getByRole("button", { name: "Limpar lista" }).click();
  await page.reload();
  await irLista(page);
  await expect(page.locator("#lista")).toContainText("Sua lista está vazia");
});

test("Twix: caixa e unidade entram como dois itens, cada um com o próprio preço", async ({ page }) => {
  await abrir(page);
  await page.route("**/data/v3/indice.json*", async (r) => {
    const x = await r.fetch();
    const d = await x.json();
    const ean = "7896423421118";
    const dia = d.dias.length - 1;
    d.p.push(["Chocolate Twix Teste Unidade 40g", "Twix", 0.04, "kg", ean, [0, 399, dia]], ["Chocolate Twix Teste Caixa 720g", "Twix", 0.72, "kg", ean, [0, 5990, dia], "ean:" + ean + ":0.72kg"]);
    await r.fulfill({ json: d });
  });
  await page.reload();
  await page.waitForFunction(() => window.__cestaPronto === true);
  await page.locator("#q").fill("twix teste");
  await expect(page.locator("#resultados [data-add]")).toHaveCount(2);
  await page.locator("#resultados [data-add]").nth(0).click();
  await page.locator("#resultados [data-add]").nth(1).click();
  await irLista(page);
  await expect(page.locator("#lista .item")).toHaveCount(2);
  expect(await page.locator("#lista .item-conta").evaluateAll((ns) => ns.map((n) => Number(n.dataset.total)).sort((a, b) => a - b))).toEqual([399, 5990]);
});

test("clássica: rótulo, aviso em cada cartão e localização permitida, apagada e negada", async ({ page, context }) => {
  const erros = await abrir(page, "/classico.html");
  await expect(page.locator("body")).toContainText("v3.2.1 · 27/12/2026");
  await page.locator("#abrir-filtros").click();
  await page.getByRole("button", { name: "Rótulo não cita leite" }).click();
  await expect(page.locator("#aviso-dieta")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("#q").fill("biscoff");
  await expect(page.locator("#resultados .card").first()).toBeVisible();
  const cartoes = await page.locator("#resultados .card").count();
  expect(await page.locator("#resultados .card .aviso-rotulo").count()).toBe(cartoes);

  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: -3.1, longitude: -60.02 });
  await page.reload();
  await page.waitForFunction(() => window.__cestaPronto === true);
  const perto = page.locator("#usar-local");
  await perto.click();
  await expect(perto).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#status-local")).toContainText("fica só neste aparelho");
  await perto.click();
  await expect(perto).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#status-local")).toContainText("apagada");
  await semEstouro(page);
  expect(erros).toEqual([]);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { analisarNfce, rotuloPago, urlConsulta } from "../arquivo/cupom/nfce.js";
import proxy, { TAMANHO_MAXIMO } from "../arquivo/cupom/nfce-proxy.js";

const exemplo = readFileSync(new URL("./fixtures/nfce_exemplo.html", import.meta.url), "utf8");
const tabela = readFileSync(new URL("./fixtures/nfce_tabela_exemplo.html", import.meta.url), "utf8");

test("parser do exemplo com rótulos da NFC-e", () => {
  const nota = analisarNfce(exemplo);
  assert.equal(nota.ok, true);
  assert.equal(nota.cnpj, "12.345.678/0001-90");
  assert.equal(nota.data, "2026-12-09");
  assert.match(nota.estabelecimento, /MERCADO EXEMPLO LTDA/);
  assert.equal(nota.itens.length, 2);
  assert.equal(nota.itens[0].nome, "ARROZ BRANCO TIPO 1 5KG");
  assert.equal(nota.itens[0].preco, 2590);
  assert.equal(nota.itens[1].preco, 769);
  assert.equal(nota.itens[1].quantidade, 2);
  assert.equal(rotuloPago(nota.estabelecimento, nota.data), "preço pago em MERCADO EXEMPLO LTDA em 09/12/2026");
});

test("parser tolera uma tabela simples de exemplo", () => {
  const nota = analisarNfce(tabela);
  assert.equal(nota.ok, true);
  assert.equal(nota.data, "2026-11-01");
  assert.equal(nota.itens[0].nome, "Feijão carioca 1kg");
  assert.equal(nota.itens[0].preco, 849);
});

test("página de nota não encontrada não inventa item", () => {
  const nota = analisarNfce("<td>206 - Problemas na Chave de Consulta da NFC-e via QR Code</td><td>Nota não encontrada</td>");
  assert.equal(nota.ok, false);
  assert.equal(nota.itens, undefined);
});

test("só aceita o QR da consulta da SEFAZ-AM", () => {
  const boa = "https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=1326exemplo";
  assert.equal(urlConsulta(boa), boa);
  assert.equal(urlConsulta("https://sistemas.sefaz.am.gov.br/nfceweb/formConsulta.do?p=1"), null);
  assert.equal(urlConsulta("https://exemplo.test/nfceweb/consultarNFCe.jsp?p=1"), null);
  assert.equal(urlConsulta("http://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=1"), null);
  assert.equal(urlConsulta("https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp"), null);
  for (const ruim of [
    "https://sistemas.sefaz.am.gov.br/x/nfceweb/consultarNFCe.jsp?p=1",
    "https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp/../outra?p=1",
    "https://sistemas.sefaz.am.gov.br:8443/nfceweb/consultarNFCe.jsp?p=1",
    "https://a:b@sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=1",
  ]) assert.equal(urlConsulta(ruim), null, ruim);
});

test("nota sem data de emissão ou com soma errada é recusada", () => {
  assert.equal(analisarNfce(exemplo.replace(/emiss[ãa]o/gi, "impresso")).ok, false);
  const errada = analisarNfce(exemplo + "<p>Valor total R$ 999,99</p>");
  assert.equal(errada.ok, false);
  assert.match(errada.erro, /não bate/);
});

const consulta = "https://proxy.test/?url=" + encodeURIComponent("https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=1");
async function comFetch(falso, uso) {
  const real = globalThis.fetch;
  globalThis.fetch = falso;
  try {
    return await uso();
  } finally {
    globalThis.fetch = real;
  }
}

test("proxy devolve só a nota em JSON, sem seguir redirecionamento", async () => {
  let opcoes;
  const r = await comFetch(async (_, o) => ((opcoes = o), new Response(exemplo)), () => proxy.fetch(new Request(consulta), { ORIGEM_PERMITIDA: "https://app.test" }));
  assert.equal(r.status, 200);
  assert.equal(opcoes.redirect, "manual");
  assert.ok(opcoes.signal);
  assert.match(r.headers.get("content-type"), /json/);
  assert.equal(r.headers.get("access-control-allow-origin"), "https://app.test");
  assert.equal((await r.json()).itens.length, 2);
});

test("proxy recusa destino estranho, redirecionamento, página enorme e falha de rede, sempre com JSON e CORS", async () => {
  const env = { ORIGEM_PERMITIDA: "https://app.test" };
  const casos = [
    [new Request("https://proxy.test/?url=https://exemplo.test/"), async () => new Response("x"), 403],
    [new Request(consulta), async () => new Response(null, { status: 302, headers: { location: "https://exemplo.test" } }), 502],
    [new Request(consulta), async () => new Response("x".repeat(TAMANHO_MAXIMO + 1)), 502],
    [new Request(consulta), async () => { throw new Error("rede"); }, 504],
  ];
  for (const [pedido, falso, status] of casos) {
    const r = await comFetch(falso, () => proxy.fetch(pedido, env));
    assert.equal(r.status, status);
    assert.equal(r.headers.get("access-control-allow-origin"), "https://app.test");
    assert.equal((await r.json()).ok, false);
  }
});

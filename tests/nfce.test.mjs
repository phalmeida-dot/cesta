import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { analisarNfce, rotuloPago, urlConsulta } from "../js/nfce.js";
import { destinoPermitido } from "../workers/nfce-proxy.js";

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
  assert.equal(destinoPermitido(boa), boa);
  assert.equal(urlConsulta("https://sistemas.sefaz.am.gov.br/nfceweb/formConsulta.do?p=1"), null);
  assert.equal(destinoPermitido("https://exemplo.test/nfceweb/consultarNFCe.jsp?p=1"), null);
  assert.equal(urlConsulta("http://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=1"), null);
  assert.equal(urlConsulta("https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp"), null);
});

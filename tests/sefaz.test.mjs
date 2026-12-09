// Usa só o exemplo inventado em tests/fixtures/buscapreco_exemplo.json.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { itensSefazParaConsulta, linkMapsEndereco, resultadosOrdenados } from "../js/sefaz.js";

const doc = JSON.parse(readFileSync(new URL("./fixtures/buscapreco_exemplo.json", import.meta.url), "utf8"));

test("busca do usuário bate com o item da cesta da SEFAZ", () => {
  assert.deepEqual(itensSefazParaConsulta(doc, "óleo de soja").map((i) => i.busca), ["óleo de soja 900ml"]);
  assert.deepEqual(itensSefazParaConsulta(doc, "OLEO DE SOJA 900ML").map((i) => i.busca), ["óleo de soja 900ml"]);
  assert.deepEqual(itensSefazParaConsulta(doc, "arroz 5kg").map((i) => i.busca), ["arroz 5kg"]);
  assert.deepEqual(itensSefazParaConsulta(doc, "leite integral"), []);
});

test("arquivo ausente ou inválido não quebra", () => {
  assert.deepEqual(itensSefazParaConsulta(null, "óleo de soja"), []);
  assert.deepEqual(itensSefazParaConsulta({}, "óleo de soja"), []);
});

test("resultados saem do menor para o maior preço", () => {
  const r = resultadosOrdenados(doc.itens[0]);
  assert.deepEqual(r.map((x) => x.preco), [7.19, 8.49]);
});

test("link do mapa usa o endereço", () => {
  const href = linkMapsEndereco(doc.itens[0].resultados[0]);
  assert.match(href, /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
  assert.match(decodeURIComponent(href), /MERCADO EXEMPLO B, RUA EXEMPLO, 20/);
});

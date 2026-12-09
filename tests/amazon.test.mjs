import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { amazonDisponivel, itensAmazonParaConsulta, linkBuscaAmazon, ofertasAmazon, urlAmazonValida } from "../js/amazon.js";

const exemplo = JSON.parse(readFileSync(new URL("./fixtures/amazon_exemplo.json", import.meta.url), "utf8"));

test("link de busca na Amazon codifica o termo", () => {
  assert.equal(linkBuscaAmazon("óleo de soja 900ml"), "https://www.amazon.com.br/s?k=%C3%B3leo%20de%20soja%20900ml");
});

test("só aceita link da Amazon Brasil", () => {
  assert.equal(urlAmazonValida("https://www.amazon.com.br/dp/B000000001"), true);
  assert.equal(urlAmazonValida("https://exemplo.invalid/p"), false);
  assert.equal(urlAmazonValida("javascript:alert(1)"), false);
});

test("ofertas saem por preço e ignoram link de outro site", () => {
  const ofertas = ofertasAmazon(exemplo.itens[0]);
  assert.deepEqual(ofertas.map((o) => o.preco), [7.5, 8.9]);
  assert.equal(ofertas[0].prime, true);
});

test("arquivo publicado vazio esconde o comparativo", () => {
  const vazio = JSON.parse(readFileSync(new URL("../data/amazon.json", import.meta.url), "utf8"));
  assert.deepEqual(vazio, { gerado_em: null, fonte: "Amazon Brasil", url: "https://www.amazon.com.br/", itens: [] });
  assert.equal(amazonDisponivel(vazio), false);
  assert.equal(itensAmazonParaConsulta(vazio, "óleo de soja").length, 0);
  assert.equal(amazonDisponivel({ ...exemplo, gerado_em: null }), false);
  assert.equal(amazonDisponivel(exemplo), true);
});

test("a busca do usuário combina com o item", () => {
  assert.equal(itensAmazonParaConsulta(exemplo, "óleo de soja").length, 1);
  assert.equal(itensAmazonParaConsulta(exemplo, "arroz").length, 0);
});

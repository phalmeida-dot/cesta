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
  assert.equal(vazio.fonte, "Amazon Brasil");
  assert.equal(vazio.url, "https://www.amazon.com.br/");
  assert.ok(Array.isArray(vazio.itens));
  assert.equal(amazonDisponivel({ ...vazio, gerado_em: null, itens: [] }), false);
  assert.equal(itensAmazonParaConsulta({ ...vazio, itens: [] }, "óleo de soja").length, 0);
  assert.equal(amazonDisponivel({ ...exemplo, gerado_em: null }), false);
  assert.equal(amazonDisponivel(exemplo), true);
});

test("a busca do usuário combina com o item", () => {
  assert.equal(itensAmazonParaConsulta(exemplo, "óleo de soja").length, 1);
  assert.equal(itensAmazonParaConsulta(exemplo, "arroz").length, 0);
});

test("data/amazon.json publicado segue o contrato e não marca Prime", () => {
  const doc = JSON.parse(readFileSync(new URL("../data/amazon.json", import.meta.url), "utf8"));
  const re = /^https:\/\/www\.amazon\.com\.br\/dp\/[A-Z0-9]{10}/;
  for (const item of doc.itens) {
    for (const r of item.resultados) {
      assert.match(r.url, re, r.url);
      assert.equal(typeof r.preco, "number");
      assert.equal(r.prime, false);
      const confiavel = /^(arroz|feij|a[cç][uú]car)/i.test(item.busca.normalize("NFD").replace(/[\u0300-\u036f]/g, "")) || /^(arroz|feijão|açúcar)/i.test(item.busca);
      if (!confiavel) assert.equal(r.frete_gratis, false, `${item.busca}: ${r.titulo}`);
    }
  }
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { casarAssai, criarBase, medidaDoNome } from "../js/comum/assai_casar.js";
import { separarAssai } from "../js/comum/assai.js";

const catalogo = [
  { id: "moca", nome: "Leite Condensado Semidesnatado Moça Caixa 395g", marca: "Moça", quantidade: 0.395, unidade: "kg", ofertas: [{ mercado: "nova_era", preco: 779 }] },
  { id: "tri", nome: "Leite Condensado Semidesnatado Triângulo Mineiro Caixa 395g", marca: "Triângulo", quantidade: 0.395, unidade: "kg", ofertas: [{ mercado: "nova_era", preco: 599 }] },
  { id: "kald", nome: "Feijão Carioca Kaldinho Tipo 1 1kg", marca: "Kaldinho", quantidade: 1, unidade: "kg", ofertas: [{ mercado: "atacadao_japiim", preco: 729 }] },
  { id: "kald5", nome: "Feijão Carioca Kaldinho Tipo 1 5kg", marca: "Kaldinho", quantidade: 5, unidade: "kg", ofertas: [{ mercado: "atacadao_japiim", preco: 3500 }] },
  { id: "peito800", nome: "Filé de Peito de Frango Perdigão Congelado 800g", marca: "Perdigão", quantidade: 0.8, unidade: "kg", ofertas: [{ mercado: "nova_era", preco: 1590 }] },
  { id: "elege", nome: "Leite Longa Vida Elegê Integral 1L", marca: "Elegê", quantidade: 1, unidade: "l", ofertas: [{ mercado: "atacadao_japiim", preco: 599 }] },
  { id: "elege-d", nome: "Leite Longa Vida Elegê Desnatado 1L", marca: "Elegê", quantidade: 1, unidade: "l", ofertas: [{ mercado: "atacadao_japiim", preco: 599 }] },
];
const base = criarBase(catalogo);
const item = (nome, quantidade = null, unidade = null) => ({ nome, quantidade, unidade });
const oferta = (preco, venda = "cada") => ({ preco, venda });

test("casa nome grudado do OCR com marca e medida iguais", () => {
  assert.equal(casarAssai(item("FEIJAOCARIOCA KALDINHO PACOTE 1KG", 1, "kg"), oferta(669), base)?.id, "kald");
  assert.equal(casarAssai(item("LEITELONGA VIDA INTEGRALELEGE TP1L", 1, "l"), oferta(599), base)?.id, "elege");
});

test("não casa marca diferente: Triângulo Mineiro não vira Moça", () => {
  const r = casarAssai(item("LEITECONDENSADO SEMIDESNATADO TRIANGULOMINEIRO TP395G", 0.395, "kg"), oferta(459), base);
  assert.notEqual(r?.id, "moca");
  assert.equal(r?.id, "tri");
});

test("não casa peso diferente nem item sem medida", () => {
  assert.equal(casarAssai(item("FEIJAOCARIOCA KALDINHO PACOTE 5KG", 5, "kg"), oferta(3300), base)?.id, "kald5");
  assert.equal(casarAssai(item("FEIJAOCARIOCA KALDINHO", null, null), oferta(669), base), null);
  assert.equal(casarAssai(item("FILEDEPEITODE FRANGOCONGELADO PERDIGAO"), oferta(1299), base), null);
});

test("não casa encarte com alternativas", () => {
  assert.equal(casarAssai(item("LEITE LONGA VIDA ELEGÊ INTEGRAL OU DESNATADO 1L", 1, "l"), oferta(599), base), null);
  assert.equal(casarAssai(item("LEITE LONGA VIDA INTEGRALOU DESNATADO ELEGÊ 1L", 1, "l"), oferta(599), base), null);
});

test("medida lida do nome", () => {
  assert.deepEqual(medidaDoNome("ARROZ PACOTE 1KG"), { q: 1, u: "kg" });
  assert.deepEqual(medidaDoNome("LEITE 1L"), { q: 1, u: "l" });
  assert.equal(medidaDoNome("SEM MEDIDA"), null);
});

test("recorte real de 21/12: casamentos do Assaí respeitam marca e medida", () => {
  const doc = JSON.parse(readFileSync(new URL("./fixtures/catalogo/precos.json", import.meta.url), "utf8"));
  const sep = separarAssai(doc.produtos);
  const b = criarBase(sep.catalogo);
  let casadas = 0;
  for (const it of sep.assai) {
    for (const o of it.ofertas) {
      const p = casarAssai(it, o, b);
      if (!p) continue;
      casadas += 1;
      if (/TRIANGULO/i.test(it.nome)) assert.doesNotMatch(p.nome, /moça/i);
    }
  }
  assert.ok(casadas >= 1);
});

// Testa a ordem dos resultados com um recorte fixo do catálogo real (tests/fixtures/catalogo).
// Nenhum preço é inventado aqui: o teste só confere a ordem dos produtos.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { buscar as buscarV3, criarBusca as criarBuscaV3, precoPorBase } from "../js/v3/nucleo.js";
import { buscar, criarIndice, relevancia } from "../js/comum/busca.js";

const doc = JSON.parse(readFileSync(new URL("./fixtures/catalogo/precos.json", import.meta.url), "utf8"));
const indice = criarIndice(doc.produtos);

function menorPreco(produto) {
  const ofertas = produto.ofertas.filter((oferta) => !oferta.pago);
  return Math.min(...(ofertas.length ? ofertas : produto.ofertas).map((oferta) => oferta.preco));
}

// Mesma ordem da tela com "Menor preço": relevância, depois menor preço.
function resultados(consulta) {
  return buscar(indice, consulta)
    .map((produto) => ({ produto, rel: relevancia(produto, consulta) }))
    .sort((a, b) => a.rel - b.rel || menorPreco(a.produto) - menorPreco(b.produto))
    .map((item) => item.produto.nome);
}

test("óleo de soja: os óleos vêm antes da sardinha com óleo de soja", () => {
  const nomes = resultados("óleo de soja");
  assert.ok(nomes.length >= 2);
  assert.match(nomes[0], /^óleo de soja/i);
  const sardinha = nomes.findIndex((nome) => /sardinha/i.test(nome));
  if (sardinha >= 0) {
    const ultimoOleo = nomes.map((nome) => /^óleo de soja/i.test(nome)).lastIndexOf(true);
    assert.ok(sardinha > ultimoOleo, `sardinha na posição ${sardinha}, último óleo em ${ultimoOleo}`);
  }
});

test("óleo de soja: acento e caixa não mudam a ordem", () => {
  assert.deepEqual(resultados("OLEO DE SOJA"), resultados("óleo de soja"));
  assert.deepEqual(resultados("Óleo De Soja"), resultados("óleo de soja"));
});

test("arroz 5kg: arroz para cães não fica no topo e continua na lista", () => {
  const nomes = resultados("arroz 5kg");
  assert.ok(nomes.length >= 2);
  assert.doesNotMatch(nomes[0], /c[aã]es|cachorro|gato|pet|ra[cç][aã]o/i);
  assert.match(nomes[0], /^arroz/i);
  assert.ok(nomes.some((nome) => /c[aã]es/i.test(nome)), "o arroz para cães deve continuar aparecendo");
});

test("ração para cães: busca de pet não rebaixa pet", () => {
  const nomes = resultados("ração para cães");
  assert.ok(nomes.length > 0);
  assert.match(nomes[0], /ra[cç][aã]o/i);
});

test("leite integral: leite líquido no topo, nada escondido", () => {
  const nomes = resultados("leite integral");
  assert.equal(nomes.length, buscar(indice, "leite integral").length);
  assert.match(nomes[0], /^leite/i);
  assert.doesNotMatch(nomes[0], /em p[oó]|condensado|fermentado/i);
});

test("leite: o corte antigo de 80 não esconde mais os leites", () => {
  const nomes = resultados("leite");
  assert.ok(nomes.length > 80);
  assert.match(nomes[0], /^leite/i);
});

test("relevância: ingrediente e complemento ficam depois do produto principal", () => {
  assert.equal(relevancia({ nome: "Óleo de Soja SOYA Garrafa 900ml" }, "óleo de soja"), 0);
  assert.equal(relevancia({ nome: "Sardinha com Óleo de Soja COQUEIRO Lata 125g" }, "óleo de soja"), 2);
  assert.equal(relevancia({ nome: "Leite UHT Elegê Integral 1L" }, "leite integral"), 0);
  assert.equal(relevancia({ nome: "Biscoito de Arroz Milho e Amaranto 120g" }, "arroz"), 2);
  assert.equal(relevancia({ nome: "Arroz Bulnez Agulhinha Tipo 1 5kg" }, "arroz 5kg"), 0);
  assert.equal(relevancia({ nome: "Arroz para Cães Au! Au! 5kg" }, "arroz 5kg"), 10);
  assert.equal(relevancia({ nome: "Brilhante Sabão em Pó Alta Performance 4kg", marca: "Brilhante" }, "sabão em pó"), 0);
});

test("ordem da v3: item vendido por kg não passa na frente por ter peso médio na conta", () => {
  // Como no catálogo de 27/12: o preço da melancia é de 1 kg e a peça pesa 11 kg.
  const produtos = [
    ["Presunto Cozido Sadia kg", "", 1, "kg", "", [0, 3899, 0, 1, 3999, 0], "", { g: 3.5 }],
    ["Presunto Cozido Fatiado 200g", "", 0.2, "kg", "", [0, 699, 0, 1, 749, 0]],
    ["Presunto Cozido Perdigão 1kg", "", 1, "kg", "", [0, 3299, 0, 1, 3399, 0]],
    ["Presunto Caixa 70x130g", "", 9.1, "kg", "", [0, 899, 0, 1, 999, 0], "", { x: 70, i: 1 }],
  ];
  const ordem = buscarV3(produtos, criarBuscaV3(produtos), "presunto", { dias: ["2026-12-27"], hoje: "2026-12-27" });
  assert.deepEqual(ordem, [2, 1, 0, 3]);
  assert.equal(precoPorBase(3899, 1, "kg", { g: 3.5 }), "o kg", "não divide pelo peso da peça");
  assert.equal(precoPorBase(899, 9.1, "kg", { x: 70, i: 1 }), "", "medida em dúvida não mostra preço por kg");
});

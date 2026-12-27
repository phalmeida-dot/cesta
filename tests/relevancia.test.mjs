// Testa a ordem dos resultados com um recorte fixo do catálogo real (tests/fixtures/catalogo).
// Nenhum preço é inventado aqui: o teste só confere a ordem dos produtos.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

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

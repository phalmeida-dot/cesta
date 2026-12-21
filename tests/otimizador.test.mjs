import assert from "node:assert/strict";
import test from "node:test";

import { itensSemRegistro, melhorPar, rankingMercadoUnico } from "../js/otimizador.js";

const mercados = [
  { id: "a", nome: "Mercado A" },
  { id: "b", nome: "Mercado B" },
  { id: "c", nome: "Mercado C" },
];

function catalogo(def) {
  const porId = new Map();
  for (const [id, precos] of Object.entries(def)) {
    porId.set(id, {
      id,
      nome: id.toUpperCase(),
      ofertas: Object.entries(precos).map(([mercado, preco]) => ({ mercado, preco })),
    });
  }
  return porId;
}

test("mercado único: ranking por cobertura e total, economia só entre cestas iguais", () => {
  const porId = catalogo({
    arroz: { a: 1000, b: 1200, c: 900 },
    feijao: { a: 700, b: 600 },
    oleo: { a: 800, b: 850, c: 700 },
  });
  const lista = [{ id: "arroz", qtd: 1 }, { id: "feijao", qtd: 2 }, { id: "oleo", qtd: 1 }];
  const r = rankingMercadoUnico(lista, porId, mercados);
  assert.equal(r.melhorCompleto.mercado.id, "a");
  assert.equal(r.melhorCompleto.total, 1000 + 1400 + 800);
  const b = r.linhas.find((l) => l.mercado.id === "b");
  assert.equal(b.total, 1200 + 1200 + 850);
  assert.equal(b.economiaVsMaisCaro, 3250 - b.total);
  const c = r.linhas.find((l) => l.mercado.id === "c");
  assert.equal(c.encontrados, 2);
  assert.deepEqual(c.faltando, ["FEIJAO"]);
  // C não é comparado com A/B porque não tem a mesma cesta
  assert.equal(c.comparaveis, 1);
  assert.equal(c.economiaVsMaisCaro, 0);
  assert.ok(r.linhas.indexOf(c) > r.linhas.indexOf(b));
});

test("item sem registro em nenhuma rede não vira R$ 0", () => {
  const porId = catalogo({ arroz: { a: 1000 }, raro: {} });
  const lista = [{ id: "arroz", qtd: 1 }, { id: "raro", qtd: 1 }];
  assert.deepEqual(itensSemRegistro(lista, porId, mercados), ["RARO"]);
  const r = rankingMercadoUnico(lista, porId, mercados);
  const a = r.linhas.find((l) => l.mercado.id === "a");
  assert.equal(a.total, 1000);
  assert.equal(a.encontrados, 1);
});

test("melhor par: economia sobre os mesmos itens da referência", () => {
  const porId = catalogo({
    arroz: { a: 1000, b: 900 },
    feijao: { a: 700, c: 500 },
    oleo: { a: 800, b: 850 },
    cafe: { b: 1500, c: 1400 },
  });
  const lista = ["arroz", "feijao", "oleo", "cafe"].map((id) => ({ id, qtd: 1 }));
  const par = melhorPar(lista, porId, mercados);
  assert.ok(par);
  // Nenhum mercado sozinho cobre tudo; referência = maior cobertura.
  assert.equal(par.referenciaCompleta, false);
  // Comparação justa: base e total do par sobre o mesmo subconjunto
  assert.equal(par.itensComparados, par.idsComparados.length);
  assert.equal(par.economia, par.baseReferencia - par.totalComparado);
  assert.ok(par.cobreReferencia);
  const idsRef = par.referencia.assinatura.split("|");
  assert.deepEqual([...par.idsComparados].sort(), [...idsRef].sort());
});

test("melhor par com lista completa: compara com o melhor mercado único completo", () => {
  const porId = catalogo({
    x: { a: 1000, b: 600 },
    y: { a: 1000, c: 500 },
  });
  const lista = [{ id: "x", qtd: 1 }, { id: "y", qtd: 1 }];
  const par = melhorPar(lista, porId, mercados);
  assert.equal(par.referenciaCompleta, true);
  assert.equal(par.referencia.mercado.id, "a");
  assert.equal(par.baseReferencia, 2000);
  assert.equal(par.totalComparado, 1100);
  assert.equal(par.economia, 900);
  assert.equal(Math.round(par.economiaPct), 45);
  assert.deepEqual(par.itensA.concat(par.itensB).map((i) => i.id).sort(), ["x", "y"]);
});

test("cobertura parcial: par não ganha economia por cobrir itens a mais", () => {
  const porId = catalogo({
    p1: { a: 1000, b: 1000 },
    p2: { a: 1000, c: 1000 },
    p3: { b: 300, c: 300 },
    p4: { a: 500, b: 500, c: 500 },
    p5: { a: 200 },
  });
  const lista = ["p1", "p2", "p3", "p4", "p5"].map((id) => ({ id, qtd: 1 }));
  const par = melhorPar(lista, porId, mercados);
  assert.ok(par);
  assert.equal(par.referencia.mercado.id, "a");
  // Nos itens da referência (p1, p2, p4) o par custa o mesmo: economia zero.
  assert.equal(par.economia, 0);
  assert.equal(par.valeAPena, false);
  assert.deepEqual(par.itensExtras, ["p3"]);
});

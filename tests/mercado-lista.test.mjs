import test from "node:test";
import assert from "node:assert/strict";
import { precosDaLista, rankingLojaUnica } from "../js/v3/nucleo.js";
import { prepararMercados, compararMercado, opcoesMercados, textoDiferenca } from "../js/v3/mercado-lista.js";

// Mercados A (duas unidades), B, C, D, E e uma loja online.
const lojas = [
  ["A", "Centro", "nota", "Rua 1"],       // 0
  ["A", "Flores", "nota", "Rua 2"],       // 1
  ["B", "Centro", "nota", ""],            // 2
  ["C", "Centro", "site", ""],            // 3
  ["D", "Centro", "nota", ""],            // 4
  ["E", "Centro", "nota", ""],            // 5
  ["Online", "", "online", ""],           // 6
];
const linha = (nome, ofertas) => [nome, "", 1, "un", "", ofertas.flatMap(([l, p]) => [l, p, 0]), "", null];
const produtos = [
  linha("Arroz", [[0, 1000], [1, 1100], [2, 800], [3, 1250], [6, 100]]),
  linha("Feijão", [[0, 700], [1, 600], [2, 700], [3, 900]]),
  linha("Café", [[0, 2000], [1, 2100], [2, 2000], [4, 1500]]),
  linha("Leite", [[5, 500]]),
];
const itens = [
  { idx: 0, idxs: [0], qtd: 2 },
  { idx: 1, idxs: [1], qtd: 1 },
  { idx: 2, idxs: [2], qtd: 1 },
];
const rede = (li) => lojas[li][0];

function montar(lista = itens, naoResolvidos = []) {
  const p = precosDaLista(produtos, lojas, lista, rede);
  const redes = new Map(lojas.map((l) => [l[0], { nome: l[0] }]));
  return prepararMercados(p, lista,
    rankingLojaUnica(p, lista, lojas, redes, { tipo: "rede" }),
    rankingLojaUnica(p, lista, lojas, redes, { tipo: "loja" }),
    lojas, rede,
    { nomes: lista.map((i) => produtos[i.idx][0]), naoResolvidos, dias: ["2026-12-30"] });
}
const texto = (d) => textoDiferenca(d).replace(/\u00a0/g, " ");

test("total do mercado multiplica quantidades e usa uma única unidade da rede", () => {
  const d = montar();
  const c = compararMercado(d, { tipo: "rede", id: "A" });
  assert.equal(c.mercado.li, 0);
  assert.equal(c.total, 1000 * 2 + 700 + 2000);
  assert.equal(c.cobertos, 3);
  assert.equal(c.completo, true);
  assert.deepEqual(c.faltam, []);
  assert.equal(c.linhas.reduce((s, l) => s + l.valor, 0), c.total);
  assert.equal(c.linhas[0].dia, "2026-12-30");

  const unidade = compararMercado(d, { tipo: "loja", id: 1 });
  assert.equal(unidade.total, 1100 * 2 + 600 + 2100);
  assert.equal(unidade.mercado.base, "A · Flores");
});

test("diferenças com os mesmos itens indicam mais caro, mais barato e empate", () => {
  const c = compararMercado(montar(), { tipo: "rede", id: "A" });
  const b = c.outros.find((o) => o.id === "B");
  assert.equal(b.total, 1600 + 700 + 2000);
  assert.equal(b.diferenca, -400);
  assert.equal(b.mesmaCobertura, true);
  assert.equal(texto(b.diferenca), "-R$ 4,00 mais barato");
  const inv = compararMercado(montar(), { tipo: "rede", id: "B" });
  assert.equal(texto(inv.outros.find((o) => o.id === "A").diferenca), "+R$ 4,00 mais caro");
  assert.equal(texto(0), "Mesmo preço");
  assert.equal(c.outros[0].id, "B", "mesmos itens primeiro");
  assert.ok(!c.outros.some((o) => o.id === "A"), "mercado escolhido não aparece entre os outros");
  assert.ok(!opcoesMercados(montar()).lojas.some((o) => o.id === 6), "online fica de fora");

  const um = compararMercado(montar([itens[1]]), { tipo: "loja", id: 0 });
  assert.equal(um.outros.find((o) => o.id === 2).diferenca, 0);
});

test("cobertura diferente: lista faltantes e compara somente itens em comum", () => {
  const d = montar([...itens, { idx: 3, idxs: [3], qtd: 3 }], ["Item removido"]);
  const c = compararMercado(d, { tipo: "rede", id: "C" });
  assert.equal(c.total, 2500 + 900);
  assert.equal(c.cobertos, 2);
  assert.equal(c.totalLista, 5);
  assert.equal(c.completo, false);
  assert.deepEqual(c.faltam.map((f) => f.nome), ["Café", "Leite", "Item removido"]);
  assert.deepEqual(c.faltam.map((f) => f.emOutro), [true, true, false]);

  const a = c.outros.find((o) => o.id === "A");
  assert.equal(a.total, 4700);
  assert.equal(a.mesmaCobertura, false);
  assert.equal(a.comuns, 2);
  assert.equal(a.escolhidoComuns, 3400);
  assert.equal(a.outroComuns, 2700);
  assert.equal(a.diferenca, -700);
  assert.equal(a.soA, 0);
  assert.equal(a.soB, 1);

  const e = c.outros.find((o) => o.id === "E");
  assert.equal(e.comuns, 0);
  assert.equal(e.diferenca, null);
  assert.equal(texto(e.diferenca), "Sem itens em comum");

  const d2 = compararMercado(d, { tipo: "rede", id: "D" });
  assert.equal(d2.outros.find((o) => o.id === "A").diferenca, 500);
});

test("mesma quantidade de itens não significa os mesmos itens", () => {
  // D e E têm um item cada, mas itens diferentes.
  const d = montar([...itens, { idx: 3, idxs: [3], qtd: 1 }]);
  const c = compararMercado(d, { tipo: "rede", id: "D" });
  const e = c.outros.find((o) => o.id === "E");
  assert.equal(e.cobertos, c.cobertos);
  assert.equal(e.mesmaCobertura, false);
  assert.equal(e.comuns, 0);
});

test("dividir nos mais baratos usa a mesma base e soma os itens extras", () => {
  const d = montar([...itens, { idx: 3, idxs: [3], qtd: 3 }]);
  const c = compararMercado(d, { tipo: "rede", id: "A" });
  assert.equal(c.dividido.total, 1600 + 600 + 1500 + 1500);
  assert.equal(c.dividido.cobertos, 4);
  assert.equal(c.dividido.mesmaCobertura, false);
  assert.equal(c.dividido.escolhidoComuns, 4700);
  assert.equal(c.dividido.outroComuns, 3700);
  assert.equal(c.dividido.diferenca, -1000);
  assert.equal(c.dividido.soB, 1);
  assert.equal(c.dividido.mercados, 4);

  const completo = compararMercado(montar(), { tipo: "rede", id: "A" });
  assert.equal(completo.dividido.mesmaCobertura, true);
  assert.equal(completo.dividido.total, 3700);
  assert.equal(completo.dividido.diferenca, -1000);
});

test("por loja permite qualquer unidade, sem repetir a unidade escolhida; ordenação por cobertura e preço", () => {
  const d = montar();
  const c = compararMercado(d, { tipo: "rede", id: "A" }, { tipo: "loja" });
  assert.deepEqual(c.outros.map((o) => o.id), [2, 1, 3, 4]);
  assert.deepEqual(c.contagens, { rede: 3, loja: 4 });
  assert.equal(c.outros.filter((o) => o.li === 0).length, 0);
  assert.equal(compararMercado(d, { tipo: "loja", id: 999 }), null);
  assert.equal(opcoesMercados(d).lojas.length, 5);

  // Outra unidade da mesma rede, diferente da representante: a rede continua comparável.
  const outra = compararMercado(d, { tipo: "loja", id: 1 }, { tipo: "rede" });
  assert.ok(outra.outros.some((o) => o.id === "A"));
});

test("unidades com o mesmo nome e bairro são diferenciadas pelo endereço", () => {
  const ls = [["X", "Centro", "site", "Avenida 1, 10 – Centro, Manaus – AM"], ["X", "Centro", "nota", "Rua 2, 20 · CEP 69000-000"]];
  const ps = [linha("Arroz", [[0, 100], [1, 200]])];
  const its = [{ idx: 0, idxs: [0], qtd: 1 }];
  const pr = precosDaLista(ps, ls, its, () => "X");
  const d = prepararMercados(pr, its,
    rankingLojaUnica(pr, its, ls, new Map([["X", { nome: "X" }]]), { tipo: "rede" }),
    rankingLojaUnica(pr, its, ls, new Map(), { tipo: "loja" }),
    ls, () => "X", { nomes: ["Arroz"] });
  assert.deepEqual(d.lojas.map((l) => l.base), ["X · Centro · Avenida 1, 10", "X · Centro · Rua 2, 20"]);
});

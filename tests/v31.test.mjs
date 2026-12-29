import test from "node:test";
import assert from "node:assert/strict";
import { redeDaLoja, catalogoLojas, lojaNoFiltro, buscarComFiltro, resumoFiltro, precosDaLista, rankingLojaUnica, compararLojas, criarBusca } from "../js/v3/nucleo.js";

// lojas: [nome, bairro, tipo]
const lojas = [
  ["Supermercados Db", "Flores", "nota"],      // 0
  ["DB", "Japiim", "nota"],                    // 1
  ["Assaí", "Aleixo", "nota"],                 // 2
  ["Atacadão", "Centro", "nota"],              // 3
  ["Atacadao Nalin", "Chapada", "nota"],       // 4
  ["Super Nova Era", "", "site"],              // 5 preço do site da rede
  ["Super Nova Era", "Da Paz", "nota"],        // 6
  ["Amazon", "", "online"],                    // 7
];
const chave = lojas.map((l) => redeDaLoja(l[0]).chave);
const chaveDe = (li) => chave[li];

// produtos: [nome, marca, qtd, un, ean, ofertas achatadas loja, centavos, dia]
const produtos = [
  ["Arroz Tipo 1 5kg", "", 5, "kg", "1", [0, 2500, 0, 2, 2300, 0, 3, 2700, 0, 7, 1000, 0]],
  ["Feijão Carioca 1kg", "", 1, "kg", "2", [1, 700, 0, 2, 800, 0, 5, 750, 0]],
  ["Café Pilão 500g", "", 0.5, "kg", "3", [2, 1900, 0, 3, 1800, 0, 6, 2000, 0]],
  ["Leite Integral 1L", "", 1, "l", "4", [0, 600, 0, 1, 650, 0, 2, 500, 0, 3, 700, 0]],
];
const textos = criarBusca(produtos);

test("redeDaLoja junta grafias da mesma rede sem misturar lojas diferentes", () => {
  assert.equal(redeDaLoja("Supermercados Db").chave, redeDaLoja("DB").chave);
  assert.equal(redeDaLoja("Hiper Db Djalma Batista").nome, "DB");
  assert.equal(redeDaLoja("Db Max Teixeira").chave, "r:db");
  assert.notEqual(redeDaLoja("Havaianas Manaus Hiper Db Nova Cidade").chave, "r:db");
  assert.equal(redeDaLoja("Atacadão").chave, "r:atacadao");
  assert.notEqual(redeDaLoja("Atacadao Nalin").chave, "r:atacadao");
  assert.equal(redeDaLoja("Tupi Supermercado").chave, redeDaLoja("Tupi Supermercados").chave);
  assert.equal(redeDaLoja("Comepi Shopping Sumauma").nome, "Comepi");
  const cat = catalogoLojas(lojas);
  assert.equal(cat.unidades.length, 7, "Amazon fica fora");
  const db = cat.redes.find((r) => r.chave === "r:db");
  assert.equal(db.unidades, 2);
});

test("filtro por supermercado: rede, unidade e preço do site da rede", () => {
  const rede = { tipo: "rede", chave: "r:db" };
  assert.equal(lojaNoFiltro(0, lojas, rede, chaveDe), true);
  assert.equal(lojaNoFiltro(1, lojas, rede, chaveDe), true);
  assert.equal(lojaNoFiltro(2, lojas, rede, chaveDe), false);
  const unidade = { tipo: "loja", li: 6 };
  assert.equal(lojaNoFiltro(6, lojas, unidade, chaveDe), true);
  assert.equal(lojaNoFiltro(5, lojas, unidade, chaveDe), true, "site da rede vale para a unidade");
  assert.equal(lojaNoFiltro(0, lojas, unidade, chaveDe), false);

  const r = buscarComFiltro(produtos, textos, "", lojas, rede, chaveDe, { limite: 30 });
  assert.deepEqual([...r.idxs].sort(), [0, 1, 3], "só produtos com preço no DB");
  const arroz = buscarComFiltro(produtos, textos, "arroz", lojas, rede, chaveDe, { limite: 30 });
  assert.equal(arroz.total, 1);
  const semFiltro = buscarComFiltro(produtos, textos, "arroz", lojas, null, chaveDe, { limite: 30 });
  assert.equal(semFiltro.total, 1);

  const res = resumoFiltro(produtos[0], lojas, rede, chaveDe);
  assert.equal(res.noFiltro[1], 2500);
  assert.equal(res.menorFora[1], 2300, "Amazon (online) não conta como menor preço físico");
  assert.equal(res.menorFora[0], 2);
  const leite = resumoFiltro(produtos[3], lojas, { tipo: "loja", li: 2 }, chaveDe);
  assert.equal(leite.noFiltro[1], 500);
  assert.ok(leite.menorGeral[1] === 500, "Assaí tem o menor preço do leite");
});

function lista() {
  return [
    { idx: 0, idxs: [0], qtd: 2 },
    { idx: 1, idxs: [1], qtd: 1 },
    { idx: 2, idxs: [2], qtd: 1 },
    { idx: 3, idxs: [3], qtd: 1 },
  ];
}

test("ranking de loja única: cobertura primeiro, depois mais barato na média", () => {
  const itens = lista();
  const pr = precosDaLista(produtos, lojas, itens, chaveDe);
  const redes = new Map(catalogoLojas(lojas).redes.map((r) => [r.chave, r]));
  const rk = rankingLojaUnica(pr, itens, lojas, redes, { tipo: "rede" });
  // Assaí: arroz 2300, feijão 800, café 1900, leite 500 -> 4 de 4
  assert.equal(rk[0].nome, "Assaí");
  assert.equal(rk[0].cobertos, 4);
  assert.equal(rk[0].total, 2300 * 2 + 800 + 1900 + 500);
  assert.ok(!rk[0].seloMedia, "sozinho com 4 itens (o segundo tem 3, menos de 80%): sem disputa, sem selo de preço");
  assert.equal(rk[0].seloCobertura, true);
  for (let i = 1; i < rk.length; i += 1) assert.ok(rk[i - 1].cobertos >= rk[i].cobertos, "cobertura não cresce");
  const assai = rk[0];
  assert.ok(assai.indice > 0 && assai.indice < 1.5);
  assert.equal(Math.round(assai.economiaMedianaPct * 10), Math.round((1 - assai.indice) * 1000), "índice e economia vs mediana contam a mesma coisa");
  const db = rk.find((l) => l.nome === "DB");
  assert.equal(db.cobertos, 2, "rede DB mostra uma unidade só, sem somar Flores e Japiim");
  assert.equal(db.li, 1, "Japiim: mesma cobertura e mais barata em relação à mediana");
  assert.equal(db.total, 700 + 650);
  assert.equal(db.lojasVistas, 2);
  assert.equal(db.cobertosRede, 3, "a rede inteira tem três itens, em lojas diferentes");
  for (const l of rk) assert.equal(new Set([...pr.porRede.get(l.id).values()].map((v) => v[1])).size, 1, l.nome + ": total de uma loja só");
  const unidades = rankingLojaUnica(pr, itens, lojas, redes, { tipo: "loja" });
  const dbFlores = unidades.find((l) => l.id === 0);
  assert.equal(dbFlores.cobertos, 2);
  assert.equal(dbFlores.bairro, "Flores");
  assert.ok(!unidades.some((l) => l.id === 7), "Amazon fora do ranking");
});

test("comparativo A x B x cesta mista: economia em R$ e %, cobertura parcial", () => {
  const itens = lista();
  const pr = precosDaLista(produtos, lojas, itens, chaveDe);
  const c = compararLojas(pr, itens, { tipo: "rede", id: "r:db" }, { tipo: "rede", id: "r:assai" });
  assert.equal(c.cobA, 2, "DB Japiim: feijão e leite");
  assert.equal(c.cobB, 4);
  assert.equal(c.totalA, 700 + 650);
  assert.equal(c.totalB, 2300 * 2 + 800 + 1900 + 500);
  assert.equal(c.comuns, 2);
  assert.equal(c.totalAComuns, 1350);
  assert.equal(c.totalBComuns, 1300);
  assert.equal(c.economia, -50);
  assert.ok(Math.abs(c.economiaPct - (-50 / 1300) * 100) < 1e-9);
  // cesta mista nos itens da loja: feijão 700, leite 500
  assert.equal(c.mistaA, 1200);
  assert.equal(c.convenienciaA, 150);
  const cafe = c.linhas[2];
  assert.equal(cafe.a, null, "café sem oferta nesta loja");
  assert.equal(cafe.vencedor, "b");
  assert.equal(c.linhas[1].vencedor, "a", "feijão mais barato no DB");
  assert.equal(c.linhas[0].menor, 2300);
  assert.ok(c.linhas.every((ln) => !ln.a || (ln.a.filial === 1 && ln.a.dia != null)), "loja e data em cada valor");
  // unidade específica
  const u = compararLojas(pr, itens, { tipo: "loja", id: 3 }, { tipo: "loja", id: 2 });
  assert.equal(u.cobA, 3, "Atacadão Centro: arroz, café, leite");
  assert.equal(u.totalA, 2700 * 2 + 1800 + 700);
});

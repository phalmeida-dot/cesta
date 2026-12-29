// Interface única: o que veio da clássica agora sai pronto da montagem.
import test from "node:test";
import assert from "node:assert/strict";
import { fundir, lerJson } from "../scripts/fundir.mjs";
import { marcarRotulos, montarDetalhes, montarOfertas } from "../scripts/extras.mjs";
import { montarDados } from "../js/v3/dados.js";
import { buscarComFiltro, chaveDaLinha, criarBusca, FATIAS, fatiaDaChave, redeDaLoja } from "../js/v3/nucleo.js";

const pasta = new URL("./fixtures/catalogo", import.meta.url).pathname;
const agora = Date.parse("2026-12-21T20:00:00Z");
const fusao = fundir(pasta, agora);
const montado = montarDados(fusao, agora);
const { indice } = montado;
const composicao = lerJson(pasta, "composicao.json");
marcarRotulos(indice, composicao);
const ofertas = montarOfertas({ ...montado, fusao, series: lerJson(pasta + "/historico", "series_mercados.json"), hoje: "2026-12-21" });
const porChave = new Map(indice.p.map((p, i) => [chaveDaLinha(p), i]));
const precoNaLoja = (pi, li) => { const f = indice.p[pi][5]; for (let k = 0; k < f.length; k += 3) if (f[k] === li) return f[k + 1]; return null; };

test("ofertas: cada preço mostrado é o que está no catálogo, na mesma loja", () => {
  assert.ok(ofertas.promocoes.length > 0 && ofertas.diferencas.length > 0);
  for (const o of [...ofertas.quedas, ...ofertas.promocoes, ...ofertas.diferencas]) {
    assert.equal(precoNaLoja(porChave.get(o.k), o.li), o.preco, o.nome);
    assert.ok(ofertas.lojas[o.li], "loja com nome");
  }
  for (const o of ofertas.quedas) assert.ok(o.antes > o.preco && o.pct >= 3 && o.pct <= 60);
  for (const o of ofertas.promocoes) assert.ok(o.antes > o.preco && o.pct <= 70);
  for (const o of ofertas.diferencas) {
    assert.equal(precoNaLoja(porChave.get(o.k), o.liMaior), o.maior);
    assert.notEqual(redeDaLoja(indice.l[o.li][0]).chave, redeDaLoja(indice.l[o.liMaior][0]).chave, "redes diferentes");
  }
});

test("detalhes: cada produto está na fatia que o app vai abrir", () => {
  const fatias = montarDetalhes({ ...montado, composicao, pasta });
  assert.equal(fatias.length, FATIAS);
  let comHistorico = 0, comPagina = 0, comFicha = 0;
  fatias.forEach((f, n) => { for (const [k, d] of Object.entries(f)) {
    assert.equal(fatiaDaChave(k), n);
    assert.ok(porChave.has(k));
    if (d.h) { comHistorico += 1; assert.ok(d.h.length >= 2 && d.h.every((x, i) => x[1] > 0 && (!i || x[0] > d.h[i - 1][0]))); }
    if (d.u) { comPagina += 1; for (const u of Object.values(d.u)) assert.match(u, /^https:\/\//); }
    if (d.c) comFicha += 1;
  } });
  assert.ok(comHistorico > 100 && comPagina > 100 && comFicha > 5, `${comHistorico} ${comPagina} ${comFicha}`);
});

const lojas = [["Super Nova Era", "", "site"], ["Atacadão", "Japiim", "site"], ["Amazon", "", "online"]];
const produtos = [
  ["Arroz A 5kg", "", 5, "kg", "", [0, 2500, 0]],
  ["Arroz B 1kg", "", 1, "kg", "", [1, 600, 0]],
  ["Arroz C 2kg", "", 2, "kg", "", [0, 1400, 0, 1, 1300, 0, 2, 100, 0]],
  ["Arroz D 1kg", "", 1, "kg", "", [0, 550, 0], "", { i: 1 }],
];
const chaves = lojas.map((l) => redeDaLoja(l[0]).chave);
const buscar = (extra, filtro = null) => buscarComFiltro(produtos, criarBusca(produtos), "arroz", lojas, filtro, (li) => chaves[li], { dias: ["2026-12-21"], hoje: "2026-12-21", ...extra });

test("ordem: menor preço, preço por kg e distância, sem contar a Amazon", () => {
  assert.deepEqual(buscar({ ordem: "preco" }).idxs, [3, 1, 2, 0]);
  assert.deepEqual(buscar({ ordem: "base" }).idxs, [0, 1, 2, 3], "medida em dúvida vai para o fim");
  assert.equal(buscar({ ordem: "perto", distancia: (li) => [5, 1][li] ?? null }).idxs.slice(0, 2).every((i) => i === 1 || i === 2), true);
  assert.deepEqual(buscar({ ordem: "preco" }, { tipo: "rede", chave: chaves[0] }).idxs, [3, 2, 0], "com supermercado escolhido, vale o preço dele");
});

test("filtros de produto reduzem o total e a página", () => {
  const r = buscar({ aceita: (i) => i > 1 });
  assert.equal(r.total, 2);
  assert.ok(r.idxs.every((i) => i > 1));
});

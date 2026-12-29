// Travas de preço da v3.3: o barato não some em silêncio.
import test from "node:test";
import assert from "node:assert/strict";
import { montarDados, montarFontes, travarPrecos } from "../js/v3/dados.js";
import { buscar, criarBusca, equivalentes, mapasDeChave, parecidoMaisBarato, precoPorBase, resolverItem, textoMedida } from "../js/v3/nucleo.js";

const LOJAS = [["Super Nova Era", "", "site"], ["Pátio Gourmet", "", "site"], ["Atacadão", "Japiim", "site"], ["Atacadão", "Cidade Nova", "site"], ["DB", "Flores", "nota"], ["Amazon", "", "online"]];
const travar = (...pares) => travarPrecos(pares.map(([l, p]) => [l, p, 0]), (li) => LOJAS[li][2], (li) => LOJAS[li][0]);
const precos = (r) => r.ofertas.map((o) => o[1]);

test("duas redes com preços distantes: ficam as duas, com a marca", () => {
  const gengibre = travar([0, 1699], [1, 5199]);
  assert.deepEqual(precos(gengibre), [1699, 5199]);
  assert.equal(gengibre.diverge, true);
  assert.equal(travar([0, 1699], [1, 1899]).diverge, false);
});
test("duas lojas da mesma rede são um voto só", () => {
  // Sem o voto por rede, as duas lojas do Atacadão derrubariam o preço do Pátio.
  const r = travar([2, 399], [3, 399], [1, 1199]);
  assert.deepEqual(precos(r), [399, 399, 1199]);
  assert.equal(r.diverge, true);
});
test("dois sites que discordam não tiram o mais barato quando há uma terceira rede", () => {
  assert.deepEqual(precos(travar([0, 1699], [1, 5199], [4, 1799])), [1699, 1799]);
  assert.equal(travar([0, 1699], [1, 5199], [4, 1799]).descartes.acima, 1);
});
test("preço baixo de site confirmado por outras duas redes fica; sem confirmação, sai", () => {
  // Maionese Hellmann's 330g em 29/12/2026: Atacadão 8,99, notas a 9,99, Pátio e Nova Era perto de 20.
  const redes = [...LOJAS, ["Veneza", "", "nota"]];
  const t = (...pares) => precos(travarPrecos(pares.map(([l, p]) => [l, p, 0]), (li) => redes[li][2], (li) => redes[li][0]));
  assert.deepEqual(t([2, 899], [4, 999], [6, 999], [1, 1959], [0, 1999]), [899, 999, 999, 1959, 1999]);
  assert.deepEqual(t([2, 899], [4, 999], [1, 1959], [0, 1999]), [999, 1959, 1999], "uma rede só não confirma");
  redes.push(["Atacadão", "Centro", "nota"]);
  assert.deepEqual(t([2, 899], [7, 999], [4, 999], [1, 1959], [0, 1999]), [899, 999, 999, 1959, 1999], "nota de outra filial confirma");
  assert.deepEqual(t([2, 899], [3, 899], [4, 999], [1, 1959], [0, 1999]), [999, 1959, 1999], "dois sites da mesma rede não confirmam");
  assert.deepEqual(t([4, 200], [6, 210], [2, 1000], [1, 1959], [0, 1999]), [1000, 1959, 1999], "nota não se confirma com outra nota");
});
test("Amazon não vota e sai quando foge da faixa das lojas físicas", () => {
  const r = travar([0, 500], [5, 4000]);
  assert.deepEqual(precos(r), [500]);
  assert.equal(r.descartes.online, 1);
  assert.deepEqual(precos(travar([5, 4000])), [4000], "só online: fica");
});

test("índice: marca, medida em dúvida, venda por kg, lojas com nota e motivos do descarte", () => {
  const m = (id, nome) => ({ id, nome, coleta: { status: "ok", coletado_em: "2026-12-27T05:00:00-04:00" } });
  const o = (mercado, preco) => ({ mercado, preco, coletado_em: "2026-12-27" });
  const doc = { mercados: [m("nova_era", "Super Nova Era"), m("patio_gourmet", "Pátio Gourmet"), m("veneza", "Super Veneza")] };
  const produtos = [
    { id: "a", nome: "Gengibre kg", ofertas: [o("nova_era", 1699), o("patio_gourmet", 5199)], lojasNota: 9 },
    { id: "b", nome: "Salsicha Perdigão 12 unidades 500g", ofertas: [o("nova_era", 1209)] },
    { id: "c", nome: "Arroz 1kg", ofertas: [o("nova_era", 600), o("patio_gourmet", 650), o("veneza", 100)] },
  ];
  const { indice, inicio } = montarDados({ doc, produtos }, Date.parse("2026-12-27T20:00:00Z"));
  assert.deepEqual(indice.p[0][7], { g: 1, d: 1, n: 9 });
  assert.deepEqual(indice.p[1][7], { i: 1, c: 12 });
  assert.deepEqual(inicio.totais.descartes, { abaixo: 1, acima: 0, online: 0, vencido: 0, busca_faixa: 0, busca_pet: 0 });
});

test("textos: por kg, peça e medida em dúvida", () => {
  assert.equal(precoPorBase(3899, 1, "kg", { g: 3.5 }), "o kg");
  assert.equal(textoMedida(1, "kg", { g: 3.5 }), "vendido por kg, peça de cerca de 3,5 kg");
  assert.equal(precoPorBase(1209, 0.5, "kg", { i: 1, c: 12 }), "", "sem certeza não mostra preço por kg");
  assert.equal(textoMedida(0.5, "kg", { i: 1, c: 12 }), "500 g · 12 un");
});

test("lista da v3.2.1: chaves com a medida antiga ainda acham o item", () => {
  const linha = (nome, q, un, ean, extra) => [nome, "", q, un, ean, [0, 100, 0], "", extra];
  const p = [
    linha("Cachaça Tradicional 51 Garrafa 965ml", 0.965, "l", "7896002100014"),
    linha("Salsicha Hot-Dog Perdigão 12 unidades 500g", 0.5, "kg", "7891515901066", { i: 1, c: 12 }),
    linha("Melancia REG kg", 1, "kg", "7891000100103", { g: 11 }),
    linha("Chocolate Twix 40g", 0.04, "kg", "7896423421118"),
    linha("Copo Copobras 180ml 100 un", 100, "un", "7896030800015"),
  ];
  const mapas = mapasDeChave(p);
  const achar = (k, nome) => resolverItem({ k, nome }, p, mapas);
  assert.deepEqual(achar("ean:7896002100014:49.215l", "Cachaça Tradicional 51 Garrafa 965ml"), { idx: 0 });
  assert.deepEqual(achar("ean:7896002100014:49.215l", "outro nome 51"), { idx: 0 }, "49,215 L é 51 vezes 965 ml");
  assert.deepEqual(achar("ean:7891515901066:6kg", ""), { idx: 1 });
  assert.deepEqual(achar("ean:7891000100103:11kg", ""), { idx: 2 });
  assert.deepEqual(achar("ean:7896030800015:18l", ""), { idx: 4 });
  assert.deepEqual(achar("ean:7896423421118:0.72kg", "Chocolate Twix Caixa 18 Unidades"), { opcoes: [3] }, "caixa que sumiu não vira unidade em silêncio");
});

test("pacote com 4 e unidade avulsa do mesmo peso não são o mesmo item", () => {
  const p = [["Sabonete Protex 85g", "Protex", 0.085, "kg", "", []], ["Sabonete Protex 85g 4 un", "Protex", 0.085, "kg", "", [], "", { i: 1, c: 4 }]];
  assert.deepEqual(equivalentes(p, criarBusca(p), 0), [0]);
});

test("busca: venda por kg, 70x130g e linha 1953 não sobem por preço por quilo falso", () => {
  const p = [
    ["Biscoito Passatempo 70x130g", "", 0.13, "kg", "", [0, 409, 0], "", { i: 1 }],
    ["Biscoito Cookie Caixa 52x60g", "", 3.12, "kg", "", [0, 379, 0], "", { i: 1, x: 52 }],
    ["Biscoito Maria 400g", "", 0.4, "kg", "", [0, 599, 0]],
  ];
  assert.equal(p[buscar(p, criarBusca(p), "biscoito")[0]][0], "Biscoito Maria 400g");
});

test("fontes: sem oferta não há data; cada loja do Atacadão conta os próprios itens", () => {
  const coleta = { status: "ok", coletado_em: "2026-12-27T05:00:00-04:00", itens: 9244 };
  const of = (mercado, dia) => ({ mercado, preco: 1, coletado_em: dia });
  const doc = {
    mercados: [{ id: "atacadao_japiim", nome: "Atacadão Japiim", coleta }, { id: "atacadao_cidade_nova", nome: "Atacadão Cidade Nova", coleta }],
    produtos: [{ ofertas: [of("atacadao_japiim", "2026-12-26"), of("atacadao_cidade_nova", "2026-12-27")] }, { ofertas: [of("atacadao_japiim", "2026-12-27")] }],
    assai: { status: "parcial", gerado_em: "2026-12-27T05:10:00-04:00", ofertas_encarte: 0, ofertas_app: 0 },
  };
  const [japiim, cidade, assai] = montarFontes({ doc });
  assert.deepEqual([japiim.itens, cidade.itens], [2, 1]);
  assert.equal(japiim.dia, "2026-12-27");
  assert.equal(assai.dia, null);
  assert.equal(assai.vazia, true);
});

test("sugestão mais barata: comida de animal não substitui a de gente; garrafa PET não é animal", () => {
  const p = [
    ["Arroz Bulnez Agulhinha Tipo 1 5kg", "Bulnez", 5, "kg", "", [0, 2590, 0]],
    ["Arroz para Cães Au! Au! 5kg", "", 5, "kg", "", [0, 1699, 0]],
    ["Arroz Fazenda Garrafa PET 5kg", "Fazenda", 5, "kg", "", [0, 1999, 0]],
  ];
  const sugerir = (l) => parecidoMaisBarato(l, criarBusca(l), [["Atacadão", "", "site"]], 0, [0], 2590);
  assert.equal(sugerir(p.slice(0, 2)), null);
  assert.equal(sugerir(p)?.idx, 2);
});

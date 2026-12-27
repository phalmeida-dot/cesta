// Prazo próprio dos dados abertos da SEFAZ (21 dias da data da nota); as demais fontes seguem com 10.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { TEXTO_PRAZO } from "../js/comum/regras.js";
import { melhorDaFilial } from "../js/comum/filiais.js";
import { anexarOfertas, avulsosDasNotas, prepararNotas } from "../js/comum/sefaz.js";
import { aplicarSefazAberto } from "../js/comum/sefaz_aberto.js";
import { produtosParaConta } from "../js/idade_preco.js";
import { montarDados, montarFontes } from "../js/v3/dados.js";
import { buscar, criarBusca, ondeComprar, precosDaLista, soPrecosValidos } from "../js/v3/nucleo.js";

const HOJE = "2027-01-04";
// 14/12 = 21 dias, 13/12 = 22; 25/12 = 10 dias, 24/12 = 11.
const nota = (mercado, preco, data_nota) => ({ mercado, preco, sefaz: true, origem: "nota", aberto: true, data_nota });
const site = (mercado, preco, coletado_em) => ({ mercado, preco, fonte: mercado, coletado_em });
const ofertas = () => [nota("n1", 2000, "2026-12-14"), nota("n2", 1900, "2026-12-13"), site("s1", 2100, "2026-12-25"), site("s2", 1800, "2026-12-24")];

function montar(lista, dia = HOJE) {
  const doc = { mercados: ["s1", "s2"].map((id) => ({ id, nome: "Site " + id })), produtos: [] };
  const lojasAbertas = ["n1", "n2"].map((id, i) => ({ id, nome: "Mercado " + id, grupo: "Mercado " + id, razao: "MERCADO " + id, endereco: `RUA ${i}, NRO ${i}, CENTRO, MANAUS-AM` }));
  return montarDados({ doc, lojasAbertas, produtos: [{ id: "ean:7893500024682", nome: "Arroz Branco 5kg", ean: "7893500024682", quantidade: 5, unidade: "kg", ofertas: lista }] }, Date.parse(dia + "T16:00:00Z"));
}
const nomes = (indice, produto) => { const s = []; for (let k = 0; k < produto[5].length; k += 3) s.push(indice.l[produto[5][k]][0]); return s.sort(); };

test("no índice, a nota semanal vale 21 dias e o site 10; a data mostrada é a da nota", () => {
  const { indice } = montar(ofertas());
  const [p] = soPrecosValidos(indice.p, { dias: indice.dias, semanais: indice.semanais, hoje: HOJE });
  assert.deepEqual(nomes(indice, p), ["Mercado n1", "Site s1"]);
  assert.deepEqual(indice.semanais.map((i) => indice.dias[i]).sort(), ["2026-12-13", "2026-12-14"]);
  const [amanha] = soPrecosValidos(indice.p, { dias: indice.dias, semanais: indice.semanais, hoje: "2027-01-05" });
  assert.deepEqual(amanha[5], []);
});

test("o mesmo dia tem prazos diferentes conforme a fonte", () => {
  const { indice } = montar([nota("n1", 2000, "2026-12-20"), site("s1", 1900, "2026-12-20")]);
  assert.deepEqual(indice.dias, ["2026-12-20", "2026-12-20"]);
  const [p] = soPrecosValidos(indice.p, { dias: indice.dias, semanais: indice.semanais, hoje: HOJE });
  assert.deepEqual(nomes(indice, p), ["Mercado n1"]);
});

test("início, Lista e ranking usam só o que está no prazo de cada fonte", () => {
  const { indice, inicio } = montar(ofertas());
  const arroz = inicio.itens.find((i) => /^Arroz/.test(i.nome));
  assert.deepEqual(arroz.top.map((o) => [inicio.lojas[o.loja][0], o.preco, inicio.dias[o.dia]]), [["Mercado n1", 2000, "2026-12-14"], ["Site s1", 2100, "2026-12-25"]]);
  assert.deepEqual(inicio.semanais, indice.semanais);
  const validos = soPrecosValidos(indice.p, { dias: indice.dias, semanais: indice.semanais, hoje: HOJE });
  const itens = [{ idx: 0, idxs: [0], qtd: 2 }];
  assert.equal(ondeComprar(validos, indice.l, itens).separado, 4000);
  const precos = precosDaLista(validos, indice.l, itens, (li) => li);
  assert.equal(precos.porUnidade.size, 2);
  assert.equal(precos.info[0].menor, 2000);
});

test("busca: nota semanal no prazo conta como preço recente", () => {
  const produtos = [["Arroz Velho", "", 1, "kg", "", [0, 100, 0]], ["Arroz Semana", "", 1, "kg", "", [0, 200, 1]]];
  const dias = ["2026-12-20", "2026-12-20"];
  assert.deepEqual(buscar(produtos, criarBusca(produtos), "arroz", { dias, semanais: [1], hoje: HOJE }), [1, 0]);
});

test("clássica: os mesmos dois prazos", () => {
  const conta = produtosParaConta(new Map([["x", { id: "x", ofertas: ofertas() }]]), {}, HOJE);
  assert.deepEqual(conta.get("x").ofertas.map((o) => o.mercado), ["n1", "s1"]);
});

test("os dados abertos chegam marcados e a busca diária da SEFAZ continua com 10 dias", () => {
  const aberto = aplicarSefazAberto([], { l: [["MERCADO X", "RUA A, NRO 1, CENTRO, MANAUS-AM"]], p: [["ARROZ 5KG", "7893500024682", [[0, 20, "2026-12-20"]]]] });
  assert.equal(aberto.novos[0].ofertas[0].aberto, true);
  const prep = prepararNotas({ gerado_em: "2026-12-26T07:00:00-04:00", itens: [{ busca: "arroz 5kg", resultados: [{ descricao: "ARROZ 5KG", preco: 20, estabelecimento: "MERCADO X", endereco: "RUA A, NRO 1", ha: "Há 5 dia(s) 10 hora(s)" }] }] });
  anexarOfertas([], prep.mercados);
  const [diaria] = avulsosDasNotas(prep.mercados)[0].ofertas;
  assert.equal(diaria.data_nota, "2026-12-20");
  const conta = (dia) => produtosParaConta(new Map([["x", { ofertas: [diaria] }]]), {}, dia).get("x").ofertas.length;
  assert.deepEqual([conta("2026-12-30"), conta("2026-12-31")], [1, 0]);
});

test("mesma loja nas duas fontes da SEFAZ: no prazo, depois a mais nova, depois a semanal", () => {
  const diaria = (data_nota) => ({ mercado: "d", preco: 100, sefaz: true, origem: "nota", data_nota, horas: 1 });
  const semanal = (data_nota) => ({ ...nota("a", 200, data_nota), horas: 300 });
  const em = (dia, a, b) => { const t = Date.parse(dia + "T16:00:00Z"); assert.equal(melhorDaFilial(a, b, t), melhorDaFilial(b, a, t)); return melhorDaFilial(a, b, t).mercado; };
  assert.equal(em("2026-12-27", diaria("2026-12-20"), semanal("2026-12-20")), "a");
  assert.equal(em("2026-12-27", diaria("2026-12-20"), semanal("2026-12-18")), "d");
  assert.equal(em("2027-01-02", diaria("2026-12-20"), semanal("2026-12-18")), "a", "a diária já passou de 10 dias");
});

test("nenhuma tela cita só os 10 dias, e a fonte semanal vai marcada", () => {
  assert.equal(TEXTO_PRAZO, "10 dias (21 nas notas semanais da SEFAZ)");
  for (const f of ["js/v3/app.js", "js/app.js", "index.html", "classico.html"]) {
    assert.doesNotMatch(readFileSync(new URL("../" + f, import.meta.url), "utf8"), /IDADE_MAXIMA_DIAS|\b10 dias/, f);
  }
  const fontes = montarFontes({ doc: { mercados: [{ nome: "S", coleta: {} }] }, aberto: { gerado_em: "2026-12-22T08:40:00-04:00", p: [["A", "", [[0, 1, "2026-12-20"]]]] } });
  assert.deepEqual(fontes.map((f) => [Boolean(f.semanal), f.dia]), [[false, null], [true, "2026-12-20"]]);
});

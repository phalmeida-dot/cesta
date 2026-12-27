// Busca com várias palavras, notas de "frango defumado", dados abertos da SEFAZ
// e nomes com entidade HTML. Usa só os dados reais publicados em data/.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { buscar, criarIndice, fold } from "../js/comum/busca.js";
import { anexarOfertas, avulsosDasNotas, prepararNotas } from "../js/comum/sefaz.js";
import { anexarAmazon } from "../js/comum/amazon.js";
import { aplicarSefazAberto } from "../js/comum/sefaz_aberto.js";
import { decodificarEntidades } from "../js/comum/formato.js";

const ler = (nome) => JSON.parse(readFileSync(new URL(`./fixtures/catalogo/${nome}`, import.meta.url), "utf8"));
const doc = ler("precos.json");
const sefaz = ler("buscapreco.json");
const amazon = ler("amazon.json");
const aberto = ler("sefaz_aberto.json");

function catalogoCompleto() {
  const base = doc.produtos.map((p) => ({ ...p, nome: decodificarEntidades(p.nome), ofertas: [...p.ofertas] }));
  const notas = prepararNotas(sefaz);
  anexarOfertas(base, notas.mercados);
  const comNotas = [...base, ...avulsosDasNotas(notas.mercados)];
  const comAmazon = [...comNotas, ...anexarAmazon(comNotas, amazon)];
  const extra = aplicarSefazAberto(comAmazon, aberto);
  return { produtos: [...comAmazon, ...extra.novos], extra };
}

const { produtos, extra } = catalogoCompleto();
const indice = criarIndice(produtos);
const nomes = (q) => buscar(indice, q).map((p) => p.nome);
const todas = (q, lista) => {
  const partes = fold(q).split(/[^a-z0-9]+/).filter((t) => t.length >= 2 && !["de", "da", "do", "kg"].includes(t));
  return lista.filter((n) => partes.every((t) => fold(n).includes(t)));
};

test("frango defumado: aparecem os frangos defumados das notas da SEFAZ", () => {
  const r = nomes("frango defumado");
  assert.ok(r.length >= 10, `só ${r.length} resultados`);
  assert.ok(r.every((n) => /frango/i.test(n) && /defum/i.test(n)), r.join(" | "));
  assert.ok(r.some((n) => /gourmet seara/i.test(n)));
});

test("frango defumado: sem acento e em maiúsculas dá o mesmo resultado", () => {
  assert.deepEqual(nomes("FRANGO DEFUMADO"), nomes("frango defumado"));
});

test("ovos 30 unidades: nada de filtro de papel, fralda ou saco de lixo", () => {
  const r = nomes("ovos 30 unidades");
  assert.ok(r.length >= 1);
  assert.ok(r.every((n) => /ovo/i.test(n)), r.join(" | "));
});

test("carne patinho: só patinho", () => {
  const r = nomes("carne patinho");
  assert.ok(r.length >= 3);
  assert.ok(r.every((n) => /patinho/i.test(n)), r.join(" | "));
});

test("busca de duas palavras sem resultado completo não mostra produtos de uma palavra só", () => {
  const r = nomes("defumado xyzabc");
  assert.equal(r.length, 0);
});

test("busca de três palavras sem resultado completo nunca mostra produto de uma palavra só", () => {
  const r = nomes("queijo defumado xyzabc");
  assert.ok(r.every((n) => /defum/i.test(n)), r.join(" | "));
});

test("pequeno erro de digitação continua encontrando", () => {
  assert.ok(nomes("leite integrel").length > 10);
  assert.ok(nomes("papel higienico").length > 10);
});

test("dados abertos da SEFAZ ampliam o recorte do catálogo", () => {
  assert.ok(extra.produtosNovos > 200, `novos: ${extra.produtosNovos}`);
  assert.ok(extra.anexadas > 5, `anexadas: ${extra.anexadas}`);
  assert.ok(nomes("queijo mussarela").length > 5);
  assert.ok(todas("mussarela", nomes("mussarela")).length > 5);
});

test("entidades HTML são decodificadas nos nomes", () => {
  assert.equal(decodificarEntidades("Sul de Minas &amp; Espírito Santo"), "Sul de Minas & Espírito Santo");
  assert.equal(decodificarEntidades("A&nbsp;B &#38; C &#x26; D"), "A B & C & D");
  assert.equal(decodificarEntidades("Sem entidade"), "Sem entidade");
  assert.ok(!produtos.some((p) => /&amp;/.test(p.nome)));
});

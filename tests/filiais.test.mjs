import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { criarIndice, buscar } from "../js/comum/busca.js";
import { anexarOfertas, avulsosDasNotas, prepararNotas } from "../js/comum/sefaz.js";
import { anexarAmazon } from "../js/comum/amazon.js";
import { aplicarSefazAberto } from "../js/comum/sefaz_aberto.js";
import { separarAssai, anexarAssai } from "../js/comum/assai.js";
import { decodificarEntidades } from "../js/comum/formato.js";
import { deduplicarProdutos } from "../js/comum/dedup.js";
import { agruparPorRede, criarIdentidadeLojas, deduplicarFiliais } from "../js/comum/filiais.js";

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => JSON.parse(fs.readFileSync(path.join(raiz, "tests/fixtures/catalogo", f), "utf8"));

function montar() {
  const doc = ler("precos.json");
  for (const p of doc.produtos) p.nome = decodificarEntidades(p.nome);
  const sep = separarAssai(doc.produtos);
  const base = sep.catalogo.map((p) => ({ ...p, ofertas: [...p.ofertas] }));
  const notas = prepararNotas(ler("buscapreco.json"));
  anexarOfertas(base, notas.mercados);
  const comNotas = [...base, ...avulsosDasNotas(notas.mercados)];
  const comAmazon = [...comNotas, ...anexarAmazon(comNotas, ler("amazon.json"))];
  const assai = anexarAssai(comAmazon, sep.assai);
  const extra = aplicarSefazAberto([...comAmazon, ...assai.avulsos], ler("sefaz_aberto.json"));
  const produtos = deduplicarProdutos([...comAmazon, ...assai.avulsos, ...extra.novos]).produtos;
  const lojas = new Map();
  for (const m of doc.mercados || []) lojas.set(m.id, { nome: m.nome, grupo: m.id === "patio_gourmet" ? "Pátio Gourmet" : m.nome, endereco: "", fonte: "site" });
  for (const m of notas.mercados) lojas.set(m.id, { ...m, fonte: "nota" });
  for (const m of extra.lojas) lojas.set(m.id, { ...m, fonte: "aberto" });
  const identidade = criarIdentidadeLojas(lojas, ler("lojas.json").lojas);
  return { produtos, identidade, lojas };
}

const nota = (mercado, preco, horas = 10) => ({ mercado, preco, sefaz: true, origem: "nota", horas });

test("mesma filial vinda da busca diária e dos dados abertos vira uma oferta só", () => {
  const lojas = new Map([
    ["sefaz-baratao-da-carne-colonia-terra-nova", { nome: "Baratão da Carne · Colonia Terra Nova", grupo: "Baratão da Carne", endereco: "TORQUATO TAPAJOS, NRO 9250, COLONIA TERRA NOVA, LOTE  01, MANAUS-AM, CEP 69093-415", fonte: "nota" }],
    ["sefazx-268", { nome: "Baratão da Carne · Colonia Terra Nova", grupo: "Baratão da Carne", endereco: "TORQUATO TAPAJOS, NRO 9250, COLONIA TERRA NOVA, LOTE  01, MANAUS-AM, CEP 69093-415", fonte: "aberto" }],
    ["sefaz-baratao-da-carne-jorge-teixeira", { nome: "Baratão da Carne · Jorge Teixeira", grupo: "Baratão da Carne", endereco: "AUTAZ MIRIM, NRO 9360, JORGE TEIXEIRA, LOJA 01, MANAUS-AM, CEP 69088-245", fonte: "nota" }],
    ["sefazx-406", { nome: "Baratão da Carne · Jorge Teixeira", grupo: "Baratão da Carne", endereco: "AUTAZ MIRIM, NRO 9360, JORGE TEIXEIRA, LOJA 01, MANAUS-AM, CEP 69088-245", fonte: "aberto" }],
  ]);
  const identidade = criarIdentidadeLojas(lojas);
  const produtos = [{ id: "p", nome: "Frango", ofertas: [nota("sefaz-baratao-da-carne-colonia-terra-nova", 4999, 34), nota("sefazx-268", 5099, 45), nota("sefaz-baratao-da-carne-jorge-teixeira", 4999, 39), nota("sefazx-406", 4999, 45)] }];
  const r = deduplicarFiliais(produtos, identidade);
  assert.equal(r.removidas, 2);
  assert.equal(produtos[0].ofertas.length, 2);
  assert.equal(produtos[0].ofertas[0].preco, 4999, "entre notas fica a mais recente");
});

test("site do Atacadão e nota da SEFAZ da mesma loja não duplicam; fica o site quando a nota é antiga", () => {
  const lojas = new Map([
    ["atacadao_japiim", { nome: "Atacadão Japiim", grupo: "Atacadão", endereco: "", fonte: "site" }],
    ["sefazx-5", { nome: "Atacadão · Japiim", grupo: "Atacadão", endereco: "RODRIGO OTAVIO, NRO 900, JAPIIM, LOTE 1, MANAUS-AM, CEP 69077-000", fonte: "aberto" }],
  ]);
  const identidade = criarIdentidadeLojas(lojas, [{ mercado: "atacadao_japiim", endereco: "Avenida Rodrigo Otávio, 900 – Japiim, Manaus – AM, 69077-000" }]);
  const produtos = [{ id: "p", nome: "Óleo", ofertas: [{ mercado: "atacadao_japiim", preco: 795 }, { ...nota("sefazx-5", 795, 50), antiga: true }] }];
  deduplicarFiliais(produtos, identidade);
  assert.equal(produtos[0].ofertas.length, 1);
  assert.equal(produtos[0].ofertas[0].mercado, "atacadao_japiim");
});

test("filiais diferentes com o mesmo nome de bairro continuam separadas", () => {
  const lojas = new Map([
    ["sefazx-1", { nome: "DB · Adrianopolis", grupo: "DB", endereco: "EPHIGENIO SALLES, NRO 200, ADRIANOPOLIS, MANAUS-AM, CEP 69057-050", fonte: "aberto" }],
    ["sefazx-279", { nome: "DB · Adrianopolis", grupo: "DB", endereco: "JORNALISTA HUMBERTO CALDERARO FILHO, NRO 1128, ADRIANOPOLIS, MANAUS-AM, CEP 69057-021", fonte: "aberto" }],
  ]);
  const identidade = criarIdentidadeLojas(lojas);
  const produtos = [{ id: "p", nome: "X", ofertas: [nota("sefazx-1", 729), nota("sefazx-279", 589)] }];
  deduplicarFiliais(produtos, identidade);
  assert.equal(produtos[0].ofertas.length, 2);
  const grupos = agruparPorRede(produtos[0].ofertas, identidade);
  assert.equal(grupos.length, 1, "mesma rede vira um grupo");
  assert.equal(grupos[0].principal.preco, 589, "a filial mais barata fica na linha principal");
  assert.equal(grupos[0].outras.length, 1);
});

test("recorte real de 21/12: nenhuma filial repetida dentro de um card e redes agrupadas", () => {
  const { produtos, identidade } = montar();
  const antes = produtos.filter((p) => {
    const v = new Set();
    return p.ofertas.some((o) => {
      if (o.amazon || o.assai || o.pago) return false;
      const f = identidade.filial(o.mercado);
      if (v.has(f)) return true;
      v.add(f);
      return false;
    });
  }).length;
  assert.ok(antes >= 1, "antes havia cards com filial repetida: " + antes);
  deduplicarFiliais(produtos, identidade);
  const idx = criarIndice(produtos);
  for (const q of ["frango defumado", "feijão carioca", "leite integral"]) {
    for (const p of buscar(idx, q)) {
      const v = new Set();
      for (const o of p.ofertas) {
        if (o.amazon || o.assai || o.pago) continue;
        const f = identidade.filial(o.mercado);
        assert.ok(!v.has(f), q + " / " + p.nome + ": filial repetida " + o.mercado);
        v.add(f);
      }
    }
  }
  const gourmet = buscar(idx, "frango defumado").find((p) => /gourmet seara/i.test(p.nome));
  assert.ok(gourmet);
  const grupos = agruparPorRede(gourmet.ofertas, identidade);
  const baratao = grupos.find((g) => /baratao/.test(g.rede));
  assert.ok(baratao && baratao.outras.length >= 5, "Baratão agrupado com +N filiais");
  assert.equal(baratao.principal.preco, 4999);
});

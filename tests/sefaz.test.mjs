// Usa só o exemplo inventado em tests/fixtures/buscapreco_exemplo.json.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { casaNotaComProduto, ehForaDeSupermercado, itensSefazParaConsulta, linkMapsEndereco, prepararNotas, redeDe, resultadosOrdenados } from "../js/comum/sefaz.js";

const doc = JSON.parse(readFileSync(new URL("./fixtures/buscapreco_exemplo.json", import.meta.url), "utf8"));

test("busca do usuário bate com o item da cesta da SEFAZ", () => {
  assert.deepEqual(itensSefazParaConsulta(doc, "óleo de soja").map((i) => i.busca), ["óleo de soja 900ml"]);
  assert.deepEqual(itensSefazParaConsulta(doc, "OLEO DE SOJA 900ML").map((i) => i.busca), ["óleo de soja 900ml"]);
  assert.deepEqual(itensSefazParaConsulta(doc, "arroz 5kg").map((i) => i.busca), ["arroz 5kg"]);
  assert.deepEqual(itensSefazParaConsulta(doc, "leite integral"), []);
});

test("arquivo ausente ou inválido não quebra", () => {
  assert.deepEqual(itensSefazParaConsulta(null, "óleo de soja"), []);
  assert.deepEqual(itensSefazParaConsulta({}, "óleo de soja"), []);
});

test("resultados saem do menor para o maior preço", () => {
  const r = resultadosOrdenados(doc.itens[0]);
  assert.deepEqual(r.map((x) => x.preco), [7.19, 8.49]);
});

test("link do mapa usa o endereço", () => {
  const href = linkMapsEndereco(doc.itens[0].resultados[0]);
  assert.match(href, /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
  assert.match(decodeURIComponent(href), /MERCADO EXEMPLO B, RUA EXEMPLO, 20/);
});

test("arquivo vazio (gerado_em nulo, itens vazio) esconde a seção SEFAZ", async () => {
  const { sefazDisponivel } = await import("../js/comum/sefaz.js");
  const vazio = { gerado_em: null, fonte: "Busca Preço AM (SEFAZ-AM)", url: "https://buscapreco.sefaz.am.gov.br/home", itens: [] };
  assert.equal(sefazDisponivel(vazio), false);
  assert.equal(itensSefazParaConsulta(vazio, "óleo de soja").length, 0);
  const publicado = JSON.parse(readFileSync(new URL("./fixtures/catalogo/buscapreco.json", import.meta.url), "utf8"));
  assert.equal(typeof publicado.fonte, "string");
  assert.ok(Array.isArray(publicado.itens));
  const exemplo = JSON.parse(readFileSync(new URL("./fixtures/buscapreco_exemplo.json", import.meta.url), "utf8"));
  assert.equal(sefazDisponivel({ ...exemplo, gerado_em: null }), false);
  assert.equal(sefazDisponivel({ ...exemplo, itens: [] }), false);
  assert.equal(sefazDisponivel(exemplo), true);
});

test("nome fantasia, bairro e o que não é supermercado", () => {
  assert.equal(redeDe("SENDAS DISTRIBUIDORA S/A").fantasia, "Assaí");
  assert.equal(redeDe("SENDAS DISTRIBUIDORA S/A").id, "assai");
  assert.equal(redeDe("SUPERMERCADOS DB LTDA").id, "db");
  assert.equal(ehForaDeSupermercado("AUTO POSTO RIACHAO"), true);
  assert.equal(ehForaDeSupermercado("TABACARIA E BOMBONIERE PASSOS"), true);
  assert.equal(ehForaDeSupermercado("MERCADINHO CATARINENSE"), false);
  const notas = prepararNotas({
    gerado_em: "2026-12-13T06:58:45-04:00",
    itens: [
      {
        busca: "arroz 5kg",
        resultados: [
          {
            descricao: "ARROZ TREZE 5KG",
            preco: 22.9,
            estabelecimento: "SENDAS DISTRIBUIDORA S/A",
            endereco: "TORQUATO TAPAJOS, NRO 100, CIDADE NOVA, MANAUS-AM, CEP 69000-000",
            cep: "69000-000",
            ha: "Há 4 hora(s)",
          },
          {
            descricao: "ARROZ TREZE 5KG",
            preco: 21,
            estabelecimento: "AUTO POSTO RIACHAO",
            endereco: "RUA X, NRO 1, CENTRO, MANAUS-AM",
            cep: "69000-001",
            ha: "Há 2 hora(s)",
          },
        ],
      },
    ],
  });
  assert.equal(notas.mercados.length, 1);
  assert.equal(notas.mercados[0].nome, "Assaí · Cidade Nova");
  assert.equal(notas.mercados[0].produtos, 1);
  assert.equal(notas.outros.length, 1);
  assert.equal(casaNotaComProduto("ARROZ TREZE 5KG", { nome: "Arroz Trezé Tipo 1 5kg", quantidade: 5, unidade: "kg" }), true);
  assert.equal(casaNotaComProduto("ARROZ TREZE 5KG", { nome: "Arroz Meu Biju 5kg", quantidade: 5, unidade: "kg" }), false);
});

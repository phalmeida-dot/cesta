import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  anexarAssai,
  ehOfertaAssai,
  mercadosAssaiComOferta,
  ofertaVigente,
  rotuloOrigemAssai,
  rotuloSeloAssai,
  separarAssai,
} from "../js/comum/assai.js";

const oferta = (extra = {}) => ({
  mercado: "assai",
  fonte: "assai",
  preco: 459,
  assai: true,
  canal: "encarte",
  venda: "cada",
  valido_de: "2026-12-18",
  valido_ate: "2026-12-20",
  ...extra,
});

test("separa os produtos do Assaí do catálogo", () => {
  const produtos = [
    { id: "a", nome: "Arroz", ofertas: [{ mercado: "veneza", preco: 500 }] },
    { id: "assai:1", nome: "ARROZBRANCO", assai: true, ofertas: [oferta()] },
  ];
  const { catalogo, assai } = separarAssai(produtos);
  assert.deepEqual(catalogo.map((p) => p.id), ["a"]);
  assert.deepEqual(assai.map((p) => p.id), ["assai:1"]);
  assert.equal(ehOfertaAssai({ mercado: "veneza" }), false);
});

test("oferta vencida não aparece", () => {
  assert.equal(ofertaVigente(oferta(), "2026-12-20"), true);
  assert.equal(ofertaVigente(oferta(), "2026-12-21"), false);
  assert.equal(ofertaVigente(oferta(), "2026-12-17"), false);
  const r = anexarAssai([], [{ id: "assai:1", nome: "ARROZ", ofertas: [oferta()] }], "2026-12-21");
  assert.equal(r.avulsos.length, 0);
});

test("selos distinguem encarte, app e preço por kg", () => {
  assert.equal(rotuloSeloAssai(oferta()), "Assaí · Site/Encarte");
  assert.equal(rotuloSeloAssai(oferta({ canal: "app", mercado: "assai_app" })), "Assaí · App Meu Assaí");
  assert.match(rotuloOrigemAssai(oferta()), /^Assaí · Site\/Encarte · varejo\/atacado · válido de 18\/12 a 20\/12$/);
  assert.match(rotuloOrigemAssai(oferta({ venda: "kg" })), /preço por kg/);
  assert.match(rotuloOrigemAssai(oferta({ canal: "app", mercado: "assai_app" })), /preço do app/);
});

test("casa com o catálogo só quando as guardas permitem", () => {
  const catalogo = [
    { id: "arroz", nome: "Arroz Branco Brilhante Tipo 1 Pacote 1kg", quantidade: 1, unidade: "kg", ofertas: [{ mercado: "veneza", preco: 499 }] },
    { id: "feijao", nome: "Feijão Preto Kicaldo Tipo 1 Pacote 1kg", quantidade: 1, unidade: "kg", ofertas: [{ mercado: "veneza", preco: 799 }] },
  ];
  const itens = [
    { id: "assai:1", nome: "ARROZ BRANCO TIPO 1 BRILHANTE PACOTE 1KG", ofertas: [oferta()] },
    { id: "assai:2", nome: "BACALHAU DESFIADO 1KG", ofertas: [oferta({ preco: 3990 })] },
  ];
  const r = anexarAssai(catalogo, itens, "2026-12-20");
  assert.equal(r.casadas, 1);
  assert.equal(catalogo[0].ofertas.filter(ehOfertaAssai).length, 1);
  assert.equal(catalogo[1].ofertas.filter(ehOfertaAssai).length, 0);
  assert.deepEqual(r.avulsos.map((p) => p.id), ["assai:2"]);
});

test("não mistura feijão com arroz e respeita o anti-outlier", () => {
  const catalogo = [
    { id: "feijao", nome: "Feijão Carioca Kicaldo Tipo 1 Pacote 1kg", quantidade: 1, unidade: "kg", ofertas: [{ mercado: "veneza", preco: 799 }] },
    { id: "arroz", nome: "Arroz Branco Tipo 1 Pacote 5kg", quantidade: 5, unidade: "kg", ofertas: [{ mercado: "veneza", preco: 2500 }] },
  ];
  const itens = [
    { id: "assai:f", nome: "FEIJAO PRETO TIPO 1 PACOTE 1KG", ofertas: [oferta({ preco: 699 })] },
    { id: "assai:a", nome: "ARROZ BRANCO TIPO 1 PACOTE 5KG", ofertas: [oferta({ preco: 25000 })] },
  ];
  const r = anexarAssai(catalogo, itens, "2026-12-20");
  assert.equal(r.casadas, 0);
  assert.equal(r.avulsos.length, 2);
});

test("mercados do Assaí aparecem com os dois canais", () => {
  const mercados = mercadosAssaiComOferta([{ ofertas: [oferta()] }], "2026-12-20");
  assert.deepEqual(mercados.map((m) => m.nome), ["Assaí (Site/Encarte)", "Assaí (App Meu Assaí)"]);
});

test("recorte real de 21/12 tem ofertas do Assaí com validade", () => {
  const doc = JSON.parse(readFileSync(new URL("./fixtures/catalogo/precos.json", import.meta.url), "utf8"));
  const assai = doc.produtos.filter((p) => p.assai);
  assert.ok(assai.length > 0);
  for (const p of assai) {
    for (const o of p.ofertas) {
      assert.ok(o.preco > 0);
      assert.ok(["encarte", "app"].includes(o.canal));
      assert.match(o.valido_ate, /^\d{4}-\d{2}-\d{2}$/);
    }
  }
  assert.ok(doc.assai.nota_app.includes("cadastro"));
});

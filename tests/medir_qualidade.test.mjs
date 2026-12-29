import test from "node:test";
import assert from "node:assert/strict";
import { descartesDoMenor, medirProdutos } from "../scripts/medir_qualidade.mjs";

const p = (nome, qtd, un, extra = {}) => ({ id: nome, nome, m: { qtd, un }, ofertas: [{ mercado: "nova_era", preco: 1000 }], ...extra });
const medir = (produtos) => { const { exemplos, ...n } = medirProdutos(produtos, (x) => x.m); return n; };

test("medidor: conta cada defeito uma vez em um catálogo de resultado conhecido", () => {
  assert.deepEqual(medir([
    p("Melancia kg", 11, "kg"), // peso da peça como medida
    p("Biscoito Recheado 130g 70 unidades", 9.1, "kg"), // peso x contagem
    p("Barra Protein 45g com 20g de proteína", 0.02, "kg"), // proteína como embalagem
    p("Twix 40g", 0.04, "kg", { id: "ean:1", ean: "1" }), p("Twix Caixa 720g", 0.72, "kg", { id: "ean:1:0.72kg", ean: "1" }), // código dividido
    p("Arroz 5kg", 5, "kg"), p("Sabonete", 1, "un"),
  ]), { peso_do_multiplicador: 1, peso_vezes_contagem: 1, proteina_como_embalagem: 1, codigos_divididos: 1 });
});

test("medidor: catálogo certo dá zero, e produto só de nota não conta", () => {
  assert.deepEqual(medir([p("Arroz 5kg", 5, "kg"), p("Melancia kg", 1, "kg"), p("Cupim kg", 4, "kg", { ofertas: [{ mercado: "x", preco: 1, sefaz: true }] })]),
    { peso_do_multiplicador: 0, peso_vezes_contagem: 0, proteina_como_embalagem: 0, codigos_divididos: 0 });
});

test("medidor: menor preço descartado", () => {
  const duas = (nome, a, b) => ({ nome, ofertas: [{ mercado: "a", preco: a }, { mercado: "b", preco: b }] });
  const produtos = [duas("some", 100, 900), duas("fica", 100, 120), { nome: "uma loja", ofertas: [{ mercado: "a", preco: 5 }] }];
  const r = descartesDoMenor(produtos, (x) => x.ofertas.map((o) => o.preco).filter((v) => x.nome !== "some" || v > 500));
  assert.deepEqual(r, { n: 1, exemplos: ["some"] });
});

// Mesmos casos do tests/test_regras.py: a regra é uma só para coletor e app.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { deduplicarProdutos } from "../js/comum/dedup.js";
import { IDADE_MAXIMA_DIAS, IDADE_MAXIMA_SEMANAL_DIAS, eanValido } from "../js/comum/regras.js";

const casos = JSON.parse(readFileSync(new URL("./fixtures/casos_regras.json", import.meta.url), "utf8"));

for (const c of casos.pares) {
  test(`${c.a} e ${c.b}: ${c.junta ? "um produto" : "dois produtos"}`, () => {
    // No app a junção é entre o catálogo dos sites e as notas fiscais; entre sites, quem junta é o coletor.
    const par = () => [
      { id: "nome:a", nome: c.a, marca: c.marca, quantidade: c.q, unidade: c.u, ofertas: [{ mercado: "nova_era", preco: 500 }] },
      { id: "nome:b", nome: c.b, marca: c.marca_b ?? c.marca, quantidade: c.q, unidade: c.u, ofertas: [{ mercado: "loja", preco: 600, sefaz: true, origem: "nota" }] },
    ];
    assert.equal(deduplicarProdutos(par()).produtos.length, c.junta ? 1 : 2);
    assert.equal(deduplicarProdutos(par().reverse()).produtos.length, c.junta ? 1 : 2, "a ordem não muda o resultado");
  });
}

test("código de barras: dígito verificador e códigos internos de loja", () => {
  for (const c of casos.codigos) assert.equal(Boolean(eanValido(c.ean)), c.vale, c.ean);
});

test("limites de idade num lugar só", () => assert.deepEqual([IDADE_MAXIMA_DIAS, IDADE_MAXIMA_SEMANAL_DIAS], [10, 21]));

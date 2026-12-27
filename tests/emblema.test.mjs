import assert from "node:assert/strict";
import test from "node:test";

import { iniciaisDoNome, marcaDoMercado } from "../js/comum/emblema.js";

test("redes conhecidas têm monograma próprio", () => {
  assert.equal(marcaDoMercado({ id: "nova_era", nome: "Super Nova Era" }).letras, "NE");
  assert.equal(marcaDoMercado({ id: "patio_gourmet" }).letras, "PG");
  assert.equal(marcaDoMercado({ id: "atacadao_japiim" }).letras, "AT");
  assert.equal(marcaDoMercado({ redeId: "assai", grupo: "Assaí" }).letras, "AS");
  assert.equal(marcaDoMercado({ id: "amazon", nome: "Amazon" }).letras, "AZ");
});

test("loja sem rede usa as iniciais do nome fantasia", () => {
  assert.equal(iniciaisDoNome("Mercadinho Catarinense"), "CA");
  assert.equal(marcaDoMercado({ nome: "Tupi Supermercado", grupo: "Tupi" }).letras, "TU");
  const a = marcaDoMercado({ grupo: "Matchou" });
  const b = marcaDoMercado({ grupo: "Matchou", nome: "Matchou · Centro" });
  assert.equal(a.cor, b.cor);
});

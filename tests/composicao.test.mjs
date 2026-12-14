import assert from "node:assert/strict";
import test from "node:test";

import { fichaDeProdutoOff, temAlergeno } from "../js/composicao.js";

test("traduz a ficha do Open Food Facts", () => {
  const ficha = fichaDeProdutoOff({
    status: 1,
    product: {
      product_name: "Chocolate EXEMPLO",
      ingredients_text_pt: "açúcar, leite em pó, cacau",
      allergens_tags: ["en:milk", "en:gluten"],
      nutriscore_grade: "e",
      nova_group: 4,
      nutriments: { "energy-kcal_100g": 530, sugars_100g: 50.2 },
    },
  });
  assert.equal(ficha.ingredientes, "açúcar, leite em pó, cacau");
  assert.deepEqual(ficha.alergenos, ["leite", "glúten"]);
  assert.equal(ficha.nutriscore, "e");
  assert.equal(ficha.nova, 4);
  assert.equal(ficha.tabela.kcal, 530);
});

test("produto ausente e nota desconhecida não viram ficha", () => {
  assert.equal(fichaDeProdutoOff({ status: 0 }), null);
  assert.equal(fichaDeProdutoOff({ status: 1, product: { nutriscore_grade: "unknown" } }), null);
});

test("filtro reconhece glúten e leite", () => {
  const ficha = { alergenos: ["leite"], ingredientes: "farinha de trigo" };
  assert.equal(temAlergeno(ficha, "lactose"), true);
  assert.equal(temAlergeno(ficha, "gluten"), false);
  assert.equal(temAlergeno({ alergenos: [], ingredientes: "contém glúten" }, "gluten"), true);
  assert.equal(temAlergeno(null, "gluten"), false);
});

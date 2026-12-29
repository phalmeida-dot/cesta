import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import { apresentar, fichaDeProdutoOff, formatarNutriente, ingredientesRuins, temAlergeno } from "../js/comum/composicao.js";

const OCR = "ANUTRICIONAL: Porc\uFFFDo de 30 g (3 biscoitos): Vator energetico 145 kcal = oidratos. Fabricado por: MONDELE28, Zona Rural, km51. CONTEM DERIVADOS DE TRIGO E SOJA. CEVADA, AVEIA E CENTEIO CONTEM GLUTEN. CEANONIO FOUICE POACUGRINVE";

test("traduz a ficha do Open Food Facts", () => {
  const ficha = fichaDeProdutoOff({
    status: 1,
    product: {
      product_name: "Chocolate EXEMPLO",
      ingredients_text_pt: "açúcar, leite em pó, cacau",
      allergens_tags: ["en:milk", "en:gluten"],
      nutriscore_grade: "e",
      nova_group: 4,
      nutriments: { "energy-kcal_100g": 530, sugars_100g: 50.2, "saturated-fat_100g": 16.67, sodium_100g: 0.6 },
    },
  });
  assert.equal(ficha.ingredientes, "Açúcar, leite em pó, cacau");
  assert.deepEqual(ficha.alergenos, ["leite", "glúten"]);
  assert.equal(ficha.nutriscore, "e");
  assert.equal(ficha.nova, 4);
  assert.equal(ficha.tabela.kcal, 530);
  assert.equal(formatarNutriente("kcal", 453.33), "453 kcal");
  assert.equal(formatarNutriente("gordura", 16.67), "16,7 g");
  assert.equal(formatarNutriente("sodio", 600), "600 mg");
});

test("ocr do rótulo não vira lista de ingredientes e ainda acusa glúten", () => {
  assert.equal(ingredientesRuins(OCR), true);
  const ficha = fichaDeProdutoOff({
    status: 1,
    product: {
      product_name: "Biscoito",
      ingredients_text: OCR,
      ingredients_tags: ["en:ANUTRICIONAL"],
      serving_size: "30 g",
      nutriments: {
        "energy-kcal_100g": 453.333,
        fat_100g: 19,
        carbohydrates_100g: 66.666,
        sugars_100g: 36.666,
        "added-sugars_100g": 36.666,
        proteins_100g: 5,
        "energy-kcal_serving": 136,
        carbohydrates_serving: 20,
        sugars_serving: 11,
        proteins_serving: 1.5,
        fat_serving: 5.7,
      },
    },
  });
  const vista = apresentar(ficha);
  assert.equal(vista.ingredientes, "");
  assert.equal(vista.ingredientesRuins, true);
  assert.ok(vista.rotulo.some((item) => item.nome === "glúten"));
  assert.ok(vista.rotulo.some((item) => item.nome === "trigo"));
  assert.equal(vista.linhas[0].cem, "453 kcal");
  assert.equal(vista.linhas.find((linha) => linha.chave === "gordura").cem, "19 g");
  assert.ok(vista.altoEm.includes("açúcar"));
  assert.equal(vista.porcao, "30 g");
  assert.equal(temAlergeno(ficha, "gluten"), true);
});

test("prefere o texto em português e conserta o encoding", () => {
  const ficha = fichaDeProdutoOff({
    status: 1,
    product: {
      ingredients_text: "SUGAR, COCOA BUTTER, MILK",
      ingredients_text_pt: "AÃ§Ãºcar, manteiga de cacau e leite.",
    },
  });
  assert.equal(ficha.ingredientes, "Açúcar, manteiga de cacau e leite.");
  const vista = apresentar(ficha);
  assert.equal(vista.ingredientesRuins, false);
  assert.ok(vista.trechos.some((trecho) => trecho.marca && /leite/i.test(trecho.texto)));
});

test("produto ausente e nota desconhecida não viram ficha", () => {
  assert.equal(fichaDeProdutoOff({ status: 0 }), null);
  assert.equal(fichaDeProdutoOff({ status: 1, product: { nutriscore_grade: "unknown" } }), null);
});

test("filtro reconhece glúten e leite", () => {
  const ficha = { alergenos: ["leite"], ingredientes: "farinha de trigo" };
  assert.equal(temAlergeno(ficha, "lactose"), true);
  assert.equal(temAlergeno(ficha, "gluten"), true);
  assert.equal(temAlergeno({ alergenos: [], ingredientes: "contém glúten" }, "gluten"), true);
  assert.equal(temAlergeno(null, "gluten"), false);
});

test("o biscoito Oreo gravado esconde o ocr e mostra a tabela", () => {
  const cache = JSON.parse(readFileSync(new URL("./fixtures/catalogo/composicao.json", import.meta.url), "utf8"));
  const ficha = cache.itens["7622300830151"];
  assert.ok(ficha, "oreo ainda não está no cache");
  const vista = apresentar(ficha);
  assert.equal(vista.ingredientes, "");
  assert.match(vista.linhas[0].cem, /^453 kcal$/);
  assert.equal(vista.ingredientesRuins, true);
});

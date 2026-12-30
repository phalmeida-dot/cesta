import test from "node:test";
import assert from "node:assert/strict";
import { classificar, variantesBr } from "../integrations/marvin-cesta-ofertas/logica.mjs";

const cadastro = {
  proprietarios: [{ id: "raphael", whatsapp: "5592999990001", lids: ["lid-raphael"] }],
  lojas: [{ id: "piloto", whatsapp: "5592985875287", lids: [] }],
};

test("loja: silêncio e não segue ao agente", () => {
  const d = classificar({ senderId: "559285875287", content: "oferta", media: [{ path: "a.jpg" }] }, {}, cadastro);
  assert.equal(d.acao, "loja");
  assert.equal(d.silenciar, true);
});

test("nono dígito e LID da loja", () => {
  assert.ok(variantesBr("5592985875287").includes("559285875287"));
  const d = classificar({ senderId: "5592985875287", content: "foto", media: [{ path: "a.jpg" }] }, {}, cadastro);
  assert.equal(d.acao, "loja");
});

test("mensagem normal do Raphael segue", () => {
  const d = classificar({ senderId: "5592999990001", content: "bom dia", media: [{ path: "familia.jpg" }] }, {}, cadastro);
  assert.equal(d.acao, "seguir");
  assert.equal(d.silenciar, false);
});

test("Raphael com #cesta entra na fila", () => {
  const d = classificar({ senderId: "5592999990001", content: "#cesta assai", media: [{ path: "e.jpg" }] }, {}, cadastro);
  assert.equal(d.acao, "dono-oferta");
  assert.equal(d.fila, true);
});

test("encaminhamento sem legenda não sequestra foto", () => {
  const d = classificar({ senderId: "5592999990001", content: "", media: [{ path: "e.jpg" }], metadata: { forwarded: true } }, {}, cadastro);
  assert.equal(d.acao, "seguir");
});

import test from "node:test";
import assert from "node:assert/strict";
import { anexarEncartes, ofertaEncartesVigente } from "../js/comum/encartes.js";
import { soPrecosValidos } from "../js/v3/nucleo.js";

test("oferta vencida some no dia seguinte em Manaus", () => {
  const o = { produto: "Arroz", preco: 1999, validade: { ate: "2026-12-30" } };
  assert.equal(ofertaEncartesVigente(o, "2026-12-30"), true);
  assert.equal(ofertaEncartesVigente(o, "2026-12-31"), false);
});

test("produto só de encarte entra no catálogo e a busca o encontra", () => {
  const doc = { ofertas: [{ id: "x", rede: "DB", unidades: ["Hiper DB"], produto: "Farinha Uarini 1kg", preco: 899, condicoes: "", origem: "https://exemplo/db.pdf", validade: { ate: "2026-12-31" }, selos: ["Encarte"] }] };
  const r = anexarEncartes([], doc, "2026-12-30", []);
  assert.equal(r.avulsos.length, 1);
  assert.equal(r.avulsos[0].nome, "Farinha Uarini 1kg");
  assert.equal(r.avulsos[0].ofertas[0].preco, 899);
});

test("não duplica oferta do Assaí já lida pelo coletor antigo", () => {
  const assai = [{ nome: "VENTILADOR", ofertas: [{ preco: 9590 }] }];
  const doc = { ofertas: [{ rede: "Assaí", produto: "VENTILADOR", preco: 9590, unidades: ["Assaí"], validade: { ate: "2026-12-31" }, selos: ["Encarte"] }] };
  const r = anexarEncartes([], doc, "2026-12-30", assai);
  assert.equal(r.puladas, 1);
  assert.equal(r.avulsos.length, 0);
});

test("índice offline descarta encarte vencido", () => {
  const p = [["Farinha", "", 1, "kg", "", [0, 899, 0]]];
  const x = { "0:0": ["", "2026-12-30"] };
  assert.deepEqual(soPrecosValidos(p, { dias: ["2026-12-30"], hoje: "2026-12-31", x })[0][5], []);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { calcularQuedas } from "../js/comum/radar.js";

const series = {
  dias: ["2026-12-18", "2026-12-19", "2026-12-20"],
  series: {
    caiu: { nova_era: [["2026-12-18", 1000], ["2026-12-19", 1000], ["2026-12-20", 800]] },
    subiu: { nova_era: [["2026-12-19", 800], ["2026-12-20", 900]] },
    trocou: { patio_gourmet: [["2026-12-19", 1500], ["2026-12-20", 1400]] },
    absurdo: { veneza: [["2026-12-19", 5000], ["2026-12-20", 500]] },
    pequeno: { veneza: [["2026-12-19", 1000], ["2026-12-20", 990]] },
    voltou: { atacadao_japiim: [["2026-12-18", 1000], ["2026-12-19", 1200], ["2026-12-20", 1050]] },
  },
};
const porId = new Map([
  ["caiu", { id: "caiu", nome: "Caiu", ofertas: [{ mercado: "nova_era", preco: 800 }] }],
  ["subiu", { id: "subiu", nome: "Subiu", ofertas: [{ mercado: "nova_era", preco: 900 }] }],
  ["trocou", { id: "trocou", nome: "Trocou", ofertas: [{ mercado: "patio_gourmet", preco: 1400 }] }],
  ["absurdo", { id: "absurdo", nome: "Absurdo", ofertas: [{ mercado: "veneza", preco: 500 }] }],
  ["pequeno", { id: "pequeno", nome: "Pequeno", ofertas: [{ mercado: "veneza", preco: 990 }] }],
  ["voltou", { id: "voltou", nome: "Voltou", ofertas: [{ mercado: "atacadao_japiim", preco: 1050 }] }],
]);

test("radar detecta queda real no mesmo mercado", () => {
  const q = calcularQuedas(series, porId);
  const caiu = q.find((x) => x.id === "caiu");
  assert.ok(caiu);
  assert.equal(caiu.anterior, 1000);
  assert.equal(caiu.atual, 800);
  assert.equal(Math.round(caiu.pct), 20);
  assert.equal(caiu.mercado, "nova_era");
  assert.equal(caiu.diaAnterior, "2026-12-19");
  assert.equal(caiu.dia, "2026-12-20");
});

test("radar ignora altas, quedas mínimas e quedas absurdas", () => {
  const ids = calcularQuedas(series, porId).map((x) => x.id);
  assert.equal(ids.includes("subiu"), false);
  assert.equal(ids.includes("pequeno"), false);
  assert.equal(ids.includes("absurdo"), false);
});

test("radar não acusa queda se o preço atual do catálogo mudou", () => {
  const outro = new Map(porId);
  outro.set("caiu", { id: "caiu", nome: "Caiu", ofertas: [{ mercado: "nova_era", preco: 950 }] });
  assert.equal(calcularQuedas(series, outro).some((x) => x.id === "caiu"), false);
});

test("série real do recorte de 21/12 gera quedas coerentes", () => {
  const doc = JSON.parse(readFileSync(new URL("./fixtures/catalogo/historico/series_mercados.json", import.meta.url), "utf8"));
  const precos = JSON.parse(readFileSync(new URL("./fixtures/catalogo/precos.json", import.meta.url), "utf8"));
  const mapa = new Map(precos.produtos.map((p) => [p.id, p]));
  const q = calcularQuedas(doc, mapa);
  assert.ok(doc.dias.length >= 5);
  assert.ok(q.length > 0);
  for (const x of q) {
    assert.ok(x.atual < x.anterior);
    assert.ok(x.pct >= 3 && x.pct <= 60);
    assert.ok(x.produto.ofertas.some((o) => o.mercado === x.mercado && o.preco === x.atual));
  }
});

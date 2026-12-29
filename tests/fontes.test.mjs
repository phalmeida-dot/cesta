import assert from "node:assert/strict";
import test from "node:test";

import { horasDaNota, resultadosConfiaveis } from "../js/comum/sefaz.js";
import { ofertasAmazonCompativeis } from "../js/comum/amazon.js";
import { quedaPercentual } from "../js/comum/historico.js";

test("idade da nota fiscal", () => {
  assert.equal(Math.round(horasDaNota("Há 2 dias 3 h 0 min")), 51);
  assert.ok(horasDaNota("Há 5 h") < 24);
});

const nota = (estabelecimento, preco, ha, descricao = "ARROZ 5KG") => ({ descricao, preco, ha, estabelecimento });
test("notas de 6 a 12 dias: a trava continua ligada, ração sai e só o que está no prazo conta", () => {
  const item = {
    busca: "arroz 5kg",
    resultados: [
      nota("A", 25.9, "Há 6 dia(s) 3 h"), nota("B", 26.4, "Há 7 dia(s) 2 h"), nota("C", 27, "Há 9 dia(s) 1 h"),
      nota("D", 4.5, "Há 6 dia(s)", "RACAO DE CACHORRO"), nota("E", 0.5, "Há 6 dia(s) 1 h"), nota("F", 24, "Há 12 dia(s)"),
    ],
  };
  const r = resultadosConfiaveis(item, "arroz 5kg");
  assert.deepEqual(r.visiveis.map((x) => x.estabelecimento), ["A", "B", "C"]);
  assert.deepEqual(r.antigas.map((x) => x.estabelecimento), ["F"], "fora do prazo aparece só como preço antigo");
  assert.deepEqual(r.descartes, { pet: 1, faixa: 1, antiga: 1 });
  assert.equal(r.mediana, 26.4);
});

test("com menos de 3 lojas não há mediana, mas ração sai do mesmo jeito; garrafa PET fica", () => {
  const r = resultadosConfiaveis({ busca: "óleo de soja 900ml", resultados: [
    nota("A", 7.9, "Há 6 dia(s)", "OLEO SOJA SOYA PET 900ML"), nota("B", 30, "Há 6 dia(s)", "OLEO SOJA CX"), nota("C", 5, "Há 6 dia(s)", "RACAO GATO OLEO"),
  ] });
  assert.deepEqual(r.visiveis.map((x) => x.estabelecimento), ["A", "B"]);
});

test("amazon fica no peso da busca", () => {
  const item = {
    busca: "feijão 1kg",
    resultados: [
      { titulo: "Feijão EXEMPLO pacote 1kg", preco: 8.5, url: "https://www.amazon.com.br/dp/B000000001" },
      { titulo: "Combo feijão 10kg", preco: 72, url: "https://www.amazon.com.br/dp/B000000002" },
    ],
  };
  const ofertas = ofertasAmazonCompativeis(item);
  assert.equal(ofertas.length, 1);
  assert.equal(ofertas[0].preco, 8.5);
  assert.ok(Math.abs(ofertas[0].porBase - 8.5) < 0.01);
});

test("selo de queda só com base de 7 dias", () => {
  const hoje = new Date("2026-12-13T12:00:00Z");
  assert.equal(quedaPercentual([{ dia: "2026-12-13", preco: 1000 }], 800, hoje), null);
  assert.equal(quedaPercentual([{ dia: "2026-12-06", preco: 1000 }], 800, hoje), 20);
});

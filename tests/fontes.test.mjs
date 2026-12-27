import assert from "node:assert/strict";
import test from "node:test";

import { horasDaNota, resultadosConfiaveis } from "../js/comum/sefaz.js";
import { ofertasAmazonCompativeis } from "../js/comum/amazon.js";
import { quedaPercentual } from "../js/historico.js";

test("idade da nota fiscal", () => {
  assert.equal(Math.round(horasDaNota("Há 2 dias 3 h 0 min")), 51);
  assert.ok(horasDaNota("Há 5 h") < 24);
});

test("esconde nota velha, ração e preço fora do padrão", () => {
  const item = {
    busca: "arroz 5kg",
    resultados: [
      { descricao: "ARROZ 5KG", preco: 25.9, ha: "Há 3 h", estabelecimento: "A" },
      { descricao: "ARROZ 5KG", preco: 26.4, ha: "Há 1 dia 2 h", estabelecimento: "B" },
      { descricao: "RACAO DE CACHORRO", preco: 4.5, ha: "Há 2 h", estabelecimento: "C" },
      { descricao: "ARROZ 5KG", preco: 0.5, ha: "Há 1 h", estabelecimento: "D" },
    ],
  };
  const resumo = resultadosConfiaveis(item, "arroz 5kg");
  assert.deepEqual(resumo.visiveis.map((r) => r.estabelecimento), ["A"]);
  assert.ok(resumo.ocultos >= 3);
  assert.equal(resumo.mediana, 25.9);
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

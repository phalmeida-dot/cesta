import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { basico, casaNotaComProduto, anexarOfertas, prepararNotas } from "../js/comum/sefaz.js";
import { anexarAmazon } from "../js/comum/amazon.js";
import { rotuloNaoCita } from "../js/composicao.js";
import { quedaPercentual, formatarDiaBr } from "../js/historico.js";
import { divisaoInteligente } from "../js/lista.js";

test("feijão carioca não casa com feijão preto", () => {
  const feijaoPreto = {
    id: "ean:1",
    nome: "Feijão Preto Tio João Embalagem 1kg",
    quantidade: 1,
    unidade: "kg",
    ofertas: [{ mercado: "patio_gourmet", preco: 999 }],
  };
  assert.equal(casaNotaComProduto("FEIJAO CARIOCA N1 1KG", feijaoPreto, 650), false);
});

test("sal 1kg não casa com bacalhau com flor de sal", () => {
  const bacalhau = {
    id: "ean:2",
    nome: "Bacalhau Riberalves Mohua Flor Sal Lombo 1kg",
    quantidade: 1,
    unidade: "kg",
    ofertas: [{ mercado: "patio_gourmet", preco: 34999 }],
  };
  assert.equal(basico(bacalhau.nome), "bacalhau");
  assert.equal(casaNotaComProduto("SAL 1KG", bacalhau, 150), false);
});

test("arroz branco na Amazon não casa com arroz parboilizado", () => {
  const parb = {
    id: "ean:3",
    nome: "Arroz Parboilizado MEU BIJU Tipo 1 Pacote 5kg",
    quantidade: 5,
    unidade: "kg",
    ofertas: [{ mercado: "nova_era", preco: 3659 }],
  };
  assert.equal(casaNotaComProduto("Arroz Branco Meu Biju Tipo 1 5kg", parb, 3290), false);
});

test("filtro 'Rótulo não cita glúten' rejeita produto sem ingredientes (Pirulin)", () => {
  const pirulin = { nome: "En Lata", ingredientes: "", alergenos: [] };
  assert.equal(rotuloNaoCita(pirulin, "gluten"), false);
  const seguro = { nome: "Arroz", ingredientes: "Arroz tipo 1 beneficiado.", alergenos: [] };
  assert.equal(rotuloNaoCita(seguro, "gluten"), true);
  for (const ingredientes of ["Água, malte, lúpulo e levedura."]) assert.equal(rotuloNaoCita({ nome: "x", ingredientes, alergenos: [] }, "gluten"), false, ingredientes);
  for (const ingredientes of ["Manteiga, sal, soro.", "Creme pasteurizado, fermento lácteo e sal."]) assert.equal(rotuloNaoCita({ nome: "x", ingredientes, alergenos: [] }, "lactose"), false, ingredientes);
  const comTrigo = { nome: "Biscoito", ingredientes: "Farinha de trigo enriquecida com ferro.", alergenos: [] };
  assert.equal(rotuloNaoCita(comTrigo, "gluten"), false);
});

test("quedaPercentual ignora outliers acima de 60% e formata dia em dd/mm", () => {
  const serie = [{ dia: "2026-12-13", preco: 1000 }];
  assert.equal(quedaPercentual(serie, 900, new Date("2026-12-20T16:00:00Z")), 10);
  assert.equal(quedaPercentual(serie, 200, new Date("2026-12-20T16:00:00Z")), null);
  assert.equal(formatarDiaBr("2026-12-13"), "13/12");
});

test("divisaoInteligente calcula economia real em 2 mercados", () => {
  const p1 = { id: "p1", nome: "Arroz", ofertas: [{ mercado: "m1", preco: 2000 }, { mercado: "m2", preco: 3000 }] };
  const p2 = { id: "p2", nome: "Feijão", ofertas: [{ mercado: "m1", preco: 1500 }, { mercado: "m2", preco: 800 }] };
  const porId = new Map([["p1", p1], ["p2", p2]]);
  const mercados = [{ id: "m1", nome: "M1" }, { id: "m2", nome: "M2" }];
  const div = divisaoInteligente([{ id: "p1", qtd: 1 }, { id: "p2", qtd: 1 }], porId, mercados);
  assert.ok(div);
  assert.equal(div.total, 2800);
  assert.equal(div.economiaVsUnico, 700);
  assert.equal(div.itensA.length, 1);
  assert.equal(div.itensB.length, 1);
});

test("anexarAmazon + anexarOfertas no recorte do catálogo é rápido (<300ms) e não contamina feijão/bacalhau", () => {
  const precos = JSON.parse(fs.readFileSync("tests/fixtures/catalogo/precos.json", "utf-8"));
  const amazon = JSON.parse(fs.readFileSync("tests/fixtures/catalogo/amazon.json", "utf-8"));
  const sefaz = JSON.parse(fs.readFileSync("tests/fixtures/catalogo/buscapreco.json", "utf-8"));
  // Melhor de três: outros testes rodam ao mesmo tempo e atrapalham uma medida só.
  let produtos, dt = Infinity;
  for (let i = 0; i < 3; i += 1) {
    produtos = precos.produtos.map((p) => ({ ...p, ofertas: p.ofertas.map((o) => ({ ...o })) }));
    const t0 = performance.now();
    const prep = prepararNotas(sefaz);
    anexarOfertas(produtos, prep.mercados);
    anexarAmazon(produtos, amazon);
    dt = Math.min(dt, performance.now() - t0);
  }
  assert.ok(dt < 300, `esperado <300ms, levou ${dt.toFixed(1)}ms`);
  const feijao = produtos.find((p) => /feij[aã]o preto tio jo[aã]o.*1kg/i.test(p.nome));
  if (feijao) {
    assert.equal(feijao.ofertas.some((o) => o.sefaz && /carioca/i.test(o.descricao || "")), false);
  }
  const bac = produtos.find((p) => /bacalhau.*mohua.*1kg/i.test(p.nome));
  if (bac) {
    assert.equal(bac.ofertas.some((o) => o.sefaz && o.preco < 5000), false);
  }
});

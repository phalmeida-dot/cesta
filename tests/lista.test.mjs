import assert from "node:assert/strict";
import test from "node:test";

import { compararCesta } from "../js/lista.js";

test("lista completa e parcial não se misturam no ranking", () => {
  const porId = new Map([
    ["a", { nome: "Arroz", ofertas: [{ mercado: "loja", preco: 1000 }, { mercado: "nota", preco: 800 }] }],
    ["b", { nome: "Feijão", ofertas: [{ mercado: "loja", preco: 700 }] }],
  ]);
  const mercados = [
    { id: "loja", nome: "Loja" },
    { id: "nota", nome: "Nota" },
  ];
  const conta = compararCesta(
    [
      { id: "a", qtd: 1 },
      { id: "b", qtd: 1 },
    ],
    porId,
    mercados,
  );
  assert.equal(conta.totalItens, 1500);
  assert.equal(conta.completos.length, 1);
  assert.equal(conta.completos[0].mercado.id, "loja");
  assert.equal(conta.completos[0].total, 1700);
  assert.equal(conta.parciais.length, 1);
  assert.equal(conta.parciais[0].encontrados, 1);
  assert.deepEqual(conta.parciais[0].faltando, ["Feijão"]);
  assert.equal(conta.parciais[0].total, 800);
});

test("ignorar online tira a Amazon da conta", () => {
  const porId = new Map([
    ["a", { nome: "Arroz", ofertas: [{ mercado: "loja", preco: 1000 }, { mercado: "amazon", preco: 500, amazon: true }] }],
  ]);
  const mercados = [
    { id: "loja", nome: "Loja" },
    { id: "amazon", nome: "Amazon", online: true },
  ];
  const com = compararCesta([{ id: "a", qtd: 1 }], porId, mercados, false);
  const sem = compararCesta([{ id: "a", qtd: 1 }], porId, mercados, true);
  assert.equal(com.totalItens, 500);
  assert.equal(sem.totalItens, 1000);
  assert.equal(sem.completos.some((linha) => linha.mercado.id === "amazon"), false);
});

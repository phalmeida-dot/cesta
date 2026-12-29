// Os mesmos casos passam pelo coletor em tests/test_normalizar.py.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { conferirCaixas, corrigirMedidas, grupoDoNome, lerMedida, medidaDoProduto } from "../js/comum/medida.js";

const casos = JSON.parse(readFileSync(new URL("./fixtures/casos_medida.json", import.meta.url), "utf8"));

test("casos fixos de medida: ao menos 30, com 10 que já estavam certos", () => {
  assert.ok(casos.length >= 30 && casos.filter((c) => c.certo_na_v321).length >= 10);
});
for (const { nome, qtd, un, certo_na_v321: _, ...extra } of casos) test("medida: " + nome, () => {
  const m = lerMedida(nome);
  if (qtd == null) { assert.equal(m, null); return; }
  assert.ok(m, "sem medida");
  assert.ok(Math.abs(m.qtd - qtd) < 1e-4, `${m.qtd} no lugar de ${qtd}`);
  assert.equal(m.un, un);
  for (const k of ["granel", "incerta", "contagem", "caixa"]) assert.equal(m[k] || undefined, extra[k], k);
});

test("peso médio da peça não vira embalagem; catálogo novo guarda em peso_peca", () => {
  assert.deepEqual(medidaDoProduto({ nome: "Melancia REG kg", quantidade: 11, unidade: "kg" }, true), { qtd: 1, un: "kg", granel: true, peca: 11 });
  assert.deepEqual(medidaDoProduto({ nome: "Ave Fiesta Temperada Seara Congelada", quantidade: 3, unidade: "kg" }, true), { qtd: 1, un: "kg", granel: true, peca: 3 });
  assert.deepEqual(medidaDoProduto({ nome: "Melancia REG kg", quantidade: 1, unidade: "kg", peso_peca: 11 }), { qtd: 1, un: "kg", granel: true, peca: 11 });
  assert.deepEqual(medidaDoProduto({ nome: "Xarope de Maçã Verde MONIN 700", quantidade: 0.7, unidade: "l" }, true), { qtd: 0.7, un: "l" });
});

const prod = (nome, preco, extra = {}) => ({ id: "ean:" + Math.random(), nome, ofertas: [{ mercado: "a", preco }], ...extra });
test("caixa com preço de um pacote vale a medida do pacote; sem grupo, fica sem preço por kg", () => {
  const p = [prod("Biscoito Passatempo Recheado Chocolate 70x130g", 409), prod("Biscoito Passatempo Morango 130g", 399), prod("Biscoito Passatempo Leite 130g", 419), prod("Biscoito Passatempo Mini 100g", 350),
    prod("Goma de Tapioca Akio 20x500g", 9000), prod("Goma de Mascar Trident 8g", 299), prod("Goma de Mascar Mentos 8g", 299), prod("Goma de Mascar Big 8g", 299)];
  const [passatempo, , , , tapioca] = corrigirMedidas(p);
  assert.equal(passatempo.quantidade, 0.13);
  assert.equal(passatempo.medida.incerta, true);
  assert.equal(tapioca.quantidade, 10);
  assert.equal(tapioca.medida.incerta, true, "goma de mascar não serve de comparação");
  assert.notEqual(grupoDoNome("Goma de Tapioca"), grupoDoNome("Goma de Mascar"));
  const caixa = conferirCaixas([prod("Biscoito Passatempo 70x130g", 28000, { quantidade: 9.1, unidade: "kg", medida: { qtd: 9.1, un: "kg", caixa: 70 } }), ...p.slice(1, 4)])[0];
  assert.equal(caixa.quantidade, 9.1);
  assert.ok(!caixa.medida.incerta);
});

test("código dividido só pela medida errada volta a ser um produto; caixa e unidade continuam separadas", () => {
  const r = corrigirMedidas([
    { id: "ean:1:49.215l", ean: "1", nome: "Cachaça Tradicional 51 Garrafa 965ml", quantidade: 49.215, unidade: "l", ofertas: [{ mercado: "a", preco: 1549 }] },
    { id: "ean:1:0.965l", ean: "1", nome: "Cachaça 51 965ml", quantidade: 0.965, unidade: "l", ofertas: [{ mercado: "b", preco: 1499 }] },
    { id: "ean:2:0.04kg", ean: "2", nome: "Chocolate 5 Star 40g", quantidade: 0.04, unidade: "kg", ofertas: [{ mercado: "a", preco: 379 }] },
    { id: "ean:2:0.72kg", ean: "2", nome: "Chocolate 5 Star caixa com 18 unidades de 40g", quantidade: 0.72, unidade: "kg", ofertas: [{ mercado: "a", preco: 5990 }] },
  ], true);
  assert.deepEqual(r.map((p) => p.id), ["ean:1", "ean:2:0.04kg", "ean:2:0.72kg"]);
  assert.equal(r[0].ofertas.length, 2);
});

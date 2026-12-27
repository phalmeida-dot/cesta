import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { criarIndice, buscar, relevancia } from "../js/comum/busca.js";
import { anexarOfertas, avulsosDasNotas, prepararNotas } from "../js/comum/sefaz.js";
import { anexarAmazon } from "../js/comum/amazon.js";
import { aplicarSefazAberto } from "../js/comum/sefaz_aberto.js";
import { separarAssai, anexarAssai } from "../js/comum/assai.js";
import { decodificarEntidades } from "../js/comum/formato.js";
import { deduplicarProdutos, chaveCanonica, medidaCanonica } from "../js/comum/dedup.js";
import { criarDicionario, separarPalavrasColadas } from "../js/comum/palavras_coladas.js";
import { ITENS_CESTA_BASICA, escolherItemCesta, montarCestaBasicaCompleta } from "../js/comum/cesta_basica.js";

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => JSON.parse(fs.readFileSync(path.join(raiz, "tests/fixtures/catalogo", f), "utf8"));
const nota = (mercado, preco) => ({ mercado, preco, sefaz: true, origem: "nota" });
const site = (mercado, preco) => ({ mercado, preco });

function montar(dedup) {
  const doc = ler("precos.json");
  for (const p of doc.produtos) p.nome = decodificarEntidades(p.nome);
  const sep = separarAssai(doc.produtos);
  const dic = criarDicionario(sep.catalogo.map((p) => p.nome));
  const assaiItens = sep.assai.map((i) => ({ ...i, nome: separarPalavrasColadas(i.nome, dic) }));
  const base = sep.catalogo.map((p) => ({ ...p, ofertas: [...p.ofertas] }));
  const notas = prepararNotas(ler("buscapreco.json"));
  anexarOfertas(base, notas.mercados);
  const comNotas = [...base, ...avulsosDasNotas(notas.mercados)];
  const comAmazon = [...comNotas, ...anexarAmazon(comNotas, ler("amazon.json"))];
  const assai = anexarAssai(comAmazon, assaiItens);
  const extra = aplicarSefazAberto([...comAmazon, ...assai.avulsos], ler("sefaz_aberto.json"));
  const todos = [...comAmazon, ...assai.avulsos, ...extra.novos];
  return { antes: todos, produtos: dedup ? deduplicarProdutos(todos).produtos : todos, assaiItens };
}

test("chave canônica junta variações de descrição e separa medidas diferentes", () => {
  assert.equal(chaveCanonica({ nome: "ARROZ PARB TIO JOAO 5KG TP1" }), chaveCanonica({ nome: "Arroz Parboilizado Tio João T1 5kg" }));
  assert.equal(chaveCanonica({ nome: "Leite Liq Uht Integral Elegê 1L" }), chaveCanonica({ nome: "Leite Longa Vida Elegê Integral 1L" }));
  assert.notEqual(chaveCanonica({ nome: "Feijão Carioca Dona de 500g" }), chaveCanonica({ nome: "Feijão Carioca Dona de 1kg" }));
  assert.notEqual(chaveCanonica({ nome: "Leite em Pó Integral Italac 400g" }), chaveCanonica({ nome: "Leite Integral Italac 1L" }));
  assert.deepEqual(medidaCanonica({ nome: "Feijao Carioca Kaldinho 1kg - 1x1kg" }), { q: 1, u: "kg" });
});

test("variações de nota da SEFAZ viram um card só com todas as lojas", () => {
  const r = deduplicarProdutos([
    { id: "a", nome: "Leite Integral Frimesa 1l", ofertas: [nota("l1", 569)], avulso: true },
    { id: "b", nome: "Leite Liq Integral Frimesa 1L", ofertas: [nota("l2", 579)], avulso: true },
    { id: "c", nome: "Leite UHT Integral Frimesa 1 Litro", ofertas: [nota("l3", 589)], avulso: true },
  ]);
  assert.equal(r.produtos.length, 1);
  assert.equal(r.produtos[0].ofertas.length, 3);
});

test("nota da SEFAZ entra no card do catálogo equivalente em vez de virar card repetido", () => {
  const r = deduplicarProdutos([
    { id: "cat", nome: "Feijão Carioca Kaldinho Tipo 1 1kg", ean: "123", ofertas: [site("atacadao", 650), site("novaera", 699)] },
    { id: "n", nome: "Feijao Carioca Kaldinho 1kg", ofertas: [nota("lj1", 600), nota("lj2", 620)], avulso: true },
  ]);
  assert.equal(r.produtos.length, 1);
  assert.equal(r.produtos[0].id, "cat");
  assert.equal(r.produtos[0].ofertas.length, 4);
});

test("não junta produtos diferentes: medida, tipo ou preço incompatível", () => {
  const r = deduplicarProdutos([
    { id: "cat", nome: "Café Torrado e Moído 3 CORAÇÕES Tradicional 500g", ofertas: [site("db", 2789)] },
    { id: "n1", nome: "Cafe 3 Coracoes 250g", ofertas: [nota("lj1", 1500)], avulso: true },
    { id: "n2", nome: "Cafe 3 Coracoes Soluvel 500g", ofertas: [nota("lj2", 2500)], avulso: true },
    { id: "n3", nome: "Cafe 3 Coracoes 500g", ofertas: [nota("lj3", 9900)], avulso: true },
    { id: "cat2", nome: "Café Torrado e Moído 3 Corações Tradicional 500g", ofertas: [site("novaera", 2799)] },
  ]);
  assert.equal(r.produtos.length, 5, "catálogo não é juntado entre si e notas diferentes ficam separadas");
});

test("recorte real de 21/12: menos cards e buscas com os mercados do catálogo no topo", () => {
  const semDedup = montar(false).produtos;
  const comDedup = montar(true).produtos;
  assert.ok(comDedup.length < semDedup.length - 50, "deduplicação reduz os cards do recorte (" + semDedup.length + " -> " + comDedup.length + ")");
  const idx = criarIndice(comDedup);
  const ehCatalogo = (p) => !p.avulso;
  const menor = (p) => Math.min(...p.ofertas.map((o) => o.preco));
  for (const q of ["feijão carioca", "leite integral", "café 500g"]) {
    const r = buscar(idx, q).sort((a, b) => relevancia(a, q) - relevancia(b, q) || Number(Boolean(a.avulso)) - Number(Boolean(b.avulso)) || menor(a) - menor(b));
    const top10 = r.slice(0, 10);
    assert.ok(top10.filter(ehCatalogo).length >= 5, q + ": catálogo aparece no topo");
    const mercados = new Set(top10.flatMap((p) => p.ofertas.filter((o) => !o.sefaz && !o.amazon && !o.assai).map((o) => o.mercado)));
    assert.ok(mercados.size >= 2, q + ": mercados do catálogo presentes " + [...mercados]);
    // nenhum par de cards só de nota com a mesma chave canônica
    const chaves = r.filter((p) => p.avulso && !p.assai && !String(p.id).startsWith("amazon-")).map(chaveCanonica).filter(Boolean);
    assert.equal(new Set(chaves).size, chaves.length, q + ": sem cards de nota repetidos");
  }
});

test("palavras grudadas do encarte do Assaí são separadas", () => {
  const { assaiItens } = montar(true);
  const dic = criarDicionario(separarAssai(ler("precos.json").produtos).catalogo.map((p) => p.nome));
  assert.equal(separarPalavrasColadas("CHESTERCONGELADO PERDIGAO", dic), "CHESTER CONGELADO PERDIGAO");
  assert.equal(separarPalavrasColadas("FILEDEPEITODE FRANGOCONGELADO PERDIGAO", dic), "FILE DE PEITO DE FRANGO CONGELADO PERDIGAO");
  const nomes = assaiItens.map((i) => i.nome.toUpperCase());
  assert.ok(nomes.some((n) => n.includes("CHESTER CONGELADO")));
  assert.ok(!nomes.some((n) => n.includes("CHESTERCONGELADO")));
});

test("cesta básica completa: 26 itens e cada um casa com o produto certo", () => {
  assert.equal(ITENS_CESTA_BASICA.length, 26);
  const { produtos } = montar(true);
  const escolhidos = montarCestaBasicaCompleta(produtos);
  assert.equal(escolhidos.length, 26, "todos os itens encontram produto");
  const esperado = {
    "Carne bovina": /patinho|coxao|alcatra|acem/i,
    Batata: /^batata (portuguesa|inglesa|branca|lavada|escovada|asterix|monalisa)/i,
    Tomate: /^tomate/i,
    "Pão francês": /franc/i,
    Banana: /^banana/i,
    "Queijo mussarela": /mussarela/i,
    "Frango inteiro": /frango inteiro/i,
  };
  const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "");
  for (const { item, produto } of escolhidos) {
    const nome = fold(produto.nome);
    assert.doesNotMatch(nome, /suin|chips|palha|molho|pelad|instantaneo|racao|conserva/i, item.nome + " -> " + produto.nome);
    if (esperado[item.nome]) assert.match(nome, esperado[item.nome], item.nome + " -> " + produto.nome);
  }
  const carne = escolherItemCesta(produtos, ITENS_CESTA_BASICA[0]);
  assert.doesNotMatch(fold(carne.nome), /suin/i);
});

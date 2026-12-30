// Fusão de todas as fontes do Cesta (a mesma que o app antigo fazia no celular a cada abertura).
// Roda em Node no build do GitHub Pages. Reaproveita os módulos puros de js/.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { decodificarEntidades } from "../js/comum/formato.js";
import { separarAssai, anexarAssai, mercadosAssaiComOferta, ehOfertaAssai } from "../js/comum/assai.js";
import { anexarEncartes } from "../js/comum/encartes.js";
import { criarDicionario, separarPalavrasColadas } from "../js/comum/palavras_coladas.js";
import { prepararNotas, anexarOfertas, avulsosDasNotas } from "../js/comum/sefaz.js";
import { anexarAmazon, amazonDisponivel } from "../js/comum/amazon.js";
import { aplicarSefazAberto } from "../js/comum/sefaz_aberto.js";
import { deduplicarProdutos } from "../js/comum/dedup.js";
import { corrigirMedidas } from "../js/comum/medida.js";
import { criarIdentidadeLojas, deduplicarFiliais } from "../js/comum/filiais.js";

export function lerJson(dir, nome, obrigatorio = false) {
  const p = join(dir, nome);
  if (!existsSync(p)) {
    if (obrigatorio) throw new Error(nome + " não existe");
    return null;
  }
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch (e) {
    // JSON corrompido nunca vira catálogo vazio em silêncio
    if (obrigatorio) throw new Error(nome + " inválido: " + e.message);
    console.warn("aviso: " + nome + " inválido, fonte ignorada: " + e.message);
    return null;
  }
}

export function fundir(dir, agora = Date.now(), { estrito = false } = {}) {
  const doc = lerJson(dir, "precos.json", estrito) || { produtos: [], mercados: [] };
  if (Array.isArray(doc.partes) && doc.partes.length) {
    doc.produtos = doc.partes.flatMap((n) => {
      // Parte que falta ou está quebrada para o build: um pedaço do catálogo não some em silêncio.
      const parte = lerJson(join(dir, "partes"), n, true);
      if (!Array.isArray(parte)) throw new Error("partes/" + n + " inválida: esperava uma lista de produtos");
      return parte;
    });
    if (Number.isFinite(doc.total_produtos) && doc.total_produtos !== doc.produtos.length) {
      throw new Error(`catálogo dividido incompleto: ${doc.produtos.length} de ${doc.total_produtos} produtos`);
    }
  }
  doc.produtos = doc.produtos || [];
  for (const p of doc.produtos) {
    if (typeof p?.nome === "string") p.nome = decodificarEntidades(p.nome);
    if (typeof p?.marca === "string") p.marca = decodificarEntidades(p.marca);
  }
  const sep = separarAssai(doc.produtos);
  const dic = criarDicionario(sep.catalogo.map((p) => p.nome));
  const assaiItens = sep.assai.map((it) => ({ ...it, nome: separarPalavrasColadas(it.nome, dic) }));
  // Catálogo sem `medida_versao` foi gravado antes da v3.3, com o peso médio da peça no lugar da medida.
  const base = corrigirMedidas(sep.catalogo.filter((p) => !p.avulso), !(doc.medida_versao >= 2));
  for (const p of base) p.ofertas = (p.ofertas || []).filter((o) => !o.sefaz && !o.amazon && !ehOfertaAssai(o));
  const sefaz = lerJson(dir, "buscapreco.json");
  const amazonDoc = lerJson(dir, "amazon.json");
  const amazon = amazonDisponivel(amazonDoc) ? amazonDoc : null;
  const aberto = lerJson(dir, "sefaz_aberto.json");
  const lojasFisicas = (lerJson(dir, "lojas.json") || {}).lojas || [];
  const prep = prepararNotas(sefaz);
  anexarOfertas(base, prep.mercados);
  const comNotas = [...base, ...avulsosDasNotas(prep.mercados)];
  const comAmazon = [...comNotas, ...anexarAmazon(comNotas, amazon)];
  const assai = anexarAssai(comAmazon, assaiItens);
  const encartesDoc = lerJson(dir, "ofertas_encartes.json");
  const hojeEnc = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(agora));
  const encartes = anexarEncartes([...comAmazon, ...assai.avulsos], encartesDoc, hojeEnc, assaiItens);
  const ab = aplicarSefazAberto([...comAmazon, ...assai.avulsos, ...encartes.avulsos], aberto && Array.isArray(aberto.p) ? aberto : null, agora);
  const dedup = deduplicarProdutos([...comAmazon, ...assai.avulsos, ...encartes.avulsos, ...ab.novos]);
  const lojas = new Map();
  for (const m of doc.mercados || []) lojas.set(m.id, { nome: m.nome, grupo: m.id === "patio_gourmet" ? "Pátio Gourmet" : m.grupo || m.nome, endereco: "", fonte: "site" });
  for (const m of prep.mercados || []) lojas.set(m.id, { ...m, fonte: "nota" });
  for (const m of ab.lojas || []) lojas.set(m.id, { ...m, fonte: "aberto" });
  const identidade = criarIdentidadeLojas(lojas, lojasFisicas);
  deduplicarFiliais(dedup.produtos, identidade, agora);
  return { doc, produtos: dedup.produtos, mercadosNota: prep.mercados, descartesNotas: prep.descartes, lojasAbertas: ab.lojas, assaiItens, assaiMercados: mercadosAssaiComOferta(assaiItens), sefaz, amazon, aberto, lojasFisicas, identidade, encartes, encartesDoc };
}

// Deduplicação dos cards da busca (v2.4).
// Os dados abertos da SEFAZ e as notas da busca diária trazem o mesmo produto
// escrito de vários jeitos ("Leite Integral Elege 1l", "Leite Liq Uht Integral
// Elegê 1L") e, quando o código de barras não bate, viravam cards separados que
// empurravam os produtos do catálogo (Atacadão, Nova Era, Pátio Gourmet...) para baixo.
//
// Regra: só junta quando a equivalência é clara.
//  - chave canônica = palavras principais (sem embalagem, "tipo 1", "UHT",
//    "longa vida", "pacote" etc., com abreviações expandidas: parb, perd, trad...)
//    + peso/volume/unidades. Duas medidas diferentes nunca se juntam.
//  - cards só de nota fiscal (SEFAZ) com a mesma chave viram um card só, com
//    todas as lojas.
//  - card só de nota entra no produto do catálogo quando a chave é igual e o
//    preço é compatível (0,4x a 2,5x a mediana do catálogo). Se houver dois
//    produtos do catálogo com a mesma chave, entra no que tem mais mercados.
//  - produtos diferentes do catálogo nunca são juntados entre si;
//  - dois códigos de barras válidos e diferentes nunca se juntam.
import { fold } from "./busca.js";
import { eanValido } from "./regras.js";

const SINONIMOS = {
  parb: "parboilizado", parbolizado: "parboilizado",
  perd: "perdigao",
  integ: "integral",
  desn: "desnatado",
  semidesn: "semidesnatado",
  cond: "condensado",
  trad: "tradicional",
  cong: "congelado",
  resf: "resfriado",
  refrig: "refrigerante", refri: "refrigerante",
  choc: "chocolate",
  bisc: "biscoito",
  marg: "margarina",
  fgo: "frango",
  desod: "desodorante",
  hig: "higienico",
  fatiad: "fatiado",
  bovina: "bov",
  moida: "moida",
  t1: "tipo1", tp1: "tipo1", n1: "tipo1",
  mucarela: "mussarela", mozarela: "mussarela",
};

// Palavras que descrevem embalagem/forma e não diferenciam o produto.
const GENERICAS = new Set(
  (
    "tipo pacote pacotes embalagem un und unidade unidades caixa caixeta garrafa pet lata sache frasco pote vidro refil " +
    "bandeja bdj fardo fd cx pct pc tp emb diversos cada com de da do das dos e em para c a o kg g gr ml l lt " +
    "uht longa vida liq liquido sch torrado moido"
  ).split(" "),
);

const PACK = /\b(?:[2-9]|\d\d+)\s*x\s*\d|\b(?:pack|fardo|fd|caixa|cx|kit)\s*(?:com|c)?\s*\d+|\bembalagem\s+com\s+\d+|\bc\/\s*\d+\s*(?:un|unid)|\bcom\s+\d+\s+unidades\s+de\b/;

function numero(txt) {
  return Number(String(txt).replace(",", "."));
}

/** Medida do produto: { q, u } com u em kg, l ou un; null se desconhecida. */
export function medidaCanonica(produto) {
  const nome = fold(produto?.nome || "").replace(/(\d),(\d)/g, "$1.$2");
  const pack = PACK.test(nome);
  if (!pack && produto?.quantidade && produto.unidade) {
    const q = Number(produto.quantidade);
    const u = produto.unidade;
    if (q > 0) {
      if (u === "g") return { q: q / 1000, u: "kg" };
      if (u === "ml") return { q: q / 1000, u: "l" };
      if (["kg", "l", "un"].includes(u)) return { q, u };
    }
  }
  const achados = [];
  for (const m of nome.matchAll(/(?<![a-z0-9])(\d+(?:\.\d+)?)\s*(kg|g|gr|ml|l|lt|litros?|quilos?)(?![a-z])/g)) {
    let q = numero(m[1]);
    let u = m[2];
    if (u === "g" || u === "gr") { q /= 1000; u = "kg"; }
    if (u === "ml") { q /= 1000; u = "l"; }
    if (u === "lt" || u.startsWith("litro")) u = "l";
    if (u.startsWith("quilo")) u = "kg";
    if (q > 0) achados.push({ q, u });
  }
  for (const m of nome.matchAll(/(?<![a-z0-9])(\d+)\s*(?:un|und|unidades)(?![a-z])/g)) {
    achados.push({ q: Number(m[1]), u: "un" });
  }
  const distintas = [...new Map(achados.map((a) => [a.q + a.u, a])).values()];
  if (pack) return distintas.length === 1 ? { ...distintas[0], pack: true } : null;
  if (distintas.length === 1) return distintas[0];
  if (distintas.length > 1) return null;
  // Venda por quilo sem número: "Frango ... Kg".
  if (/\bkg\b/.test(nome)) return { q: 1, u: "kg" };
  return null;
}

export function tokensCanonicos(nome) {
  let t = fold(nome || "").replace(/&amp;/g, "&").replace(/(\d),(\d)/g, "$1.$2");
  t = t.replace(/\b(?:t|tp|n)\s*1\b/g, " tipo1 ");
  t = t.replace(/(?<![a-z0-9])\d+(?:\.\d+)?\s*(?:kg|g|gr|ml|l|lt|litros?|quilos?|un|und|unidades)\b/g, " ");
  t = t.replace(/\b\d+\s*x\s*\d*(?:\.\d+)?\s*(?:kg|g|ml|l|un)?\b/g, " ");
  t = t.replace(/\b\d+\b/g, " ");
  const saida = [];
  for (let tok of t.split(/[^a-z0-9]+/)) {
    if (!tok) continue;
    tok = SINONIMOS[tok] || tok;
    if (GENERICAS.has(tok)) continue;
    if (tok.length < 2 && !/\d/.test(tok)) continue;
    if (/^\d+$/.test(tok)) continue;
    saida.push(tok);
  }
  return [...new Set(saida)].sort();
}

function textoMedida(m) {
  if (!m) return "?";
  const q = Math.round(m.q * 1000) / 1000;
  return (m.pack ? "pack" : "") + q + m.u;
}

export function chaveCanonica(produto) {
  const toks = tokensCanonicos(produto?.nome);
  if (!toks.length) return null;
  return toks.join(" ") + " | " + textoMedida(medidaCanonica(produto));
}

function ehNotaSefaz(oferta) {
  return Boolean(oferta?.sefaz || oferta?.origem === "nota");
}

/** Produto que só tem preços de nota fiscal (não é do catálogo dos sites nem Amazon/Assaí). */
export function somenteNota(produto) {
  const ofertas = produto?.ofertas || [];
  return ofertas.length > 0 && ofertas.every(ehNotaSefaz);
}

function ehCatalogo(produto) {
  return (produto?.ofertas || []).some((o) => !ehNotaSefaz(o) && !o.amazon && !o.assai && o.mercado !== "amazon");
}

function mediana(valores) {
  const v = [...valores].sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : null;
}

function juntarOfertas(destino, origem) {
  for (const oferta of origem.ofertas || []) {
    const nota = ehNotaSefaz(oferta);
    if (nota) {
      const mesmaLoja = destino.ofertas.findIndex((o) => o.mercado === oferta.mercado && ehNotaSefaz(o));
      if (mesmaLoja >= 0) {
        const atual = destino.ofertas[mesmaLoja];
        if ((oferta.horas ?? Infinity) < (atual.horas ?? Infinity)) destino.ofertas[mesmaLoja] = { ...oferta };
        continue;
      }
    } else if (destino.ofertas.some((o) => o.mercado === oferta.mercado && !ehNotaSefaz(o))) {
      continue;
    }
    destino.ofertas.push({ ...oferta });
  }
}

/** Os dois têm código de barras válido e os códigos são diferentes. */
function codigosDiferentes(a, b) {
  const x = eanValido(a?.ean);
  const y = eanValido(b?.ean);
  return Boolean(x && y && x !== y);
}

/**
 * Devolve a lista deduplicada e um resumo { antes, depois, juntadosNota, anexadosCatalogo }.
 */
export function deduplicarProdutos(produtos) {
  const lista = (produtos || []).map((p) => ({ ...p, ofertas: [...(p.ofertas || [])] }));
  const catalogoPorChave = new Map();
  for (const p of lista) {
    if (somenteNota(p) || !ehCatalogo(p)) continue;
    const chave = chaveCanonica(p);
    if (!chave || chave.endsWith("| ?")) continue;
    if (!catalogoPorChave.has(chave)) catalogoPorChave.set(chave, []);
    catalogoPorChave.get(chave).push(p);
  }
  const gruposNota = new Map();
  const saida = [];
  let juntadosNota = 0;
  let anexadosCatalogo = 0;
  for (const p of lista) {
    if (!somenteNota(p)) {
      saida.push(p);
      continue;
    }
    const chave = chaveCanonica(p);
    if (!chave) {
      saida.push(p);
      continue;
    }
    const semMedida = chave.endsWith("| ?");
    // 1) produto do catálogo equivalente
    const candidatos = semMedida ? [] : catalogoPorChave.get(chave) || [];
    if (candidatos.length) {
      const precoNota = mediana(p.ofertas.map((o) => o.preco));
      const compativeis = candidatos.filter((c) => {
        if (codigosDiferentes(c, p)) return false;
        const med = mediana(c.ofertas.filter((o) => !ehNotaSefaz(o) && !o.amazon).map((o) => o.preco));
        if (!med || !precoNota) return true;
        return precoNota >= med * 0.4 && precoNota <= med * 2.5;
      });
      if (compativeis.length) {
        const alvo = [...compativeis].sort((a, b) => b.ofertas.length - a.ofertas.length)[0];
        juntarOfertas(alvo, p);
        anexadosCatalogo += 1;
        continue;
      }
    }
    // 2) outro card só de nota com a mesma chave
    const grupos = gruposNota.get(chave) || [];
    const grupo = grupos.find((g) => !codigosDiferentes(g, p));
    if (grupo) {
      juntarOfertas(grupo, p);
      if (!grupo.ean && p.ean) grupo.ean = p.ean;
      juntadosNota += 1;
      continue;
    }
    gruposNota.set(chave, [...grupos, p]);
    saida.push(p);
  }
  // 3) cards só de nota sem peso/volume entram no card de mesma descrição
  //    quando existe exatamente uma medida para aquela descrição.
  const porTokens = new Map();
  for (const [chave, grupos] of gruposNota) for (const grupo of grupos) {
    const [toks, med] = chave.split(" | ");
    if (!porTokens.has(toks)) porTokens.set(toks, []);
    porTokens.get(toks).push({ chave, med, grupo });
  }
  const remover = new Set();
  for (const [toks, itens] of porTokens) {
    const semMedida = itens.filter((i) => i.med === "?");
    const comMedida = itens.filter((i) => i.med !== "?");
    if (!semMedida.length || comMedida.length !== 1) continue;
    for (const i of semMedida) {
      if (codigosDiferentes(comMedida[0].grupo, i.grupo)) continue;
      juntarOfertas(comMedida[0].grupo, i.grupo);
      remover.add(i.grupo);
      juntadosNota += 1;
    }
  }
  const final = remover.size ? saida.filter((p) => !remover.has(p)) : saida;
  return { produtos: final, antes: lista.length, depois: final.length, juntadosNota, anexadosCatalogo };
}

// Medidor de qualidade do catálogo: imprime as contagens que o plano da v3.3 acompanha.
//   node scripts/medir_qualidade.mjs [pasta-de-dados] [pasta-do-site-montado]
// Não muda nada. Serve para comparar antes e depois de uma alteração.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const fold = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const PESO = /\d+(?:[.,]\d+)?\s*(kgs?|gr?|gramas?|mls?|lts?|l|litros?)\b/;
const CONTAGEM = /(\d+)\s*(?:un|und|unid|unidades?|rolos?|latas?|garrafas?|saches?)\b/g;
const PROTEINA = /(\d+(?:[.,]\d+)?)\s*(?:g|gr)\s*(?:de\s+)?(?:\w+\s+)?(?:proteinas?|protein|whey)\b/;

/** produtos: saída de fundir(); medidaDe(prod) devolve { qtd, un } usada pelo app. */
export function medirProdutos(produtos, medidaDe) {
  const r = { peso_do_multiplicador: 0, peso_vezes_contagem: 0, proteina_como_embalagem: 0, codigos_divididos: 0, exemplos: {} };
  const guardar = (k, p, m) => { r[k] += 1; (r.exemplos[k] = r.exemplos[k] || []).length < 5 && r.exemplos[k].push(p.nome + " → " + m.qtd + " " + m.un); };
  const porEan = new Map();
  for (const p of produtos) {
    if (!(p.ofertas || []).some((o) => !o.sefaz && !o.amazon)) continue;
    if (p.ean && /^ean:/.test(p.id || "")) porEan.set(p.ean, (porEan.get(p.ean) || 0) + 1);
    const m = medidaDe(p);
    if (!m || (m.un !== "kg" && m.un !== "l")) continue;
    const nome = fold(p.nome);
    if (m.qtd > 1 && !PESO.test(nome)) guardar("peso_do_multiplicador", p, m);
    const peso = nome.match(PESO);
    const vezes = [...nome.matchAll(CONTAGEM)].map((x) => Number(x[1])).find((n) => n >= 2);
    if (peso && vezes && !/\d\s*[x×]\s*\d/.test(nome)) {
      let v = Number(peso[0].match(/[\d.,]+/)[0].replace(",", "."));
      if (/^(g|gr|gramas?|mls?)$/.test(peso[1])) v /= 1000;
      if (Math.abs(m.qtd / (v * vezes) - 1) < 0.01) guardar("peso_vezes_contagem", p, m);
    }
    const prot = nome.match(PROTEINA);
    if (prot && Math.abs(m.qtd - Number(prot[1].replace(",", ".")) / 1000) < 1e-6 && nome.replace(prot[0], "").match(PESO)) guardar("proteina_como_embalagem", p, m);
  }
  r.codigos_divididos = [...porEan.values()].filter((n) => n > 1).length;
  return r;
}

/** Produtos de site em que a oferta mais barata não chegou ao índice, e os que chegaram com a marca. */
export function descartesDoMenor(produtos, montar) {
  const soSite = produtos.map((p) => ({ ...p, ofertas: (p.ofertas || []).filter((o) => !o.sefaz && !o.amazon && !o.assai) })).filter((p) => p.ofertas.length > 1);
  let n = 0;
  const exemplos = [];
  for (const p of soSite) {
    const linhas = montar(p);
    if (linhas.length && Math.min(...linhas) > Math.min(...p.ofertas.map((o) => Math.round(o.preco)))) { n += 1; if (exemplos.length < 8) exemplos.push(p.nome); }
  }
  return { n, exemplos };
}

async function principal() {
  const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
  const dir = process.argv[2] || join(raiz, "data");
  const site = process.argv[3] || join(raiz, "_site");
  const { fundir } = await import("./fundir.mjs");
  const { montarDados, medidaConfiavel } = await import("../js/v3/dados.js");
  const f = fundir(dir);
  const agora = Date.parse(f.doc.gerado_em) || Date.now();
  const r = medirProdutos(f.produtos, medidaConfiavel);
  const d = descartesDoMenor(f.produtos, (p) => {
    const { indice } = montarDados({ doc: f.doc, produtos: [p] }, agora);
    const o = indice.p[0]?.[5] || [];
    return o.filter((_, i) => i % 3 === 1);
  });
  const porLoja = {};
  for (const p of f.produtos) for (const o of p.ofertas) if (!o.sefaz) porLoja[o.mercado] = (porLoja[o.mercado] || 0) + 1;
  const idade = {};
  for (const i of f.sefaz?.itens || []) for (const n of i.resultados || []) { const m = String(n.ha || "").match(/(\d+)\s*dia/); const k = m ? Number(m[1]) : 0; idade[k] = (idade[k] || 0) + 1; }
  console.log("Catálogo gerado em " + (f.doc.gerado_em || "?"));
  console.log("Peso vindo do multiplicador: " + r.peso_do_multiplicador);
  console.log("Peso x contagem:             " + r.peso_vezes_contagem);
  console.log("Proteína como embalagem:     " + r.proteina_como_embalagem);
  console.log("Códigos divididos:           " + r.codigos_divididos);
  console.log("Menor preço descartado:      " + d.n);
  console.log("Exemplos: " + JSON.stringify({ ...r.exemplos, descartes: d.exemplos }, null, 1));
  console.log("Ofertas por loja: " + JSON.stringify(porLoja));
  console.log("Notas do Busca Preço por idade em dias: " + JSON.stringify(idade));
  for (const a of [join(dir, "precos.json"), join(dir, "sefaz_aberto.json"), join(site, "data/v3/indice.json"), join(site, "data/v3/inicio.json")]) {
    if (existsSync(a)) console.log(a.replace(raiz + "/", "") + ": " + (statSync(a).size / 1048576).toFixed(2) + " MB");
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await principal();

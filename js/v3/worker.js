// Cesta v3 — trabalhador em segundo plano: baixa e indexa o catálogo completo
// sem travar a tela, e responde busca e lista.
import { criarBusca, buscar, ondeComprar, equivalentes, fold, redeDaLoja, catalogoLojas, buscarComFiltro, resumoFiltro, precosDaLista, rankingLojaUnica, compararLojas } from "./nucleo.js";

let indice = null;
let textos = null;
let porChave = null;
let chaveRede = null; // li -> chave da rede
let catalogo = null;
const chaveRedeDe = (li) => chaveRede[li];

function chaveProduto(p) {
  return p[4] ? "ean:" + p[4] : "nome:" + fold(p[0]);
}

function ofertas(i) {
  const f = indice.p[i][5];
  const out = [];
  for (let k = 0; k < f.length; k += 3) {
    const extra = indice.x[i + ":" + f[k]] || ["", ""];
    out.push([f[k], f[k + 1], indice.dias[f[k + 2]] || "", extra[0], extra[1]]);
  }
  return out;
}

function produto(i) {
  const p = indice.p[i];
  return { k: chaveProduto(p), nome: p[0], marca: p[1], qtd: p[2], un: p[3], ofertas: ofertas(i) };
}

function lojasUsadas(lista) {
  const out = {};
  for (const li of lista) if (li != null && indice.l[li]) out[li] = indice.l[li];
  return out;
}

function garantirCatalogo() {
  if (catalogo) return;
  const cnt = new Array(indice.l.length).fill(0);
  for (const p of indice.p) for (let k = 0; k < p[5].length; k += 3) cnt[p[5][k]] += 1;
  catalogo = catalogoLojas(indice.l, cnt);
}

async function carregar() {
  const t0 = performance.now();
  const r = await fetch(new URL("../../data/v3/indice.json", import.meta.url));
  if (!r.ok) throw new Error("catálogo indisponível (" + r.status + ")");
  indice = await r.json();
  textos = criarBusca(indice.p);
  porChave = new Map();
  indice.p.forEach((p, i) => { const k = chaveProduto(p); if (!porChave.has(k)) porChave.set(k, i); });
  chaveRede = indice.l.map((l) => redeDaLoja(l[0]).chave);
  postMessage({ t: "pronto", produtos: indice.p.length, lojas: indice.l.length, ms: Math.round(performance.now() - t0) });
}

const pronto = carregar().catch((e) => { postMessage({ t: "erro", msg: String(e.message || e) }); return Promise.reject(e); });
pronto.catch(() => {});

onmessage = async (ev) => {
  const m = ev.data || {};
  try {
    await pronto;
  } catch {
    return;
  }
  if (m.t === "lojas") {
    garantirCatalogo();
    postMessage({ t: "lojas", id: m.id, ...catalogo });
  } else if (m.t === "busca") {
    const hoje = m.hoje || "";
    const filtro = m.filtro || null;
    const r = buscarComFiltro(indice.p, textos, m.q, indice.l, filtro, chaveRedeDe, { limite: m.limite || 30, dias: indice.dias, hoje });
    const pagina = r.idxs.map((i) => {
      const p = produto(i);
      if (filtro) p.filtro = resumoFiltro(indice.p[i], indice.l, filtro, chaveRedeDe);
      return p;
    });
    const ls = new Set();
    for (const p of pagina) for (const o of p.ofertas) ls.add(o[0]);
    postMessage({ t: "busca", id: m.id, q: m.q, total: r.total, itens: pagina, lojas: lojasUsadas(ls), filtro });
  } else if (m.t === "lista") {
    const itens = [];
    const resolvidos = [];
    for (const it of m.itens || []) {
      const idx = porChave.get(it.k);
      resolvidos.push(idx == null ? { k: it.k, nome: it.nome, qtd: it.qtd, falta: true } : { ...produto(idx), qtd: it.qtd });
      if (idx != null) itens.push({ idx, idxs: equivalentes(indice.p, textos, idx), qtd: it.qtd });
    }
    // Agrupa por rede (DB, Assaí, Atacadão...): cada item mostra a filial onde o preço foi visto.
    const r = ondeComprar(indice.p, indice.l, itens, { incluirOnline: false, grupo: (li) => fold(indice.l[li][0]) });
    const nomeGrupo = new Map();
    for (const l of indice.l) if (!nomeGrupo.has(fold(l[0]))) nomeGrupo.set(fold(l[0]), l[0]);
    const idxParaK = new Map(itens.map((it) => [it.idx, chaveProduto(indice.p[it.idx])]));
    const equiv = itens.reduce((s, it) => s + it.idxs.length - 1, 0);
    const unica = r.unica.slice(0, 5).map((u) => ({ ...u, nome: nomeGrupo.get(u.loja) || u.loja }));
    const ls = new Set(unica.flatMap((u) => u.filiais));
    if (r.par) for (const d of r.par.divisao) if (d.filial != null) ls.add(d.filial);
    for (const p of resolvidos) for (const o of p.ofertas || []) ls.add(o[0]);
    // v3.1: ranking por rede e por unidade + comparativo A x B x cesta mista
    const precos = precosDaLista(indice.p, indice.l, itens, chaveRedeDe);
    garantirCatalogo();
    const redesMap = new Map(catalogo.redes.map((x) => [x.chave, x]));
    const rkRede = rankingLojaUnica(precos, itens, indice.l, redesMap, { tipo: "rede" });
    const rkLoja = rankingLojaUnica(precos, itens, indice.l, redesMap, { tipo: "loja" });
    const existe = (s) => !!s && (s.tipo === "rede" ? precos.porRede.has(s.id) : s.tipo === "loja" && precos.porUnidade.has(s.id));
    const padrao = rkRede[0] ? { tipo: "rede", id: rkRede[0].id } : null;
    const a = existe(m.a) ? m.a : padrao;
    let b = existe(m.b) && !(a && m.b.tipo === a.tipo && m.b.id === a.id) ? m.b : null;
    if (!b && a) {
      const lista = a.tipo === "loja" ? rkLoja : rkRede;
      const outro = lista.find((x) => x.id !== a.id);
      if (outro) b = { tipo: outro.tipo, id: outro.id };
    }
    const cmp = a ? compararLojas(precos, itens, a, b) : null;
    const nomes = itens.map((it) => indice.p[it.idx][0]);
    const enxuta = (l) => ({ id: l.id, tipo: l.tipo, nome: l.nome, bairro: l.bairro || "", cobertos: l.cobertos, total: l.total, indice: l.indice, mediana: l.mediana, economiaMediana: l.economiaMediana, economiaMedianaPct: l.economiaMedianaPct, maisCara: l.maisCara, economiaMaisCara: l.economiaMaisCara, economiaMaisCaraPct: l.economiaMaisCaraPct, seloMedia: !!l.seloMedia, seloCobertura: !!l.seloCobertura, filiais: l.filiais, abaixo: l.abaixo });
    if (cmp) for (const ln of cmp.linhas) { if (ln.a) ls.add(ln.a.filial); if (ln.b) ls.add(ln.b.filial); if (ln.menorLoja != null) ls.add(ln.menorLoja); }
    for (const l of [...rkRede.slice(0, 40), ...rkLoja.slice(0, 40)]) for (const f of l.filiais) ls.add(f);
    const opcoes = {
      redes: rkRede.map((l) => ({ id: l.id, nome: l.nome, cobertos: l.cobertos })),
      lojas: rkLoja.map((l) => ({ id: l.id, nome: l.nome, bairro: l.bairro, cobertos: l.cobertos })),
    };
    postMessage({
      t: "lista", id: m.id, itens: resolvidos, equiv, separado: r.separado, semPreco: r.semPreco, total: r.total, unica,
      par: r.par ? { ...r.par, nomeA: nomeGrupo.get(r.par.a), nomeB: nomeGrupo.get(r.par.b), divisao: r.par.divisao.map((d) => ({ ...d, k: idxParaK.get(d.idx) })) } : null,
      lojas: lojasUsadas(ls),
      v31: { rkRede: rkRede.slice(0, 40).map(enxuta), rkLoja: rkLoja.slice(0, 40).map(enxuta), nRede: rkRede.length, nLoja: rkLoja.length, a, b, cmp, nomes, opcoes },
    });
  }
};

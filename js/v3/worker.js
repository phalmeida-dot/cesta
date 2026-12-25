// Cesta v3 — trabalhador em segundo plano: baixa e indexa o catálogo completo
// sem travar a tela, e responde busca e lista.
import { criarBusca, buscar, ondeComprar, equivalentes, fold } from "./nucleo.js";

let indice = null;
let textos = null;
let porChave = null;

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

async function carregar() {
  const t0 = performance.now();
  const r = await fetch(new URL("../../data/v3/indice.json", import.meta.url));
  if (!r.ok) throw new Error("catálogo indisponível (" + r.status + ")");
  indice = await r.json();
  textos = criarBusca(indice.p);
  porChave = new Map();
  indice.p.forEach((p, i) => { const k = chaveProduto(p); if (!porChave.has(k)) porChave.set(k, i); });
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
  if (m.t === "busca") {
    const hoje = m.hoje || "";
    const idxs = buscar(indice.p, textos, m.q, { limite: 400, dias: indice.dias, hoje });
    const pagina = idxs.slice(0, m.limite || 30).map(produto);
    const ls = new Set();
    for (const p of pagina) for (const o of p.ofertas) ls.add(o[0]);
    postMessage({ t: "busca", id: m.id, q: m.q, total: idxs.length, itens: pagina, lojas: lojasUsadas(ls) });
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
    postMessage({
      t: "lista", id: m.id, itens: resolvidos, equiv, separado: r.separado, semPreco: r.semPreco, total: r.total, unica,
      par: r.par ? { ...r.par, nomeA: nomeGrupo.get(r.par.a), nomeB: nomeGrupo.get(r.par.b), divisao: r.par.divisao.map((d) => ({ ...d, k: idxParaK.get(d.idx) })) } : null,
      lojas: lojasUsadas(ls),
    });
  }
};

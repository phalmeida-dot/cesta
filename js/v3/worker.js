// Cesta v3 — trabalhador em segundo plano: baixa e indexa o catálogo completo
// sem travar a tela, e responde busca e lista.
import {
  VERSAO_INDICE, IDADE_MAXIMA_DIAS, chaveDaLinha, criarBusca, ondeComprar, equivalentes, parecidoMaisBarato, redeDaLoja, catalogoLojas,
  buscarComFiltro, resumoFiltro, precosDaLista, rankingLojaUnica, compararLojas, soPrecosValidos, mapasDeChave, resolverItem, vocabulario, voceQuisDizer,
} from "./nucleo.js";

let indice = null;
let textos = null;
let mapas = null;
let chaveRede = null; // li -> chave da rede
let catalogo = null;
let vocab = null;
let daSemana = new Set(); // posições de indice.dias que são dos dados abertos da SEFAZ
const chaveRedeDe = (li) => chaveRede[li];

// Produtos só com preços dentro do limite de idade, por dia e por limite.
const visoes = new Map();
function validos(hoje, limite = IDADE_MAXIMA_DIAS) {
  const chave = hoje + "|" + limite;
  if (!visoes.has(chave)) {
    if (visoes.size > 3) visoes.clear();
    visoes.set(chave, soPrecosValidos(indice.p, { dias: indice.dias, semanais: indice.semanais, hoje, x: indice.x, limite }));
  }
  return visoes.get(chave);
}

/** Preços do produto: primeiro os válidos, do menor ao maior; depois os antigos ou sem data. */
function ofertas(i, hoje) {
  const f = indice.p[i][5];
  const bons = new Set();
  const v = validos(hoje)[i][5];
  for (let k = 0; k < v.length; k += 3) bons.add(v[k]);
  const out = [];
  for (let k = 0; k < f.length; k += 3) {
    const extra = indice.x[i + ":" + f[k]] || ["", ""];
    if (extra[1] && extra[1] < hoje) continue; // encarte vencido não aparece
    out.push([f[k], f[k + 1], indice.dias[f[k + 2]] || "", extra[0], extra[1], bons.has(f[k]) ? 0 : 1, daSemana.has(f[k + 2]), extra[2] || 0, extra[3] || "", extra[4] || "", extra[5] || ""]);
  }
  return out.sort((a, b) => a[5] - b[5] || a[1] - b[1]);
}

function produto(i, hoje) {
  const p = indice.p[i];
  return { k: chaveDaLinha(p), nome: p[0], marca: p[1], qtd: p[2], un: p[3], ean: p[4], ex: p[7] || null, ofertas: ofertas(i, hoje) };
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
  if (!r.ok) throw new Error("resposta " + r.status);
  const doc = await r.json();
  if (doc.v !== VERSAO_INDICE) throw new Error("versao");
  indice = doc;
  daSemana = new Set(indice.semanais);
  textos = criarBusca(indice.p);
  mapas = mapasDeChave(indice.p);
  chaveRede = indice.l.map((l) => redeDaLoja(l[0]).chave);
  postMessage({ t: "pronto", produtos: indice.p.length, lojas: indice.l.length, ms: Math.round(performance.now() - t0) });
}

const pronto = carregar();
pronto.catch((e) => postMessage({ t: "erro", msg: String(e.message || e) }));

/** Quais produtos passam nos filtros da busca: promoção no site, favoritos e o que o rótulo não cita. */
function filtroDeProdutos(so, lista) {
  if (!so || !(so.promo || so.favoritos || so.gluten || so.leite)) return null;
  const favoritos = so.favoritos ? new Set(so.favoritos.map((f) => resolverItem(f, indice.p, mapas)?.idx).filter((i) => i != null)) : null;
  return (i) => {
    const s = indice.p[i][7]?.s || "";
    if ((so.gluten && !s.includes("g")) || (so.leite && !s.includes("l")) || (favoritos && !favoritos.has(i))) return false;
    if (!so.promo) return true;
    const f = lista[i][5];
    for (let k = 0; k < f.length; k += 3) if (indice.x[i + ":" + f[k]]?.[2]) return true;
    return false;
  };
}

/** Produtos por chave, na ordem pedida: ficha do produto e favoritos. */
function porChaves(m) {
  const ls = new Set();
  const itens = (m.itens || []).map((it) => {
    const idx = resolverItem(it, indice.p, mapas)?.idx;
    if (idx == null) return { pedido: it.k, nome: it.nome, falta: true };
    const p = produto(idx, m.hoje);
    for (const o of p.ofertas) ls.add(o[0]);
    return { ...p, pedido: it.k };
  });
  return { t: "produtos", id: m.id, itens, lojas: lojasUsadas(ls) };
}

function buscar(m) {
  const { hoje, filtro = null, distancias = null } = m;
  const lista = validos(hoje);
  const opcoes = {
    dias: indice.dias, semanais: indice.semanais, hoje, precos: lista, aceita: filtroDeProdutos(m.so, lista), ordem: m.ordem || "",
    distancia: (li) => distancias?.[indice.l[li][0] + "|" + indice.l[li][1]] ?? null,
  };
  let consulta = m.q;
  let r = buscarComFiltro(indice.p, textos, consulta, indice.l, filtro, chaveRedeDe, { ...opcoes, limite: m.limite || 30 });
  let sugestao = "";
  if (!r.total && String(consulta || "").trim()) {
    vocab = vocab || vocabulario(textos);
    sugestao = voceQuisDizer(consulta, vocab);
    if (sugestao && !buscarComFiltro(indice.p, textos, sugestao, indice.l, filtro, chaveRedeDe, { ...opcoes, limite: 1 }).total) sugestao = "";
  }
  const pagina = r.idxs.map((i) => {
    const p = produto(i, hoje);
    if (filtro) {
      p.filtro = resumoFiltro(lista[i], indice.l, filtro, chaveRedeDe);
      if (!p.filtro.noFiltro) {
        const antigo = resumoFiltro(indice.p[i], indice.l, filtro, chaveRedeDe).noFiltro;
        if (antigo) p.filtro = { ...p.filtro, noFiltro: antigo };
      }
      // só o que ainda pode aparecer (encarte vencido some)
      const alvo = p.filtro.noFiltro;
      p.filtro.oferta = alvo ? p.ofertas.find((o) => o[0] === alvo[0]) || null : null;
    }
    return p;
  });
  const ls = new Set();
  for (const p of pagina) for (const o of p.ofertas) ls.add(o[0]);
  return { t: "busca", id: m.id, q: m.q, total: r.total, sugestao, itens: pagina, lojas: lojasUsadas(ls), filtro };
}

function calcularLista(m) {
  const { hoje } = m;
  const produtos = validos(hoje, m.antigos ? 3650 : IDADE_MAXIMA_DIAS);
  const itens = [];
  const resolvidos = [];
  const usados = new Map();
  for (const it of m.itens || []) {
    const achado = resolverItem(it, indice.p, mapas);
    if (!achado) { resolvidos.push({ k: it.k, nome: it.nome, qtd: it.qtd, falta: true }); continue; }
    if (achado.opcoes) {
      resolvidos.push({
        k: it.k, nome: it.nome, qtd: it.qtd,
        opcoes: achado.opcoes.map((i) => { const p = produto(i, hoje); const o = p.ofertas.find((x) => indice.l[x[0]][2] !== "online"); return { k: p.k, nome: p.nome, qtd: p.qtd, un: p.un, ex: p.ex, preco: o ? o[1] : null }; }),
      });
      continue;
    }
    const p = produto(achado.idx, hoje);
    // Duas chaves antigas do mesmo produto viram uma linha só, com as quantidades somadas.
    if (usados.has(p.k)) {
      const antes = usados.get(p.k);
      antes.res.qtd = Math.min(99, antes.res.qtd + it.qtd);
      antes.item.qtd = antes.res.qtd;
      antes.res.de.push(it.k);
      continue;
    }
    const res = { ...p, qtd: it.qtd, de: [it.k] };
    const item = { idx: achado.idx, idxs: equivalentes(indice.p, textos, achado.idx), qtd: it.qtd, res };
    usados.set(p.k, { res, item });
    resolvidos.push(res);
    itens.push(item);
  }
  // Cada compra é em uma loja só, no ranking e na divisão em dois mercados.
  const r = ondeComprar(produtos, indice.l, itens, { grupo: chaveRedeDe });
  const ls = new Set();
  let de = "", ate = "";
  const naConta = (d) => { const dia = indice.dias[d]; if (dia) { if (!de || dia < de) de = dia; if (dia > ate) ate = dia; } return dia || ""; };
  itens.forEach((it, pos) => {
    const l = r.linhas[pos];
    const res = it.res;
    if (l) {
      const p = indice.p[l.pi];
      res.usado = { loja: l.loja, preco: l.preco, dia: naConta(l.dia), nome: p[0], outro: l.pi !== it.idx, qtd: p[2], un: p[3], ex: p[7] || null, duvida: it.idxs.some((i) => indice.p[i][7]?.d), ate: (indice.x[l.pi + ":" + l.loja] || ["", ""])[1], antigo: !validosTem(hoje, l), semanal: daSemana.has(l.dia) };
      ls.add(l.loja);
      const par = parecidoMaisBarato(produtos, textos, indice.l, it.idx, it.idxs, l.preco);
      if (par) { res.parecido = { k: chaveDaLinha(indice.p[par.idx]), nome: indice.p[par.idx][0], preco: par.preco, loja: par.loja, dia: indice.dias[par.dia] || "" }; ls.add(par.loja); }
    } else {
      // Fora da conta: mostra o preço antigo mais recente, se houver.
      const velho = it.idxs.flatMap((i) => ofertas(i, hoje)).filter((o) => indice.l[o[0]][2] !== "online").sort((a, b) => b[2].localeCompare(a[2]) || a[1] - b[1])[0];
      if (velho) { res.velho = { loja: velho[0], preco: velho[1], dia: velho[2] }; ls.add(velho[0]); }
    }
    delete it.res;
  });
  garantirCatalogo();
  const precos = precosDaLista(produtos, indice.l, itens, chaveRedeDe);
  const redesMap = new Map(catalogo.redes.map((x) => [x.chave, x]));
  const rkRede = rankingLojaUnica(precos, itens, indice.l, redesMap, { tipo: "rede" });
  const rkLoja = rankingLojaUnica(precos, itens, indice.l, redesMap, { tipo: "loja" });
  const existe = (s) => !!s && (s.tipo === "rede" ? precos.porRede.has(s.id) : s.tipo === "loja" && precos.porUnidade.has(s.id));
  const padrao = rkRede[0] ? { tipo: "rede", id: rkRede[0].id } : null;
  const a = existe(m.a) ? m.a : padrao;
  let b = existe(m.b) && !(a && m.b.tipo === a.tipo && m.b.id === a.id) ? m.b : null;
  if (!b && a) {
    const outro = (a.tipo === "loja" ? rkLoja : rkRede).find((x) => x.id !== a.id);
    if (outro) b = { tipo: outro.tipo, id: outro.id };
  }
  const cmp = a ? compararLojas(precos, itens, a, b) : null;
  const diaTxt = (o) => (o ? { ...o, dia: indice.dias[o.dia] || "" } : null);
  if (cmp) for (const ln of cmp.linhas) {
    ln.a = diaTxt(ln.a);
    ln.b = diaTxt(ln.b);
    ln.menorDia = indice.dias[ln.menorDia] || "";
    if (ln.a) ls.add(ln.a.filial);
    if (ln.b) ls.add(ln.b.filial);
    if (ln.menorLoja != null) ls.add(ln.menorLoja);
  }
  for (const l of [...rkRede.slice(0, 40), ...rkLoja.slice(0, 40)]) ls.add(l.li);
  if (r.par) for (const d of r.par.divisao) if (d.loja != null) ls.add(d.loja);
  for (const p of resolvidos) for (const o of p.ofertas || []) ls.add(o[0]);
  const idxParaK = new Map(itens.map((it) => [it.idx, chaveDaLinha(indice.p[it.idx])]));
  const enxuta = ({ economiaMediana, economiaMedianaPct, maisCara, economiaMaisCara, economiaMaisCaraPct, ...l }) => ({
    id: l.id, tipo: l.tipo, nome: l.nome, bairro: l.bairro || "", cobertos: l.cobertos, total: l.total, indice: l.indice, mediana: l.mediana,
    economiaMediana, economiaMedianaPct, maisCara, economiaMaisCara, economiaMaisCaraPct, seloMedia: !!l.seloMedia, seloCobertura: !!l.seloCobertura, parecidos: !!l.parecidos, li: l.li, lojasVistas: l.lojasVistas || 1, cobertosRede: l.cobertosRede || l.cobertos, abaixo: l.abaixo,
  });
  return {
    t: "lista", id: m.id, itens: resolvidos, separado: r.separado, semPreco: r.semPreco, total: resolvidos.length, calculados: itens.length, de, ate,
    par: r.par ? { ...r.par, divisao: r.par.divisao.map((d) => ({ ...d, k: idxParaK.get(d.idx), nome: d.pi == null ? "" : indice.p[d.pi][0], dia: indice.dias[d.dia] || "", semanal: daSemana.has(d.dia) })) } : null,
    lojas: lojasUsadas(ls),
    v31: {
      rkRede: rkRede.slice(0, 40).map(enxuta), rkLoja: rkLoja.slice(0, 40).map(enxuta), nRede: rkRede.length, nLoja: rkLoja.length, a, b, cmp,
      nomes: itens.map((it) => indice.p[it.idx][0]),
      opcoes: {
        redes: rkRede.map((l) => ({ id: l.id, nome: l.nome, bairro: indice.l[l.li][1], cobertos: l.cobertos })),
        lojas: rkLoja.map((l) => ({ id: l.id, nome: l.nome, bairro: l.bairro, cobertos: l.cobertos })),
      },
    },
  };
}

function validosTem(hoje, l) {
  const f = validos(hoje)[l.pi][5];
  for (let k = 0; k < f.length; k += 3) if (f[k] === l.loja) return true;
  return false;
}

onmessage = async (ev) => {
  const m = ev.data || {};
  try {
    await pronto;
  } catch {
    return; // o erro de carga já foi avisado
  }
  try {
    if (m.t === "lojas") {
      garantirCatalogo();
      postMessage({ t: "lojas", id: m.id, ...catalogo });
    } else if (m.t === "busca") postMessage(buscar(m));
    else if (m.t === "lista") postMessage(calcularLista(m));
    else if (m.t === "produtos") postMessage(porChaves(m));
  } catch (e) {
    postMessage({ t: "falha", id: m.id, msg: String(e.message || e) });
  }
};

// Cesta v3 — funções puras compartilhadas entre o app e o build (busca, medidas, lista).

export function fold(texto) {
  return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Converte g->kg e ml->l. Devolve { qtd, un } com un em kg, l ou un. */
export function normalizarMedida(qtd, un) {
  const q = Number(qtd);
  const u = fold(un).trim();
  if (!(q > 0) || !u) return null;
  if (u === "g") return { qtd: q / 1000, un: "kg" };
  if (u === "ml") return { qtd: q / 1000, un: "l" };
  if (u === "kg" || u === "l" || u === "un") return { qtd: q, un: u };
  return null;
}

export function chaveLoja(info) {
  return [fold(info.nome), fold(info.bairro), fold(info.endereco), info.tipo].join("|");
}

export function formatarPreco(centavos) {
  if (!Number.isFinite(centavos)) return "—";
  return "R$ " + (centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function rotuloMedida(qtd, un) {
  if (!(qtd > 0) || !un) return "";
  if (un === "kg") return qtd < 1 ? Math.round(qtd * 1000) + " g" : String(+qtd.toFixed(3)).replace(".", ",") + " kg";
  if (un === "l") return qtd < 1 ? Math.round(qtd * 1000) + " ml" : String(+qtd.toFixed(3)).replace(".", ",") + " L";
  return qtd + " un";
}

/** Preço por kg, por litro ou por unidade (só quando a embalagem tem mais de 1 unidade ou peso/volume). */
export function precoPorBase(centavos, qtd, un) {
  if (!(qtd > 0) || !un) return "";
  if (un === "un" && qtd <= 1) return "";
  if ((un === "kg" || un === "l") && Math.abs(qtd - 1) < 1e-9) return "";
  const v = centavos / qtd;
  return formatarPreco(Math.round(v)) + (un === "kg" ? "/kg" : un === "l" ? "/L" : "/un");
}

export function dataCurta(dia) {
  const m = String(dia || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[3] + "/" + m[2] : "";
}

export function idadeDias(dia, hoje) {
  const a = Date.parse(dia + "T12:00:00Z");
  const b = Date.parse(hoje + "T12:00:00Z");
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
}

export function textoQuando(dia, hoje) {
  const d = idadeDias(dia, hoje);
  if (d == null) return "";
  if (d <= 0) return "hoje";
  if (d === 1) return "ontem";
  return dataCurta(dia);
}

const PARADAS = new Set(["de", "da", "do", "das", "dos", "e", "com", "em", "para", "c", "tipo"]);
const UNIDADES = { kg: "kg", g: "g", gr: "g", grs: "g", ml: "ml", l: "l", lt: "l", lts: "l", litro: "l", litros: "l", un: "un", und: "un", unid: "un" };

/** Tokens normalizados: acentos fora, "5 kg" -> "5kg", "1 litro" -> "1l". */
export function tokens(texto) {
  const t = fold(texto)
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/(\d+(?:\.\d+)?)\s*(kg|grs|gr|g|ml|litros|litro|lts|lt|l|unid|und|un)\b/g, (_, n, u) => n + UNIDADES[u])
    .split(/[^a-z0-9.]+/)
    .map((x) => x.replace(/^\.+|\.+$/g, ""))
    .filter((x) => x && !PARADAS.has(x));
  return t;
}

/** Índice de busca: lista de produtos -> textos já normalizados. */
export function criarBusca(produtos) {
  return produtos.map((p) => " " + tokens(p[0] + " " + (p[1] || "")).join(" ") + " ");
}

function variantes(t) {
  const v = [t];
  if (t.length >= 4 && t.endsWith("s")) v.push(t.slice(0, -1));
  return v;
}

/**
 * Busca: cada palavra da consulta precisa começar alguma palavra do produto
 * (com tolerância a plural). Ordena por: palavra inicial, nº de lojas, frescor, preço.
 */
export function buscar(produtos, textos, consulta, { limite = 200, dias = [], hoje = "" } = {}) {
  const q = tokens(consulta);
  if (!q.length) return [];
  const pads = q.map((t) => variantes(t).map((v) => " " + v));
  const saida = [];
  for (let i = 0; i < textos.length; i += 1) {
    const txt = textos[i];
    let ok = true;
    for (const vs of pads) {
      if (!vs.some((v) => txt.includes(v))) { ok = false; break; }
    }
    if (!ok) continue;
    const p = produtos[i];
    const f = p[5];
    const qtd = p[2] > 0 ? p[2] : 1;
    let menor = Infinity;
    for (let k = 1; k < f.length; k += 3) if (f[k] < menor) menor = f[k];
    const primeira = txt.startsWith(pads[0][0]) || pads[0].some((v) => txt.startsWith(v)) ? 1 : 0;
    const exata = q.every((t) => txt.includes(" " + t + " ")) ? 1 : 0;
    let recente = 0;
    if (dias.length && hoje) {
      recente = 99;
      for (let k = 2; k < f.length; k += 3) recente = Math.min(recente, idadeDias(dias[f[k]], hoje) ?? 99);
    }
    // Relevância primeiro (palavra inicial, palavras inteiras, preço recente),
    // depois o mais barato por kg/L/unidade; produto achado em 1 loja só fica atrás.
    const relev = primeira * 2 + exata + (recente <= 10 ? 1 : 0) + (f.length >= 6 ? 1 : 0);
    saida.push([relev, menor / qtd, i]);
  }
  saida.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  return saida.slice(0, limite).map((x) => x[2]);
}

const GENERICAS = new Set("tipo tp tp1 t1 benef beneficiado polido pct pacote emb embalagem garrafa lata caixa cx un und kg g ml l pc bdj bandeja refil sache c com de da do".split(" "));
const VARIANTES = ["desnatado", "semidesnatado", "semi", "zero", "light", "diet", "lactose", "sem", "integral", "parboilizado", "parb", "descafeinado", "graos", "capsula", "soluvel"];

/**
 * Produtos equivalentes para a lista: mesma categoria (1ª palavra), mesma marca/variedade
 * (palavras distintivas do nome) e mesma medida (±2%). Ex.: "Cafe Pilao 500g" casa com
 * "Café Pilão Tradicional 500g" de outra loja. Devolve índices (o próprio primeiro).
 */
export function equivalentes(produtos, textos, idx, max = 40) {
  const p = produtos[idx];
  const tk = tokens(p[0]).filter((t) => !/^\d/.test(t));
  if (!tk.length || !(p[2] > 0)) return [idx];
  const cat = tk[0];
  const marca = tk.slice(1).filter((t) => !GENERICAS.has(t) && t.length >= 3).slice(0, 4);
  if (!marca.length) return [idx];
  const proprias = new Set(tk);
  const out = [idx];
  for (let i = 0; i < produtos.length && out.length < max; i += 1) {
    if (i === idx) continue;
    const q = produtos[i];
    if (q[3] !== p[3] || !(q[2] > 0) || Math.abs(q[2] / p[2] - 1) > 0.02) continue;
    const txt = textos[i];
    if (!txt.startsWith(" " + cat + " ") && !txt.startsWith(" " + cat + "s ")) continue;
    if (!marca.every((m) => txt.includes(" " + m + " "))) continue;
    // variedade diferente (desnatado, zero, sem lactose...) não é o mesmo produto
    if (VARIANTES.some((v) => !proprias.has(v) && txt.includes(" " + v + " "))) continue;
    out.push(i);
  }
  return out;
}

/**
 * Onde comprar a lista. itens: [{ idx, qtd }] (idx no array de produtos);
 * lojas: tabela l do índice. Ignora lojas online (tipo "online").
 * Retorna { unica: [...ranking], par: melhor par, separado: total item a item }.
 */
export function ondeComprar(produtos, lojas, itens, { incluirOnline = false, grupo = (li) => li } = {}) {
  const porLoja = new Map();
  let separado = 0;
  let semPreco = 0;
  for (const it of itens) {
    const idxs = it.idxs && it.idxs.length ? it.idxs : [it.idx];
    if (!produtos[idxs[0]]) { semPreco += 1; continue; }
    let menor = null;
    for (const pi of idxs) {
    const f = produtos[pi][5];
    for (let k = 0; k < f.length; k += 3) {
      const o = [f[k], f[k + 1]];
      if (!incluirOnline && lojas[o[0]]?.[2] === "online") continue;
      const g = grupo(o[0]);
      const atual = porLoja.get(g) || new Map();
      const antes = atual.get(it.idx);
      if (antes == null || o[1] < antes[0]) atual.set(it.idx, [o[1], o[0]]);
      porLoja.set(g, atual);
      if (menor == null || o[1] < menor) menor = o[1];
    }
    }
    if (menor == null) semPreco += 1;
    else separado += menor * it.qtd;
  }
  const qtdDe = new Map(itens.map((it) => [it.idx, it.qtd]));
  const unica = [];
  for (const [li, precos] of porLoja) {
    let total = 0;
    const filiais = new Set();
    for (const [idx, [preco, li2]] of precos) { total += preco * qtdDe.get(idx); filiais.add(li2); }
    unica.push({ loja: li, total, cobertos: precos.size, filiais: [...filiais] });
  }
  unica.sort((a, b) => b.cobertos - a.cobertos || a.total - b.total);
  // Melhor par: entre as 60 lojas com mais itens.
  const cand = unica.slice(0, 60);
  let par = null;
  for (let a = 0; a < cand.length; a += 1) {
    for (let b = a + 1; b < cand.length; b += 1) {
      const pa = porLoja.get(cand[a].loja);
      const pb = porLoja.get(cand[b].loja);
      let total = 0, cobertos = 0, usaA = 0, usaB = 0;
      for (const it of itens) {
        const x = pa.get(it.idx)?.[0], y = pb.get(it.idx)?.[0];
        if (x == null && y == null) continue;
        cobertos += 1;
        if (y == null || (x != null && x <= y)) { total += x * it.qtd; usaA += 1; } else { total += y * it.qtd; usaB += 1; }
      }
      if (!usaA || !usaB) continue;
      if (!par || cobertos > par.cobertos || (cobertos === par.cobertos && total < par.total)) par = { a: cand[a].loja, b: cand[b].loja, total, cobertos };
    }
  }
  if (par) {
    const pa = porLoja.get(par.a), pb = porLoja.get(par.b);
    par.divisao = itens.map((it) => {
      const x = pa.get(it.idx), y = pb.get(it.idx);
      if (x == null && y == null) return { idx: it.idx, loja: null };
      return y == null || (x != null && x[0] <= y[0]) ? { idx: it.idx, grupo: par.a, preco: x[0], filial: x[1] } : { idx: it.idx, grupo: par.b, preco: y[0], filial: y[1] };
    });
  }
  return { unica, par, separado, semPreco, total: itens.length };
}

// ---------- v3.1: redes, filtro por supermercado e comparativo de loja única ----------

function limpoNome(texto) {
  return fold(texto).replace(/[^a-z0-9]+/g, " ").trim();
}

// Redes cujas unidades aparecem com nomes diferentes nas notas da SEFAZ.
// Cada regra é estrita para não juntar lojas diferentes ("Atacadao Nalin" não é Atacadão).
const REDES_CONHECIDAS = [
  [/^(db|(supermercados?|hiper|exa hiper) db( .*)?|db .+)$/, "db", "DB"],
  [/^comepi( .*)?$/, "comepi", "Comepi"],
  [/^(super )?nova era$/, "nova era", "Super Nova Era"],
  [/^atacadao$/, "atacadao", "Atacadão"],
  [/^carrefour( .*)?$/, "carrefour", "Carrefour"],
  [/^assai( atacadista)?$/, "assai", "Assaí"],
  [/^super veneza$/, "veneza", "Super Veneza"],
  [/^vitoria$/, "vitoria", "Vitória"],
  [/^baratao da carne$/, "baratao", "Baratão da Carne"],
  [/^(supermercados? )?yroyak( .*)?$/, "yroyak", "Yroyak"],
  [/^tupi supermercados?$/, "tupi", "Tupi"],
  [/^adao e eva supermercados?$/, "adao e eva", "Adão e Eva"],
  [/^nobre supermercados?$/, "nobre", "Nobre Supermercados"],
  [/^casa d[ae] carne otavio$/, "otavio", "Casa de Carne Otavio"],
  [/^karita( atacadista)?$/, "karita", "Karita"],
];

/**
 * Rede/bandeira de uma loja: { chave, nome }.
 * Junta grafias da mesma rede (DB, Supermercados Db, Hiper Db...) e, nas demais,
 * só singular/plural e o prefixo "Super/Supermercado(s)".
 */
export function redeDaLoja(nome) {
  const n = limpoNome(nome);
  for (const [re, chave, exib] of REDES_CONHECIDAS) if (re.test(n)) return { chave: "r:" + chave, nome: exib };
  const base = n.replace(/\bsupermercados\b/g, "supermercado").replace(/\bmercados\b/g, "mercado").replace(/\bmercadinhos\b/g, "mercadinho")
    .replace(/^(super|supermercado) /, "").trim() || n;
  return { chave: "n:" + base, nome: String(nome || "").trim() };
}

/**
 * Catálogo de supermercados para os seletores: redes (com 1+ unidades) e unidades.
 * lojas: tabela l do índice. Ignora a Amazon (online).
 */
export function catalogoLojas(lojas, ofertasPorLoja = null) {
  const redes = new Map();
  const unidades = [];
  lojas.forEach((l, li) => {
    if (l[2] === "online") return;
    const r = redeDaLoja(l[0]);
    const n = ofertasPorLoja ? ofertasPorLoja[li] || 0 : 0;
    if (!redes.has(r.chave)) redes.set(r.chave, { chave: r.chave, nome: r.nome, unidades: [], ofertas: 0, bairros: new Set() });
    const g = redes.get(r.chave);
    g.unidades.push(li);
    g.ofertas += n;
    if (l[1]) g.bairros.add(l[1]);
    unidades.push({ li, nome: l[0], bairro: l[1] || "", tipo: l[2], rede: r.chave, redeNome: r.nome, ofertas: n, endereco: l[3] || "" });
  });
  const listaRedes = [...redes.values()].map((g) => ({ chave: g.chave, nome: g.nome, unidades: g.unidades.length, ofertas: g.ofertas, bairros: [...g.bairros] }));
  listaRedes.sort((a, b) => b.ofertas - a.ofertas || a.nome.localeCompare(b.nome, "pt-BR"));
  unidades.sort((a, b) => b.ofertas - a.ofertas || a.nome.localeCompare(b.nome, "pt-BR"));
  return { redes: listaRedes, unidades };
}

/** filtro: null | { tipo: "rede", chave } | { tipo: "loja", li }. */
export function lojaNoFiltro(li, lojas, filtro, chaveRedeDe) {
  if (!filtro) return true;
  const l = lojas[li];
  if (!l || l[2] === "online") return false;
  if (filtro.tipo === "loja") {
    if (li === filtro.li) return true;
    // preço do site da rede (sem bairro) vale para todas as unidades da rede
    return l[2] === "site" && !l[1] && chaveRedeDe(li) === chaveRedeDe(filtro.li);
  }
  return chaveRedeDe(li) === filtro.chave;
}

function ofertasDaLinha(p) {
  const f = p[5];
  const out = [];
  for (let k = 0; k < f.length; k += 3) out.push([f[k], f[k + 1], f[k + 2]]);
  return out;
}

/**
 * Busca com filtro de supermercado. Sem consulta e com filtro: produtos disponíveis
 * no supermercado (mais presentes em Manaus primeiro). Cada item traz:
 * ofertas (todas), noFiltro (a mais barata no filtro), menorFora (a menor fora do filtro, física).
 */
export function buscarComFiltro(produtos, textos, consulta, lojas, filtro, chaveRedeDe, { limite = 400, dias = [], hoje = "" } = {}) {
  const q = String(consulta || "").trim();
  let idxs;
  if (q) idxs = buscar(produtos, textos, q, { limite: 20000, dias, hoje });
  else {
    idxs = produtos.map((_, i) => i);
    idxs.sort((a, b) => produtos[b][5].length - produtos[a][5].length || a - b);
  }
  if (!filtro) return { total: idxs.length, idxs: idxs.slice(0, limite) };
  const saida = [];
  for (const i of idxs) {
    let tem = false;
    const f = produtos[i][5];
    for (let k = 0; k < f.length; k += 3) if (lojaNoFiltro(f[k], lojas, filtro, chaveRedeDe)) { tem = true; break; }
    if (tem) saida.push(i);
  }
  return { total: saida.length, idxs: saida.slice(0, limite) };
}

/** Resume um produto em relação ao filtro: preço no filtro, onde, e menor preço fora. */
export function resumoFiltro(produtoLinha, lojas, filtro, chaveRedeDe) {
  if (!filtro) return null;
  let noFiltro = null;
  let menorFora = null;
  let menorGeral = null;
  for (const o of ofertasDaLinha(produtoLinha)) {
    if (lojas[o[0]]?.[2] === "online") continue;
    if (!menorGeral || o[1] < menorGeral[1]) menorGeral = o;
    if (lojaNoFiltro(o[0], lojas, filtro, chaveRedeDe)) { if (!noFiltro || o[1] < noFiltro[1]) noFiltro = o; }
    else if (!menorFora || o[1] < menorFora[1]) menorFora = o;
  }
  return { noFiltro, menorFora, menorGeral };
}

function medianaDe(valores) {
  const v = [...valores].sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * Preços de cada item da lista por unidade e por rede (menor preço entre equivalentes).
 * itens: [{ idx, idxs, qtd }]. Devolve também a mediana de Manaus e o menor preço de cada item.
 */
export function precosDaLista(produtos, lojas, itens, chaveRedeDe) {
  const porUnidade = new Map();
  const porRede = new Map();
  const info = [];
  const porItemUnidade = [];
  const porItemRede = [];
  const porItemRedeFilial = [];
  itens.forEach((it, pos) => {
    const idxs = it.idxs && it.idxs.length ? it.idxs : [it.idx];
    const u = new Map();
    const todos = [];
    for (const pi of idxs) {
      if (!produtos[pi]) continue;
      for (const o of ofertasDaLinha(produtos[pi])) {
        if (lojas[o[0]]?.[2] === "online") continue;
        const antes = u.get(o[0]);
        if (!antes || o[1] < antes[0]) u.set(o[0], [o[1], pi]);
        todos.push(o[1]);
      }
    }
    const r = new Map();
    for (const [li, [preco, pi]] of u) {
      const ch = chaveRedeDe(li);
      const antes = r.get(ch);
      if (!antes || preco < antes[0]) r.set(ch, [preco, li, pi]);
      if (!porUnidade.has(li)) porUnidade.set(li, new Map());
      porUnidade.get(li).set(pos, [preco, li, pi]);
    }
    for (const [ch, v] of r) {
      if (!porRede.has(ch)) porRede.set(ch, new Map());
      porRede.get(ch).set(pos, v);
    }
    porItemUnidade.push(u);
    porItemRede.push(r);
    const mediana = medianaDe(todos);
    const menor = todos.length ? Math.min(...todos) : null;
    let menorLoja = null;
    if (menor != null) for (const [li, [preco]] of u) if (preco === menor) { menorLoja = li; break; }
    info.push({ mediana, menor, menorLoja, ofertas: todos.length });
  });
  return { porUnidade, porRede, info, porItemUnidade, porItemRede };
}

/**
 * Ranking "onde sua lista sai mais barata": cobertura primeiro (mais itens primeiro),
 * depois o índice médio de preço em relação à mediana de Manaus (mais barato na média primeiro).
 */
export function rankingLojaUnica(precos, itens, lojas, redes, { tipo = "rede", limite = 0 } = {}) {
  const mapa = tipo === "rede" ? precos.porRede : precos.porUnidade;
  const linhas = [];
  for (const [id, m] of mapa) {
    let total = 0, somaMediana = 0, somaRazao = 0, cobertos = 0, abaixo = 0;
    const filiais = new Set();
    for (const [pos, v] of m) {
      const qtd = itens[pos].qtd;
      total += v[0] * qtd;
      const med = precos.info[pos].mediana;
      if (med) { somaMediana += med * qtd; somaRazao += (v[0] / med) * qtd; }
      if (precos.info[pos].menor != null && v[0] <= precos.info[pos].menor) abaixo += 1;
      cobertos += 1;
      filiais.add(v[1]);
    }
    const qtdCoberta = [...m.keys()].reduce((s, pos) => s + itens[pos].qtd, 0);
    const linha = {
      id, tipo, cobertos, total, filiais: [...filiais],
      indice: somaMediana ? total / somaMediana : null, // total da loja ÷ soma das medianas dos mesmos itens
      mediana: Math.round(somaMediana), abaixo,
    };
    if (tipo === "rede") {
      const r = redes.get(id);
      linha.nome = r ? r.nome : String(id);
    } else {
      linha.nome = lojas[id]?.[0] || "";
      linha.bairro = lojas[id]?.[1] || "";
    }
    linhas.push(linha);
  }
  linhas.sort((a, b) => b.cobertos - a.cobertos || (a.indice ?? 9) - (b.indice ?? 9) || a.total - b.total);
  // referência: a mais cara (maior índice) entre as que têm a mesma cobertura
  const piorPorCobertura = new Map();
  for (const l of linhas) {
    const p = piorPorCobertura.get(l.cobertos);
    if (!p || (l.indice ?? 0) > (p.indice ?? 0)) piorPorCobertura.set(l.cobertos, l);
  }
  for (const l of linhas) {
    l.economiaMediana = l.mediana - l.total;
    l.economiaMedianaPct = l.mediana ? (l.economiaMediana / l.mediana) * 100 : null;
    const pior = piorPorCobertura.get(l.cobertos);
    l.maisCara = null;
    l.economiaMaisCara = 0;
    l.economiaMaisCaraPct = 0;
    // compara só os itens em comum com a mais cara da mesma cobertura (bases diferentes enganam)
    if (pior && pior !== l) {
      const meu = mapa.get(l.id), dela = mapa.get(pior.id);
      let meuC = 0, delaC = 0, comuns = 0;
      for (const [pos, v] of meu) {
        const o = dela.get(pos);
        if (!o) continue;
        comuns += 1;
        meuC += v[0] * itens[pos].qtd;
        delaC += o[0] * itens[pos].qtd;
      }
      if (comuns) {
        l.maisCara = { id: pior.id, nome: pior.nome, bairro: pior.bairro || "", total: delaC, comuns };
        l.economiaMaisCara = delaC - meuC;
        l.economiaMaisCaraPct = delaC ? ((delaC - meuC) / delaC) * 100 : 0;
      }
    }
  }
  if (linhas.length) {
    const maxCob = linhas[0].cobertos;
    const topo = linhas.filter((l) => l.cobertos === maxCob);
    const melhor = [...topo].sort((a, b) => (a.indice ?? 9) - (b.indice ?? 9))[0];
    melhor.seloMedia = true;
    topo[0].seloCobertura = true;
    // melhor cobertura também marcada em quem cobre mais, mesmo empatado: marca todos com max? só o primeiro do ranking
  }
  return limite ? linhas.slice(0, limite) : linhas;
}

function precoEm(precos, tipo, id, pos) {
  const mapa = tipo === "rede" ? precos.porRede : precos.porUnidade;
  return mapa.get(id)?.get(pos) || null;
}

/**
 * Comparativo direto: supermercado A x supermercado B x cesta mista (menor preço item a item).
 * a, b: { tipo: "rede"|"loja", id }.
 */
export function compararLojas(precos, itens, a, b) {
  const linhas = [];
  let totalA = 0, totalB = 0, cobA = 0, cobB = 0;
  let comuns = 0, totalAComuns = 0, totalBComuns = 0, mistaComuns = 0;
  let mistaA = 0, mistaB = 0, mista = 0, comPreco = 0;
  let venceA = 0, venceB = 0, empate = 0;
  itens.forEach((it, pos) => {
    const pa = a ? precoEm(precos, a.tipo, a.id, pos) : null;
    const pb = b ? precoEm(precos, b.tipo, b.id, pos) : null;
    const inf = precos.info[pos];
    const q = it.qtd;
    if (inf.menor != null) { mista += inf.menor * q; comPreco += 1; }
    if (pa) { totalA += pa[0] * q; cobA += 1; if (inf.menor != null) mistaA += inf.menor * q; }
    if (pb) { totalB += pb[0] * q; cobB += 1; if (inf.menor != null) mistaB += inf.menor * q; }
    if (pa && pb) {
      comuns += 1;
      totalAComuns += pa[0] * q;
      totalBComuns += pb[0] * q;
      if (inf.menor != null) mistaComuns += inf.menor * q;
      if (pa[0] < pb[0]) venceA += 1; else if (pb[0] < pa[0]) venceB += 1; else empate += 1;
    }
    let vencedor = null;
    if (pa && pb) vencedor = pa[0] < pb[0] ? "a" : pb[0] < pa[0] ? "b" : "empate";
    else if (pa) vencedor = "a";
    else if (pb) vencedor = "b";
    linhas.push({
      pos, qtd: q,
      a: pa ? { preco: pa[0], filial: pa[1] } : null,
      b: pb ? { preco: pb[0], filial: pb[1] } : null,
      menor: inf.menor, menorLoja: inf.menorLoja, mediana: inf.mediana != null ? Math.round(inf.mediana) : null,
      vencedor,
    });
  });
  const economia = totalBComuns - totalAComuns; // positivo: A mais barato que B
  return {
    totalA, cobA, totalB, cobB, total: itens.length,
    comuns, totalAComuns, totalBComuns, mistaComuns,
    economia, economiaPct: totalBComuns ? (economia / totalBComuns) * 100 : null,
    mistaA, mistaB, mista, comPreco,
    convenienciaA: totalA - mistaA, convenienciaAPct: mistaA ? ((totalA - mistaA) / mistaA) * 100 : null,
    convenienciaB: totalB - mistaB, convenienciaBPct: mistaB ? ((totalB - mistaB) / mistaB) * 100 : null,
    venceA, venceB, empate,
    linhas,
  };
}

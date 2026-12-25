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

// Cesta v3 — funções puras compartilhadas entre o app e o build (busca, medidas, lista).
import { IDADE_MAXIMA_DIAS, IDADE_MAXIMA_SEMANAL_DIAS, limiteDeIdade, TEXTO_PRAZO, eanValido, palavrasDistintivas, palavrasDoNome, versoes } from "../comum/regras.js";
import { lerMedida } from "../comum/medida.js";

export { IDADE_MAXIMA_DIAS, limiteDeIdade, TEXTO_PRAZO };
/** Formato do índice. O worker recusa outra versão em vez de ler errado. */
export const VERSAO_INDICE = 5;

/** Detalhes dos produtos em fatias: a mesma conta na montagem e no app diz em qual arquivo está cada um. */
export const FATIAS = 64;
export function fatiaDaChave(k) {
  let h = 0;
  for (let i = 0; i < k.length; i += 1) h = (h * 31 + k.charCodeAt(i)) >>> 0;
  return h % FATIAS;
}

export function fold(texto) {
  return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Medida curta usada para separar embalagens do mesmo código ("0.45kg"), igual à do coletor. */
export function sufixoMedida(qtd, un) {
  return qtd > 0 && un ? +Number(qtd).toFixed(3) + un : "";
}

/** Chave estável do produto: a gravada na linha ou a padrão. */
export function chaveDaLinha(l) {
  return l[6] || (l[4] ? "ean:" + l[4] : "nome:" + fold(l[0]));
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

/** Medida para mostrar ao lado do nome: "500 g · 12 un", "vendido por kg, peça de cerca de 3,5 kg". */
export function textoMedida(qtd, un, extra = null) {
  if (extra?.g) return "vendido por " + (un === "l" ? "litro" : "kg") + (extra.g > 1 ? ", peça de cerca de " + String(+Number(extra.g).toFixed(1)).replace(".", ",") + " kg" : "");
  return [rotuloMedida(qtd, un), extra?.c ? extra.c + " un" : ""].filter(Boolean).join(" · ");
}

/** Preço por kg, por litro ou por unidade (só quando a embalagem tem mais de 1 unidade ou peso/volume). */
export function precoPorBase(centavos, qtd, un, extra = null) {
  if (!(qtd > 0) || !un || extra?.i) return ""; // medida em dúvida: sem preço por kg
  if (extra?.g) return un === "l" ? "o litro" : "o kg";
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

/** Dia AAAA-MM-DD, n dias antes. */
export function diaMenos(dia, n) {
  const t = Date.parse(dia + "T12:00:00Z");
  return Number.isNaN(t) ? "" : new Date(t - n * 86400000).toISOString().slice(0, 10);
}

/** Idade em palavras para o frescor das fontes: "hoje", "ontem", "há 9 dias". */
export function idadeTexto(dia, hoje) {
  const d = dia ? idadeDias(dia, hoje) : null;
  if (d == null) return "data não informada";
  if (d <= 0) return "hoje";
  return d === 1 ? "ontem" : "há " + d + " dias";
}

/**
 * Cópia dos produtos só com os preços que podem entrar em conta: com data, dentro do
 * limite de idade e com encarte ainda válido. x = extras do índice ("produto:loja" -> [link, validade]).
 * semanais = posições de dias que são de notas dos dados abertos da SEFAZ, com prazo próprio.
 */
export function soPrecosValidos(produtos, { dias, semanais = [], hoje, x = {}, limite = IDADE_MAXIMA_DIAS } = {}) {
  const corte = diaMenos(hoje, limite);
  const corteSemanal = diaMenos(hoje, Math.max(limite, IDADE_MAXIMA_SEMANAL_DIAS));
  const daSemana = new Set(semanais);
  const bom = dias.map((d, i) => Boolean(d) && d >= (daSemana.has(i) ? corteSemanal : corte));
  return produtos.map((p, pi) => {
    const f = p[5];
    let igual = true;
    const novo = [];
    for (let k = 0; k < f.length; k += 3) {
      const ate = x[pi + ":" + f[k]]?.[1];
      if (bom[f[k + 2]] && !(ate && ate < hoje)) novo.push(f[k], f[k + 1], f[k + 2]);
      else igual = false;
    }
    if (igual) return p;
    const c = p.slice();
    c[5] = novo;
    return c;
  });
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
export function buscar(produtos, textos, consulta, { limite = 200, dias = [], semanais = [], hoje = "" } = {}) {
  const ean = eanValido(consulta);
  if (ean && /^[\d\s.-]+$/.test(String(consulta).trim())) {
    const achados = [];
    for (let i = 0; i < produtos.length; i += 1) if (produtos[i][4] === ean) achados.push(i);
    return achados.slice(0, limite);
  }
  const q = tokens(consulta);
  if (!q.length) return [];
  const pads = q.map((t) => variantes(t).map((v) => " " + v));
  const daSemana = new Set(semanais);
  const noPrazo = dias.map((d, i) => (idadeDias(d, hoje) ?? 99) <= limiteDeIdade(daSemana.has(i)));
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
    // "Caixa com 70" sem confirmação conta pelo tamanho de um: nunca sobe por um total que pode não existir.
    const qtd = p[2] > 0 ? p[2] / (p[7]?.x || 1) : 1;
    let menor = Number.MAX_SAFE_INTEGER; // sem preço válido: vai para o fim
    for (let k = 1; k < f.length; k += 3) if (f[k] < menor) menor = f[k];
    const primeira = txt.startsWith(pads[0][0]) || pads[0].some((v) => txt.startsWith(v)) ? 1 : 0;
    const exata = q.every((t) => txt.includes(" " + t + " ")) ? 1 : 0;
    let recente = !(dias.length && hoje);
    for (let k = 2; k < f.length && !recente; k += 3) recente = noPrazo[f[k]] === true;
    // Relevância primeiro (palavra inicial, palavras inteiras, preço recente),
    // depois o mais barato por kg/L/unidade; produto achado em 1 loja só fica atrás.
    const relev = primeira * 2 + exata + (recente ? 1 : 0) + (f.length >= 6 ? 1 : 0);
    saida.push([relev, menor / qtd, i]);
  }
  saida.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  return saida.slice(0, limite).map((x) => x[2]);
}

function distancia(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let antes = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const linha = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j += 1) {
      linha[j] = Math.min(antes[j] + 1, linha[j - 1] + 1, antes[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (linha[j] < menor) menor = linha[j];
    }
    if (menor > max) return max + 1;
    antes = linha;
  }
  return antes[b.length];
}

/** Palavras do catálogo e em quantos produtos aparecem, para o "Você quis dizer". */
export function vocabulario(textos) {
  const v = new Map();
  for (const t of textos) for (const p of t.trim().split(" ")) if (p.length >= 3 && !/\d/.test(p)) v.set(p, (v.get(p) || 0) + 1);
  return v;
}

/** Consulta corrigida pelas palavras do catálogo, ou "" se não houver sugestão. */
export function voceQuisDizer(consulta, vocab) {
  let mudou = false;
  const saida = tokens(consulta).map((t) => {
    if (/\d/.test(t) || t.length < 3) return t;
    for (const p of vocab.keys()) if (p.startsWith(t)) return t;
    const max = t.length >= 6 ? 2 : 1;
    let melhor = null;
    for (const [p, n] of vocab) {
      if (n < 2) continue;
      const d = distancia(t, p, max);
      if (d <= max && (!melhor || d < melhor.d || (d === melhor.d && n > melhor.n))) melhor = { p, d, n };
    }
    if (!melhor) return t;
    mudou = true;
    return melhor.p;
  });
  return mudou ? saida.join(" ") : "";
}

const juntar = (conjunto) => [...conjunto].sort().join(" ");
const mesmaMedida = (p, q) => q[3] === p[3] && q[2] > 0 && (p[7]?.c || 0) === (q[7]?.c || 0) && Math.abs(q[2] / p[2] - 1) <= 0.02;

/**
 * Produtos equivalentes para a lista: mesma medida (±2%) e as mesmas palavras que identificam
 * o produto. Só pode sobrar palavra de embalagem ou neutra ("tradicional"). Ex.: "Cafe Pilao
 * 500g" casa com "Café Pilão Tradicional 500g"; "Suco X 1L" não casa com "Suco X Uva 1L".
 * Devolve índices (o próprio primeiro).
 */
export function equivalentes(produtos, textos, idx, max = 40) {
  const p = produtos[idx];
  if (!(p[2] > 0)) return [idx];
  const nome = palavrasDistintivas(p[0]);
  if (nome.size < 2 && !p[1]) return [idx];
  const completo = juntar(palavrasDistintivas(p[0] + " " + (p[1] || "")));
  const inicio = tokens(p[0])[0];
  if (!inicio) return [idx];
  const pre = " " + (inicio.endsWith("s") && inicio.length > 3 ? inicio.slice(0, -1) : inicio);
  const out = [idx];
  for (let i = 0; i < produtos.length && out.length < max; i += 1) {
    const q = produtos[i];
    if (i === idx || !mesmaMedida(p, q) || !textos[i].startsWith(pre)) continue;
    if (versoes(p[0]) !== versoes(q[0])) continue;
    if (juntar(palavrasDistintivas(q[0] + " " + (q[1] || ""))) === completo) out.push(i);
  }
  return out;
}

/** Produto para animal. "Garrafa PET" não conta. */
const PARA_ANIMAL = /\b(caes|cao|cachorros?|gat[oa]s?|racao|racoes|pet ?shop|pet food)\b/;
const paraAnimal = (p) => PARA_ANIMAL.test(fold(p[0] + " " + (p[1] || "")));

/**
 * Produto parecido (não igual) da mesma versão e medida, com preço menor. Nunca entra na conta:
 * serve para a pessoa decidir a troca. precoAtual em centavos; validos = produtos só com preços válidos.
 */
export function parecidoMaisBarato(validos, textos, lojas, idx, idxs, precoAtual) {
  const p = validos[idx];
  if (!(p[2] > 0) || !(precoAtual > 0)) return null;
  const base = palavrasDoNome(p[0])[0];
  const marca = palavrasDistintivas(p[1] || "");
  const proprias = [...palavrasDistintivas(p[0])].filter((t) => t !== base && !marca.has(t));
  const iguais = new Set(idxs);
  const inicio = tokens(p[0])[0];
  if (!inicio) return null;
  let melhor = null;
  for (let i = 0; i < validos.length; i += 1) {
    const q = validos[i];
    if (iguais.has(i) || !mesmaMedida(p, q) || !textos[i].startsWith(" " + inicio + " ")) continue;
    let menor = null;
    for (let k = 0; k < q[5].length; k += 3) {
      if (lojas[q[5][k]]?.[2] === "online") continue;
      if (!menor || q[5][k + 1] < menor.preco) menor = { idx: i, loja: q[5][k], preco: q[5][k + 1], dia: q[5][k + 2] };
    }
    if (!menor || menor.preco >= precoAtual || (melhor && menor.preco >= melhor.preco)) continue;
    // Abaixo da metade costuma ser erro de cadastro ou outra embalagem.
    if (paraAnimal(p) !== paraAnimal(q)) continue; // "Arroz para Cães" não substitui arroz
    if (menor.preco < precoAtual * 0.5 || versoes(p[0]) !== versoes(q[0])) continue;
    const outras = palavrasDistintivas(q[0]);
    if (proprias.length && proprias.filter((t) => outras.has(t)).length < proprias.length / 2) continue;
    melhor = menor;
  }
  return melhor;
}

/**
 * Onde comprar a lista. itens: [{ idx, idxs, qtd }]; lojas: tabela l do índice.
 * Lojas online ficam fora. Devolve { linhas, separado, unica, par, semPreco, total }:
 * linhas[i] diz qual produto, loja, preço e dia entraram na conta, então a soma fecha com o total.
 * Cada compra é em uma loja só: `unica` e `par` nunca somam unidades. `grupo` dá a rede da loja,
 * para o par ser de duas redes diferentes.
 */
export function ondeComprar(produtos, lojas, itens, { incluirOnline = false, grupo = (li) => li } = {}) {
  const porLoja = new Map();
  let separado = 0;
  let semPreco = 0;
  const linhas = itens.map((it, pos) => {
    let melhor = null;
    for (const pi of it.idxs && it.idxs.length ? it.idxs : [it.idx]) {
      const f = produtos[pi]?.[5] || [];
      for (let k = 0; k < f.length; k += 3) {
        const o = { idx: it.idx, pi, loja: f[k], preco: f[k + 1], dia: f[k + 2] };
        if (!incluirOnline && lojas[o.loja]?.[2] === "online") continue;
        if (!porLoja.has(o.loja)) porLoja.set(o.loja, new Map());
        const antes = porLoja.get(o.loja).get(pos);
        if (!antes || o.preco < antes.preco) porLoja.get(o.loja).set(pos, o);
        if (!melhor || o.preco < melhor.preco) melhor = o;
      }
    }
    if (!melhor) semPreco += 1;
    else separado += melhor.preco * it.qtd;
    return melhor;
  });
  const unica = [];
  for (const [loja, precos] of porLoja) {
    let total = 0;
    for (const [pos, o] of precos) total += o.preco * itens[pos].qtd;
    unica.push({ loja, total, cobertos: precos.size });
  }
  unica.sort((a, b) => b.cobertos - a.cobertos || a.total - b.total);
  // Melhor par: entre as 60 lojas com mais itens.
  const cand = unica.slice(0, 60);
  let par = null;
  for (let a = 0; a < cand.length; a += 1) {
    for (let b = a + 1; b < cand.length; b += 1) {
      if (grupo(cand[a].loja) === grupo(cand[b].loja)) continue;
      const pa = porLoja.get(cand[a].loja);
      const pb = porLoja.get(cand[b].loja);
      let total = 0, cobertos = 0, usaA = 0, usaB = 0;
      itens.forEach((it, pos) => {
        const x = pa.get(pos)?.preco, y = pb.get(pos)?.preco;
        if (x == null && y == null) return;
        cobertos += 1;
        if (y == null || (x != null && x <= y)) { total += x * it.qtd; usaA += 1; } else { total += y * it.qtd; usaB += 1; }
      });
      if (!usaA || !usaB) continue;
      if (!par || cobertos > par.cobertos || (cobertos === par.cobertos && total < par.total)) par = { a: cand[a].loja, b: cand[b].loja, total, cobertos };
    }
  }
  if (par) {
    const pa = porLoja.get(par.a), pb = porLoja.get(par.b);
    par.divisao = itens.map((it, pos) => {
      const x = pa.get(pos), y = pb.get(pos);
      if (!x && !y) return { idx: it.idx, loja: null };
      const deA = !y || (x && x.preco <= y.preco);
      const o = deA ? x : y;
      return { idx: it.idx, pi: o.pi, preco: o.preco, loja: o.loja, dia: o.dia, qtd: it.qtd };
    });
  }
  return { linhas, unica, par, separado, semPreco, total: itens.length };
}

/** O sufixo antigo é a medida atual multiplicada por um número do nome ("51", "12 unidades") ou o peso da peça? */
function medidaAntiga(sufixo, p, nomeSalvo) {
  const m = String(sufixo).match(/^([\d.]+)(kg|l|un)/);
  if (!m || !(p[2] > 0)) return false;
  const q = Number(m[1]);
  if (p[7]?.g) return m[2] === "kg" && (q === p[7].g || q > 1);
  if (m[2] !== p[3] && m[2] !== "un" && p[3] !== "un") return Math.abs(q / p[2] - 1) < 0.01; // leite em pó "300ml" e "300g": o mesmo pacote
  if (m[2] !== p[3]) return Boolean(p[3] === "un" && p[2] > 1); // copo e saco de lixo: antes em litros, agora em unidades
  const vezes = q / p[2];
  const n = Math.round(vezes);
  return n > 1 && Math.abs(vezes / n - 1) < 0.01 && new RegExp("(?<!\\d)" + n + "(?!\\d)").test(fold(p[0]) + (Math.abs((lerMedida(nomeSalvo)?.qtd || 0) / p[2] - 1) < 0.02 ? " " + nomeSalvo : ""));
}

/**
 * Acha o produto de um item guardado na lista. Devolve { idx } ou { opcoes: [índices] } quando
 * a chave antiga serve a mais de uma embalagem, ou null se não está no catálogo.
 */
export function resolverItem(item, produtos, { porChave, porEan, porNome }) {
  const k = String(item?.k || "");
  if (porChave.has(k)) return { idx: porChave.get(k) };
  const m = k.match(/^ean:(\d+)(?::(.+))?$/);
  if (m) {
    const todos = porEan.get(m[1].replace(/^0+/, "")) || [];
    const certos = m[2] ? todos.filter((i) => sufixoMedida(produtos[i][2], produtos[i][3]) === m[2]) : todos;
    if (certos.length === 1) return { idx: certos[0] };
    if (certos.length > 1) return { opcoes: certos };
    // Chave de antes da v3.3, com a medida errada ("ean:…:49.215l"): vale quando a medida antiga se
    // explica pela atual. Se não, a pessoa escolhe; o app não troca caixa por unidade em silêncio.
    if (m[2] && todos.length) {
      const nomeSalvo = fold(item?.nome || "").trim();
      const mesmo = todos.filter((i) => (nomeSalvo && fold(produtos[i][0]).trim() === nomeSalvo) || medidaAntiga(m[2], produtos[i], nomeSalvo));
      return mesmo.length === 1 ? { idx: mesmo[0] } : { opcoes: mesmo.length ? mesmo : todos };
    }
  }
  // Código que saiu do catálogo ou item sem código: procura pelo nome guardado.
  const nome = fold(item?.nome || (k.startsWith("nome:") ? k.slice(5) : "")).trim();
  const iguais = (nome && porNome.get(nome)) || [];
  if (iguais.length === 1) return { idx: iguais[0] };
  if (iguais.length > 1) return { opcoes: iguais.slice(0, 6) };
  return null;
}

/** Mapas usados por resolverItem. */
export function mapasDeChave(produtos) {
  const porChave = new Map(), porEan = new Map(), porNome = new Map();
  const por = (mapa, chave, i) => { if (!mapa.has(chave)) mapa.set(chave, []); mapa.get(chave).push(i); };
  produtos.forEach((p, i) => {
    porChave.set(chaveDaLinha(p), i);
    if (p[4]) por(porEan, p[4], i);
    por(porNome, fold(p[0]).trim(), i);
  });
  return { porChave, porEan, porNome };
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
 * no supermercado (mais presentes em Manaus primeiro). `precos` ordena só pelos preços válidos. Cada item traz:
 * ofertas (todas), noFiltro (a mais barata no filtro), menorFora (a menor fora do filtro, física).
 * `aceita(i)` deixa passar só parte dos produtos; `ordem`: "" (relevância), "preco", "base" ou "perto"
 * (`distancia(li)` em km).
 */
export function buscarComFiltro(produtos, textos, consulta, lojas, filtro, chaveRedeDe, { limite = 400, dias = [], semanais = [], hoje = "", precos = produtos, aceita = null, ordem = "", distancia = () => null } = {}) {
  const q = String(consulta || "").trim();
  let idxs;
  if (q) idxs = buscar(precos, textos, q, { limite: 20000, dias, semanais, hoje });
  else {
    idxs = produtos.map((_, i) => i);
    idxs.sort((a, b) => precos[b][5].length - precos[a][5].length || a - b);
  }
  if (aceita) idxs = idxs.filter(aceita);
  if (ordem) {
    // O menor valor entre as ofertas que contam: as do supermercado escolhido, se houver um, e nunca as online.
    const menor = (i) => {
      const p = precos[i];
      let v = Infinity;
      for (let k = 0; k < p[5].length; k += 3) {
        const li = p[5][k];
        if (lojas[li]?.[2] === "online" || !lojaNoFiltro(li, lojas, filtro, chaveRedeDe)) continue;
        const o = ordem === "perto" ? distancia(li) ?? Infinity : p[5][k + 1];
        if (o < v) v = o;
      }
      if (ordem !== "base") return v;
      return p[2] > 0 && p[3] && !p[7]?.i ? v / (p[7]?.g ? 1 : p[2] / (p[7]?.x || 1)) : Infinity;
    };
    idxs = idxs.map((i, pos) => [menor(i), pos, i]).sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0])).map((v) => v[2]);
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
 * Preços de cada item da lista por loja e por rede (menor preço entre equivalentes).
 * itens: [{ idx, idxs, qtd }]. Uma compra acontece em uma loja só: `porRede` traz os preços da melhor
 * loja de cada rede, nunca a soma de várias. `redes` diz qual é ela e em quantas lojas da rede há preço.
 * Devolve também a mediana de Manaus e o menor preço de cada item.
 */
export function precosDaLista(produtos, lojas, itens, chaveRedeDe) {
  const porUnidade = new Map();
  const info = [];
  itens.forEach((it, pos) => {
    const idxs = it.idxs && it.idxs.length ? it.idxs : [it.idx];
    const u = new Map();
    const todos = [];
    for (const pi of idxs) {
      if (!produtos[pi]) continue;
      for (const o of ofertasDaLinha(produtos[pi])) {
        if (lojas[o[0]]?.[2] === "online") continue;
        const antes = u.get(o[0]);
        if (!antes || o[1] < antes[0]) u.set(o[0], [o[1], pi, o[2]]);
        todos.push(o[1]);
      }
    }
    for (const [li, [preco, pi, dia]] of u) {
      if (!porUnidade.has(li)) porUnidade.set(li, new Map());
      porUnidade.get(li).set(pos, [preco, li, pi, dia]);
    }
    const mediana = medianaDe(todos);
    const menor = todos.length ? Math.min(...todos) : null;
    let menorLoja = null, menorDia = null;
    if (menor != null) for (const [li, [preco, , dia]] of u) if (preco === menor) { menorLoja = li; menorDia = dia; break; }
    info.push({ mediana, menor, menorLoja, menorDia, ofertas: todos.length, diverge: idxs.some((pi) => produtos[pi]?.[7]?.d) });
  });
  const precos = { porUnidade, porRede: new Map(), redes: new Map(), info };
  for (const [li, m] of porUnidade) {
    const ch = chaveRedeDe(li);
    const nova = { li, cobertos: m.size, indice: indiceDe(m, itens, info), total: [...m].reduce((t, [pos, v]) => t + v[0] * itens[pos].qtd, 0) };
    const r = precos.redes.get(ch);
    if (!r) { precos.redes.set(ch, { ...nova, lojas: 1, itens: new Set(m.keys()) }); continue; }
    r.lojas += 1;
    for (const pos of m.keys()) r.itens.add(pos);
    if (nova.cobertos > r.cobertos || (nova.cobertos === r.cobertos && ((nova.indice ?? 9) < (r.indice ?? 9) || (nova.indice === r.indice && nova.total < r.total)))) Object.assign(r, nova);
  }
  for (const [ch, r] of precos.redes) precos.porRede.set(ch, porUnidade.get(r.li));
  return precos;
}

/** Total da loja ÷ soma das medianas dos mesmos itens. Preço em dúvida não entra. */
function indiceDe(m, itens, info) {
  let total = 0, medianas = 0;
  for (const [pos, v] of m) {
    if (!info[pos].mediana || info[pos].diverge) continue;
    total += v[0] * itens[pos].qtd;
    medianas += info[pos].mediana * itens[pos].qtd;
  }
  return medianas ? total / medianas : null;
}

/** Cobertura mínima, em relação à maior, para concorrer a "Mais barato na média". */
export const COBERTURA_MINIMA = 0.8;
/** Diferença mínima nos itens em comum: menos que isso são "preços parecidos". */
export const DIFERENCA_MINIMA = 0.02;

/**
 * seloCobertura: quem tem mais itens da lista (o primeiro do ranking).
 * seloMedia: menor índice entre as lojas com pelo menos 80% da maior cobertura, abaixo da mediana de
 * Manaus, com ao menos uma concorrente de outra rede e 2% mais barata que cada uma nos itens em comum.
 * Sem isso, nenhum selo; `parecidos` diz que havia concorrentes e a diferença é pequena.
 */
function marcarSelos(linhas, mapa, itens, info, redeDe) {
  if (!linhas.length) return;
  const maior = linhas[0];
  maior.seloCobertura = true;
  const concorrem = linhas.filter((l) => l.cobertos >= maior.cobertos * COBERTURA_MINIMA && l.indice != null).sort((a, b) => a.indice - b.indice || b.cobertos - a.cobertos);
  const melhor = concorrem[0];
  const rivais = concorrem.filter((l) => redeDe(l) !== redeDe(melhor));
  if (!rivais.length) return;
  let comparou = false;
  const vence = rivais.every((r) => {
    let minha = 0, dela = 0;
    for (const [pos, v] of mapa.get(melhor.id)) {
      const o = mapa.get(r.id).get(pos);
      if (o && !info[pos].diverge) { minha += v[0] * itens[pos].qtd; dela += o[0] * itens[pos].qtd; }
    }
    if (dela) comparou = true;
    return !dela || minha <= dela * (1 - DIFERENCA_MINIMA);
  });
  if (vence && comparou && melhor.indice < 1) melhor.seloMedia = true;
  else if (!vence) maior.parecidos = true;
}

/**
 * Ranking "onde sua lista sai mais barata": cobertura primeiro (mais itens primeiro),
 * depois o índice médio de preço em relação à mediana de Manaus (mais barato na média primeiro).
 */
export function rankingLojaUnica(precos, itens, lojas, redes, { tipo = "rede", limite = 0 } = {}) {
  const mapa = tipo === "rede" ? precos.porRede : precos.porUnidade;
  const linhas = [];
  for (const [id, m] of mapa) {
    let total = 0, somaMediana = 0, cobertos = 0, abaixo = 0;
    for (const [pos, v] of m) {
      const qtd = itens[pos].qtd;
      total += v[0] * qtd;
      const med = precos.info[pos].mediana;
      if (med) somaMediana += med * qtd;
      if (precos.info[pos].menor != null && v[0] <= precos.info[pos].menor) abaixo += 1;
      cobertos += 1;
    }
    const linha = {
      id, tipo, cobertos, total,
      indice: indiceDe(m, itens, precos.info),
      mediana: Math.round(somaMediana), abaixo,
    };
    if (tipo === "rede") {
      const r = redes.get(id);
      const melhor = precos.redes.get(id);
      linha.nome = r ? r.nome : String(id);
      linha.li = melhor.li;
      linha.lojasVistas = melhor.lojas; // lojas da rede com preço de algum item da lista
      linha.cobertosRede = melhor.itens.size; // itens que a rede tem somando todas as lojas
    } else {
      linha.li = id;
      linha.nome = lojas[id]?.[0] || "";
      linha.bairro = lojas[id]?.[1] || "";
    }
    linhas.push(linha);
  }
  for (const l of linhas) { l.economiaMediana = l.mediana - l.total; l.economiaMedianaPct = l.indice != null ? (1 - l.indice) * 100 : null; }
  linhas.sort((a, b) => b.cobertos - a.cobertos || (a.indice ?? 9) - (b.indice ?? 9) || a.total - b.total);
  // referência: a mais cara (maior índice) entre as que têm a mesma cobertura
  const piorPorCobertura = new Map();
  for (const l of linhas) {
    const p = piorPorCobertura.get(l.cobertos);
    if (!p || (l.indice ?? 0) > (p.indice ?? 0)) piorPorCobertura.set(l.cobertos, l);
  }
  for (const l of linhas) {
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
  marcarSelos(linhas, mapa, itens, precos.info, (l) => (tipo === "rede" ? l.id : redeDaLoja(l.nome).chave));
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
      a: pa ? { preco: pa[0], filial: pa[1], dia: pa[3] } : null,
      b: pb ? { preco: pb[0], filial: pb[1], dia: pb[3] } : null,
      menor: inf.menor, menorLoja: inf.menorLoja, menorDia: inf.menorDia, mediana: inf.mediana != null ? Math.round(inf.mediana) : null,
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
// A fonte de encartes do Atacadão aguarda o primeiro envio pelo WhatsApp.
// Enquanto isso, só o aviso inicial dela fica fora do topo; o painel de fontes mantém o detalhe.
export function fonteParaAlerta(fontes, estaVelho) {
  return (fontes || [])
    .filter((f) => !(f.nome === "Atacadão (encartes)" && f.tipo === "encarte" && f.aguardandoPrimeiroEncarte === true && !f.itens))
    .filter((f) => f.vazia || (f.dia && estaVelho(f.dia, f.semanal)))
    .sort((a, b) => (a.dia || "").localeCompare(b.dia || ""))[0];
}

// Medida da embalagem lida do nome do produto. A mesma regra vive no coletor
// (collector/normalizar.py) e as duas passam pelos mesmos casos: tests/fixtures/casos_medida.json.
const fold = (t) => String(t || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

const NUM = "(\\d+(?:[.,]\\d+)*)";
const UNID = "(kgs?|quilogramas?|kilogramas?|gramas?|gr|g|mililitros?|mls?|litros?|lts?|l|unidades?|und|unid|un|rolos?|latas?|garrafas?|saches?)";
const RE_PACK = new RegExp(`(?<![\\d.,])${NUM}\\s*[x×]\\s*${NUM}\\s*${UNID}\\b`, "g");
const RE_PACK_FIM = new RegExp(`(?<![\\d.,])${NUM}\\s*(kgs?|gr|g|mls?|litros?|lts?|l)\\s*[x×]\\s*(\\d{1,3})(?![\\d.,]|\\s*(?:kgs?|gr?|mls?|lts?|l|cm|mm|m)\\b)`, "g");
const RE_SIMPLES = new RegExp(`(?<![\\d.,])${NUM}\\s*${UNID}\\b`, "g");
const RE_NUTRIENTE = /(?<![\d.,])\d+(?:[.,]\d+)?\s*(?:g|gr|mg|gramas?)\s*(?:de\s+)?(?:proteinas?|proteica|protein|prot|whey|fibras?|colageno|creatina|carboidratos?|nutrientes?)\b/g;
const RE_NUTRIENTE_ANTES = /\b(?:proteinas?|protein|whey)\s+(?:de\s+)?\d+(?:[.,]\d+)?\s*(?:g|gr)\b/g;
const RE_SO_PROTEINA = /(?:proteinas?|proteica|protein|prot|whey|nutrientes?)$/;
/** Vendido por unidade: o volume é a capacidade do recipiente, não o conteúdo. */
const RE_RECIPIENTE = /^(?:kit |pack )?(?:copos?|sac(?:o|os|ola|olas) (?:p\/ ?|para |de |plasticos? )*(?:lixo|freezer)|formas?|forminhas?|potes? (?:prafesta|plasticos?|descartave(?:l|is))|embalage(?:m|ns) de aluminio|marmite?x|pratos? (?:descartave|plastico)\w*)\b/;
/** "Leve 4 Pague 3": a embalagem tem 4; o 3 é só o preço. Também "Pague 3 Leve 4" e "L12 P10". */
const RE_LEVE = new RegExp(`\\b(?:leve|l)\\s*${NUM}\\s*${UNID}?\\s*(?:e|,|\\/|-)?\\s*(?:pague|p)\\s*${NUM}(?:\\s*${UNID}\\b)?`);
const RE_PAGUE_LEVE = new RegExp(`\\bpague\\s*${NUM}\\s*${UNID}?\\s*(?:e|,|\\/|-)?\\s*leve\\s*${NUM}(?:\\s*${UNID}\\b)?`);
const LIMITE_KIT = /\+|\bkit\b/;

function numero(txt, unidade) {
  let t = txt;
  if (t.includes(",") && t.includes(".")) t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  // "1.350ml" e "1,150g": separador de milhar.
  else if (/^\d{1,2}[.,]\d{3}$/.test(t) && /^(g|gr|gramas?|mls?|mililitros?)$/.test(unidade || "")) t = t.replace(/[.,]/, "");
  else t = t.replace(",", ".");
  return Number(t) || 0; // "8.1.528" é código, não medida: zero nunca vira embalagem
}
function classe(u) {
  if (/^(kgs?|quilogramas?|kilogramas?)$/.test(u)) return ["kg", 1];
  if (/^(g|gr|gramas?)$/.test(u)) return ["kg", 0.001];
  if (/^(l|lts?|litros?)$/.test(u)) return ["l", 1];
  if (/^(mls?|mililitros?)$/.test(u)) return ["l", 0.001];
  return ["un", 1];
}
function semPromocao(texto) {
  const a = texto.match(RE_LEVE), b = a ? null : texto.match(RE_PAGUE_LEVE);
  const m = a || b;
  if (!m) return texto;
  const [leva, uLeva, uPaga] = a ? [m[1], m[2], m[4]] : [m[3], m[4], m[2]];
  const u = uLeva || uPaga;
  const pesa = u && classe(u)[0] !== "un";
  const resto = texto.slice(0, m.index) + " " + texto.slice(m.index + m[0].length);
  // Sem unidade escrita, "L2 P1,8" é litro e "Fio Dental L130p100" é metro: não viram unidades.
  if (!u && (/[.,]/.test(m[0]) || (texto.startsWith("fio ") && numero(leva) >= 25))) return resto;
  // "Leve 10 Pague 8 Caixa com 10 Unidades": a contagem já está dita no resto do nome.
  if (!pesa && [...resto.matchAll(RE_SIMPLES)].some((x) => classe(x[2])[0] === "un" && numero(x[1]) === numero(leva))) return resto;
  return `${texto.slice(0, m.index)} ${leva} ${pesa ? u : "un"} ${texto.slice(m.index + m[0].length)}`;
}
const arred = (n) => Math.round(n * 10000) / 10000;
function fazer(qtd, un, extra = {}) {
  const q = arred(qtd);
  if (!(q > 0) || (un !== "un" && q > 60) || (un === "un" && (q < 1 || q > 240))) return null;
  return { qtd: q, un, ...extra };
}

/**
 * Medida dita pelo nome: { qtd, un, granel?, incerta?, contagem?, caixa? } ou null.
 *  granel: vendido por kg ("Melancia kg"), o preço é de 1 kg.
 *  incerta: o nome traz peso e contagem sem dizer se o peso é de cada um; não se mostra preço por kg.
 *  contagem: as unidades citadas ao lado do peso. caixa: N de "N x medida".
 */
export function lerMedida(nome) {
  let texto = fold(nome).replace(/\s+/g, " ").trim();
  if (!texto) return null;
  // "1953 KG" é nome de linha: ninguém vende embalagem de 100 kg ou mais.
  texto = texto.replace(/(?<![\d.,])\d{3,}\s*(?=(?:kgs?|quilogramas?|l|lts?|litros?)\b)/g, "");
  texto = semPromocao(texto).trim();
  const recipiente = RE_RECIPIENTE.test(texto);

  const temPeso = (t) => [...t.matchAll(RE_SIMPLES)].some((m) => classe(m[2])[0] !== "un");
  const semNutriente = texto.replace(RE_NUTRIENTE, " ");
  if (semNutriente !== texto) {
    const achados = texto.match(RE_NUTRIENTE) || [];
    if (temPeso(semNutriente) || achados.every((a) => parseFloat(a.replace(",", ".")) <= 60 && RE_SO_PROTEINA.test(a))) texto = semNutriente;
  }
  // "Whey 14g ... 250g": a grama logo depois da palavra só sai se houver outra medida.
  const semAntes = texto.replace(RE_NUTRIENTE_ANTES, " ");
  if (temPeso(semAntes)) texto = semAntes;

  const packs = [...texto.matchAll(RE_PACK)].map((m) => ({ n: numero(m[1]), t: numero(m[2], m[3]), u: m[3] }));
  for (const m of texto.matchAll(RE_PACK_FIM)) packs.push({ n: Number(m[3]), t: numero(m[1], m[2]), u: m[2] });
  if (packs.length > 1) return null;
  if (packs.length === 1) {
    const { n, t, u } = packs[0];
    const [un, fator] = classe(u);
    if (recipiente && un !== "un") return fazer(n, "un");
    return fazer(n * t * fator, un, un !== "un" && n >= 10 ? { caixa: n } : {});
  }

  const pesos = [];
  const contagens = [];
  for (const m of texto.matchAll(RE_SIMPLES)) {
    const [un, fator] = classe(m[2]);
    const v = numero(m[1], m[2]) * fator;
    if (un === "un") {
      // "Óleo 88 Lata 125g", "51 Garrafa 965ml": número da marca, não contagem.
      if (v >= 2 && /^(lata|garrafa|sache|rolo)$/.test(m[2])) continue;
      contagens.push({ v, i: m.index, f: m.index + m[0].length });
    } else pesos.push({ un, v, i: m.index, f: m.index + m[0].length });
  }
  if (recipiente) return contagens.length === 1 ? fazer(contagens[0].v, "un") : contagens.length ? null : fazer(1, "un");
  if (contagens.length > 1) return null;
  if (pesos.length > 1) {
    const a = pesos[0];
    if (pesos.some((p) => p.un !== a.un)) return null;
    const maior = Math.max(...pesos.map((p) => p.v)), menor = Math.min(...pesos.map((p) => p.v));
    if (Math.abs(maior / menor - 1) < 0.001) return LIMITE_KIT.test(texto) ? null : fazer(maior, a.un);
    // "302,4g (3 Unidades de 100,8g)": o maior já é o total.
    if (pesos.length === 2 && contagens.length && Math.abs(maior / (menor * contagens[0].v) - 1) < 0.02) return fazer(maior, a.un);
    return null;
  }
  if (pesos.length === 1) {
    const p = pesos[0], c = contagens[0];
    if (!c || c.v < 2) return fazer(p.v, p.un);
    const entre = c.f <= p.i ? texto.slice(c.f, p.i) : "";
    const cada = /^\s*\(?\s*cada\b/.test(texto.slice(p.f)) || /\bcada\b/.test(entre) || (c.f <= p.i && /^\s*(?:de|c\/|com)\s*$/.test(entre)) || /[x×]\s*$/.test(entre);
    if (cada) return fazer(p.v * c.v, p.un);
    return fazer(p.v, p.un, { incerta: true, contagem: c.v });
  }
  if (contagens.length === 1) return fazer(contagens[0].v, "un");
  if (/\b(kg|quilograma|kilograma)\b/.test(texto)) return { qtd: 1, un: "kg", granel: true };
  return null;
}

const PARADAS = new Set(["de", "da", "do", "das", "dos", "e", "em", "com", "para", "c", "o", "a", "tipo", "sabor"]);
/** Grupo de comparação: as duas primeiras palavras que dizem algo ("goma tapioca" não é "goma mascar"). */
export function grupoDoNome(nome) {
  return fold(nome).split(/[^a-z0-9]+/).filter((p) => p.length > 1 && !PARADAS.has(p) && !/^\d/.test(p)).slice(0, 2).join(" ");
}

function mediana(v) {
  const s = [...v].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null;
}
const menorPreco = (p) => Math.min(...(p.ofertas || []).filter((o) => o.preco > 0 && !o.pago && !o.sefaz && !o.amazon).map((o) => o.preco));

/**
 * "Biscoito 70x130g" por R$ 4,09 é o preço de um pacote, não da caixa. Compara o preço por kg com a
 * mediana do grupo: abaixo de 20% vale a medida de uma unidade; sem grupo para comparar, fica a medida
 * do nome sem preço por kg.
 */
export function conferirCaixas(produtos) {
  const grupos = new Map();
  for (const p of produtos) {
    if (!(p.quantidade > 0) || (p.unidade !== "kg" && p.unidade !== "l")) continue;
    const chave = grupoDoNome(p.nome) + "|" + p.unidade;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(p);
  }
  for (const p of produtos) {
    const caixa = p.medida?.caixa;
    if (!caixa) continue;
    const preco = menorPreco(p);
    const outros = (grupos.get(grupoDoNome(p.nome) + "|" + p.unidade) || []).filter((q) => q !== p && !q.medida?.caixa && !q.medida?.incerta)
      .map((q) => menorPreco(q) / q.quantidade).filter(Number.isFinite);
    if (outros.length < 3 || !Number.isFinite(preco)) { p.medida = { ...p.medida, incerta: true }; continue; }
    if (preco / p.quantidade >= mediana(outros) * 0.2) continue;
    p.quantidade = arred(p.quantidade / caixa);
    p.medida = { ...p.medida, qtd: p.quantidade, caixa: undefined, incerta: true };
  }
  return produtos;
}

/**
 * Medida que vale para o produto: a do nome; sem ela, a do catálogo. Catálogo gravado antes da v3.3
 * (`antigo`) trazia o peso médio da peça como se fosse a embalagem: aí a venda é por kg.
 */
export function medidaDoProduto(prod, antigo = false) {
  const nome = lerMedida(prod.nome);
  const u = fold(prod.unidade).trim();
  const fator = u === "g" || u === "ml" ? 0.001 : 1;
  const un = u === "g" ? "kg" : u === "ml" ? "l" : u;
  const qtd = Number(prod.quantidade) * fator;
  const cat = qtd > 0 && ["kg", "l", "un"].includes(un) ? { qtd: arred(qtd), un } : null;
  const peca = Number(prod.peso_peca) > 0 ? Number(prod.peso_peca) : 0;
  if (nome?.granel || (!nome && peca)) {
    const media = peca || (antigo && cat?.un === "kg" && cat.qtd > 1 ? cat.qtd : 0);
    return { qtd: 1, un: "kg", granel: true, ...(media ? { peca: media } : {}) };
  }
  if (nome) return nome;
  // Sem número no nome, kg ou litro do catálogo é a unidade de venda da loja, não o tamanho da embalagem.
  const semNumero = !/\d/.test(fold(prod.nome).replace(/\b(?:19|20)\d\d\b/g, ""));
  if (cat && cat.un !== "un" && semNumero && (cat.qtd === 1 || (antigo && cat.qtd > 1))) return { qtd: 1, un: cat.un, granel: true, ...(cat.qtd > 1 ? { peca: cat.qtd } : {}) };
  return cat;
}

/** Aplica a regra de medida ao catálogo dos sites e junta as metades que só se separavam pela medida errada. */
export function corrigirMedidas(produtos, antigo = false) {
  for (const p of produtos) {
    const m = medidaDoProduto(p, antigo);
    if (!m) continue;
    p.quantidade = m.qtd;
    p.unidade = m.un;
    p.medida = m;
  }
  conferirCaixas(produtos);
  const porEan = new Map();
  const saida = [];
  for (const p of produtos) {
    const m = String(p.id || "").match(/^ean:(\d+)(?::.+)?$/);
    if (!m) { saida.push(p); continue; }
    const irmaos = porEan.get(m[1]) || [];
    const igual = irmaos.find((q) => mesmaEmbalagem(p, q));
    if (igual) {
      for (const o of p.ofertas || []) {
        const i = igual.ofertas.findIndex((x) => x.mercado === o.mercado);
        const antes = igual.ofertas[i];
        if (i < 0) igual.ofertas.push(o);
        else if ((o.coletado_em || "") > (antes.coletado_em || "") || ((o.coletado_em || "") === (antes.coletado_em || "") && o.preco < antes.preco)) igual.ofertas[i] = o;
      }
      continue;
    }
    porEan.set(m[1], [...irmaos, p]);
    saida.push(p);
  }
  // O sufixo da chave acompanha a medida corrigida; sozinho no código, o produto não precisa dele.
  for (const [ean, lista] of porEan) for (const p of lista) p.id = "ean:" + ean + (lista.length > 1 && p.quantidade > 0 ? ":" + +Number(p.quantidade).toFixed(3) + p.unidade : "");
  return saida;
}
const partes = (p) => p.medida?.contagem || p.medida?.caixa;
const menorOferta = (p) => Math.min(...(p.ofertas || []).map((o) => o.preco));
/** Mesma medida, ou medida em dúvida com preço parecido (menos de 2 vezes): é a mesma embalagem. */
function mesmaEmbalagem(a, b) {
  if (!(a.quantidade > 0) || !(b.quantidade > 0)) return false;
  const razaoPreco = menorOferta(a) / menorOferta(b);
  const precoPerto = razaoPreco < 2 && razaoPreco > 0.5;
  if (a.unidade === b.unidade && Math.abs(a.quantidade / b.quantidade - 1) <= 0.02) return precoPerto || !(a.medida?.incerta || b.medida?.incerta) || partes(a) === partes(b);
  return precoPerto && (Boolean(a.medida?.incerta) || Boolean(b.medida?.incerta) || a.unidade !== b.unidade);
}

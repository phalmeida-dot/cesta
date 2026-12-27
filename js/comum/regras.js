// Regras únicas do Cesta, lidas pelo app, pelo build e pelo coletor (collector/regras.py).
// O bloco abaixo é JSON puro: o Python lê este mesmo arquivo. Não use comentário nem vírgula sobrando.
export const REGRAS = {
  "idade_maxima_dias": 10,
  "idade_maxima_semanal_dias": 21,
  "ean_interno_prefixos": ["79000000"],
  "expressoes": [
    ["\\b(?:zero|sem|s) lactose\\b", "semlactose"],
    ["\\b(?:zero|sem|s) acucar(?:es)?\\b", "semacucar"],
    ["\\b(?:sem|zero|s) gluten\\b", "semgluten"],
    ["\\b(?:sem|zero|s) sal\\b", "semsal"],
    ["\\bcom sal\\b", "comsal"],
    ["\\b(?:sem|s) osso\\b", "semosso"],
    ["\\b(?:com|c) osso\\b", "comosso"],
    ["\\bsemi ?desn(?:atado)?\\b", "semidesnatado"],
    ["\\bextra ?forte\\b", "extraforte"],
    ["\\bem po\\b", "empo"],
    ["\\btorrado (?:e )?moido\\b", "torrado"],
    ["\\bmilho verde\\b", "milhoverde"],
    ["\\bdoce de leite\\b", "docedeleite"]
  ],
  "sinonimos": {
    "parb": "parboilizado", "parbolizado": "parboilizado", "parboil": "parboilizado",
    "integ": "integral", "desn": "desnatado", "semidesn": "semidesnatado",
    "descaf": "descafeinado", "desnatada": "desnatado", "refinada": "refinado",
    "choc": "chocolate", "mor": "morango", "limao": "limao", "lar": "laranja",
    "trad": "tradicional", "classica": "classico", "vermelha": "vermelho", "branca": "branco",
    "preta": "preto", "roxa": "roxo", "congelada": "congelado", "defumada": "defumado",
    "temperada": "temperado", "graos": "grao", "capsulas": "capsula", "infantis": "infantil",
    "organica": "organico", "picantes": "picante", "liquida": "liquido"
  },
  "mudam_produto": [
    "integral", "zero", "light", "diet", "desnatado", "semidesnatado", "semlactose", "semacucar", "semgluten",
    "semsal", "comsal", "descafeinado", "parboilizado", "organico", "vegano", "vegetal", "proteico", "protein", "whey",
    "soluvel", "capsula", "grao", "extraforte", "gourmet", "premium", "especial", "extra", "gold", "reserva", "empo",
    "refinado", "cristal", "demerara", "mascavo", "confeiteiro", "impalpavel",
    "carioca", "preto", "fradinho", "vermelho", "branco", "rajado", "jalo", "roxo", "arboreo", "japones", "basmati",
    "whitening", "branqueador", "sensitive", "kids", "infantil", "baby", "anticaspa", "antibacteriano", "concentrado",
    "congelado", "defumado", "temperado", "empanado", "semosso", "comosso", "moido", "ralado", "fatiado", "recheado",
    "apimentado", "picante", "puro", "malte", "pilsen", "ipa", "lager", "tinto", "rose", "seco", "suave", "brut",
    "morango", "chocolate", "baunilha", "coco", "uva", "laranja", "limao", "maracuja", "abacaxi", "manga", "goiaba", "caju",
    "acerola", "acai", "cupuacu", "pessego", "maca", "banana", "tangerina", "melancia", "ameixa", "mamao", "framboesa",
    "frutas", "cenoura", "milhoverde", "docedeleite", "flocos", "tapioca", "caramelo", "amendoim", "avela", "castanha", "mel", "aveia",
    "canela", "menta", "hortela", "eucalipto", "lavanda", "jasmim", "coalhada", "bacon", "queijo", "cebola", "alho", "churrasco",
    "presunto", "calabresa", "frango", "carne", "camarao", "galinha", "legumes", "pimenta", "oregano", "manjericao", "ervas"
  ],
  "neutras": ["tradicional", "classico", "original", "comum", "normal", "regular"],
  "embalagem": [
    "de", "da", "do", "das", "dos", "e", "em", "a", "o", "os", "as", "com", "c", "para", "p", "por", "sabor", "tipo", "tp", "t1", "tp1", "n1", "tipo1",
    "pct", "pc", "pacote", "pacotes", "emb", "embalagem", "un", "und", "unid", "unidade", "unidades", "cada", "cx", "caixa", "caixeta", "caixinha",
    "garrafa", "garrafinha", "gfa", "gf", "pet", "lata", "lt", "latinha", "vidro", "pote", "frasco", "fr", "sache", "sch", "sachet", "pouch", "bisnaga", "tubo", "tb",
    "refil", "bandeja", "bdj", "fardo", "fd", "rolo", "tampa", "tetra", "pak", "longneck", "long", "neck", "descartavel", "retornavel",
    "benef", "beneficiado", "polido", "agulhinha", "longo", "fino", "uht", "longa", "vida", "liq", "liquido", "torrado", "produto", "produtos", "kg", "g", "gr", "ml", "l"
  ]
};

/** Idade máxima, em dias, para um preço entrar em qualquer conta (início, Lista e ranking). */
export const IDADE_MAXIMA_DIAS = REGRAS.idade_maxima_dias;
/**
 * Só para os dados abertos da SEFAZ (data/sefaz_aberto.json): saem uma vez por semana e já chegam com
 * até 7 dias. O prazo conta da data da nota, a mesma que aparece na tela.
 */
export const IDADE_MAXIMA_SEMANAL_DIAS = REGRAS.idade_maxima_semanal_dias;
export const limiteDeIdade = (semanal) => (semanal ? IDADE_MAXIMA_SEMANAL_DIAS : IDADE_MAXIMA_DIAS);
/** Os dois prazos por extenso, para nenhuma tela dizer só "10 dias". */
export const TEXTO_PRAZO = IDADE_MAXIMA_DIAS + " dias (" + IDADE_MAXIMA_SEMANAL_DIAS + " nas notas semanais da SEFAZ)";

const EXPRESSOES = REGRAS.expressoes.map(([re, troca]) => [new RegExp(re, "g"), " " + troca + " "]);
const MUDAM = new Set(REGRAS.mudam_produto);
const NEUTRAS = new Set(REGRAS.neutras);
const EMBALAGEM = new Set(REGRAS.embalagem);
const MEDIDA = /^\d+(?:\.\d+)?(?:x\d+(?:\.\d+)?)?(?:kg|kgs|g|gr|grs|ml|l|lt|lts|litro|litros|un|und|unid|unidades?|rolos?|latas?|saches?)$/;

/** Palavras do nome já com acento, expressão ("sem lactose") e abreviação resolvidos. */
export function palavrasDoNome(texto) {
  let t = " " + String(texto || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/(\d),(\d)/g, "$1.$2").replace(/[^a-z0-9.]+/g, " ") + " ";
  for (const [re, troca] of EXPRESSOES) t = t.replace(re, troca);
  t = t.replace(/(\d)\s+(kgs?|grs?|g|ml|lts?|l|litros?|unid|unidades?|und?|rolos?|latas?|saches?)(?= )/g, "$1$2");
  return t.split(" ").map((p) => p.replace(/^\.+|\.+$/g, "")).filter(Boolean).map((p) => REGRAS.sinonimos[p] || p);
}

const memoVersoes = new Map();
/** Palavras que mudam o produto presentes no nome, em ordem ("integral", "zero", sabor, linha). */
export function versoes(texto) {
  const chave = String(texto || "");
  let v = memoVersoes.get(chave);
  if (v === undefined) {
    v = [...new Set(palavrasDoNome(chave).filter((p) => MUDAM.has(p)))].sort().join(" ");
    memoVersoes.set(chave, v);
  }
  return v;
}

/** Falso quando uma palavra que muda o produto está só em um dos nomes. */
export function mesmaVersao(a, b) {
  return versoes(a) === versoes(b);
}

/** Palavras que identificam o produto: sem embalagem, medida e termos neutros ("tradicional"). */
export function palavrasDistintivas(texto) {
  return new Set(palavrasDoNome(texto).filter((p) => p !== "1" && !EMBALAGEM.has(p) && !NEUTRAS.has(p) && !MEDIDA.test(p)));
}

/** Código de barras sem zeros à esquerda se for válido e não for interno de loja; senão "". */
export function eanValido(valor) {
  const d = String(valor ?? "").replace(/\D/g, "");
  if (![8, 12, 13, 14].includes(d.length)) return "";
  const nucleo = d.replace(/^0+/, "");
  if (nucleo.length < 7 || REGRAS.ean_interno_prefixos.some((p) => nucleo.startsWith(p))) return "";
  const g = d.padStart(14, "0");
  let soma = 0;
  for (let i = 0; i < 13; i += 1) soma += Number(g[i]) * (i % 2 ? 1 : 3);
  if ((10 - (soma % 10)) % 10 !== Number(g[13])) return "";
  // Faixas GS1 de uso interno da loja (balança e cadastro próprio).
  if (d.length === 8 ? /^[02]/.test(d) : /^(02|04|2)/.test(g.slice(1))) return "";
  return nucleo;
}

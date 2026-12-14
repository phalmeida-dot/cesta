const CHAVE = "cesta.composicao.v1";
const API = "https://world.openfoodfacts.org/api/v2/product/";

const ALERGENOS = {
  "en:gluten": "glúten",
  "en:milk": "leite",
  "en:soybeans": "soja",
  "en:nuts": "frutos de casca rija",
  "en:eggs": "ovos",
  "en:peanuts": "amendoim",
  "en:sesame-seeds": "gergelim",
  "en:fish": "peixe",
  "en:crustaceans": "crustáceos",
  "en:molluscs": "moluscos",
  "en:mustard": "mostarda",
  "en:celery": "aipo",
  "en:lupin": "tremoço",
  "en:sulphur-dioxide-and-sulphites": "sulfitos",
};

export const NOVA = {
  1: "in natura ou minimamente processado",
  2: "ingrediente culinário",
  3: "processado",
  4: "ultraprocessado",
};

export function fichaDeProdutoOff(corpo) {
  if (!corpo || corpo.status !== 1 || !corpo.product) return null;
  const produto = corpo.product;
  const ingredientes = String(produto.ingredients_text_pt || produto.ingredients_text || "").trim();
  const alergenos = [];
  for (const tag of produto.allergens_tags || []) {
    const nome = ALERGENOS[tag] || String(tag).split(":").pop().replaceAll("-", " ");
    if (nome && !alergenos.includes(nome)) alergenos.push(nome);
  }
  let nota = produto.nutriscore_grade;
  if (!nota || nota === "unknown" || nota === "not-applicable") nota = null;
  const nova = [1, 2, 3, 4].includes(produto.nova_group) ? produto.nova_group : null;
  const nutr = produto.nutriments || {};
  const tabela = {};
  const campos = [
    ["kcal", "energy-kcal_100g"],
    ["gordura", "fat_100g"],
    ["gordura_saturada", "saturated-fat_100g"],
    ["carboidrato", "carbohydrates_100g"],
    ["acucar", "sugars_100g"],
    ["proteina", "proteins_100g"],
    ["sal", "salt_100g"],
  ];
  for (const [destino, origem] of campos) {
    if (typeof nutr[origem] === "number") tabela[destino] = Math.round(nutr[origem] * 100) / 100;
  }
  const ficha = {
    nome: String(produto.product_name_pt || produto.product_name || "").trim(),
    ingredientes,
    alergenos,
  };
  if (nota) ficha.nutriscore = String(nota).toLowerCase();
  if (nova) ficha.nova = nova;
  if (Object.keys(tabela).length) ficha.tabela = tabela;
  if (!ficha.nome && !ficha.ingredientes && !ficha.alergenos.length && !ficha.nutriscore && !ficha.nova && !ficha.tabela) return null;
  return ficha;
}

export function temAlergeno(ficha, tipo) {
  if (!ficha) return false;
  const texto = `${(ficha.alergenos || []).join(" ")} ${ficha.ingredientes || ""}`.toLowerCase();
  if (tipo === "gluten") return texto.includes("glúten") || texto.includes("gluten");
  if (tipo === "lactose") return texto.includes("leite") || texto.includes("lactose") || texto.includes("milk");
  return false;
}

function lerLocal() {
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE) || "{}");
    return dados && typeof dados === "object" ? dados : {};
  } catch {
    return {};
  }
}

function guardarLocal(ean, ficha) {
  const dados = lerLocal();
  dados[ean] = ficha;
  try {
    localStorage.setItem(CHAVE, JSON.stringify(dados));
  } catch {
    /* o aparelho pode recusar o armazenamento */
  }
}

export async function carregarComposicao() {
  try {
    const resposta = await fetch("data/composicao.json", { cache: "no-cache" });
    if (!resposta.ok) return { itens: {} };
    const doc = await resposta.json();
    return doc && doc.itens ? doc : { itens: {} };
  } catch {
    return { itens: {} };
  }
}

export async function consultarOff(ean) {
  const resposta = await fetch(`${API}${encodeURIComponent(ean)}.json?fields=product_name,product_name_pt,ingredients_text,ingredients_text_pt,allergens_tags,nutriscore_grade,nova_group,nutriments`);
  if (resposta.status === 404) return null;
  if (!resposta.ok) throw new Error("off");
  return fichaDeProdutoOff(await resposta.json());
}

export async function fichaDoEan(ean, cache) {
  if (!ean) return { estado: "sem-ean", ficha: null };
  if (cache && Object.prototype.hasOwnProperty.call(cache, ean)) {
    return { estado: cache[ean] ? "ok" : "ausente", ficha: cache[ean] };
  }
  const local = lerLocal();
  if (Object.prototype.hasOwnProperty.call(local, ean)) {
    return { estado: local[ean] ? "ok" : "ausente", ficha: local[ean] };
  }
  try {
    const ficha = await consultarOff(ean);
    guardarLocal(ean, ficha);
    return { estado: ficha ? "ok" : "ausente", ficha };
  } catch {
    return { estado: "indisponivel", ficha: null };
  }
}

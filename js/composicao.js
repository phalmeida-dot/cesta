const CHAVE = "cesta.composicao.v2";
const API = "https://world.openfoodfacts.org/api/v2/product/";
const CAMPOS = [
  "product_name",
  "product_name_pt",
  "ingredients_text",
  "ingredients_text_pt",
  "ingredients_text_en",
  "ingredients",
  "ingredients_tags",
  "allergens_tags",
  "traces_tags",
  "nutriscore_grade",
  "nova_group",
  "serving_size",
  "nutriments",
].join(",");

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
  "en:wheat": "trigo",
  "en:oats": "aveia",
  "en:barley": "cevada",
  "en:rye": "centeio",
};

const INGREDIENTES = {
  "en:sugar": "açúcar",
  "en:wheat-flour": "farinha de trigo",
  "en:wheat": "trigo",
  "en:cocoa": "cacau",
  "en:cocoa-butter": "manteiga de cacau",
  "en:milk": "leite",
  "en:whole-milk-powder": "leite em pó integral",
  "en:skimmed-milk-powder": "leite em pó desnatado",
  "en:salt": "sal",
  "en:water": "água",
  "en:soy-lecithin": "lecitina de soja",
  "en:vegetable-oil": "óleo vegetal",
  "en:palm-oil": "óleo de palma",
  "en:sunflower-oil": "óleo de girassol",
};

const DETECTORES = [
  ["glúten", /gl[uú]ten|gluten/i],
  ["trigo", /\btrigo\b|\bwheat\b/i],
  ["centeio", /\bcenteio\b|\brye\b/i],
  ["cevada", /\bcevada\b|\bbarley\b/i],
  ["aveia", /\baveia\b|\boats?\b/i],
  ["leite", /\bleite\b|\blactose\b|\bmilk\b/i],
  ["soja", /\bsoja\b|\bsoy\b/i],
  ["amendoim", /\bamendoim\b|\bpeanuts?\b/i],
  ["gergelim", /\bgergelim\b|\bsesame\b/i],
  ["ovos", /\bovos?\b|\beggs?\b/i],
  ["peixe", /\bpeixe\b|\bfish\b/i],
  ["mostarda", /\bmostarda\b|\bmustard\b/i],
];

const GLUTEN = new Set(["glúten", "trigo", "centeio", "cevada", "aveia"]);

const CONHECIDAS = new Set(
  `acucar agua amendoim aveia azeite bicarbonato cacau cafe canela carbonato cevada centeio
  chocolate dextrose emulsificante farinha fermento fibra gluten gordura lactose leite
  lecitina maltodextrina manteiga mel oleo ovo ovos sal soja trigo vanilla baunilha
  sugar cocoa butter milk fat lactose soy lecithin peanut peanuts palm oil vegetable
  salt flour wheat starch syrup glucose emulsifier contains powder cream whey casein
  farine ble sucre huile palme colza sirop sel soja lecithine emulsifiant cannelle
  carbonate sodium poudre eau lait beurre cacao chocolat farinha acucar oleo gordura
  proteina carboidrato saturada vegetal integral desnatado po amido milho arroz feijao
  glucose fructose maltose levedura aroma corante conservador acidulante estabilizante
  espessante antioxidante umectante fermento quimico gorduras proteinas carboidratos
  acucares saturadas totais alimentares sodio energetico valor porcao
  nonfat partially hydrogenated kernel dextrose pgpr vanilla natural artificial flavor
  less nuts almond hazelnut cream cheese butterfat buttermilk whey`
    .split(/\s+/)
    .filter(Boolean),
);

export const NOVA = {
  1: "in natura ou minimamente processado",
  2: "ingrediente culinário",
  3: "processado",
  4: "ultraprocessado",
};

export const LINHAS_ROTULO = [
  ["kcal", "Valor energético"],
  ["carboidrato", "Carboidratos"],
  ["acucar", "Açúcares"],
  ["acucar_adicionado", "Açúcares adicionados"],
  ["proteina", "Proteínas"],
  ["gordura", "Gorduras totais"],
  ["gordura_saturada", "Gorduras saturadas"],
  ["fibra", "Fibras"],
  ["sodio", "Sódio"],
];

const SUB = new Set(["acucar", "acucar_adicionado", "gordura_saturada"]);

const MOJIBAKE = [
  ["Ã§", "ç"], ["Ã£", "ã"], ["Ã¡", "á"], ["Ã©", "é"], ["Ãª", "ê"], ["Ã­", "í"],
  ["Ã³", "ó"], ["Ã´", "ô"], ["Ãµ", "õ"], ["Ãº", "ú"], ["Ã‰", "É"], ["Ã‡", "Ç"],
  ["Ãƒ", "Ã"], ["Âº", "º"], ["Âª", "ª"], ["â€™", "'"], ["â€œ", "“"], ["â€\u009d", "”"],
];

function numero(valor) {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}

export function repararEncoding(texto) {
  let saida = String(texto || "");
  for (const [ruim, bom] of MOJIBAKE) saida = saida.replaceAll(ruim, bom);
  return saida;
}

export function normalizarIngredientes(texto) {
  let saida = repararEncoding(texto).replace(/\uFFFD/g, "").replace(/\s+/g, " ").trim();
  saida = saida.replace(/\s+([,.;:)])/g, "$1").replace(/([,.;:])(?=\S)/g, "$1 ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")");
  const letras = saida.replace(/[^\p{L}]/gu, "");
  const maiusculas = saida.replace(/[^\p{Lu}]/gu, "");
  if (letras.length >= 8 && maiusculas.length / letras.length > 0.55) saida = saida.toLocaleLowerCase("pt-BR");
  saida = saida.replace(/(^|[.!?]\s+)(\p{L})/gu, (_, prefixo, letra) => prefixo + letra.toLocaleUpperCase("pt-BR"));
  return saida.replace(/\s+/g, " ").trim();
}

function semAcento(texto) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function conhecida(palavra) {
  const base = semAcento(palavra);
  if (base.length <= 3) return true;
  if (CONHECIDAS.has(base)) return true;
  if (base.endsWith("s") && CONHECIDAS.has(base.slice(0, -1))) return true;
  return false;
}

export function ingredientesRuins(texto) {
  const cru = String(texto || "");
  if (!cru.trim()) return true;
  if (cru.includes("\uFFFD") || cru.includes("�")) return true;
  if (/\b(kcal|kj)\b|\bvd\b|por[cç][aã]o|valor energ|informa[cç][aã]o nutricional|\bnutricional\b/i.test(cru)) return true;
  if (/\bcnpj\b|fabricado por|zona rural|\bcep\b|\brua\b|\bavenida\b|\brodovia\b|\bkm\s*\d+/i.test(cru)) return true;
  const palavras = semAcento(repararEncoding(cru)).split(/[^a-z0-9]+/).filter((p) => p.length >= 4 && !/^\d+$/.test(p));
  if (palavras.length >= 8) {
    const ruins = palavras.filter((p) => !conhecida(p)).length;
    if (ruins / palavras.length > 0.4) return true;
  }
  return false;
}

function tagLegivel(tag, mapa) {
  const id = String(tag || "");
  if (mapa[id]) return mapa[id];
  if (!/^[a-z]{2}:[a-z0-9-]{2,40}$/.test(id)) return "";
  const nome = id.split(":")[1].replace(/-/g, " ");
  return ingredientesRuins(nome) ? "" : nome;
}

function textosEstruturados(lista, acc = []) {
  for (const item of lista || []) {
    if (item?.text) acc.push(String(item.text));
    if (item?.ingredients) textosEstruturados(item.ingredients, acc);
  }
  return acc;
}

function juntarTags(tags) {
  const nomes = [];
  for (const tag of tags || []) {
    const nome = tagLegivel(tag, INGREDIENTES);
    if (nome && !nomes.includes(nome)) nomes.push(nome);
  }
  return nomes.join(", ");
}

export function escolherIngredientes(produto) {
  const candidatos = [
    produto?.ingredients_text_pt,
    produto?.ingredients_text,
    produto?.ingredients_text_en,
    textosEstruturados(produto?.ingredients).join(", "),
    juntarTags(produto?.ingredients_tags),
  ].map((item) => String(item || "").trim()).filter(Boolean);
  let rejeitado = "";
  for (const candidato of candidatos) {
    if (!ingredientesRuins(candidato)) return { ingredientes: normalizarIngredientes(candidato), rotulo: rejeitado };
    if (!rejeitado) rejeitado = candidato;
  }
  return { ingredientes: "", rotulo: rejeitado };
}

export function detectarNoTexto(texto) {
  const cru = String(texto || "");
  const nomes = [];
  for (const [nome, regra] of DETECTORES) {
    if (regra.test(cru) && !nomes.includes(nome)) nomes.push(nome);
  }
  return nomes;
}

function nomesDeTags(tags) {
  const nomes = [];
  for (const tag of tags || []) {
    const nome = tagLegivel(tag, ALERGENOS);
    if (nome && !nomes.includes(nome)) nomes.push(nome);
  }
  return nomes;
}

function lerTabela(nutr, sufixo) {
  const pegar = (chave) => numero(nutr?.[chave]);
  const tabela = {};
  const kcal = pegar(`energy-kcal_${sufixo}`);
  const gordura = pegar(`fat_${sufixo}`);
  const saturada = pegar(`saturated-fat_${sufixo}`);
  const carbo = pegar(`carbohydrates_${sufixo}`);
  const acucar = pegar(`sugars_${sufixo}`);
  const adicionado = pegar(`added-sugars_${sufixo}`);
  const proteina = pegar(`proteins_${sufixo}`);
  const fibra = pegar(`fiber_${sufixo}`) ?? pegar(`fibers_${sufixo}`);
  const sodioG = pegar(`sodium_${sufixo}`);
  const sal = pegar(`salt_${sufixo}`);
  if (kcal != null) tabela.kcal = kcal;
  if (carbo != null) tabela.carboidrato = carbo;
  if (acucar != null) tabela.acucar = acucar;
  if (adicionado != null) tabela.acucar_adicionado = adicionado;
  if (proteina != null) tabela.proteina = proteina;
  if (gordura != null) tabela.gordura = gordura;
  if (saturada != null) tabela.gordura_saturada = saturada;
  if (fibra != null) tabela.fibra = fibra;
  if (sodioG != null) tabela.sodio = sodioG * 1000;
  else if (sal != null) tabela.sodio = sal * 400;
  return tabela;
}

export function fichaDeProdutoOff(corpo) {
  if (!corpo || corpo.status !== 1 || !corpo.product) return null;
  const produto = corpo.product;
  const escolhido = escolherIngredientes(produto);
  const alergenos = nomesDeTags(produto.allergens_tags);
  const tracos = nomesDeTags(produto.traces_tags).filter((nome) => !alergenos.includes(nome));
  const doRotulo = detectarNoTexto(`${escolhido.rotulo}\n${escolhido.ingredientes}`).filter((nome) => !alergenos.includes(nome) && !tracos.includes(nome));
  let nota = produto.nutriscore_grade;
  if (!nota || nota === "unknown" || nota === "not-applicable") nota = null;
  const nova = [1, 2, 3, 4].includes(produto.nova_group) ? produto.nova_group : null;
  const tabela = lerTabela(produto.nutriments, "100g");
  const porcaoTabela = lerTabela(produto.nutriments, "serving");
  const ficha = {
    nome: String(produto.product_name_pt || produto.product_name || "").trim(),
    ingredientes: escolhido.ingredientes,
    alergenos,
    tracos,
    alergenos_rotulo: escolhido.ingredientes ? [] : doRotulo,
  };
  if (escolhido.rotulo && !escolhido.ingredientes) ficha.ingredientes_ruins = true;
  if (nota) ficha.nutriscore = String(nota).toLowerCase();
  if (nova) ficha.nova = nova;
  if (Object.keys(tabela).length) ficha.tabela = tabela;
  const porcao = String(produto.serving_size || "").trim();
  if (porcao && !ingredientesRuins(porcao) && Object.keys(porcaoTabela).length) {
    ficha.porcao = porcao;
    ficha.porcao_tabela = porcaoTabela;
  }
  if (!ficha.nome && !ficha.ingredientes && !ficha.alergenos.length && !ficha.tracos.length && !ficha.alergenos_rotulo.length && !ficha.nutriscore && !ficha.nova && !ficha.tabela) return null;
  return ficha;
}

export function formatarNutriente(chave, valor) {
  if (valor == null || Number.isNaN(Number(valor))) return "";
  if (chave === "kcal") return `${Math.round(Number(valor))} kcal`;
  if (chave === "sodio") return `${Math.round(Number(valor)).toLocaleString("pt-BR")} mg`;
  const arred = Math.round(Number(valor) * 10) / 10;
  const negativo = arred < 0;
  const [inteiro, frac = ""] = Math.abs(arred).toFixed(1).split(".");
  const milhar = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const resto = frac.replace(/0+$/, "");
  return `${negativo ? "-" : ""}${milhar}${resto ? `,${resto}` : ""} g`;
}

function garantirSodio(tabela) {
  if (!tabela) return {};
  const copia = { ...tabela };
  if (copia.sodio == null && copia.sal != null) copia.sodio = copia.sal * 400;
  return copia;
}

export function altoEm(tabela, liquido = false) {
  const base = garantirSodio(tabela);
  const limite = liquido
    ? { acucar: 7.5, saturada: 3, sodio: 300 }
    : { acucar: 15, saturada: 6, sodio: 600 };
  const acucar = base.acucar_adicionado ?? base.acucar;
  const selos = [];
  if (acucar != null && acucar >= limite.acucar) selos.push("açúcar");
  if (base.gordura_saturada != null && base.gordura_saturada >= limite.saturada) selos.push("gordura saturada");
  if (base.sodio != null && base.sodio >= limite.sodio) selos.push("sódio");
  return selos;
}

export function linhasNutricionais(ficha) {
  const cem = garantirSodio(ficha?.tabela);
  const porcao = ficha?.porcao_tabela || {};
  const linhas = [];
  for (const [chave, nome] of LINHAS_ROTULO) {
    if (cem[chave] == null && porcao[chave] == null) continue;
    if (chave === "acucar_adicionado" && cem.acucar != null && Math.abs(cem.acucar - cem.acucar_adicionado) < 0.05) continue;
    linhas.push({
      chave,
      nome,
      sub: SUB.has(chave),
      cem: cem[chave] == null ? "" : formatarNutriente(chave, cem[chave]),
      porcao: porcao[chave] == null ? "" : formatarNutriente(chave, porcao[chave]),
    });
  }
  return linhas;
}

export function marcarTrechos(texto, termos) {
  const fonte = String(texto || "");
  const lista = [...new Set(termos.filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!fonte || !lista.length) return [{ texto: fonte, marca: false }];
  const regras = lista.map((termo) => termo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(^|[^\\p{L}])(${regras.join("|")})(?![\\p{L}])`, "giu");
  const saida = [];
  let cursor = 0;
  for (const achado of fonte.matchAll(re)) {
    const inicio = achado.index + achado[1].length;
    const fim = inicio + achado[2].length;
    if (inicio > cursor) saida.push({ texto: fonte.slice(cursor, inicio), marca: false });
    saida.push({ texto: fonte.slice(inicio, fim), marca: true });
    cursor = fim;
  }
  if (cursor < fonte.length) saida.push({ texto: fonte.slice(cursor), marca: false });
  return saida.length ? saida : [{ texto: fonte, marca: false }];
}

export function apresentar(ficha, { liquido = false } = {}) {
  if (!ficha) return null;
  const bruto = String(ficha.ingredientes || "");
  const bom = bruto && !ingredientesRuins(bruto) ? normalizarIngredientes(bruto) : "";
  const oficiais = [...(ficha.alergenos || [])];
  const tracos = [...(ficha.tracos || [])].filter((nome) => !oficiais.includes(nome));
  const doTexto = [
    ...(ficha.alergenos_rotulo || []),
    ...detectarNoTexto(ficha.rotulo || bruto),
  ].filter((nome) => !oficiais.includes(nome) && !tracos.includes(nome));
  const unicos = [];
  for (const nome of doTexto) if (!unicos.includes(nome)) unicos.push(nome);
  const termos = [...oficiais, ...tracos, ...unicos];
  return {
    ingredientes: bom,
    ingredientesRuins: Boolean(ficha.ingredientes_ruins || ficha.rotulo || (bruto && ingredientesRuins(bruto))) && !bom,
    trechos: bom ? marcarTrechos(bom, termos) : [],
    alergenos: oficiais.map((nome) => ({ nome, rotulo: false })),
    tracos: tracos.map((nome) => ({ nome, rotulo: false })),
    rotulo: unicos.map((nome) => ({ nome, rotulo: true })),
    nutriscore: ficha.nutriscore || "",
    nova: ficha.nova || null,
    altoEm: altoEm(ficha.tabela, liquido),
    linhas: linhasNutricionais(ficha),
    porcao: ficha.porcao || "",
  };
}

export function temIngredientesConfiaveis(ficha) {
  if (!ficha) return false;
  const vista = apresentar(ficha);
  return Boolean(vista.ingredientes && vista.ingredientes.trim().length >= 10);
}

// Ingredientes que costumam trazer glúten ou leite mesmo sem a palavra no rótulo.
const CITA = {
  gluten: /gl[uú]ten|trigo|centeio|cevada|aveia|\bmalt|triticale|s[eê]mola|semolina|espelta|kamut|cuscuz|seitan|cerveja/i,
  lactose: /leite|lactose|l[aá]cte|l[aá]ctic|milk|manteiga|\bsoro\b|\bcreme\b|\bnata\b|queijo|case[ií]n|lactoalbumina|lactoglobulina|whey|iogurte|requeij|ghee|coalho|parmes|mu[sçz]arela/i,
};

/**
 * O rótulo cadastrado foi lido e não cita o ingrediente. NÃO quer dizer que o produto é
 * livre dele: o cadastro é colaborativo e pode estar incompleto.
 */
export function rotuloNaoCita(ficha, tipo) {
  if (!CITA[tipo] || !temIngredientesConfiaveis(ficha)) return false;
  return !temAlergeno(ficha, tipo);
}

export function temAlergeno(ficha, tipo) {
  if (!ficha) return false;
  const vista = apresentar(ficha);
  const nomes = [...vista.alergenos, ...vista.tracos, ...vista.rotulo].map((item) => item.nome);
  const texto = `${nomes.join(" ")} ${vista.ingredientes}`.toLowerCase();
  if (tipo === "gluten") return nomes.some((nome) => GLUTEN.has(nome)) || CITA.gluten.test(texto);
  if (tipo === "lactose") return nomes.includes("leite") || CITA.lactose.test(texto);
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
  const resposta = await fetch(`${API}${encodeURIComponent(ean)}.json?fields=${CAMPOS}`);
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

// Cesta v3 — montagem dos dados compactos (roda no build, em Node; é puro e testável).
import { ITENS_CESTA_BASICA, escolherItemCesta } from "../comum/cesta_basica.js";
import { medidaDaConsulta } from "../comum/busca.js";
import { eanValido, limiteDeIdade } from "../comum/regras.js";
import { fold, normalizarMedida, chaveLoja, diaMenos, chaveDaLinha, sufixoMedida, VERSAO_INDICE } from "./nucleo.js";

// Bairros de Manaus com a grafia oficial (os dados da SEFAZ vêm sem acento e em caixa alta).
const BAIRROS = [
  "Adrianópolis", "Aleixo", "Alvorada", "Armando Mendes", "Betânia", "Cachoeirinha", "Centro", "Chapada", "Cidade de Deus",
  "Cidade Nova", "Colônia Antônio Aleixo", "Colônia Oliveira Machado", "Colônia Santo Antônio", "Colônia Terra Nova", "Compensa",
  "Coroado", "Crespo", "Da Paz", "Distrito Industrial", "Dom Pedro", "Educandos", "Flores", "Gilberto Mestrinho", "Glória",
  "Japiim", "Jorge Teixeira", "Lago Azul", "Lírio do Vale", "Mauazinho", "Monte das Oliveiras", "Morro da Liberdade",
  "Nossa Senhora Aparecida", "Nossa Senhora das Graças", "Nova Cidade", "Nova Esperança", "Novo Aleixo", "Novo Israel",
  "Parque 10 de Novembro", "Petrópolis", "Planalto", "Ponta Negra", "Praça 14 de Janeiro", "Presidente Vargas", "Puraquequara",
  "Raiz", "Redenção", "Santa Etelvina", "Santa Luzia", "Santo Agostinho", "Santo Antônio", "São Francisco", "São Geraldo",
  "São Jorge", "São José Operário", "São Lázaro", "São Raimundo", "Tancredo Neves", "Tarumã", "Tarumã-Açu", "Vila Buriti",
  "Vila da Prata", "Zumbi dos Palmares", "Parque das Laranjeiras", "Japiim II", "Conjunto Vieiralves", "Manoa", "Ponta Negra",
];
const BAIRRO_POR_CHAVE = new Map(BAIRROS.map((b) => [fold(b).replace(/[^a-z0-9]+/g, " ").trim(), b]));
const APELIDOS = new Map([
  ["n s das gracas", "Nossa Senhora das Graças"], ["nsa sra das gracas", "Nossa Senhora das Graças"], ["parque dez de novembro", "Parque 10 de Novembro"],
  ["parque 10", "Parque 10 de Novembro"], ["pq 10 de novembro", "Parque 10 de Novembro"], ["pq dez de novembro", "Parque 10 de Novembro"],
  ["praca 14", "Praça 14 de Janeiro"], ["sao jose", "São José Operário"], ["dist industrial", "Distrito Industrial"], ["distrito industrial i", "Distrito Industrial"],
  ["distrito industrial ii", "Distrito Industrial"], ["tarumã acu", "Tarumã-Açu"], ["taruma acu", "Tarumã-Açu"], ["col antonio aleixo", "Colônia Antônio Aleixo"],
  ["col santo antonio", "Colônia Santo Antônio"], ["col terra nova", "Colônia Terra Nova"], ["col oliveira machado", "Colônia Oliveira Machado"],
  ["n s aparecida", "Nossa Senhora Aparecida"], ["jorge teixeira i", "Jorge Teixeira"], ["jorge teixeira ii", "Jorge Teixeira"], ["jorge teixeira iii", "Jorge Teixeira"],
  ["col s antonio", "Colônia Santo Antônio"], ["colonia s antonio", "Colônia Santo Antônio"], ["colonia oliv machado", "Colônia Oliveira Machado"],
  ["col oliv machado", "Colônia Oliveira Machado"], ["pres get vargas", "Presidente Vargas"], ["presidente getulio vargas", "Presidente Vargas"], ["aparecida", "Nossa Senhora Aparecida"],
  ["cidade nova i", "Cidade Nova"], ["cidade nova ii", "Cidade Nova"], ["cidade nova iii", "Cidade Nova"], ["cidade nova iv", "Cidade Nova"], ["cidade nova v", "Cidade Nova"],
  ["dom pedro i", "Dom Pedro"], ["dom pedro ii", "Dom Pedro"], ["vieiralves", "Conjunto Vieiralves"],
]);

const PEQUENAS = new Set(["de", "da", "do", "das", "dos", "e", "em"]);
export function capitalizar(texto) {
  return String(texto || "").toLocaleLowerCase("pt-BR").split(/\s+/).filter(Boolean)
    .map((p, i) => (i > 0 && PEQUENAS.has(p) ? p : p.charAt(0).toLocaleUpperCase("pt-BR") + p.slice(1))).join(" ");
}

const ABREV = [[/\bsto\b/g, "santo"], [/\bsta\b/g, "santa"], [/\bcol\b/g, "colonia"], [/\bpq\b/g, "parque"], [/\bvl\b/g, "vila"],
  [/\bjd\b/g, "jardim"], [/\bd pedro\b/g, "dom pedro"], [/\bn s\b/g, "nossa senhora"], [/\bnsa sra\b/g, "nossa senhora"], [/\bsr\b/g, "senhor"], [/\bdez\b/g, "10"]];

/** "ADRIANOPOLIS" -> "Adrianópolis"; "COLONIA STO ANTONIO" -> "Colônia Santo Antônio"; desconhecido -> capitalizado. */
export function bairroOficial(bairro) {
  let chave = fold(bairro).replace(/[^a-z0-9]+/g, " ").trim();
  if (!chave) return "";
  if (BAIRRO_POR_CHAVE.has(chave)) return BAIRRO_POR_CHAVE.get(chave);
  if (APELIDOS.has(chave)) return APELIDOS.get(chave);
  for (const [r, s] of ABREV) chave = chave.replace(r, s);
  const semNumeral = chave.replace(/\s+(i{1,3}|iv|v|vi{0,3}|\d)$/, "").trim();
  for (const k of [chave, semNumeral]) {
    if (BAIRRO_POR_CHAVE.has(k)) return BAIRRO_POR_CHAVE.get(k);
    if (APELIDOS.has(k)) return APELIDOS.get(k);
  }
  // complemento de endereço no lugar do bairro (andar, loja, quadra/lote): melhor não mostrar
  if (/\b(andar|loja|lj|sala|bloco|coml|galpao|q|qd|lt|lote|box|km)\b|\d/.test(chave)) return "";
  return capitalizar(bairro).replace(/\b(Ii|Iii|Iv|Vi)\b/g, (m) => m.toUpperCase());
}

/** Bairro a partir do endereço da SEFAZ: o campo logo após "NRO ..." (RUA, NRO 12, BAIRRO, complemento, MANAUS-AM, CEP). */
export function bairroDoEndereco(endereco, reserva = "") {
  const partes = String(endereco || "").split(",").map((p) => p.trim()).filter(Boolean);
  const i = partes.findIndex((p) => /^(nro|n[ºo°]|numero)\b/i.test(p) || /^s\/?n$/i.test(p));
  const cand = i >= 0 ? partes[i + 1] : "";
  if (cand && !/manaus/i.test(cand) && !/^cep\b/i.test(cand)) return bairroOficial(cand);
  return reserva ? bairroOficial(reserva) : "";
}

const LEGAL = /\b(ltda|eireli|epp|me|s\/?a|s\.a\.?)\b\.?|\bcom(ercio|\.)?\s+(varejista|atacadista)?\s*(de|e)?\s*(mercadorias|alimentos|generos alimenticios|produtos alimenticios)\b.*$/gi;
/** Nome de loja legível: sem sufixo jurídico e sem "Comércio Varejista de Mercadorias". */
export function nomeLoja(nome) {
  const limpo = String(nome || "").replace(LEGAL, "").replace(/[\s,.-]+$/g, "").replace(/\s+/g, " ").trim();
  return limpo || String(nome || "").trim();
}

// Redes reconhecidas só pela razão social exata (evita "Atacadão dos Pneus" virar Atacadão).
const REDE_EXATA = [
  [/^atacadao( s\.?\s?a\.?)?$/, "Atacadão"], [/^(supermercados? )?db( supermercados?)?$|^db supermercados/, "DB"],
];
/** Nome exibido da loja de nota: rede conhecida quando a razão social confirma; senão a razão social limpa. */
export function nomeDaRede(m) {
  const razao = fold(m.razao || m.nome || "").replace(/[^a-z0-9. ]+/g, " ").replace(/\s+/g, " ").trim();
  const grupo = m.grupo || m.nome || "";
  for (const [r, nome] of REDE_EXATA) {
    if (grupo === nome) return r.test(razao) ? nome : nomeLoja(capitalizar(m.razao || m.nome));
  }
  return nomeLoja(grupo);
}

/** Endereço da SEFAZ ("DJALMA BATISTA, NRO 276, FLORES, MANAUS-AM, CEP 69058-807") legível. */
export function enderecoLegivel(endereco) {
  const partes = String(endereco || "").split(",").map((p) => p.trim()).filter(Boolean);
  if (!partes.length) return "";
  const rua = capitalizar(partes[0]);
  const num = partes.find((p) => /^nro\b/i.test(p));
  const cep = (String(endereco).match(/CEP\s*(\d{5}-?\d{3})/i) || [])[1];
  return [rua + (num ? ", " + num.replace(/^nro\s*/i, "") : ""), cep ? "CEP " + cep : ""].filter(Boolean).join(" · ");
}

function diaDe(iso) {
  const m = String(iso || "").match(/^(\d{4}-\d{2}-\d{2})/);
  if (!m) return null;
  // datas com hora são convertidas para o dia de Manaus (UTC-4)
  if (/T/.test(iso)) {
    const t = Date.parse(iso);
    if (!Number.isNaN(t)) return new Date(t - 4 * 3600000).toISOString().slice(0, 10);
  }
  return m[1];
}

export const LIMITE_BAIXO = 0.5;
export const LIMITE_ALTO = 2.5;

function mediana(valores) {
  const v = [...valores].sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

const PACOTE = /\d+\s*x\s*\d|\b\d+\s*(un|und|unid|unidades|rolos|saches|sachets|latas|garrafas)\b|\bpack\b|\bkit\b|\bc\/\s*\d+/;
/**
 * Medida do produto. O coletor às vezes multiplica um número do nome pela medida
 * ("Cachaça 51 965ml" -> 49 L). Se o nome traz uma medida única e o catálogo diverge
 * 5x ou mais sem indício de pacote, vale a do nome.
 */
export function medidaConfiavel(prod) {
  const nome = fold(prod.nome || "");
  const doNome = medidaDaConsulta(nome);
  const nm = doNome ? normalizarMedida(doNome.quantidade, doNome.unidade) : null;
  const cat = normalizarMedida(prod.quantidade, prod.unidade);
  if (!cat) return nm;
  if (nm && nm.un === cat.un && !PACOTE.test(nome)) {
    const razao = cat.qtd / nm.qtd;
    if (razao >= 5 || razao <= 0.2) return nm;
  }
  return cat;
}

/** Ofertas do produto no índice compacto: [[loja, centavos, dia], ...]. */
export function ofertasDe(linha) {
  const f = linha[5];
  const out = [];
  for (let i = 0; i < f.length; i += 3) out.push([f[i], f[i + 1], f[i + 2]]);
  return out;
}

/** Uma chave por produto do índice. Caixa e unidade com o mesmo código ficam separadas. */
export function definirChaves(p, sufixos = []) {
  const padrao = (l) => (l[4] ? "ean:" + l[4] : "nome:" + fold(l[0]));
  const contagem = new Map();
  for (const l of p) contagem.set(padrao(l), (contagem.get(padrao(l)) || 0) + 1);
  const usadas = new Set();
  p.forEach((l, i) => {
    const base = padrao(l);
    let k = base;
    if (l[4] && (sufixos[i] || contagem.get(base) > 1)) k = [base, sufixos[i] || sufixoMedida(l[2], l[3])].filter(Boolean).join(":");
    else if (contagem.get(base) > 1) k = [base, sufixoMedida(l[2], l[3]), fold(l[1])].filter(Boolean).join("|");
    // Ainda repetida: o nome completa a chave. Nunca dois produtos com a mesma.
    if (usadas.has(k) && l[4]) k += "|" + fold(l[0]);
    for (let n = 2, raiz = k; usadas.has(k); n += 1) k = raiz + "#" + n;
    usadas.add(k);
    if (k !== base) l[6] = k;
  });
  return p;
}

/** Ordem entre duas ofertas da mesma filial: no prazo, mais nova, nota semanal (vale por mais dias), mais barata. */
function melhorRepetida(a, b, dias) {
  return b.vale - a.vale || (dias[b[2]] || "").localeCompare(dias[a[2]] || "") || b.semanal - a.semanal || a[1] - b[1];
}

/**
 * fusao: saída de scripts/fundir.mjs. Devolve { indice, inicio }.
 * Índice compacto: l = lojas [nome, bairro, tipo, endereço, obs];
 * p = produtos [nome, marca, qtd, un, ean, ofertas achatadas [loja, centavos, dia, ...], chave?];
 * a chave só é gravada quando difere da padrão ("ean:<código>" ou "nome:<nome>");
 * x["produto:loja"] = [link da Amazon, validade do encarte]. Dia -1 = data não informada.
 * semanais = posições de dias usadas só por notas dos dados abertos da SEFAZ, que têm prazo próprio.
 * O mesmo dia pode aparecer duas vezes em dias: uma para elas, outra para as demais fontes.
 */
export function montarDados(fusao, agora = Date.now()) {
  const { doc, produtos, mercadosNota = [], lojasAbertas = [], sefaz, amazon, aberto, lojasFisicas = [] } = fusao;
  const lojaInfo = new Map();
  const enderecoSite = new Map();
  for (const l of lojasFisicas) if (l?.mercado && !enderecoSite.has(l.mercado)) enderecoSite.set(l.mercado, l);
  for (const m of doc.mercados || []) {
    const bairro = m.loja ? bairroOficial(String(m.loja).replace(/^manaus\s*/i, "")) : "";
    const fis = enderecoSite.get(m.id);
    lojaInfo.set(m.id, {
      nome: m.nome.replace(/\s+(Japiim|Cidade Nova|Torquato|Ponta Negra)$/i, ""), bairro, tipo: "site",
      endereco: bairro && fis ? fis.endereco : "",
      obs: bairro ? "Preço do site para esta loja" : "Preço do site da rede (vale para as lojas da rede)",
      // Documento antigo, sem data por oferta: vale a da fonte, e só se a coleta dela foi completa.
      dia: m.coleta?.status === "parcial" ? null : diaDe(m.coleta?.coletado_em),
    });
  }
  for (const m of [...mercadosNota, ...lojasAbertas]) {
    lojaInfo.set(m.id, { nome: nomeDaRede(m), bairro: bairroDoEndereco(m.endereco, m.bairro), tipo: "nota", endereco: enderecoLegivel(m.endereco), obs: "" });
  }
  lojaInfo.set("amazon", { nome: "Amazon", bairro: "", tipo: "online", endereco: "", obs: "Entrega em Manaus; frete pode variar", dia: diaDe(amazon?.gerado_em) });
  for (const id of ["assai", "assai_app"]) {
    lojaInfo.set(id, { nome: "Assaí Atacadista", bairro: "", tipo: "encarte", endereco: "", obs: id === "assai_app" ? "Oferta do app Meu Assaí" : "Encarte de ofertas das lojas de Manaus", dia: diaDe(doc.assai?.gerado_em) });
  }

  const tSefaz = Date.parse(sefaz?.gerado_em || "");
  const dias = [];
  const idxDia = new Map();
  const semanais = [];
  const dia = (d, semanal) => {
    if (!d) return -1;
    const chave = d + (semanal ? "|semanal" : "");
    if (!idxDia.has(chave)) {
      if (semanal) semanais.push(dias.length);
      idxDia.set(chave, dias.length);
      dias.push(d);
    }
    return idxDia.get(chave);
  };
  const lojas = [];
  const idxLoja = new Map();
  const loja = (id) => {
    if (!lojaInfo.has(id)) return -1;
    const info = lojaInfo.get(id);
    // filiais iguais (mesmo nome + bairro + endereço) viram uma linha só
    const chave = chaveLoja(info);
    if (!idxLoja.has(chave)) { idxLoja.set(chave, lojas.length); lojas.push([info.nome, info.bairro, info.tipo, info.endereco, info.obs]); }
    return idxLoja.get(chave);
  };

  const stats = { produtos: 0, ofertas: 0, outliers: 0, semLoja: 0 };
  const p = [];
  const x = {};
  const porId = new Map();
  const sufixos = [];
  const hoje = diaDe(new Date(agora).toISOString());
  for (const prod of produtos) {
    const medida = medidaConfiavel(prod);
    const ofertas = [];
    for (const o of prod.ofertas || []) {
      if (o.pago || !(o.preco > 0)) continue;
      const li = loja(o.amazon ? "amazon" : o.mercado);
      if (li < 0) { stats.semLoja += 1; continue; }
      const info = lojaInfo.get(o.amazon ? "amazon" : o.mercado);
      if (o.valido_ate && o.valido_ate < hoje) continue; // encarte vencido
      let d = diaDe(o.coletado_em) || info.dia || null;
      if (o.data_nota) d = diaDe(o.data_nota);
      else if (o.sefaz && Number.isFinite(o.horas) && Number.isFinite(tSefaz)) d = diaDe(new Date(tSefaz - o.horas * 3600000).toISOString());
      else if (o.sefaz) d = null; // nota sem a idade informada: data desconhecida
      const semanal = Boolean(o.aberto);
      const linha = [li, Math.round(o.preco), dia(d, semanal)];
      linha.semanal = semanal;
      linha.vale = Boolean(d) && d >= diaMenos(hoje, limiteDeIdade(semanal));
      // Extras só onde fazem diferença: link da Amazon e validade do encarte.
      if (o.amazon && o.url && /^https:\/\//.test(o.url)) linha.url = o.url;
      if (o.valido_ate) linha.ate = o.valido_ate;
      ofertas.push(linha);
    }
    // Mesma filial repetida (fontes diferentes): fica a que está no prazo e, entre elas, a mais recente.
    const unicas = new Map();
    for (const o of ofertas) {
      const k = o[0];
      const atual = unicas.get(k);
      if (!atual || melhorRepetida(o, atual, dias) < 0) unicas.set(k, o);
    }
    let lista = [...unicas.values()];
    // Trava de precisão: preço abaixo da metade ou acima de 2,5x da referência do
    // próprio produto (caixa fechada x unidade, centavos trocados, cadastro errado) não entra.
    // Referência = mediana dos preços de site (embalagem conhecida) quando houver; senão a de todos.
    const doSite = lista.filter((o) => lojas[o[0]][2] === "site");
    if (lista.length >= 3 || (doSite.length && lista.length >= 2)) {
      const med = mediana((doSite.length ? doSite : lista).map((o) => o[1]));
      const antes = lista.length;
      lista = lista.filter((o) => o[1] >= med * LIMITE_BAIXO && o[1] <= med * LIMITE_ALTO);
      stats.outliers += antes - lista.length;
    }
    if (!lista.length) continue;
    lista.sort((a, b) => a[1] - b[1]);
    stats.produtos += 1;
    stats.ofertas += lista.length;
    porId.set(prod.id, p.length);
    for (const o of lista) {
      if (o.url || o.ate) x[p.length + ":" + o[0]] = [o.url || "", o.ate || ""];
    }
    p.push([prod.nome, prod.marca || "", medida ? +medida.qtd.toFixed(4) : 0, medida ? medida.un : "", eanValido(prod.ean), lista.flatMap((o) => [o[0], o[1], o[2]])]);
    sufixos.push((String(prod.id || "").match(/^ean:\d+:(.+)$/) || [])[1] || "");
  }
  definirChaves(p, sufixos);

  const indice = { v: VERSAO_INDICE, gerado_em: new Date(agora).toISOString(), dias, semanais, l: lojas, p, x };
  const inicio = montarInicio({ indice, produtos, porId, doc, sefaz, amazon, aberto, stats, agora });
  return { indice, inicio, stats };
}

// Como comparar cada item essencial sem misturar embalagens:
// "kg"  = vendido a granel, o preço já é por kg (exige "kg" no nome);
// "un"  = por unidade (ovos); "embalagem" = mesmo tamanho fixo na regra; "medida" = por kg/L da embalagem.
const BASE_ITEM = {
  "Carne bovina": "kg", "Batata": "kg", "Tomate": "kg", "Pão francês": "kg", "Banana": "kg", "Frango inteiro": "kg",
  "Ovos (bandeja)": "un", "Queijo mussarela": "medida", "Sabão em pó": "medida", "Papel higiênico": "embalagem-un",
  "Sabonete": "medida", "Creme dental": "medida",
};
const EXCLUI_EXTRA = { "Manteiga 200g": /palma|vegetal/, "Leite integral 1L": /\bpo\b/ };
const KIT = /\bkit\b|\d+\s*(unidades|unid|un)\b|\bpack\b|caixa com|\bfardo\b|c\/\s*\d+|\d+\s*x\s*\d|\be\s+\d+\s*(g|kg|ml|l)\b/;

export function precoComparavel(item, linha, oferta, tipoLoja) {
  const [nomeOrig, , qtd, un] = linha;
  const nome = fold(nomeOrig);
  if (EXCLUI_EXTRA[item.nome] && EXCLUI_EXTRA[item.nome].test(nome)) return null;
  if (tipoLoja === "online" && KIT.test(nome) && item.nome !== "Ovos (bandeja)" && item.nome !== "Papel higiênico") return null;
  const base = BASE_ITEM[item.nome] || "embalagem";
  if (base === "kg") return /\bkg\b/.test(nome) && !/\b\d+(\.\d+)?\s*kg\b/.test(nome.replace(/\b1\s*kg\b/, "")) ? { valor: oferta[1], base: "kg" } : null;
  if (base === "un") return un === "un" && qtd >= 6 ? { valor: oferta[1] / qtd, base: "un" } : null;
  if (base === "embalagem-un") return un === "un" && qtd >= 4 ? { valor: oferta[1] / qtd, base: "un" } : null;
  if (base === "medida") return qtd > 0 && (un === "kg" || un === "l") ? { valor: oferta[1] / qtd, base: un } : null;
  return { valor: oferta[1], base: "embalagem" };
}

/** Situação de cada fonte: quando foi lida e de que dia é o dado mais novo dela. */
export function montarFontes({ doc, sefaz, amazon, aberto }) {
  const fontes = [];
  for (const m of doc.mercados || []) {
    const c = m.coleta || {};
    fontes.push({
      nome: m.nome, tipo: "site", quando: c.coletado_em || null, dia: diaDe(c.coletado_em), status: c.status || null, itens: c.itens || null,
      aviso: c.aviso || (c.status === "falhou" ? "A última coleta falhou; preços anteriores mantidos com a própria data." : ""),
    });
  }
  const t = Date.parse(sefaz?.gerado_em || "");
  if (Number.isFinite(t)) {
    // A idade vem de cada nota ("Há 5 dia(s)…"), não do horário da consulta.
    let menor = null;
    for (const item of sefaz.itens || []) for (const r of item.resultados || []) {
      const d = String(r.ha || "").match(/(\d+)\s*dia/);
      const horas = r.ha ? (d ? Number(d[1]) * 24 : 0) + Number((String(r.ha).match(/(\d+)\s*hora/) || [])[1] || 0) : null;
      if (horas != null && (menor == null || horas < menor)) menor = horas;
    }
    fontes.push({ nome: "SEFAZ-AM · Busca Preço (itens básicos)", tipo: "nota", quando: sefaz.gerado_em, dia: menor == null ? null : diaDe(new Date(t - menor * 3600000).toISOString()), status: "ok" });
  }
  if (aberto?.gerado_em) {
    let novo = "";
    for (const prod of aberto.p || []) for (const o of prod[2] || []) if (o[2] > novo) novo = o[2];
    fontes.push({ nome: "SEFAZ-AM · dados abertos" + (aberto.periodo ? " (" + aberto.periodo + ")" : ""), tipo: "nota", quando: aberto.gerado_em, dia: diaDe(novo), status: "ok", semanal: true });
  }
  if (amazon?.gerado_em) fontes.push({ nome: "Amazon Brasil", tipo: "online", quando: amazon.gerado_em, dia: diaDe(amazon.gerado_em), status: "ok" });
  if (doc.assai) {
    const a = doc.assai;
    fontes.push({ nome: "Assaí (encartes)", tipo: "encarte", quando: a.gerado_em || null, dia: diaDe(a.gerado_em), status: a.status || "ok", itens: (a.ofertas_encarte || 0) + (a.ofertas_app || 0), aviso: doc.fontes?.assai?.aviso || a.erro || (a.status === "ok" && !(a.ofertas_encarte || a.ofertas_app) ? "Nenhuma oferta vigente lida no encarte." : "") });
  }
  return fontes;
}

function montarInicio({ indice, produtos, porId, doc, sefaz, amazon, aberto, stats, agora }) {
  const { dias, semanais, l, p, x } = indice;
  const recente = [...dias].sort().pop() || "";
  const hoje = diaDe(new Date(agora).toISOString());
  // Conta a partir de hoje em Manaus, não do dado mais novo.
  const daSemana = new Set(semanais);
  const limites = dias.map((_, i) => diaMenos(hoje, limiteDeIdade(daSemana.has(i))));
  const itens = [];
  for (const item of ITENS_CESTA_BASICA) {
    const cand = [];
    let amz = null;
    for (let pi = 0; pi < p.length; pi += 1) {
      const linha = p[pi];
      const nome = fold(linha[0]);
      if (/racao|cachorro|\bcaes\b|\bgato|pet\b|infantil|brinquedo/.test(nome)) continue;
      if (!item.inclui.every((r) => r.test(nome))) continue;
      if ((item.exclui || []).some((r) => r.test(nome))) continue;
      for (const o of ofertasDe(linha)) {
        const tipo = l[o[0]][2];
        const d = dias[o[2]] || "";
        if (!d || d < limites[o[2]]) continue; // sem data não entra em ranking
        const cmp = precoComparavel(item, linha, o, tipo);
        if (!cmp) continue;
        const reg = { idx: pi, k: chaveDaLinha(linha), nome: linha[0], qtd: linha[2], un: linha[3], loja: o[0], preco: o[1], dia: o[2], url: (x[pi + ":" + o[0]] || [""])[0], ate: (x[pi + ":" + o[0]] || ["", ""])[1], cmp: cmp.valor, base: cmp.base };
        if (tipo === "online") { if (!amz || reg.cmp < amz.cmp) amz = reg; continue; }
        cand.push(reg);
      }
    }
    if (!cand.length) continue;
    // base de comparação dominante (kg, l ou un) para não misturar unidades
    const bases = new Map();
    for (const c of cand) bases.set(c.base, (bases.get(c.base) || 0) + 1);
    const base = [...bases.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const mesmos = cand.filter((c) => c.base === base).sort((a, b) => a.cmp - b.cmp || (dias[b.dia] || "").localeCompare(dias[a.dia] || ""));
    const med = mediana(mesmos.map((c) => c.cmp));
    // descarta anomalias evidentes (< 45% da mediana do item em Manaus)
    const confiaveis = mesmos.filter((c) => mesmos.length < 5 || c.cmp >= med * 0.45);
    const vistos = new Set();
    const top = [];
    for (const c of confiaveis) {
      const k = l[c.loja][0] + "|" + l[c.loja][1];
      if (vistos.has(k)) continue;
      vistos.add(k);
      top.push(c);
      if (top.length === 3) break;
    }
    const rep = escolherItemCesta(produtos, item);
    itens.push({
      nome: item.nome, grupo: item.grupo, base, modo: BASE_ITEM[item.nome] || "embalagem", mediana: Math.round(med), amostras: mesmos.length, top,
      amazon: amz && amz.base === base ? amz : null, rep: rep && porId.has(rep.id) ? { k: chaveDaLinha(p[porId.get(rep.id)]), nome: rep.nome } : null,
    });
  }
  const fontes = montarFontes({ doc, sefaz, amazon, aberto });
  return {
    v: VERSAO_INDICE, gerado_em: new Date(agora).toISOString(), dados_ate: recente, dias, semanais,
    lojas: Object.fromEntries([...new Set(itens.flatMap((i) => [...i.top, i.amazon].filter(Boolean).map((c) => c.loja)))].map((i) => [i, l[i]])),
    itens, fontes, totais: { produtos: stats.produtos, ofertas: stats.ofertas, lojas: l.length, outliers: stats.outliers },
  };
}

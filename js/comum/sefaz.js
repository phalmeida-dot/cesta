// Notas fiscais do Busca Preço AM (SEFAZ-AM), em data/buscapreco.json.
// O arquivo é gerado por uma rotina separada e pode não existir.
import { fold, medidaDaConsulta } from "./busca.js";
import { IDADE_MAXIMA_DIAS } from "./regras.js";

const PARADAS = new Set(["de", "da", "do", "das", "dos", "e", "em", "com", "para", "por", "tipo", "a", "o"]);

export function palavrasSefaz(texto) {
  return fold(texto)
    .replace(/(\d+)\s*(kg|g|ml|l|un)\b/g, "$1$2")
    .split(/[^a-z0-9]+/)
    .filter((t) => t && !PARADAS.has(t));
}

function combina(palavraConsulta, palavrasItem) {
  return palavrasItem.some((p) => {
    if (p === palavraConsulta) return true;
    // plural simples: "ovos" ~ "ovo"
    if (palavraConsulta.length >= 4 && (p === `${palavraConsulta}s` || `${p}s` === palavraConsulta)) return true;
    return false;
  });
}

// Itens da cesta da SEFAZ cuja busca contém todas as palavras da consulta
// (ou o contrário, quando a consulta é mais longa que o item).
// O arquivo vazio publicado no repositório (gerado_em nulo, itens vazio) não mostra a seção.
export function sefazDisponivel(doc) {
  return Boolean(doc && doc.gerado_em && Array.isArray(doc.itens) && doc.itens.length);
}

export function itensSefazParaConsulta(doc, consulta) {
  if (!sefazDisponivel(doc)) return [];
  return itensPorConsulta(doc.itens, consulta);
}

// Itens (com campo "busca") que combinam com a consulta do usuário.
export function itensPorConsulta(itens, consulta) {
  const q = palavrasSefaz(consulta);
  if (!q.length || fold(consulta).trim().length < 2) return [];
  return itens.filter((item) => {
    const b = palavrasSefaz(item.busca || "");
    if (!b.length) return false;
    const consultaNoItem = q.every((t) => combina(t, b));
    const itemNaConsulta = b.every((t) => combina(t, q));
    return consultaNoItem || itemNaConsulta;
  });
}

// "PET" sozinho também é a garrafa ("OLEO SOJA PET 900ML"): só vale com ração, areia ou loja de animais.
const PET = /\b(caes|cao|cachorros?|gatos?|racao|racoes|petisco|pet ?shop|pet food|areia (?:p\/ ?|para )?(?:gato|pet))\b/;
const PRAZO_HORAS = IDADE_MAXIMA_DIAS * 24;
const MINIMO_DE_LOJAS = 3;

export function horasDaNota(ha) {
  const texto = fold(ha || "");
  if (!texto) return null;
  const dias = texto.match(/(\d+)\s*dia/);
  const horas = texto.match(/(\d+)\s*hora/) || texto.match(/(\d+)\s*h\b/);
  const minutos = texto.match(/(\d+)\s*minuto/) || texto.match(/(\d+)\s*min/);
  const total = (dias ? Number(dias[1]) * 24 : 0) + (horas ? Number(horas[1]) : 0) + (minutos ? Number(minutos[1]) / 60 : 0);
  return total > 0 ? total : null;
}

/** Dia da nota em Manaus: a idade informada conta da hora em que o arquivo foi gerado. */
function diaDaNota(geradoEm, horas) {
  const t = Date.parse(geradoEm || "");
  return Number.isFinite(t) && Number.isFinite(horas) ? new Date(t - (horas + 4) * 3600000).toISOString().slice(0, 10) : "";
}

function mediana(valores) {
  const lista = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(lista.length / 2);
  if (!lista.length) return null;
  return lista.length % 2 ? lista[meio] : (lista[meio - 1] + lista[meio]) / 2;
}

/**
 * Notas de uma busca que podem ser mostradas. A mediana usa todas as notas dentro do prazo e só vale
 * com 3 lojas ou mais; ração fica de fora com ou sem mediana. `descartes` conta cada motivo.
 */
export function resultadosConfiaveis(item, consulta = "") {
  const consultaPet = PET.test(fold(consulta || item.busca || "").replace(/[^a-z0-9]+/g, " "));
  const descartes = { pet: 0, faixa: 0, antiga: 0 };
  const servem = [];
  for (const r of item.resultados || []) {
    if (!(Number(r.preco) > 0)) continue;
    if (!consultaPet && PET.test(fold(`${r.descricao || ""} ${r.estabelecimento || ""}`))) { descartes.pet += 1; continue; }
    const horas = horasDaNota(r.ha);
    servem.push({ ...r, horas, antiga: horas != null && horas > PRAZO_HORAS });
  }
  const noPrazo = servem.filter((r) => !r.antiga);
  const lojas = new Set(noPrazo.map((r) => fold(r.estabelecimento || "") + "|" + fold(r.endereco || "")));
  const base = lojas.size >= MINIMO_DE_LOJAS ? mediana(noPrazo.map((r) => Number(r.preco))) : null;
  const naFaixa = servem.filter((r) => base == null || (Number(r.preco) >= base / 3 && Number(r.preco) <= base * 3));
  descartes.faixa = servem.length - naFaixa.length;
  const visiveis = naFaixa.filter((r) => !r.antiga).sort((a, b) => Number(a.preco) - Number(b.preco));
  descartes.antiga = naFaixa.length - visiveis.length;
  return { visiveis, antigas: naFaixa.filter((r) => r.antiga), mediana: mediana(visiveis.map((r) => Number(r.preco))), ocultos: descartes.pet + descartes.faixa + descartes.antiga, descartes };
}

export function resultadosOrdenados(item) {
  return resultadosConfiaveis(item, item.busca || "").visiveis;
}

export function linkMapsEndereco(resultado) {
  const partes = [resultado.estabelecimento, resultado.endereco, resultado.cep, "Manaus - AM"].filter(Boolean);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(partes.join(", "))}`;
}

const REDES = [
  [/sendas|\bassai\b/, "Assaí", "assai"],
  [/carrefour/, "Carrefour", "carrefour"],
  [/\bdb\b/, "DB", "db"],
  [/coema/, "Coema", "coema"],
  [/baratao da carne/, "Baratão da Carne", "baratao"],
  [/nova era/, "Super Nova Era", "nova_era"],
  [/veneza/, "Super Veneza", "veneza"],
  [/atacad/, "Atacadão", null],
  [/bemol/, "Bemol", null],
  [/ibby/, "Ibby", null],
  [/karita/, "Karita", null],
  [/boi zebu/, "Boi Zebu", null],
  [/casas do oleo/, "Casas do Óleo", null],
  [/big amigao/, "Big Amigão", null],
  [/vitoria supermercado/, "Vitória", null],
  [/mulateiro/, "Mulateiro", null],
];

const GENERICOS = new Set(
  "arroz feijao acucar cafe oleo soja leite farinha mandioca trigo macarrao ovo ovos frango congelado carne sabao po manteiga pao batata tomate banana sal detergente papel higienico tipo benef polido pacote fardo cx un und kg ml pct emb tp1 t1 n1".split(" "),
);

const VARIEDADES = [
  ["carioca", "preto", "vermelho", "fradinho", "branco", "rajado", "jalo", "bolinha"],
  ["parboilizado", "parb", "branco", "integral", "arboreo", "japones", "agulhinha"],
  ["integral", "desnatado", "semidesnatado"],
  ["cristal", "refinado", "demerara", "mascavo", "organico"],
  ["extra", "virgem", "composto"],
  ["zero", "diet", "light"],
];

const PREPOSICOES_BASICO = new Set(["com", "c", "de", "da", "do", "sabor", "flor", "ao", "a", "sem"]);

const BASICOS = ["arroz", "feijao", "acucar", "cafe", "oleo", "leite", "farinha", "macarrao", "ovo", "ovos", "frango", "carne", "sabao", "manteiga", "pao", "batata", "tomate", "banana", "sal", "detergente", "papel", "bacalhau", "camarao", "picanha"];

function capitalizar(texto) {
  const pequenos = new Set(["de", "da", "do", "das", "dos", "e", "em"]);
  return String(texto || "")
    .toLocaleLowerCase("pt-BR")
    .split(/\s+/)
    .filter(Boolean)
    .map((palavra, indice) => {
      if (indice > 0 && pequenos.has(palavra)) return palavra;
      return palavra.charAt(0).toLocaleUpperCase("pt-BR") + palavra.slice(1);
    })
    .join(" ");
}

function limparRazao(nome) {
  return String(nome || "")
    .replace(/\s*-\s*(ME|EPP|EIRELI|LTDA)\b/gi, "")
    .replace(/\b(LTDA|EIRELI|EPP|S\/A|S\.A\.|ME)\b/gi, "")
    .replace(/\bCOMERCIO DE (PRODUTOS )?ALIMENTICIOS\b/gi, "")
    .replace(/\bINDUSTRIA E COMERCIO DE PRODUTOS ALIMENTICIOS\b/gi, "")
    .replace(/\bDISTRIBUIDORA S\/A\b/gi, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s,-]+|[\s,-]+$/g, "");
}

export function redeDe(nome) {
  const texto = fold(nome || "");
  for (const [regra, fantasia, id] of REDES) {
    if (regra.test(texto)) return { fantasia, id };
  }
  return { fantasia: capitalizar(limparRazao(nome)), id: null };
}

function bairroRuim(texto) {
  const limpo = fold(texto || "");
  if (limpo.length < 4) return true;
  if (/lote|quadra|conjunto|comercial|supermercado|mercado|nro\b|km\s*\d|^\d|fundos|\bavenida\b|\bav\b|\brua\b/.test(limpo)) return true;
  return false;
}

export function bairroDe(endereco) {
  const partes = String(endereco || "")
    .split(",")
    .map((parte) => parte.trim())
    .filter(Boolean);
  const cidade = partes.findIndex((parte) => /manaus/i.test(parte));
  const antes = cidade > 0 ? partes.slice(0, cidade) : partes;
  const candidatos = antes.filter((parte) => !/^(nro|nr|n[oº]|qd|qdr|lt|lote|loja|sala|bloco|conj|conjunto|cep)\b/i.test(parte) && !/^\d+$/.test(parte));
  for (let i = candidatos.length - 1; i >= 1; i -= 1) {
    if (!bairroRuim(candidatos[i])) return capitalizar(candidatos[i]);
  }
  return "";
}

export function ehForaDeSupermercado(nome) {
  const texto = fold(nome || "");
  const fora = /posto|farmac|drogar|tabacar|descartav/.test(texto);
  const mercado = /mercado|supermercado|mercearia|acougue|panificadora/.test(texto);
  return fora && !mercado;
}

function slug(texto) {
  return fold(texto).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "loja";
}

export function basico(texto) {
  const tokens = palavrasSefaz(texto);
  const setBasicos = new Set(BASICOS);
  for (let i = 0; i < tokens.length; i += 1) {
    const palavra = tokens[i];
    if (!setBasicos.has(palavra)) continue;
    if (i > 0 && PREPOSICOES_BASICO.has(tokens[i - 1])) continue;
    return palavra;
  }
  return null;
}

function medidaTexto(texto) {
  const medida = medidaDaConsulta(fold(texto || ""));
  if (medida) return { quantidade: medida.quantidade, unidade: medida.unidade };
  const unidade = fold(texto || "").match(/(\d+)\s*(un|und|unidade)/);
  if (unidade) return { quantidade: Number(unidade[1]), unidade: "un" };
  return null;
}

function medidaProduto(produto) {
  if (produto?.quantidade && produto.unidade) {
    if (produto.unidade === "g") return { quantidade: produto.quantidade / 1000, unidade: "kg" };
    if (produto.unidade === "ml") return { quantidade: produto.quantidade / 1000, unidade: "l" };
    if (produto.unidade === "kg" || produto.unidade === "l" || produto.unidade === "un") {
      return { quantidade: produto.quantidade, unidade: produto.unidade };
    }
  }
  return medidaTexto(produto?.nome || "");
}

function medidasCompativeis(a, b) {
  if (!a || !b) return false;
  if (a.unidade !== b.unidade) return false;
  const maior = Math.max(a.quantidade, b.quantidade);
  return maior > 0 && Math.abs(a.quantidade - b.quantidade) / maior <= 0.08;
}

function ehTokenMedida(token) {
  return /^\d+(?:[.,]\d+)?(?:kg|g|gr|ml|l|lt|un|und)?$/.test(token);
}

function tokensSignificativos(texto) {
  return palavrasSefaz(texto).filter((token) => !GENERICOS.has(token) && !ehTokenMedida(token) && token.length >= 3);
}

function variedadesEm(tokens) {
  const set = new Set(tokens);
  const achadas = [];
  for (let g = 0; g < VARIEDADES.length; g += 1) {
    const grupo = VARIEDADES[g];
    const presentes = grupo.filter((v) => set.has(v));
    if (presentes.length) achadas.push([g, presentes]);
  }
  return achadas;
}

function conflitoDeVariedade(textoA, textoB) {
  const tokA = palavrasSefaz(textoA);
  const tokB = palavrasSefaz(textoB);
  const varA = new Map(variedadesEm(tokA));
  const varB = new Map(variedadesEm(tokB));
  for (const [g, valsA] of varA) {
    const valsB = varB.get(g);
    if (!valsB) continue;
    // Normaliza "parb" -> "parboilizado"
    const norm = (arr) => arr.map((v) => (v === "parb" ? "parboilizado" : v));
    const nA = norm(valsA);
    const nB = norm(valsB);
    if (!nA.some((v) => nB.includes(v))) return true;
  }
  return false;
}

function medianaSite(produto) {
  const precos = (produto?.ofertas || [])
    .filter((o) => !o.sefaz && !o.amazon && !o.pago && Number.isFinite(o.preco) && o.preco > 0)
    .map((o) => o.preco)
    .sort((a, b) => a - b);
  if (!precos.length) return null;
  return precos[Math.floor(precos.length / 2)];
}

const CACHE_PRODUTO = new WeakMap();
function perfilProduto(produto) {
  if (!produto || typeof produto !== "object") return null;
  let perfil = CACHE_PRODUTO.get(produto);
  if (!perfil) {
    const nome = produto.nome || "";
    const toks = palavrasSefaz(nome);
    perfil = {
      basico: basico(nome),
      medida: medidaProduto(produto),
      variedades: new Map(variedadesEm(toks)),
      tokens: new Set(tokensSignificativos(nome)),
    };
    CACHE_PRODUTO.set(produto, perfil);
  }
  return perfil;
}

function conflitoComPerfil(tokA, varB) {
  const varA = new Map(variedadesEm(tokA));
  for (const [g, valsA] of varA) {
    const valsB = varB.get(g);
    if (!valsB) continue;
    const norm = (arr) => arr.map((v) => (v === "parb" ? "parboilizado" : v));
    const nA = norm(valsA);
    const nB = norm(valsB);
    if (!nA.some((v) => nB.includes(v))) return true;
  }
  return false;
}

export function pontuacaoCasamento(descricao, produto, precoCentavos = null) {
  const perfil = perfilProduto(produto);
  if (!perfil) return 0;
  const basicoNota = basico(descricao);
  if (!basicoNota || basicoNota !== perfil.basico) return 0;
  if (!medidasCompativeis(medidaTexto(descricao), perfil.medida)) return 0;
  if (conflitoComPerfil(palavrasSefaz(descricao), perfil.variedades)) return 0;
  if (precoCentavos && precoCentavos > 0) {
    const med = medianaSite(produto);
    if (med && (precoCentavos < med / 2.5 || precoCentavos > med * 2.5)) return 0;
  }
  const distintivos = tokensSignificativos(descricao);
  const doProduto = perfil.tokens;
  if (!distintivos.length) return doProduto.size === 0 ? 1 : 0;
  let pontos = 0;
  for (const token of distintivos) {
    if (doProduto.has(token)) {
      pontos += 2;
      continue;
    }
    let casou = false;
    for (const outro of doProduto) {
      if (token.length >= 4 && outro.length >= 4 && (outro.startsWith(token) || token.startsWith(outro))) {
        casou = true;
        pontos += 1;
        break;
      }
    }
    if (!casou) return 0;
  }
  return pontos;
}

export function casaNotaComProduto(descricao, produto, precoCentavos = null) {
  return pontuacaoCasamento(descricao, produto, precoCentavos) > 0;
}

export function prepararNotas(doc) {
  if (!sefazDisponivel(doc)) return { mercados: [], outros: [], gerado_em: null };
  const porChave = new Map();
  const vistos = new Map();
  const descartes = { pet: 0, faixa: 0 };
  const chaveNota = (r) => `${r.estabelecimento}|${r.endereco}|${r.descricao}|${r.preco}|${r.ha}`;
  for (const item of doc.itens) {
    const resumo = resultadosConfiaveis(item, item.busca || "");
    descartes.pet += resumo.descartes.pet;
    descartes.faixa += resumo.descartes.faixa;
    const confiaveis = new Set(resumo.visiveis.map(chaveNota));
    const antigas = new Set(resumo.antigas.map(chaveNota));
    for (const bruto of item.resultados || []) {
      if (!(Number(bruto.preco) > 0) || !bruto.estabelecimento) continue;
      const resultado = { ...bruto, horas: horasDaNota(bruto.ha) };
      // Nota fora do prazo aparece como preço antigo, nunca como o menor.
      const confiavel = confiaveis.has(chaveNota(bruto));
      const antiga = antigas.has(chaveNota(bruto));
      const exibir = confiavel || antiga;
      const razao = resultado.estabelecimento || "Estabelecimento";
      const rede = redeDe(razao);
      const bairro = bairroDe(resultado.endereco);
      const cep = String(resultado.cep || "").replace(/\D/g, "");
      const chave = `${fold(rede.fantasia)}|${cep || fold(resultado.endereco || razao)}`;
      let mercado = porChave.get(chave);
      if (!mercado) {
        let id = `sefaz-${slug(rede.fantasia)}-${slug(bairro || cep || razao)}`;
        if (vistos.has(id)) id = `${id}-${vistos.get(id) + 1}`;
        vistos.set(id, (vistos.get(id) || 0) + 1);
        const fantasia = rede.fantasia || capitalizar(limparRazao(razao));
        mercado = {
          id,
          nome: bairro ? `${fantasia} · ${bairro}` : fantasia,
          grupo: fantasia,
          razao,
          bairro,
          redeId: rede.id,
          fonte: "sefaz",
          sefaz: true,
          endereco: resultado.endereco || "",
          cep: resultado.cep || "",
          outro: ehForaDeSupermercado(razao),
          notas: [],
          buscas: new Set(),
          horas: null,
        };
        porChave.set(chave, mercado);
      }
      mercado.notas.push({
        busca: item.busca || "",
        descricao: resultado.descricao || "",
        preco: Number(resultado.preco),
        horas: resultado.horas,
        data_nota: diaDaNota(doc.gerado_em, resultado.horas),
        confiavel,
        exibir,
        antiga,
      });
      if (item.busca) mercado.buscas.add(item.busca);
      if (resultado.horas != null && (mercado.horas == null || resultado.horas < mercado.horas)) mercado.horas = resultado.horas;
    }
  }
  const todos = [...porChave.values()].map((mercado) => ({
    ...mercado,
    produtos: mercado.buscas.size,
    gerado_em: doc.gerado_em,
  }));
  todos.sort((a, b) => a.nome.localeCompare(b.nome, "pt"));
  return {
    mercados: todos.filter((mercado) => !mercado.outro),
    outros: todos.filter((mercado) => mercado.outro),
    descartes,
    gerado_em: doc.gerado_em,
  };
}

export function avulsosDasNotas(mercados) {
  const mapa = new Map();
  for (const mercado of mercados || []) {
    if (mercado.outro) continue;
    for (const nota of mercado.notas || []) {
      if (!nota.exibir || nota.casada || !nota.descricao) continue;
      const chave = fold(nota.descricao);
      let produto = mapa.get(chave);
      if (!produto) {
        const medida = medidaTexto(nota.descricao);
        produto = {
          id: `nota-${slug(nota.descricao)}`,
          nome: capitalizar(nota.descricao),
          marca: "",
          ean: null,
          quantidade: medida?.quantidade || null,
          unidade: medida?.unidade || null,
          ofertas: [],
          avulso: true,
        };
        mapa.set(chave, produto);
      }
      if (produto.ofertas.some((oferta) => oferta.mercado === mercado.id)) continue;
      produto.ofertas.push({
        mercado: mercado.id,
        preco: Math.round(Number(nota.preco) * 100),
        sefaz: true,
        origem: "nota",
        descricao: nota.descricao,
        horas: nota.horas,
        data_nota: nota.data_nota,
        antiga: Boolean(nota.antiga),
      });
    }
  }
  return [...mapa.values()];
}

export function anexarOfertas(produtos, mercados) {
  const indice = new Map();
  for (const produto of produtos || []) {
    const chave = basico(produto.nome || "");
    if (!chave) continue;
    if (!indice.has(chave)) indice.set(chave, []);
    indice.get(chave).push(produto);
  }
  let ofertas = 0;
  for (const mercado of mercados || []) {
    if (mercado.outro) continue;
    for (const nota of mercado.notas || []) {
      if (nota.exibir === false) continue;
      const chave = basico(nota.descricao) || basico(nota.busca);
      const cents = Math.round(Number(nota.preco) * 100);
      if (!chave || !cents) continue;
      let melhor = null;
      let melhorPontos = 0;
      let empate = false;
      for (const produto of indice.get(chave) || []) {
        const pts = pontuacaoCasamento(nota.descricao, produto, cents);
        if (pts <= 0) continue;
        if (pts > melhorPontos) {
          melhor = produto;
          melhorPontos = pts;
          empate = false;
        } else if (pts === melhorPontos) {
          empate = true;
        }
      }
      if (!melhor || empate) continue;
      if (melhor.ofertas.some((oferta) => oferta.sefaz && oferta.mercado === mercado.id)) continue;
      melhor.ofertas.push({
        mercado: mercado.id,
        preco: cents,
        sefaz: true,
        origem: "nota",
        descricao: nota.descricao,
        horas: nota.horas,
        data_nota: nota.data_nota,
        antiga: Boolean(nota.antiga),
      });
      nota.casada = true;
      ofertas += 1;
    }
  }
  return ofertas;
}

export async function carregarSefaz() {
  try {
    const resposta = await fetch("data/buscapreco.json", { cache: "no-cache" });
    if (!resposta.ok) return null;
    const doc = await resposta.json();
    if (!doc || !Array.isArray(doc.itens)) return null;
    return doc;
  } catch {
    return null;
  }
}

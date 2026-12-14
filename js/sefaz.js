// Notas fiscais do Busca Preço AM (SEFAZ-AM), em data/buscapreco.json.
// O arquivo é gerado por uma rotina separada e pode não existir.
import { fold, medidaDaConsulta } from "./busca.js";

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

const PET = /\b(caes|cao|cachorro|gato|pet|racao)\b/;

export function horasDaNota(ha) {
  const texto = fold(ha || "");
  if (!texto) return null;
  const dias = texto.match(/(\d+)\s*dia/);
  const horas = texto.match(/(\d+)\s*hora/) || texto.match(/(\d+)\s*h\b/);
  const minutos = texto.match(/(\d+)\s*minuto/) || texto.match(/(\d+)\s*min/);
  const total = (dias ? Number(dias[1]) * 24 : 0) + (horas ? Number(horas[1]) : 0) + (minutos ? Number(minutos[1]) / 60 : 0);
  return total > 0 ? total : null;
}

function mediana(valores) {
  const lista = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(lista.length / 2);
  if (!lista.length) return null;
  return lista.length % 2 ? lista[meio] : (lista[meio - 1] + lista[meio]) / 2;
}

export function resultadosConfiaveis(item, consulta = "") {
  const consultaPet = PET.test(fold(consulta || item.busca || "").replace(/[^a-z0-9]+/g, " "));
  const brutos = [...(item.resultados || [])].filter((r) => Number.isFinite(Number(r.preco)) && Number(r.preco) > 0);
  const recentes = [];
  let ocultos = 0;
  for (const resultado of brutos) {
    const horas = horasDaNota(resultado.ha);
    if (horas != null && horas > 24) {
      ocultos += 1;
      continue;
    }
    const texto = fold(`${resultado.descricao || ""} ${resultado.estabelecimento || ""}`);
    if (!consultaPet && PET.test(texto)) {
      ocultos += 1;
      continue;
    }
    recentes.push({ ...resultado, horas });
  }
  const base = mediana(recentes.map((r) => Number(r.preco)));
  const visiveis = recentes.filter((r) => {
    if (base == null) return true;
    const preco = Number(r.preco);
    return preco >= base / 3 && preco <= base * 3;
  });
  ocultos += recentes.length - visiveis.length;
  visiveis.sort((a, b) => Number(a.preco) - Number(b.preco));
  return { visiveis, mediana: mediana(visiveis.map((r) => Number(r.preco))), ocultos };
}

export function resultadosOrdenados(item) {
  return resultadosConfiaveis(item, item.busca || "").visiveis;
}

export function linkMapsEndereco(resultado) {
  const partes = [resultado.estabelecimento, resultado.endereco, resultado.cep, "Manaus - AM"].filter(Boolean);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(partes.join(", "))}`;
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

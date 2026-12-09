// Notas fiscais do Busca Preço AM (SEFAZ-AM), em data/buscapreco.json.
// O arquivo é gerado por uma rotina separada e pode não existir.
import { fold } from "./busca.js";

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

export function resultadosOrdenados(item) {
  return [...(item.resultados || [])]
    .filter((r) => Number.isFinite(Number(r.preco)) && Number(r.preco) > 0)
    .sort((a, b) => Number(a.preco) - Number(b.preco));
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

// Comparativo com a Amazon Brasil.
// A Amazon limita consultas automáticas (503 intermitente na busca), então o Cesta não raspa a loja.
// Sempre há o link "Buscar na Amazon". Se existir data/amazon.json com ofertas conferidas, elas aparecem junto.
import { itensPorConsulta } from "./sefaz.js";

export const URL_AMAZON = "https://www.amazon.com.br/";

export function linkBuscaAmazon(termo) {
  const q = String(termo || "").replace(/\s+/g, " ").trim();
  return `https://www.amazon.com.br/s?k=${encodeURIComponent(q)}`;
}

// Só aceita link da própria Amazon Brasil, para um arquivo errado não levar a outro site.
export function urlAmazonValida(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "www.amazon.com.br" || u.hostname === "amazon.com.br") && /^\/dp\/[A-Z0-9]{10}/.test(u.pathname);
  } catch {
    return false;
  }
}

export function ofertasAmazon(item) {
  return (item?.resultados || [])
    .filter((r) => Number.isFinite(Number(r.preco)) && Number(r.preco) > 0 && urlAmazonValida(r.url) && r.titulo)
    .sort((a, b) => Number(a.preco) - Number(b.preco));
}

export function amazonDisponivel(doc) {
  return Boolean(doc && doc.gerado_em && Array.isArray(doc.itens) && doc.itens.some((i) => ofertasAmazon(i).length));
}

export function itensAmazonParaConsulta(doc, consulta) {
  if (!amazonDisponivel(doc)) return [];
  return itensPorConsulta(doc.itens, consulta).filter((i) => ofertasAmazon(i).length);
}

export async function carregarAmazon() {
  try {
    const resposta = await fetch("data/amazon.json", { cache: "no-cache" });
    if (!resposta.ok) return null;
    const doc = await resposta.json();
    return doc && Array.isArray(doc.itens) ? doc : null;
  } catch {
    return null;
  }
}

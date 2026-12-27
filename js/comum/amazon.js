// Comparativo com a Amazon Brasil.
// A Amazon limita consultas automáticas (503 intermitente na busca), então o Cesta não raspa a loja.
// Sempre há o link "Buscar na Amazon". Se existir data/amazon.json com ofertas conferidas, elas aparecem junto.
import { fold, medidaDaConsulta } from "./busca.js";
import { basico, itensPorConsulta, pontuacaoCasamento } from "./sefaz.js";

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

function medidaTitulo(titulo) {
  return medidaDaConsulta(fold(titulo || ""));
}

function ehCombo(titulo) {
  return /\b(kit|combo|fardo|pack|caixa com|c\/\s*\d+)\b/.test(fold(titulo || ""));
}

export function ofertasAmazonCompativeis(item) {
  const alvo = medidaDaConsulta(fold(item?.busca || ""));
  return ofertasAmazon(item)
    .map((oferta) => {
      const medida = medidaTitulo(oferta.titulo);
      const compativel = !alvo || (medida && medida.unidade === alvo.unidade && Math.abs(medida.quantidade - alvo.quantidade) / alvo.quantidade <= 0.25);
      const combo = ehCombo(oferta.titulo) && alvo && medida && medida.quantidade > alvo.quantidade * 1.8;
      const porBase = medida && (medida.unidade === "kg" || medida.unidade === "l") ? Number(oferta.preco) / medida.quantidade : null;
      return { ...oferta, medida, compativel: compativel && !combo, porBase };
    })
    .filter((oferta) => oferta.compativel)
    .sort((a, b) => (a.porBase ?? a.preco) - (b.porBase ?? b.preco));
}

export function amazonDisponivel(doc) {
  return Boolean(doc && doc.gerado_em && Array.isArray(doc.itens) && doc.itens.some((i) => ofertasAmazon(i).length));
}

export function itensAmazonParaConsulta(doc, consulta) {
  if (!amazonDisponivel(doc)) return [];
  return itensPorConsulta(doc.itens, consulta).filter((i) => ofertasAmazon(i).length);
}

export function anexarAmazon(produtos, doc) {
  if (!amazonDisponivel(doc)) return [];
  const porEan = new Map();
  const porBasico = new Map();
  for (const produto of produtos) {
    if (produto.ean) porEan.set(String(produto.ean), produto);
    const chave = basico(produto.nome || "");
    if (chave) {
      if (!porBasico.has(chave)) porBasico.set(chave, []);
      porBasico.get(chave).push(produto);
    }
  }
  const soltos = new Map();
  for (const item of doc.itens) {
    for (const bruta of ofertasAmazonCompativeis(item)) {
      const cents = Math.round(Number(bruta.preco) * 100);
      if (!cents) continue;
      const ean = (String(bruta.titulo).match(/\b(\d{8}|\d{12,14})\b/) || [])[1];
      let alvos = ean && porEan.get(ean) ? [porEan.get(ean)] : [];
      if (!alvos.length) {
        const chave = basico(bruta.titulo);
        const candidatos = chave ? porBasico.get(chave) || [] : [];
        let melhor = null;
        let melhorPts = 0;
        let empate = false;
        for (const produto of candidatos) {
          const pts = pontuacaoCasamento(bruta.titulo, produto, cents);
          if (pts <= 0) continue;
          if (pts > melhorPts) {
            melhor = produto;
            melhorPts = pts;
            empate = false;
          } else if (pts === melhorPts) {
            empate = true;
          }
        }
        if (melhor && !empate) alvos = [melhor];
      }
      const oferta = {
        mercado: "amazon",
        preco: cents,
        amazon: true,
        origem: "amazon",
        url: bruta.url,
        prime: Boolean(bruta.prime),
        frete_gratis: Boolean(bruta.frete_gratis),
        similar: Boolean(bruta.similar),
        titulo: bruta.titulo,
      };
      if (alvos.length) {
        for (const produto of alvos) {
          if (produto.ofertas.some((itemOferta) => itemOferta.amazon && itemOferta.url === oferta.url)) continue;
          produto.ofertas.push({ ...oferta });
        }
        continue;
      }
      const asin = (bruta.url.match(/\/dp\/([A-Z0-9]{10})/) || [])[1] || String(soltos.size);
      if (soltos.has(asin)) continue;
      soltos.set(asin, {
        id: `amazon-${asin}`,
        nome: bruta.titulo,
        marca: "",
        ean: ean || null,
        quantidade: bruta.medida?.quantidade || null,
        unidade: bruta.medida?.unidade || null,
        ofertas: [oferta],
        avulso: true,
      });
    }
  }
  return [...soltos.values()];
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

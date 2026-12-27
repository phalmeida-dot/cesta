import { fold, medidaDaConsulta } from "../../js/comum/busca.js";
import { rotuloPago } from "./nfce.js";

const CHAVE = "cesta.cupons.v1";
const CHAVE_PROXY = "cesta.nfce.proxy";
const PARADAS = new Set(["de", "da", "do", "das", "dos", "e", "em", "com", "para", "por", "tipo", "a", "o"]);

export function lerCupons() {
  try {
    const cru = localStorage.getItem(CHAVE);
    const dados = cru ? JSON.parse(cru) : [];
    return Array.isArray(dados) ? dados : [];
  } catch {
    return [];
  }
}

export function lerProxy() {
  try {
    return localStorage.getItem(CHAVE_PROXY) || "";
  } catch {
    return "";
  }
}

export function salvarProxy(url) {
  const texto = String(url || "").trim();
  try {
    if (texto) localStorage.setItem(CHAVE_PROXY, texto);
    else localStorage.removeItem(CHAVE_PROXY);
    return true;
  } catch {
    return false;
  }
}

/** Lista guardada, ou null quando o aparelho não deixa gravar (memória cheia ou bloqueada). */
export function gravarCupom(nota, url) {
  const cupons = lerCupons().filter((cupom) => cupom.url !== url);
  cupons.unshift({
    id: `${Date.now()}`,
    url,
    cnpj: nota.cnpj,
    data: nota.data,
    estabelecimento: nota.estabelecimento,
    itens: nota.itens,
  });
  try {
    localStorage.setItem(CHAVE, JSON.stringify(cupons.slice(0, 30)));
  } catch {
    return null;
  }
  return cupons;
}

function tokens(nome) {
  return fold(nome)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 1 && !PARADAS.has(token) && !/^\d+$/.test(token));
}

function medidaDoNome(nome) {
  return medidaDaConsulta(fold(nome));
}

function casa(produto, nome) {
  const medida = medidaDoNome(nome);
  const doProduto = produto.quantidade && (produto.unidade === "kg" || produto.unidade === "l")
    ? { quantidade: produto.quantidade, unidade: produto.unidade }
    : medidaDoNome(produto.nome);
  if (medida && doProduto) {
    if (medida.unidade !== doProduto.unidade) return 0;
    const base = Math.max(medida.quantidade, 0.001);
    if (Math.abs(medida.quantidade - doProduto.quantidade) / base > 0.05) return 0;
  } else if (medida || doProduto) {
    return 0;
  }
  const a = new Set(tokens(nome));
  const b = new Set(tokens(`${produto.nome} ${produto.marca || ""}`));
  const inter = [...a].filter((token) => b.has(token)).length;
  if (inter < 2) return 0;
  const uniao = new Set([...a, ...b]).size;
  return uniao ? inter / uniao : 0;
}

export function aplicarCupons(produtos, cupons) {
  const copia = produtos.map((produto) => ({ ...produto, ofertas: produto.ofertas.filter((oferta) => !oferta.pago) }));
  const soltos = [];
  for (const cupom of cupons) {
    for (const item of cupom.itens || []) {
      if (!item.preco || !item.nome) continue;
      const oferta = {
        mercado: "cupom",
        fonte: "nfce",
        preco: item.preco,
        url: cupom.url,
        pago: true,
        rotulo: rotuloPago(cupom.estabelecimento, cupom.data),
      };
      let melhor = null;
      let nota = 0;
      for (const produto of copia) {
        const atual = casa(produto, item.nome);
        if (atual > nota) {
          nota = atual;
          melhor = produto;
        }
      }
      if (melhor && nota >= 0.74) melhor.ofertas.push(oferta);
      else {
        const medida = medidaDoNome(item.nome);
        soltos.push({
          id: `cupom:${cupom.id}:${fold(item.nome)}`,
          nome: item.nome,
          marca: "",
          quantidade: medida?.quantidade || null,
          unidade: medida?.unidade || null,
          ofertas: [oferta],
        });
      }
    }
  }
  return copia.concat(soltos);
}

// Filiais dentro do card (v2.5).
// A mesma filial chegava com identificadores diferentes: as notas da busca diária
// usam "sefaz-...", os dados abertos da SEFAZ usam "sefazx-N" e o site do
// Atacadão usa "atacadao_japiim". Assim a mesma loja aparecia duas vezes no card.
// Aqui cada oferta recebe a identidade real da filial (rede + endereço) e fica só uma.
import { fold } from "./busca.js";
import { limiteDeIdade } from "./regras.js";

function limpo(texto) {
  return fold(texto || "").replace(/[^a-z0-9]+/g, " ").trim();
}

// "Nova Era" (site) e "Super Nova Era" (SEFAZ) são a mesma rede.
function redeLimpa(texto) {
  return limpo(texto).replace(/^(super|supermercado|supermercados) /, "");
}

function cepDe(endereco) {
  const m = String(endereco || "").match(/(\d{5})-?(\d{3})\s*$/) || String(endereco || "").match(/CEP\s*(\d{5})-?(\d{3})/i);
  return m ? m[1] + m[2] : "";
}

function numeroDe(endereco) {
  const m = String(endereco || "").match(/(?:NRO|N[ºo°]?|,)\s*(\d{1,6})\b/i);
  return m ? String(Number(m[1])) : "";
}

function ruaDe(endereco) {
  return limpo(String(endereco || "").split(",")[0]).replace(/^(av|avenida|r|rua|rod|rodovia)\s+/, "");
}

/**
 * Monta o índice de identidade das lojas.
 * lojas: Map id -> { nome, grupo, endereco, fonte } (site, nota, aberto)
 * lojasFisicas: lista de data/lojas.json ({ mercado, endereco })
 */
export function criarIdentidadeLojas(lojas, lojasFisicas = []) {
  const enderecoSite = new Map();
  for (const l of lojasFisicas || []) {
    if (l?.mercado && l.endereco && !enderecoSite.has(l.mercado)) enderecoSite.set(l.mercado, l.endereco);
  }
  const filial = new Map(); // id -> chave da filial
  const rede = new Map(); // id -> chave da rede
  const nome = new Map();
  for (const [id, loja] of lojas || []) {
    const grupo = limpo(loja.grupo || loja.nome);
    nome.set(id, loja.nome || id);
    const endereco = loja.endereco || enderecoSite.get(id) || "";
    const cep = cepDe(endereco);
    const numero = numeroDe(endereco);
    if (endereco && (cep || numero)) filial.set(id, "end|" + grupo + "|" + ruaDe(endereco) + "|" + numero + "|" + cep);
    else filial.set(id, "nome|" + limpo(loja.nome || id));
    rede.set(id, "rede|" + redeLimpa(loja.grupo || loja.nome));
  }
  // Lojas do site sem endereço próprio (Nova Era, Pátio Gourmet, Veneza têm várias
  // filiais): a nota da SEFAZ da mesma rede e mesmo nome exibido é a mesma loja só
  // quando esse nome aponta para um único endereço.
  const porNome = new Map();
  for (const [id, loja] of lojas || []) {
    if (loja.fonte === "site") continue;
    const k = limpo(loja.nome);
    if (!porNome.has(k)) porNome.set(k, new Set());
    porNome.get(k).add(filial.get(id));
  }
  for (const [id, loja] of lojas || []) {
    if (loja.fonte !== "site" || !String(filial.get(id)).startsWith("nome|")) continue;
    const chaves = porNome.get(limpo(loja.nome));
    if (chaves && chaves.size === 1) filial.set(id, [...chaves][0]);
  }
  // Redes do site: agrupa pelo grupo do catálogo (Atacadão Japiim e Cidade Nova = Atacadão).
  return {
    filial: (id) => filial.get(id) || "id|" + id,
    rede: (id) => rede.get(id) || "id|" + id,
    nome: (id) => nome.get(id) || id,
  };
}

function ehNota(oferta) {
  return Boolean(oferta?.sefaz || oferta?.origem === "nota");
}

function idade(oferta) {
  return oferta?.horas ?? Infinity;
}

const diaManaus = (agora) => new Date(agora - 4 * 3600000).toISOString().slice(0, 10);

/**
 * Notas da mesma loja vindas de fontes diferentes da SEFAZ (busca diária e dados abertos): fica a que está
 * no prazo da própria fonte; depois a mais nova; no mesmo dia, a dos dados abertos, que vale por mais tempo.
 * Devolve null quando as duas são da mesma fonte ou falta a data.
 */
export function melhorEntreFontes(a, b, agora = Date.now()) {
  if (Boolean(a.aberto) === Boolean(b.aberto) || !a.data_nota || !b.data_nota) return null;
  const hoje = Date.parse(diaManaus(agora));
  const vale = (o) => (hoje - Date.parse(o.data_nota)) / 86400000 <= limiteDeIdade(o.aberto);
  if (vale(a) !== vale(b)) return vale(a) ? a : b;
  if (a.data_nota !== b.data_nota) return a.data_nota > b.data_nota ? a : b;
  return a.aberto ? a : b;
}

/** Escolhe qual das duas ofertas da mesma filial fica. */
export function melhorDaFilial(a, b, agora = Date.now()) {
  const notaA = ehNota(a);
  const notaB = ehNota(b);
  if (notaA !== notaB) {
    // site/encarte ganha da nota antiga; nota recente ganha do site
    const nota = notaA ? a : b;
    const site = notaA ? b : a;
    if (nota.antiga || idade(nota) > 24) return site;
    return nota;
  }
  if (notaA && notaB) {
    const escolhida = melhorEntreFontes(a, b, agora);
    if (escolhida) return escolhida;
    if (idade(a) !== idade(b)) return idade(a) < idade(b) ? a : b;
    return a.preco <= b.preco ? a : b;
  }
  return a.preco <= b.preco ? a : b;
}

/** Remove ofertas repetidas da mesma filial dentro de cada produto. */
export function deduplicarFiliais(produtos, identidade, agora = Date.now()) {
  let removidas = 0;
  let cards = 0;
  for (const produto of produtos || []) {
    const ofertas = produto.ofertas || [];
    if (ofertas.length < 2) continue;
    const porFilial = new Map();
    const saida = [];
    let tirou = 0;
    for (const oferta of ofertas) {
      if (oferta.pago || oferta.amazon || oferta.assai) {
        saida.push(oferta);
        continue;
      }
      const chave = identidade.filial(oferta.mercado);
      if (!porFilial.has(chave)) {
        porFilial.set(chave, saida.length);
        saida.push(oferta);
        continue;
      }
      const i = porFilial.get(chave);
      saida[i] = melhorDaFilial(saida[i], oferta, agora);
      tirou += 1;
    }
    if (tirou) {
      produto.ofertas = saida;
      removidas += tirou;
      cards += 1;
    }
  }
  return { removidas, cards };
}

/**
 * Agrupa as ofertas visíveis por rede, mantendo a ordem de preço.
 * Devolve [{ rede, principal, outras }] — principal = filial mais barata
 * (empate: nota mais recente).
 */
export function agruparPorRede(ofertas, identidade) {
  const grupos = [];
  const indice = new Map();
  for (const oferta of ofertas || []) {
    let chave;
    if (oferta.pago) chave = "pago|" + oferta.mercado + "|" + (oferta.rotulo || "");
    else if (oferta.amazon || oferta.mercado === "amazon") chave = "amazon";
    else if (oferta.assai) chave = "assai|" + oferta.mercado;
    else chave = identidade.rede(oferta.mercado);
    if (!indice.has(chave)) {
      indice.set(chave, grupos.length);
      grupos.push({ rede: chave, ofertas: [] });
    }
    grupos[indice.get(chave)].ofertas.push(oferta);
  }
  return grupos.map((g) => {
    const ordenadas = [...g.ofertas].sort((a, b) => a.preco - b.preco || idade(a) - idade(b));
    return { rede: g.rede, principal: ordenadas[0], outras: ordenadas.slice(1) };
  });
}

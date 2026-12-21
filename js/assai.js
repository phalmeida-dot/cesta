// Ofertas do Assaí Atacadista em Manaus, lidas dos encartes publicados no site oficial.
// O coletor grava essas ofertas em data/precos.json (produtos com "assai": true) e o resumo em doc.assai.
// O casamento com o catálogo usa as mesmas guardas das notas fiscais (js/sefaz.js).
import { casarAssai, criarBase } from "./assai_casar.js";

export const MERCADO_ENCARTE = "assai";
export const MERCADO_APP = "assai_app";

export const MERCADOS_ASSAI = [
  { id: MERCADO_ENCARTE, nome: "Assaí (Site/Encarte)", grupo: "Assaí", fonte: "assai", assai: true, canal: "encarte" },
  { id: MERCADO_APP, nome: "Assaí (App Meu Assaí)", grupo: "Assaí", fonte: "assai", assai: true, canal: "app" },
];

export function ehOfertaAssai(oferta) {
  return Boolean(
    oferta && (oferta.assai || oferta.fonte === "assai" || oferta.mercado === MERCADO_ENCARTE || oferta.mercado === MERCADO_APP),
  );
}

export function hojeManaus(agora = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

export function ofertaVigente(oferta, hoje = hojeManaus()) {
  if (oferta?.valido_ate && String(oferta.valido_ate) < hoje) return false;
  if (oferta?.valido_de && String(oferta.valido_de) > hoje) return false;
  return true;
}

// Separa os produtos do Assaí do restante do catálogo.
export function separarAssai(produtos) {
  const catalogo = [];
  const assai = [];
  for (const produto of produtos || []) {
    const ofertas = produto.ofertas || [];
    if (produto.assai || (ofertas.length && ofertas.every(ehOfertaAssai))) assai.push(produto);
    else catalogo.push(produto);
  }
  return { catalogo, assai };
}

export function rotuloSeloAssai(oferta) {
  return oferta?.canal === "app" || oferta?.mercado === MERCADO_APP ? "Assaí · App Meu Assaí" : "Assaí · Site/Encarte";
}

export function rotuloVenda(oferta) {
  if (oferta?.canal === "app" || oferta?.mercado === MERCADO_APP) return "preço do app";
  return oferta?.venda === "kg" ? "preço por kg" : "varejo/atacado";
}

function diaBr(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[3] + "/" + m[2] : "";
}

export function rotuloOrigemAssai(oferta) {
  const partes = [rotuloSeloAssai(oferta), rotuloVenda(oferta)];
  const de = diaBr(oferta?.valido_de);
  const ate = diaBr(oferta?.valido_ate);
  if (de && ate) partes.push("válido de " + de + " a " + ate);
  else if (ate) partes.push("válido até " + ate);
  return partes.join(" · ");
}

function nomeLegivel(nome) {
  const pequenos = new Set(["de", "da", "do", "das", "dos", "e", "em", "com", "ou", "para"]);
  return String(nome || "")
    .toLocaleLowerCase("pt-BR")
    .split(/\s+/)
    .filter(Boolean)
    .map((p, i) => (i > 0 && pequenos.has(p) ? p : p.charAt(0).toLocaleUpperCase("pt-BR") + p.slice(1)))
    .join(" ");
}

export function anexarAssai(produtos, itensAssai, hoje = hojeManaus()) {
  const base = criarBase(produtos);
  const porId = new Map((produtos || []).map((p) => [p.id, p]));
  const avulsos = [];
  let casadas = 0;
  for (const item of itensAssai || []) {
    for (const oferta of item.ofertas || []) {
      if (!ehOfertaAssai(oferta) || !ofertaVigente(oferta, hoje)) continue;
      const nome = item.nome || "";
      const cents = Number(oferta.preco);
      const achado = cents > 0 ? casarAssai(item, oferta, base) : null;
      const destino = achado ? porId.get(achado.id) : null;
      const copia = { ...oferta, assai: true, descricao: nome };
      if (destino) {
        const repetida = destino.ofertas.some((o) => ehOfertaAssai(o) && o.mercado === oferta.mercado && o.preco === cents);
        if (!repetida) destino.ofertas.push(copia);
        casadas += 1;
        continue;
      }
      avulsos.push({
        id: item.id,
        nome: nomeLegivel(nome),
        marca: "",
        ean: null,
        quantidade: item.quantidade || null,
        unidade: item.unidade || null,
        ofertas: [copia],
        avulso: true,
        assai: true,
      });
    }
  }
  return { avulsos, casadas };
}

export function mercadosAssaiComOferta(itensAssai, hoje = hojeManaus()) {
  const canais = new Set(["app"]);
  for (const item of itensAssai || []) {
    for (const oferta of item.ofertas || []) {
      if (ehOfertaAssai(oferta) && ofertaVigente(oferta, hoje)) canais.add(oferta.canal === "app" ? "app" : "encarte");
    }
  }
  return MERCADOS_ASSAI.filter((m) => canais.has(m.canal));
}

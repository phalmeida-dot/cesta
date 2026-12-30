// Ofertas de data/ofertas_encartes.json. Preço em centavos. Validade no fuso America/Manaus.
import { casarAssai, criarBase } from "./assai_casar.js";

export const SELOS_OK = new Set(["Encarte", "WhatsApp", "Próx. vencimento"]);

export function hojeManaus(agora = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

export function ofertaEncartesVigente(oferta, hoje = hojeManaus()) {
  const val = oferta?.validade || {};
  const ate = val.ate || oferta?.valido_ate;
  const de = val.de || oferta?.valido_de;
  if (ate && String(ate) < hoje) return false;
  if (de && String(de) > hoje) return false;
  return Boolean(oferta && oferta.preco > 0 && oferta.produto);
}

const fold = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export function mercadoDaRede(rede) {
  const n = fold(rede);
  if (n.includes("assai")) return { id: "assai", nome: "Assaí Atacadista", grupo: "Assaí" };
  if (n === "db" || n.startsWith("db ")) return { id: "db_encarte", nome: "DB", grupo: "DB" };
  if (n.includes("nova era")) return { id: "nova_era_encarte", nome: "Super Nova Era", grupo: "Nova Era" };
  if (n.includes("atacadao")) return { id: "atacadao_encarte", nome: "Atacadão", grupo: "Atacadão" };
  return { id: "encarte_" + n.replace(/[^a-z0-9]+/g, "_"), nome: rede, grupo: rede };
}

function chaveAssai(nome, preco) {
  return fold(nome).replace(/[^a-z0-9]+/g, "") + "|" + preco;
}

/** Anexa ofertas vigentes. Não duplica Assaí que já veio de data/assai.json. */
export function anexarEncartes(produtos, doc, hoje = hojeManaus(), assaiItens = []) {
  const ofertas = (doc?.ofertas || []).filter((o) => ofertaEncartesVigente(o, hoje));
  const assaiJa = new Set();
  for (const item of assaiItens || []) {
    for (const o of item.ofertas || []) assaiJa.add(chaveAssai(item.nome, o.preco));
  }
  for (const p of produtos || []) {
    if (!p.assai) continue;
    for (const o of p.ofertas || []) assaiJa.add(chaveAssai(p.nome, o.preco));
  }
  const base = criarBase(produtos);
  const porId = new Map((produtos || []).map((p) => [p.id, p]));
  const avulsos = [];
  const mercados = new Map();
  let usadas = 0, puladas = 0;
  for (const bruta of ofertas) {
    const mercado = mercadoDaRede(bruta.rede);
    if (fold(bruta.rede).includes("assai") && assaiJa.has(chaveAssai(bruta.produto, bruta.preco))) {
      puladas += 1;
      continue;
    }
    const unidades = (bruta.unidades || []).filter(Boolean);
    mercados.set(mercado.id, {
      id: mercado.id,
      nome: mercado.nome,
      grupo: mercado.grupo,
      unidades,
      fonte: "encarte",
    });
    const item = { id: "enc:" + (bruta.id || chaveAssai(bruta.produto, bruta.preco)), nome: bruta.produto, quantidade: null, unidade: null };
    const oferta = {
      mercado: mercado.id,
      fonte: "encarte",
      preco: bruta.preco,
      encarte: true,
      selos: (bruta.selos || []).filter((s) => SELOS_OK.has(s)),
      unidades,
      condicoes: bruta.condicoes || "",
      valido_de: bruta.validade?.de || null,
      valido_ate: bruta.validade?.ate || bruta.validade?.recebido_em || hoje,
      coletado_em: bruta.validade?.recebido_em || hoje,
      url: /^https:\/\//.test(bruta.origem || "") ? bruta.origem : "",
    };
    const achado = casarAssai(item, { ...oferta, canal: "encarte" }, base);
    const destino = achado ? porId.get(achado.id) : null;
    if (destino) {
      const repetida = destino.ofertas.some((o) => o.mercado === oferta.mercado && o.preco === oferta.preco);
      if (!repetida) destino.ofertas.push(oferta);
      usadas += 1;
      continue;
    }
    avulsos.push({
      id: item.id,
      nome: bruta.produto,
      marca: "",
      ean: null,
      quantidade: null,
      unidade: null,
      ofertas: [oferta],
      avulso: true,
      encarte: true,
    });
    usadas += 1;
  }
  return { avulsos, mercados: [...mercados.values()], usadas, puladas, fontes: doc?.fontes || {} };
}

// Idade de cada preço na versão clássica. Os limites são os mesmos da versão principal (js/comum/regras.js).
import { limiteDeIdade } from "./comum/regras.js";

const FUSO = 4 * 3600000;
function diaDe(valor) {
  const texto = String(valor || "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) return texto;
  const t = Date.parse(texto);
  return Number.isNaN(t) ? "" : new Date(t - FUSO).toISOString().slice(0, 10);
}

/** Dia (AAAA-MM-DD, Manaus) em que o preço foi visto, ou "" quando não dá para saber. */
export function dataDaOferta(oferta, { fontes, sefaz, amazon, assai } = {}) {
  if (!oferta) return "";
  if (oferta.data_nota) return diaDe(oferta.data_nota);
  if (oferta.sefaz) {
    const t = Date.parse(sefaz || "");
    return Number.isFinite(oferta.horas) && Number.isFinite(t) ? diaDe(new Date(t - oferta.horas * 3600000).toISOString()) : "";
  }
  if (oferta.coletado_em) return diaDe(oferta.coletado_em);
  if (oferta.amazon) return diaDe(amazon);
  if (oferta.fonte === "assai" || oferta.assai) return diaDe(assai);
  const fonte = fontes?.[oferta.fonte];
  // Coleta parcial antiga não diz quais preços eram do dia.
  return fonte?.status === "parcial" ? "" : diaDe(fonte?.coletado_em);
}

/** Cópia dos produtos só com preços datados, dentro do limite da fonte e com encarte vigente. */
export function produtosParaConta(porId, contexto, hoje) {
  const corteDe = (semanal) => new Date(Date.parse(hoje + "T12:00:00Z") - limiteDeIdade(semanal) * 86400000).toISOString().slice(0, 10);
  const corte = corteDe(false), corteSemanal = corteDe(true);
  const saida = new Map();
  for (const [id, produto] of porId) {
    const ofertas = produto.ofertas.filter((o) => !o.pago && dataDaOferta(o, contexto) >= (o.aberto ? corteSemanal : corte) && !(o.valido_ate && o.valido_ate < hoje));
    saida.set(id, ofertas.length === produto.ofertas.length ? produto : { ...produto, ofertas });
  }
  return saida;
}

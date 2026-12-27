// Interface da Lista da Semana (montagem, busca sem acento, preset) — usada por app.js.
import { fold } from "./comum/busca.js";

// Preset "Cesta Essencial": termos + palavras que o nome precisa ter + exclusões.
// A lista pronta não inclui castanhas; quem quiser pode adicionar pela busca.
export const CESTA_ESSENCIAL = [
  { termo: "arroz", exige: ["arroz"], inicio: true, pref: ["5kg", "5kg", "branco"], exclui: ["integral", "parbolizado", "parboilizado",  "caes", "cachorro", "racao", "biscoito", "doce"] },
  { termo: "feijao carioca", exige: ["feijao", "carioca"], exclui: ["macarrao", "sopa"] },
  { termo: "acucar", exige: ["acucar"], inicio: true, pref: ["cristal", "refinado"], exclui: ["refrigerante", "adocante", "zero", "demerara", "mascavo", "organico", "cristal?", "confeiteiro"] },
  { termo: "cafe", exige: ["cafe"], inicio: true, exclui: ["capsula", "cápsula", "soluvel", "filtro", "bala", "leite", "descafeinado", "cappuccino", "sache"] },
  { termo: "oleo de soja", exige: ["oleo", "soja"], exclui: ["sardinha", "atum", "azeite"] },
  { termo: "leite integral", exige: ["leite", "integral"], exclui: ["condensado", "po", "creme", "fermentado", "bebida", "chocolate", "coco"] },
  { termo: "macarrao espaguete", exige: ["macarrao", "espaguete"], exclui: ["instantaneo", "integral", "arroz", "ovos"] },
  { termo: "farinha de mandioca", exige: ["farinha", "mandioca"], exclui: [] },
  { termo: "ovos", exige: ["ovo"], inicio: true, exclui: ["pascoa", "codorna", "chocolate", "organizador", "porta"] },
  { termo: "frango", exige: ["frango"], exclui: ["racao", "sazon", "tempero", "caldo"] },
  { termo: "sal", exige: ["sal"], exclui: ["salgadinho", "molho", "pipoca", "amendoim", "biscoito", "salame", "salsicha"] },
  { termo: "papel higienico", exige: ["papel", "higienico"], exclui: [] },
  { termo: "detergente", exige: ["detergente"], exclui: [] },
  { termo: "sabao em po", exige: ["sabao", "po"], exclui: ["liquido"] },
];

export function proibidoNoPreset(nome) {
  return /castanha/.test(fold(nome || ""));
}

function ofertasFisicas(produto) {
  return (produto?.ofertas || []).filter((o) => !o.pago && !o.amazon && o.origem !== "amazon" && o.preco > 0);
}

function redesDeCatalogo(produto) {
  return new Set(
    ofertasFisicas(produto)
      .filter((o) => !o.sefaz && o.origem !== "nota")
      .map((o) => o.mercado),
  ).size;
}

// Busca rápida sem acento: todas as palavras da consulta precisam aparecer no nome.
export function buscarSemAcento(produtos, consulta, limite = 8) {
  const termos = fold(consulta).split(/[^a-z0-9]+/).filter(Boolean);
  if (!termos.length) return [];
  const frase = termos.join(" ");
  const saida = [];
  for (const p of produtos || []) {
    const nome = fold(p.nome || "");
    if (!termos.every((t) => nome.includes(t))) continue;
    const fisicas = ofertasFisicas(p);
    if (!fisicas.length) continue;
    const mercados = new Set(fisicas.map((o) => o.mercado)).size;
    const pos = nome.indexOf(termos[0]);
    const pontos = (nome.startsWith(frase) ? 100 : 0) + (pos === 0 ? 40 : Math.max(0, 30 - pos)) + mercados * 6 - nome.length * 0.05;
    saida.push({ produto: p, pontos, menor: Math.min(...fisicas.map((o) => o.preco)), mercados });
  }
  return saida.sort((a, b) => b.pontos - a.pontos).slice(0, limite);
}

function palavras(nome) {
  return fold(nome || "").split(/[^a-z0-9]+/).filter(Boolean);
}

// Escolhe, para cada item básico, o produto real com preço no maior número de
// redes de catálogo (Nova Era, Pátio, Atacadão, Veneza), depois mais redes no total.
export function montarPreset(produtos, itens = CESTA_ESSENCIAL) {
  const escolhidos = [];
  const vistos = new Set();
  for (const item of itens) {
    const regra = typeof item === "string" ? { termo: item, exige: fold(item).split(" "), exclui: [] } : item;
    const candidatos = [];
    for (const p of produtos || []) {
      if (vistos.has(p.id) || proibidoNoPreset(p.nome) || p.avulso) continue;
      const ws = palavras(p.nome);
      if (regra.inicio && !(ws[0] === regra.exige[0] || ws[0] === regra.exige[0] + "s")) continue;
      if (!regra.exige.every((e) => ws.some((w) => w === e || w === e + "s" || (e === "ovo" && w === "ovos")))) continue;
      if (regra.exclui.some((x) => ws.includes(x))) continue;
      if (!ofertasFisicas(p).length) continue;
      const primeira = ws[0] === regra.exige[0] || ws[0] === regra.exige[0] + "s" ? 1 : 0;
      const compacto = fold(p.nome).replace(/\s+/g, "");
      const pref = (regra.pref || []).filter((x) => compacto.includes(x) || ws.includes(x)).length;
      candidatos.push({ p, catalogo: redesDeCatalogo(p), total: new Set(ofertasFisicas(p).map((o) => o.mercado)).size, primeira, pref });
    }
    candidatos.sort((a, b) => b.pref - a.pref || b.catalogo - a.catalogo || b.primeira - a.primeira || b.total - a.total || a.p.nome.length - b.p.nome.length);
    const escolhido = candidatos[0];
    if (!escolhido) continue;
    vistos.add(escolhido.p.id);
    escolhidos.push(escolhido.p);
  }
  return escolhidos;
}

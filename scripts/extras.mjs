// O que a versão clássica calculava no celular, agora pronto na montagem:
//   ofertas.json   quedas reais, promoções dos sites, maiores diferenças e lojas com endereço;
//   detalhes/NN    histórico, página no site e ficha do rótulo de cada produto, em fatias pequenas
//                  que só baixam quando a pessoa abre um produto.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { lerJson } from "./fundir.mjs";
import { calcularQuedas } from "../js/comum/radar.js";
import { rotuloNaoCita } from "../js/comum/composicao.js";
import { chaveDaLinha, fatiaDaChave, FATIAS, idadeDias, limiteDeIdade, redeDaLoja } from "../js/v3/nucleo.js";

const LIMITE_QUEDAS = 200, LIMITE_PROMOCOES = 200, LIMITE_DIFERENCAS = 12;
const BEBIDA_FORTE = /whisky|whiskey|vermouth|vinho|vodka|\bgin\b|licor|espumante|champagne|conhaque|tequila/i;

const fichaDoEan = (itens, ean) => (ean ? itens[ean] || itens[ean.padStart(13, "0")] || null : null);

/** Marca no índice os produtos cujo rótulo cadastrado foi lido e não cita glúten ou leite. */
export function marcarRotulos(indice, composicao) {
  const itens = composicao?.itens || {};
  let n = 0;
  for (const p of indice.p) {
    const ficha = fichaDoEan(itens, p[4]);
    const s = ficha ? (rotuloNaoCita(ficha, "gluten") ? "g" : "") + (rotuloNaoCita(ficha, "lactose") ? "l" : "") : "";
    if (!s) continue;
    p[6] = p[6] || "";
    p[7] = { ...p[7], s };
    n += 1;
  }
  return n;
}

export function montarOfertas({ indice, porId, lojaDoMercado, fusao, series, hoje }) {
  const { p, l, dias, semanais, x } = indice;
  const daSemana = new Set(semanais);
  const usadas = new Set();
  const produto = (pi) => ({ k: chaveDaLinha(p[pi]), nome: p[pi][0] });
  const ofertasDe = (pi) => {
    const out = [];
    for (let k = 0; k < p[pi][5].length; k += 3) {
      const [li, preco, d] = p[pi][5].slice(k, k + 3);
      const idade = dias[d] ? idadeDias(dias[d], hoje) : null;
      if (idade != null && idade <= limiteDeIdade(daSemana.has(d)) && l[li][2] !== "online") out.push({ li, preco, dia: dias[d] });
    }
    return out;
  };
  const usar = (li) => { usadas.add(li); return li; };

  const quedas = [];
  for (const q of calcularQuedas(series, new Map(fusao.produtos.map((prod) => [prod.id, prod])))) {
    const pi = porId.get(q.id);
    const li = lojaDoMercado(q.mercado);
    if (pi == null || li < 0 || p[pi][7]?.d || !ofertasDe(pi).some((o) => o.li === li && o.preco === q.atual)) continue;
    quedas.push({ ...produto(pi), li: usar(li), antes: q.anterior, preco: q.atual, pct: Math.round(q.pct * 10) / 10, media: q.tipo === "média recente" ? 1 : 0, de: q.diaAnterior, dia: q.dia });
    if (quedas.length === LIMITE_QUEDAS) break;
  }

  const promocoes = [], diferencas = [];
  for (let pi = 0; pi < p.length; pi += 1) {
    const ofs = ofertasDe(pi);
    for (const o of ofs) {
      const lista = x[pi + ":" + o.li]?.[2];
      if (lista) promocoes.push({ pi, li: o.li, antes: lista, preco: o.preco, pct: Math.round((1 - o.preco / lista) * 1000) / 10, dia: o.dia });
    }
    // Só sites da mesma coleta: a diferença entre notas de dias diferentes diz pouco.
    const sites = ofs.filter((o) => l[o.li][2] === "site").sort((a, b) => a.preco - b.preco);
    if (sites.length < 2 || p[pi][7]?.d || BEBIDA_FORTE.test(p[pi][0])) continue;
    const menor = sites[0], maior = sites[sites.length - 1];
    if (redeDaLoja(l[menor.li][0]).chave === redeDaLoja(l[maior.li][0]).chave) continue;
    if (maior.preco / menor.preco > 2.5 || maior.preco - menor.preco < 200 || menor.preco > 8000) continue;
    diferencas.push({ pi, li: menor.li, preco: menor.preco, dia: menor.dia, maior: maior.preco, liMaior: maior.li });
  }
  const pronto = (lista, n) => lista.slice(0, n).map(({ pi, ...r }) => { usar(r.li); if (r.liMaior != null) usar(r.liMaior); return { ...produto(pi), ...r }; });
  // Um produto por linha: a mesma promoção em duas lojas fica com a mais barata.
  const vistos = new Set();
  promocoes.sort((a, b) => b.pct - a.pct || a.preco - b.preco);
  const promos = pronto(promocoes.filter((o) => !vistos.has(o.pi) && vistos.add(o.pi)), LIMITE_PROMOCOES);
  // Sabores do mesmo produto têm o mesmo preço: fica um de cada.
  const familias = new Set();
  const familia = (o) => p[o.pi][0].split(" ").slice(0, 2).join(" ").toLowerCase() + "|" + o.preco;
  const difs = pronto(diferencas.sort((a, b) => (b.maior - b.preco) - (a.maior - a.preco)).filter((o) => !familias.has(familia(o)) && familias.add(familia(o))), LIMITE_DIFERENCAS);

  const doc = fusao.doc;
  return {
    v: indice.v, dias: [...(series?.dias || [])].sort(), quedas, promocoes: promos, diferencas: difs,
    lojas: Object.fromEntries([...usadas].map((li) => [li, l[li]])),
    // `loja`: nome e bairro como no índice, para o app dizer a distância ao lado do preço.
    fisicas: (fusao.lojasFisicas || []).map((f) => ({ nome: f.nome, loja: (l[lojaDoMercado(f.mercado)] || []).slice(0, 2).join("|"), endereco: f.endereco, lat: f.lat ?? null, lng: f.lng ?? null })),
    sem_coleta: (doc.sem_coleta || []).map((s) => ({ nome: s.nome, motivo: s.motivo })),
    assai: doc.assai ? { lojas: (doc.assai.lojas || []).map((a) => a.nome), nota: doc.assai.nota_app || "", encartes: (doc.assai.encartes || []).filter((e) => !e.valido_ate || e.valido_ate >= hoje).map((e) => ({ de: e.valido_de, ate: e.valido_ate, imagens: (e.imagens || []).filter((u) => /^https:\/\//.test(u)) })) } : null,
  };
}

/** Histórico diário por produto, só nos dias em que o menor preço mudou (e nas pontas). */
function lerHistorico(pasta) {
  const indice = lerJson(join(pasta, "historico"), "indice.json");
  const series = new Map();
  for (const dia of (indice?.dias || []).slice(-30)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !existsSync(join(pasta, "historico", dia + ".json"))) continue;
    for (const [id, o] of Object.entries(JSON.parse(readFileSync(join(pasta, "historico", dia + ".json"), "utf8")))) {
      if (!(o?.n > 0)) continue;
      if (!series.has(id)) series.set(id, []);
      series.get(id).push([dia, o.n]);
    }
  }
  for (const [id, s] of series) series.set(id, s.filter((o, i) => i === 0 || i === s.length - 1 || o[1] !== s[i - 1][1] || o[1] !== s[i + 1][1]));
  return series;
}

export function montarDetalhes({ indice, porId, paginas, composicao, pasta }) {
  const fatias = Array.from({ length: FATIAS }, () => ({}));
  const historico = lerHistorico(pasta);
  const idDe = new Map([...porId].map(([id, pi]) => [pi, id]));
  const itens = composicao?.itens || {};
  indice.p.forEach((p, pi) => {
    const d = {};
    const h = historico.get(idDe.get(pi));
    // Histórico com preço muito longe do atual foi gravado para outra embalagem.
    const atual = Math.min(...p[5].filter((_, i) => i % 3 === 1));
    if (h && h.length > 1 && h[h.length - 1][1] <= atual * 2.5 && h[h.length - 1][1] >= atual * 0.4) d.h = h;
    if (paginas[pi]) d.u = paginas[pi];
    const ficha = fichaDoEan(itens, p[4]);
    if (ficha) d.c = ficha;
    if (d.h || d.u || d.c) { const k = chaveDaLinha(p); fatias[fatiaDaChave(k)][k] = d; }
  });
  return fatias;
}

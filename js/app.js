import { buscar, criarIndice, fold, relevancia } from "./busca.js";
import { ligarAcoesTopo } from "./acoes_topo.js";
import { aplicarCupons, gravarCupom, lerCupons, lerProxy, salvarProxy } from "./cupons.js";
import { formatarData, formatarDataCurta, formatarPreco, formatarReais, precoPorBase, rotuloBase, rotuloMedida } from "./formato.js";
import { adicionar, alterarQtd, alternarComprado, compararCesta, divisaoInteligente, lerLista, limpar, limparComprados, planos, remover } from "./lista.js";
import { alternarFavorito, ehFavorito, lerFavoritos, quedasNosFavoritos } from "./favoritos.js";
import { carregarHistorico, formatarDiaBr, quedaPercentual, serieParaGrafico, svgGrafico } from "./historico.js";
import {
  agruparPorMercado,
  distanciaDoMercado,
  formatarDistancia,
  lerLocalizacao,
  linkComoChegar,
  lojasDoMercado,
  salvarLocalizacao,
  temCoordenada,
  haversineKm,
} from "./lojas.js";
import { amazonDisponivel, anexarAmazon, carregarAmazon, itensAmazonParaConsulta, linkBuscaAmazon, ofertasAmazonCompativeis } from "./amazon.js";
import { anexarOfertas, avulsosDasNotas, carregarSefaz, itensSefazParaConsulta, linkMapsEndereco, prepararNotas, resultadosConfiaveis, sefazDisponivel } from "./sefaz.js";
import { anexarAssai, ehOfertaAssai, mercadosAssaiComOferta, rotuloOrigemAssai, rotuloSeloAssai, separarAssai } from "./assai.js";
import { analisarNfce, urlConsulta } from "./nfce.js";
import { NOVA, apresentar, carregarComposicao, ehSeguroParaDieta, fichaDoEan, temAlergeno, temIngredientesConfiaveis } from "./composicao.js";
import { marcaDoMercado } from "./emblema.js";
import { frescorDaFonte, horasDaNotaAgora, textoIdade } from "./frescor.js";
import { itensSemRegistro, melhorPar, precoNoMercado, rankingMercadoUnico } from "./otimizador.js";
import { decodificarEntidades } from "./formato.js";
import { aplicarSefazAberto, carregarSefazAberto } from "./sefaz_aberto.js";
import { deduplicarProdutos } from "./dedup.js";
import { agruparPorRede, criarIdentidadeLojas, deduplicarFiliais } from "./filiais.js";
import { criarDicionario, separarPalavrasColadas } from "./palavras_coladas.js";
import { montarCestaBasicaCompleta } from "./cesta_basica.js";
import { buscarSemAcento, montarPreset } from "./semana_ui.js";
import { calcularQuedas, carregarSeries } from "./radar.js";

const SUGESTOES = ["arroz 5kg", "óleo de soja", "leite integral", "feijão", "café", "sabão em pó"];

const estado = {
  doc: null,
  indice: null,
  base: [],
  porId: new Map(),
  consulta: "",
  mercado: "todos",
  promo: false,
  ordem: "preco",
  limite: 20,
  timer: 0,
  lojasPorMercado: new Map(),
  posicao: null,
  localStatus: "",
  sefaz: null,
  amazon: null,
  historico: { dias: [], series: {} },
  mercados: [],
  mercadosNota: [],
  outrosNota: [],
  seletorAberto: false,
  filtrosAbertos: false,
  statusAberto: false,
  modoMercado: false,
  filtroMercadosTela: "",
  composicao: { itens: {} },
  origem: "todos",
  semOnline: false,
  dieta: "",
  aberta: null,
  histAberta: null,
  histCarregado: false,
  fichas: new Map(),
  consultando: new Set(),
};

function urlSegura(url) {
  if (!url || typeof url !== "string") return "";
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.href : "";
  } catch {
    return "";
  }
}

function menorOfertaSite(produto) {
  const ofertas = (produto?.ofertas || []).filter(
    (o) => !o.pago && !o.sefaz && !o.amazon && !ehOfertaAssai(o) && Number.isFinite(o.preco) && o.preco > 0,
  );
  if (!ofertas.length) return null;
  return ofertas.reduce((m, o) => (o.preco < m.preco ? o : m));
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [chave, valor] of Object.entries(attrs)) {
    if (valor == null || valor === false) continue;
    if (chave === "class") node.className = valor;
    else if (chave === "onclick") node.addEventListener("click", valor);
    else if (chave === "onchange") node.addEventListener("change", valor);
    else node.setAttribute(chave, valor);
  }
  for (const filho of [].concat(children)) {
    if (filho == null || filho === false) continue;
    node.append(filho.nodeType ? filho : document.createTextNode(String(filho)));
  }
  return node;
}

function nomeMercado(id) {
  return (
    estado.mercados?.find((mercado) => mercado.id === id)?.nome ||
    estado.doc?.mercados?.find((mercado) => mercado.id === id)?.nome ||
    estado.lojasAbertasPorId?.get(id)?.nome ||
    id
  );
}

function mercadoPorId(id) {
  return (
    mercadosAtivos().find((mercado) => mercado.id === id) ||
    estado.doc?.mercados?.find((mercado) => mercado.id === id) ||
    estado.lojasAbertasPorId?.get(id) || { id, nome: nomeMercado(id) }
  );
}

function emblemaMercado(mercado) {
  const marca = marcaDoMercado(mercado);
  const no = el("span", { class: "emblema-loja", "aria-hidden": "true", title: mercado?.grupo || mercado?.nome || "" }, [marca.letras]);
  no.style.setProperty("--marca", marca.cor);
  return no;
}

function emblemaDaOferta(oferta) {
  if (oferta?.pago) return emblemaMercado({ id: "cupom", nome: "Cupom" });
  if (oferta?.amazon || oferta?.mercado === "amazon") return emblemaMercado({ id: "amazon", nome: "Amazon" });
  if (ehOfertaAssai(oferta)) return emblemaMercado({ id: "assai", nome: "Assaí" });
  return emblemaMercado(mercadoPorId(oferta?.mercado));
}

function mercadosAtivos() {
  return estado.mercados?.length ? estado.mercados : estado.doc?.mercados || [];
}

function ofertasComparaveis(produto, mercado = "todos") {
  let ofertas = produto.ofertas.filter((oferta) => !oferta.pago);
  if (!ofertas.length) ofertas = produto.ofertas;
  if (mercado !== "todos") {
    const filtradas = ofertas.filter((oferta) => oferta.mercado === mercado);
    if (filtradas.length) ofertas = filtradas;
  }
  return ofertas;
}

function menorOferta(produto, mercado = "todos", semOnline = false) {
  let ofertas = ofertasComparaveis(produto, mercado);
  if (semOnline) ofertas = ofertas.filter((oferta) => origemDa(oferta) !== "online");
  if (!ofertas.length) return null;
  return ofertas.reduce((melhor, oferta) => (chaveOferta(oferta, produto) < chaveOferta(melhor, produto) ? oferta : melhor));
}

function origemDa(oferta) {
  if (oferta?.amazon || oferta?.origem === "amazon") return "online";
  if (oferta?.sefaz || oferta?.origem === "nota") return "nota";
  if (ehOfertaAssai(oferta)) return "encarte";
  return "loja";
}

function idadeNota(horas) {
  return textoIdade(horas);
}

function fonteDaOferta(oferta) {
  const mercado = mercadoPorId(oferta?.mercado);
  const fonteId = mercado?.fonte || (String(oferta?.mercado || "").startsWith("atacadao") ? "atacadao" : oferta?.mercado);
  return estado.doc?.fontes?.[fonteId] || mercado?.coleta || null;
}

function notaAntiga(oferta) {
  if (oferta?.horas != null && oferta.horas > 24) return true;
  return Boolean(estado.sefaz?.gerado_em && frescorDaFonte({ gerado_em: estado.sefaz.gerado_em }).desatualizada);
}

function chaveOferta(oferta, produto) {
  const base = precoPorBase(oferta, produto);
  return base != null ? base : oferta.preco / 100;
}

function ofertasVisiveis(produto) {
  let lista = produto.ofertas.filter((oferta) => !oferta.pago);
  if (["loja", "nota", "online", "encarte"].includes(estado.origem)) {
    lista = lista.filter((oferta) => origemDa(oferta) === estado.origem);
  }
  const pagas = produto.ofertas.filter((oferta) => oferta.pago);
  return [...lista.sort((a, b) => chaveOferta(a, produto) - chaveOferta(b, produto) || a.preco - b.preco), ...pagas];
}

function ofertasParaConta(produto, semOnline = false) {
  return produto.ofertas.filter((oferta) => !oferta.pago && !(semOnline && origemDa(oferta) === "online"));
}

function filtrar(lista) {
  return lista.filter((produto) => {
    let ofertas = produto.ofertas;
    if (estado.mercado !== "todos") {
      ofertas = ofertas.filter((oferta) => oferta.mercado === estado.mercado);
      if (!ofertas.length) return false;
    }
    if (estado.promo && !ofertas.some((oferta) => oferta.lista && oferta.lista > oferta.preco)) return false;
    if (estado.dieta) {
      const ficha = estado.composicao?.itens?.[produto.ean];
      if (!ehSeguroParaDieta(ficha, estado.dieta)) return false;
    }
    return true;
  });
}

function ordenar(lista) {
  const copia = [...lista];
  // Relevância primeiro (nome começa pelo termo / termo é o produto principal,
  // depois ingredientes e complementos, pet no fim), preço dentro de cada grupo.
  const rel = new Map(copia.map((produto) => [produto, relevancia(produto, estado.consulta)]));
  const chavePreco = (produto) => menorOferta(produto, estado.mercado)?.preco ?? Number.POSITIVE_INFINITY;
  const chaveBase = (produto) => {
    const oferta = menorOferta(produto, estado.mercado);
    return oferta ? precoPorBase(oferta, produto) : null;
  };
  if (estado.ordem === "base") {
    copia.sort((a, b) => {
      const ra = rel.get(a) - rel.get(b);
      if (ra) return ra;
      const ka = chaveBase(a);
      const kb = chaveBase(b);
      if (ka == null && kb == null) return chavePreco(a) - chavePreco(b);
      if (ka == null) return 1;
      if (kb == null) return -1;
      return ka - kb || chavePreco(a) - chavePreco(b);
    });
  } else if (estado.ordem === "perto" && estado.posicao) {
    const dist = new Map(copia.map((produto) => [produto, distanciaDoProduto(produto)]));
    copia.sort((a, b) => {
      const ra = rel.get(a) - rel.get(b);
      if (ra) return ra;
      const da = dist.get(a);
      const db = dist.get(b);
      if (da == null && db == null) return chavePreco(a) - chavePreco(b);
      if (da == null) return 1;
      if (db == null) return -1;
      return da - db || chavePreco(a) - chavePreco(b);
    });
  } else {
    copia.sort((a, b) => rel.get(a) - rel.get(b) || Number(Boolean(a.avulso)) - Number(Boolean(b.avulso)) || chavePreco(a) - chavePreco(b));
  }
  return copia;
}

// Distância até a loja mais perto entre os mercados que têm o produto
// (respeitando o filtro de mercado).
function distanciaDoProduto(produto) {
  let melhor = null;
  for (const oferta of ofertasComparaveis(produto, estado.mercado)) {
    if (oferta.pago) continue;
    const d = distanciaDoMercado(estado.lojasPorMercado, oferta.mercado, estado.posicao);
    if (d != null && (melhor == null || d < melhor)) melhor = d;
  }
  return melhor;
}

function foto(produto) {
  const caixa = el("div", { class: "foto" });
  const letra = (produto.marca || produto.nome || "?").slice(0, 1).toUpperCase();
  if (!produto.imagem) {
    caixa.classList.add("sem-foto");
    caixa.textContent = letra;
    return caixa;
  }
  const img = el("img", { alt: "", src: produto.imagem, loading: "lazy", width: "72", height: "72" });
  img.addEventListener("error", () => {
    img.remove();
    caixa.classList.add("sem-foto");
    caixa.textContent = letra;
  });
  caixa.append(img);
  return caixa;
}

const ICONE_PINO =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
const ICONE_ROTA =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 19V8.5A2.5 2.5 0 0 1 8.5 6H17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="m14 3 3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6" cy="19" r="1.8" fill="currentColor"/></svg>';
const ICONE_ESTRELA =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.6 2.4 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.2 7 19l1.1-5.6L3.9 9.5l5.7-.7L12 3.6z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
const ICONE_ESTRELA_ON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.6 2.4 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.2 7 19l1.1-5.6L3.9 9.5l5.7-.7L12 3.6z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>';
const ICONE_SETA =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICONE_LUPA =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="m15.2 15.2 4.3 4.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

function icone(svg) {
  const caixa = el("span", { class: "icone", "aria-hidden": "true" });
  caixa.innerHTML = svg;
  return caixa;
}

function linkRota(loja, texto = "Como chegar") {
  const a = el("a", { class: "rota", href: linkComoChegar(loja), target: "_blank", rel: "noopener noreferrer" }, [icone(ICONE_ROTA), texto]);
  a.setAttribute("aria-label", `${texto}: ${loja.nome}`);
  return a;
}

// Linha compacta para a busca: distância da loja mais perto do mercado e "Como chegar".
function linhaLocalOferta(mercado) {
  const lojas = lojasDoMercado(estado.lojasPorMercado, mercado, estado.posicao);
  if (!lojas.length) return null;
  const perto = lojas[0];
  const linha = el("p", { class: "local-oferta" });
  if (estado.posicao && perto.distancia != null) {
    const extra = lojas.length > 1 ? ` · ${lojas.length} lojas` : "";
    linha.append(el("span", { class: "distancia" }, [icone(ICONE_PINO), `${formatarDistancia(perto.distancia)} em linha reta${extra}`]));
  } else if (lojas.length > 1) {
    linha.append(el("span", { class: "distancia sem-dist" }, [icone(ICONE_PINO), `${lojas.length} lojas`]));
  }
  linha.append(linkRota(perto));
  return linha;
}

// Lista de lojas de um mercado (tela Mercados e lista de compras).
function listaDeLojas(mercado, { compacta = false } = {}) {
  const lojas = lojasDoMercado(estado.lojasPorMercado, mercado, estado.posicao);
  if (!lojas.length) return null;
  const ul = el("ul", { class: compacta ? "lojas compacta" : "lojas" });
  for (const loja of lojas) {
    const li = el("li", { class: "loja-item" });
    const texto = el("div", { class: "loja-texto" });
    texto.append(el("p", { class: "loja-nome" }, [loja.nome]));
    texto.append(el("p", { class: "loja-endereco" }, [loja.endereco]));
    li.append(texto);
    const acoes = el("div", { class: "loja-acoes" });
    if (estado.posicao && loja.distancia != null) {
      acoes.append(el("span", { class: "distancia" }, [icone(ICONE_PINO), `${formatarDistancia(loja.distancia)} em linha reta`]));
    } else if (estado.posicao) {
      acoes.append(el("span", { class: "distancia sem-dist" }, ["distância indisponível"]));
    }
    acoes.append(linkRota(loja));
    li.append(acoes);
    ul.append(li);
  }
  return ul;
}

function compararEmbalagem(produto) {
  const ofertas = produto.ofertas.filter((oferta) => !oferta.pago);
  if (ofertas.length < 2) return { absurdo: false };
  const precos = ofertas.map((oferta) => oferta.preco).filter((preco) => preco > 0);
  const menor = Math.min(...precos);
  const maior = Math.max(...precos);
  return { absurdo: menor > 0 && maior / menor >= 6, razao: menor ? maior / menor : 1 };
}

function rotuloOrigem(oferta) {
  const origem = origemDa(oferta);
  if (origem === "online") {
    const entrega = oferta.prime ? "Prime" : oferta.frete_gratis ? "frete grátis" : "entrega";
    const base = oferta.similar ? `Amazon · ${entrega} · similar` : `Amazon · ${entrega}`;
    const frescor = frescorDaFonte({ gerado_em: estado.amazon?.gerado_em, status: "ok" });
    if (frescor.desatualizada && estado.amazon?.gerado_em) {
      return `${base} · consulta de ${formatarDataCurta(estado.amazon.gerado_em)}`;
    }
    return base;
  }
  if (origem === "encarte") return rotuloOrigemAssai(oferta);
  if (origem === "nota") {
    const idade = idadeNota(oferta.horas);
    const partes = ["SEFAZ (nota fiscal)"];
    if (idade) partes.push(idade);
    const consultaVelha = estado.sefaz?.gerado_em && frescorDaFonte({ gerado_em: estado.sefaz.gerado_em }).desatualizada;
    if ((oferta.horas != null && oferta.horas > 24) || consultaVelha) partes.push("preço antigo");
    return partes.join(" · ");
  }
  const fonte = fonteDaOferta(oferta);
  const frescor = frescorDaFonte(fonte);
  if (frescor.nivel === "mantido" && fonte?.coletado_em) {
    return `Site · dado mantido de ${formatarDataCurta(fonte.coletado_em)}`;
  }
  if (frescor.desatualizada && fonte?.coletado_em) {
    return `Site · dado de ${formatarDataCurta(fonte.coletado_em)}`;
  }
  return "Site";
}

function chipsOrigem(produto) {
  const origens = new Set(produto.ofertas.filter((oferta) => !oferta.pago).map(origemDa));
  if (origens.size < 2) return null;
  const barra = el("div", { class: "origens", role: "group", "aria-label": "Origem do preço" });
  for (const [id, rotulo] of [
    ["todos", "Todos"],
    ["loja", "Lojas físicas"],
    ["nota", "SEFAZ (nota fiscal)"],
    ["encarte", "Assaí encarte"],
    ["online", "Online"],
  ]) {
    if (id !== "todos" && !origens.has(id)) continue;
    barra.append(
      el(
        "button",
        {
          type: "button",
          class: "chip",
          "aria-pressed": estado.origem === id ? "true" : "false",
          onclick: () => {
            estado.origem = id;
            renderResultados();
          },
        },
        [rotulo],
      ),
    );
  }
  return barra;
}

function linhaOferta(produto, oferta, menor) {
  const origem = origemDa(oferta);
  const classes = ["oferta"];
  if (oferta.pago) classes.push("pago");
  if (menor) classes.push("menor");
  const antiga = Boolean(oferta.antiga) || (origem === "nota" && notaAntiga(oferta)) || (origem === "loja" && frescorDaFonte(fonteDaOferta(oferta)).desatualizada);
  if (antiga) classes.push("antiga");
  const linha = el("div", { class: classes.join(" "), "data-mercado": oferta.mercado });
  const info = el("div", { class: "oferta-info" });
  const loja = el("p", { class: "loja" });
  loja.append(emblemaDaOferta(oferta));
  loja.append(document.createTextNode(oferta.pago ? oferta.rotulo : oferta.amazon ? "Amazon" : ehOfertaAssai(oferta) ? "Assaí Atacadista" : nomeMercado(oferta.mercado)));
  if (!oferta.pago && ehOfertaAssai(oferta)) loja.append(el("span", { class: oferta.canal === "app" ? "selo selo-assai app" : "selo selo-assai" }, [rotuloSeloAssai(oferta)]));
  if (oferta.pago) loja.append(el("span", { class: "selo pago" }, ["cupom"]));
  if (!oferta.pago && menor) loja.append(el("span", { class: "selo" }, ["menor preço"]));
  info.append(loja);
  info.append(el("p", { class: antiga ? "meta origem antiga" : "meta origem" }, [rotuloOrigem(oferta)]));
  const meta = el("p", { class: "meta" });
  const base = precoPorBase(oferta, produto);
  if (base != null) meta.append(document.createTextNode(rotuloBase(base, produto.unidade)));
  if (oferta.lista && oferta.lista > oferta.preco) {
    meta.append(el("span", { class: "promo" }, ["promo"]));
    meta.append(el("s", {}, [formatarPreco(oferta.lista)]));
  }
  if (meta.childNodes.length) info.append(meta);
  if (origem === "nota" || origem === "loja") {
    const local = linhaLocalOferta(oferta.mercado);
    if (local) info.append(local);
  }
  const bloco = el("div", { class: "oferta-preco" });
  bloco.append(el("p", { class: "preco" }, [formatarPreco(oferta.preco)]));
  if (origem === "online" && oferta.url) {
    const link = el("a", { class: "ver", href: oferta.url, target: "_blank", rel: "noopener noreferrer" }, ["Comprar"]);
    link.setAttribute("aria-label", `Comprar ${produto.nome} na Amazon`);
    bloco.append(link);
  } else if ((origem === "loja" || origem === "encarte") && oferta.url) {
    const link = el("a", { class: "ver", href: oferta.url, target: "_blank", rel: "noopener noreferrer" }, ["ver no site"]);
    link.setAttribute("aria-label", `Ver ${produto.nome} no site ${nomeMercado(oferta.mercado)}`);
    bloco.append(link);
  }
  linha.append(info, bloco);
  return linha;
}

function painelHistoricoInline(produto) {
  const box = el("section", { class: "painel-historico-inline", "aria-label": "Histórico de preços" });
  if (!estado.histCarregado) {
    box.append(el("p", { class: "composicao-vazia" }, ["Carregando histórico de preços…"]));
    carregarHistorico().then((hist) => {
      estado.historico = hist;
      estado.histCarregado = true;
      renderResultados();
    });
    return box;
  }
  const serie = serieParaGrafico(estado.historico.series?.[produto.id]);
  if (!serie.length) {
    box.append(el("p", { class: "composicao-vazia" }, ["Ainda não há histórico registrado para este produto."]));
    return box;
  }
  const menor = serie.reduce((m, p) => (p.preco < m.preco ? p : m), serie[0]);
  const maior = serie.reduce((m, p) => (p.preco > m.preco ? p : m), serie[0]);
  const resumo = el("div", { class: "hist-resumo" }, [
    el("span", {}, [`Menor em ${serie.length}d: ${formatarPreco(menor.preco)} (${formatarDiaBr(menor.dia)})`]),
    menor.preco !== maior.preco ? el("span", { class: "hist-max" }, [`Maior: ${formatarPreco(maior.preco)}`]) : null,
  ]);
  box.append(resumo, svgGrafico(serie));
  const listaDias = el("ul", { class: "hist-dias" });
  for (const ponto of [...serie].reverse().slice(0, 7)) {
    listaDias.append(
      el("li", {}, [
        el("span", {}, [formatarDiaBr(ponto.dia)]),
        el("strong", {}, [formatarPreco(ponto.preco)]),
        ponto.mercado ? el("span", { class: "hist-mercado" }, [nomeMercado(ponto.mercado)]) : null,
      ]),
    );
  }
  box.append(listaDias);
  return box;
}

function cartao(produto) {
  const embalagem = compararEmbalagem(produto);
  const visiveis = ofertasVisiveis(produto);
  const pagas = visiveis.filter((oferta) => !oferta.pago);
  const melhor = !embalagem.absurdo && pagas.length ? pagas[0] : null;
  const maisCaro = !embalagem.absurdo && pagas.length >= 2 ? pagas[pagas.length - 1] : null;
  const economia = melhor && maisCaro && maisCaro.preco > melhor.preco ? maisCaro.preco - melhor.preco : 0;

  const card = el("article", { class: "card" });
  const cabeca = el("div", { class: "cabeca" });
  const texto = el("div");
  texto.append(el("h2", { class: "nome" }, [produto.nome]));
  const identConta = estado.identidadeLojas;
  const lojas = new Set(
    produto.ofertas
      .filter((oferta) => !oferta.pago)
      .map((oferta) => (origemDa(oferta) === "online" ? "online:" + oferta.mercado : identConta ? identConta.filial(oferta.mercado) : oferta.mercado)),
  ).size;
  const detalhes = [produto.marca, rotuloMedida(produto), lojas ? `${lojas} ${lojas === 1 ? "loja" : "lojas"}` : ""]
    .filter(Boolean)
    .join(" · ");
  texto.append(el("p", { class: "marca" }, [detalhes]));
  cabeca.append(foto(produto), texto);
  card.append(cabeca);

  // Destaque único claro: "Mais barato em … R$ X,XX"
  if (melhor) {
    const porBase = precoPorBase(melhor, produto);
    const destaque = el("div", { class: "destaque-menor" });
    const esq = el("div", { class: "destaque-esq" }, [
      el("span", { class: "destaque-rotulo" }, [pagas.length > 1 ? "Mais barato em" : "Disponível em"]),
      el("div", { class: "destaque-loja" }, [emblemaDaOferta(melhor), el("strong", {}, [nomeMercado(melhor.mercado)])]),
      economia >= 50 ? el("span", { class: "destaque-economia" }, [`Economize ${formatarPreco(economia)} vs ${nomeMercado(maisCaro.mercado)}`]) : null,
    ]);
    const dir = el("div", { class: "destaque-dir" }, [
      el("strong", { class: "destaque-preco" }, [formatarPreco(melhor.preco)]),
      porBase != null ? el("span", { class: "destaque-base" }, [rotuloBase(porBase, produto.unidade)]) : null,
    ]);
    destaque.append(esq, dir);
    card.append(destaque);
  }

  // Selo de queda (somente ofertas de site, nunca contaminado por nota fiscal/Amazon)
  const menorSite = menorOfertaSite(produto);
  const queda =
    !embalagem.absurdo && menorSite && estado.histCarregado
      ? quedaPercentual(estado.historico.series?.[produto.id], menorSite.preco)
      : 0;
  if (queda) card.append(el("p", { class: "selo" }, [`caiu ${queda}% em 7 dias`]));

  const filtrosOrigem = chipsOrigem(produto);
  if (filtrosOrigem) card.append(filtrosOrigem);

  // Lista compacta de ofertas (se só 1 oferta já destacada no hero, ainda mostramos link/rota compacto)
  const lista = el("div", { class: "ofertas" });
  const melhorVisivel = embalagem.absurdo || pagas.length < 2 ? null : pagas[0];
  // v2.5: filiais da mesma rede ficam agrupadas numa linha (a mais barata) com
  // "+N filiais" que abre as demais só quando o usuário clica.
  const identidade = estado.identidadeLojas || criarIdentidadeLojas(new Map());
  const gruposRede = agruparPorRede(visiveis, identidade);
  estado.filiaisAbertas = estado.filiaisAbertas || new Set();
  for (const grupo of gruposRede) {
    const oferta = grupo.principal;
    const isDestaque = Boolean(melhorVisivel) && oferta === melhorVisivel;
    const linha = linhaOferta(produto, oferta, isDestaque);
    if (grupo.outras.length) {
      const chave = produto.id + "|" + grupo.rede;
      const aberta = estado.filiaisAbertas.has(chave);
      const n = grupo.outras.length;
      const botao = el(
        "button",
        {
          type: "button",
          class: aberta ? "mais-filiais aberta" : "mais-filiais",
          "aria-expanded": aberta ? "true" : "false",
          onclick: () => {
            if (estado.filiaisAbertas.has(chave)) estado.filiaisAbertas.delete(chave);
            else estado.filiaisAbertas.add(chave);
            renderResultados();
          },
        },
        [aberta ? "− ocultar filiais" : "+" + n + (n === 1 ? " filial" : " filiais")],
      );
      linha.querySelector(".oferta-info")?.append(botao);
      lista.append(linha);
      if (aberta) {
        for (const outra of grupo.outras) {
          const extra = linhaOferta(produto, outra, Boolean(melhorVisivel) && outra === melhorVisivel);
          extra.classList.add("filial-extra");
          lista.append(extra);
        }
      }
    } else {
      lista.append(linha);
    }
  }
  if (!visiveis.length) lista.append(el("p", { class: "composicao-vazia" }, ["Nenhuma oferta nesta origem."]));
  if (embalagem.absurdo) {
    lista.append(el("p", { class: "aviso-embalagem" }, ["Embalagens diferentes ou preços fora do padrão. O selo de menor preço fica de fora."]));
  }
  card.append(lista);

  // Ações primárias: + Lista e Favoritar
  const naLista = lerLista().some((item) => item.id === produto.id);
  const botao = el(
    "button",
    {
      type: "button",
      class: naLista ? "adicionar na-lista" : "adicionar",
      onclick: () => {
        if (!lerLista().some((item) => item.id === produto.id)) adicionar(produto.id, produto.nome);
        atualizarBadge();
        renderResultados();
        renderResumoLateral();
      },
    },
    [naLista ? "Na lista ✓" : "+ Adicionar à lista"],
  );
  const favorito = el(
    "button",
    {
      type: "button",
      class: ehFavorito(produto.id) ? "estrela ativo" : "estrela",
      onclick: () => {
        alternarFavorito(produto.id, menorSite?.preco ?? null);
        renderResultados();
      },
    },
    [icone(ehFavorito(produto.id) ? ICONE_ESTRELA_ON : ICONE_ESTRELA), ehFavorito(produto.id) ? "Favorito" : "Favoritar"],
  );
  card.append(el("div", { class: "acoes-primarias" }, [botao, favorito]));

  // Ações secundárias recolhíveis: Histórico de preços + Composição + Amazon
  const histAberta = estado.histAberta === produto.id;
  const btnHist = el(
    "button",
    {
      type: "button",
      class: histAberta ? "composicao-botao aberta" : "composicao-botao",
      "aria-expanded": histAberta ? "true" : "false",
      onclick: () => {
        estado.histAberta = histAberta ? null : produto.id;
        renderResultados();
      },
    },
    [icone(ICONE_SETA), "Histórico de preços"],
  );
  const aberta = estado.aberta === produto.id;
  const composicao = el(
    "button",
    {
      type: "button",
      class: aberta ? "composicao-botao aberta" : "composicao-botao",
      "aria-expanded": aberta ? "true" : "false",
      onclick: () => {
        estado.aberta = aberta ? null : produto.id;
        renderResultados();
      },
    },
    [icone(ICONE_SETA), "Composição"],
  );
  card.append(el("div", { class: "acoes-ficha" }, [btnHist, composicao]));
  if (histAberta) card.append(painelHistoricoInline(produto));
  if (aberta) card.append(painelComposicao(produto));
  card.append(
    el("a", { class: "amazon-link", href: linkBuscaAmazon(produto.nome), target: "_blank", rel: "noopener noreferrer" }, [
      "Buscar na Amazon",
      el("span", { class: "so-leitor" }, [" (abre a Amazon Brasil em outra aba)"]),
    ]),
  );
  return card;
}

function creditoOff() {
  const linha = el("p", { class: "composicao-fonte" });
  linha.append(
    "Fonte: ",
    el("a", { href: "https://world.openfoodfacts.org", target: "_blank", rel: "noopener noreferrer" }, ["Open Food Facts"]),
    ", licença ODbL.",
  );
  return linha;
}

function faixaAlergenos(rotulo, itens) {
  if (!itens.length) return null;
  const faixa = el("p", { class: "alergenos" }, [`${rotulo} `]);
  for (const item of itens) faixa.append(el("span", { class: item.rotulo ? "alergeno rotulo" : "alergeno" }, [item.nome]));
  return faixa;
}

function painelComposicao(produto) {
  const caixa = el("section", { class: "composicao", "aria-label": "Composição" });
  if (!produto.ean) {
    caixa.append(el("p", { class: "composicao-vazia" }, ["Sem código de barras. Carne, hortifrúti e itens avulsos ficam sem ficha."]));
    return caixa;
  }
  const pronto = estado.fichas.get(produto.ean);
  if (!pronto) {
    caixa.append(el("p", { class: "composicao-vazia" }, ["Consultando a ficha…"]));
    if (!estado.consultando.has(produto.ean)) {
      estado.consultando.add(produto.ean);
      fichaDoEan(produto.ean, estado.composicao?.itens).then((resposta) => {
        estado.fichas.set(produto.ean, resposta);
        estado.consultando.delete(produto.ean);
        if (estado.aberta === produto.id) renderResultados();
      });
    }
    return caixa;
  }
  if (pronto.estado !== "ok" || !pronto.ficha) {
    const texto = pronto.estado === "indisponivel"
      ? "A ficha não pôde ser consultada agora. Tente de novo mais tarde."
      : "Sem ficha no Open Food Facts para este código.";
    caixa.append(el("p", { class: "composicao-vazia" }, [texto]));
    caixa.append(creditoOff());
    return caixa;
  }
  const vista = apresentar(pronto.ficha, { liquido: produto.unidade === "l" || produto.unidade === "ml" });
  const alergenos = faixaAlergenos("Alérgenos", vista.alergenos);
  const doRotulo = faixaAlergenos("No texto do rótulo", vista.rotulo);
  const tracos = faixaAlergenos("Pode conter", vista.tracos);
  if (alergenos) caixa.append(alergenos);
  if (doRotulo) caixa.append(doRotulo);
  if (vista.rotulo.length) caixa.append(el("p", { class: "composicao-nota" }, ["Segundo o texto do rótulo."]));
  if (tracos) caixa.append(tracos);
  if (!alergenos && !doRotulo && !tracos) {
    caixa.append(el("p", { class: "composicao-vazia" }, ["Nenhum alérgeno informado nesta ficha."]));
  }
  const notas = el("div", { class: "notas-off" });
  if (vista.nutriscore) {
    const selo = el("span", { class: `nutri nutri-${vista.nutriscore}` }, [el("b", {}, [vista.nutriscore.toUpperCase()]), "Nutri-Score"]);
    notas.append(selo);
  }
  if (vista.nova) {
    notas.append(el("span", { class: vista.nova === 4 ? "nova nova-4" : "nova" }, [el("b", {}, [String(vista.nova)]), NOVA[vista.nova]]));
  }
  for (const nome of vista.altoEm) {
    const selo = el("span", { class: "alto-em" });
    const lupa = el("span", { class: "lupa", "aria-hidden": "true" });
    lupa.append(icone(ICONE_LUPA));
    selo.append(lupa, el("span", {}, [el("small", {}, ["ALTO EM"]), el("strong", {}, [nome])]));
    notas.append(selo);
  }
  if (notas.childNodes.length) caixa.append(notas);
  if (vista.linhas.length) {
    const tabela = el("table", { class: "tabela-nutri" });
    const comPorcao = Boolean(vista.porcao) && vista.linhas.some((linha) => linha.porcao);
    tabela.append(el("caption", {}, [comPorcao ? `Por 100 g e por porção de ${vista.porcao}` : "Por 100 g"]));
    const cabeca = el("thead");
    const topo = el("tr");
    topo.append(el("th", {}, [""]));
    topo.append(el("th", {}, ["100 g"]));
    if (comPorcao) topo.append(el("th", {}, ["porção"]));
    cabeca.append(topo);
    const corpo = el("tbody");
    for (const linha of vista.linhas) {
      const tr = el("tr", { class: linha.sub ? "sub" : "" });
      tr.append(el("th", {}, [linha.nome]));
      tr.append(el("td", {}, [linha.cem]));
      if (comPorcao) tr.append(el("td", {}, [linha.porcao]));
      corpo.append(tr);
    }
    tabela.append(cabeca, corpo);
    caixa.append(tabela);
  }
  if (vista.ingredientes) {
    const bloco = el("details", { class: "ingredientes-bloco" });
    bloco.append(el("summary", {}, ["Ingredientes", el("span", { class: "seta", "aria-hidden": "true" }, ["▾"])]));
    const paragrafo = el("p", { class: "ingredientes" });
    for (const trecho of vista.trechos) {
      paragrafo.append(trecho.marca ? el("mark", {}, [trecho.texto]) : trecho.texto);
    }
    bloco.append(paragrafo);
    caixa.append(bloco);
  } else if (vista.ingredientesRuins) {
    caixa.append(el("p", { class: "composicao-vazia" }, ["Ingredientes indisponíveis em boa qualidade."]));
  } else {
    caixa.append(el("p", { class: "composicao-vazia" }, ["Ingredientes não informados nesta ficha."]));
  }
  caixa.append(creditoOff());
  return caixa;
}

function dadosDeDieta() {
  const itens = estado.composicao?.itens || {};
  let n = 0;
  for (const ficha of Object.values(itens)) {
    if (ficha && (ficha.alergenos?.length || ficha.ingredientes)) n += 1;
  }
  return n >= 8;
}

function atualizarFadeFiltros() {
  const barra = document.getElementById("filtros");
  const rolo = barra.parentElement;
  if (!rolo || !rolo.classList.contains("filtros-rolo")) return;
  const sobra = barra.scrollWidth - barra.clientWidth;
  rolo.classList.toggle("tem-antes", sobra > 2 && barra.scrollLeft > 2);
  rolo.classList.toggle("tem-depois", sobra > 2 && barra.scrollLeft < sobra - 2);
}

function ligarFadeFiltros() {
  const barra = document.getElementById("filtros");
  barra.addEventListener("scroll", atualizarFadeFiltros, { passive: true });
  window.addEventListener("resize", atualizarFadeFiltros);
  if ("ResizeObserver" in window) new ResizeObserver(atualizarFadeFiltros).observe(barra);
}

function nomeDoFiltro() {
  if (estado.mercado === "todos") return "Todos os mercados";
  return mercadosAtivos().find((mercado) => mercado.id === estado.mercado)?.nome || "Todos os mercados";
}

function fecharSeletorMercado() {
  estado.seletorAberto = false;
  const painel = document.getElementById("seletor-mercado");
  if (painel) painel.hidden = true;
  const botao = document.getElementById("abrir-mercado");
  if (botao) botao.setAttribute("aria-expanded", "false");
}

function desenharListaMercados(consulta) {
  const lista = document.getElementById("lista-mercados");
  if (!lista) return;
  lista.replaceChildren();
  const termo = fold(consulta || "").trim();
  const opcoes = [{ id: "todos", nome: "Todos os mercados" }, ...mercadosAtivos()];
  let n = 0;
  for (const mercado of opcoes) {
    const alvo = fold(`${mercado.nome} ${mercado.bairro || ""} ${mercado.razao || ""} ${mercado.grupo || ""}`);
    if (termo && !alvo.includes(termo)) continue;
    n += 1;
    lista.append(
      el(
        "button",
        {
          type: "button",
          class: "opcao-mercado",
          "aria-pressed": estado.mercado === mercado.id ? "true" : "false",
          onclick: () => {
            estado.mercado = mercado.id;
            estado.limite = 20;
            fecharSeletorMercado();
            renderFiltros();
            renderResultados();
          },
        },
        mercado.id === "todos" ? [mercado.nome] : [emblemaMercado(mercado), mercado.nome],
      ),
    );
  }
  if (!n) lista.append(el("p", { class: "composicao-vazia" }, ["Nenhum mercado com esse nome ou bairro."]));
}

function contarFiltrosAtivos() {
  let n = 0;
  if (estado.mercado !== "todos") n += 1;
  if (estado.promo) n += 1;
  if (estado.dieta) n += 1;
  if (estado.ordem !== "preco") n += 1;
  return n;
}

function renderFiltros() {
  const gaveta = document.getElementById("gaveta-filtros");
  const btnFiltros = document.getElementById("abrir-filtros");
  const badgeFiltros = document.getElementById("badge-filtros");
  const ativos = contarFiltrosAtivos();
  if (gaveta) gaveta.hidden = !estado.filtrosAbertos;
  if (btnFiltros) btnFiltros.setAttribute("aria-expanded", estado.filtrosAbertos ? "true" : "false");
  if (badgeFiltros) {
    badgeFiltros.hidden = ativos === 0;
    badgeFiltros.textContent = ativos ? String(ativos) : "";
  }

  const botaoMercado = document.getElementById("botao-mercado");
  const painelMercado = document.getElementById("painel-mercado");
  if (botaoMercado) {
    botaoMercado.replaceChildren(
      ...(estado.mercado === "todos" ? [nomeDoFiltro()] : [emblemaMercado(mercadoPorId(estado.mercado)), nomeDoFiltro()]),
    );
    botaoMercado.setAttribute("aria-expanded", estado.seletorAberto ? "true" : "false");
  }
  if (painelMercado) {
    painelMercado.hidden = !estado.seletorAberto;
    if (estado.seletorAberto) desenharListaMercados(document.getElementById("busca-mercado")?.value || "");
  }

  const barra = document.getElementById("filtros");
  if (!barra) return;
  barra.replaceChildren();
  barra.append(
    el(
      "button",
      {
        type: "button",
        class: "chip",
        "aria-pressed": estado.promo ? "true" : "false",
        onclick: () => {
          estado.promo = !estado.promo;
          estado.limite = 20;
          renderFiltros();
          renderResultados();
        },
      },
      ["Só promoções"],
    ),
  );
  if (dadosDeDieta()) {
    for (const [id, rotulo] of [["gluten", "Sem glúten"], ["lactose", "Sem lactose"]]) {
      barra.append(
        el(
          "button",
          {
            type: "button",
            class: "chip",
            "aria-pressed": estado.dieta === id ? "true" : "false",
            onclick: () => {
              estado.dieta = estado.dieta === id ? "" : id;
              estado.limite = 20;
              renderFiltros();
              renderResultados();
            },
          },
          [rotulo],
        ),
      );
    }
  }
  const select = el("select", {
    "aria-label": "Ordenar",
    onchange: (event) => {
      estado.ordem = event.target.value;
      renderResultados();
    },
  });
  select.append(new Option("Menor preço", "preco"));
  select.append(new Option("Menor preço por kg/L", "base"));
  if (estado.posicao) select.append(new Option("Mais perto", "perto"));
  if (estado.ordem === "perto" && !estado.posicao) estado.ordem = "preco";
  select.value = estado.ordem;
  barra.append(select);

  const avisoDieta = document.getElementById("aviso-dieta");
  if (avisoDieta) avisoDieta.hidden = !estado.dieta;
}

function renderSugestoes() {
  const caixa = document.getElementById("sugestoes");
  caixa.replaceChildren();
  if (estado.consulta.trim()) {
    caixa.hidden = true;
    return;
  }
  caixa.hidden = false;
  for (const termo of SUGESTOES) {
    caixa.append(
      el(
        "button",
        {
          type: "button",
          onclick: () => {
            const campo = document.getElementById("q");
            campo.value = termo;
            estado.consulta = termo;
            estado.limite = 20;
            renderResultados();
          },
        },
        [termo],
      ),
    );
  }
}

const NOMES_FONTE = {
  nova_era: "Super Nova Era",
  patio_gourmet: "Pátio Gourmet",
  atacadao: "Atacadão",
  veneza: "Super Veneza",
  assai: "Assaí (encartes do site e app)",
};

function horarioGeral() {
  return estado.doc?.gerado_em || estado.sefaz?.gerado_em || estado.amazon?.gerado_em || null;
}

function contarCobertura() {
  let ofertas = 0;
  for (const produto of estado.porId.values()) {
    ofertas += (produto.ofertas || []).filter((oferta) => !oferta.pago).length;
  }
  return {
    produtos: estado.porId.size,
    ofertas,
    mercados: mercadosAtivos().length,
  };
}

function textoFrescor(meta) {
  const frescor = frescorDaFonte(meta);
  const quando = meta?.coletado_em || meta?.gerado_em;
  if (frescor.nivel === "mantido") {
    return quando ? `Dado mantido · última coleta boa em ${formatarData(quando)}` : "Dado mantido · sem data da última coleta boa";
  }
  if (frescor.nivel === "falhou") return "Coleta falhou · sem dado desta fonte";
  if (frescor.nivel === "velho" || frescor.nivel === "atrasado") {
    const idade = textoIdade(frescor.horas);
    return quando ? `Desatualizado · ${idade} · última coleta em ${formatarData(quando)}` : `Desatualizado · ${idade}`;
  }
  return quando ? `Atualizado em ${formatarData(quando)}` : "sem data nesta coleta";
}

function linhaFonte(titulo, meta, detalhe) {
  const frescor = frescorDaFonte(meta);
  const linha = el("p", { class: frescor.desatualizada ? "fonte-status atrasada" : "fonte-status" });
  linha.append(el("strong", {}, [titulo]));
  linha.append(document.createTextNode(` · ${textoFrescor(meta)}`));
  if (detalhe) linha.append(el("span", {}, [` · ${detalhe}`]));
  return linha;
}

function fontesDesatualizadas() {
  const lista = [];
  for (const [id, meta] of Object.entries(estado.doc?.fontes || {})) {
    const frescor = frescorDaFonte(meta);
    if (frescor.desatualizada) lista.push({ nome: NOMES_FONTE[id] || id, meta, frescor });
  }
  if (estado.sefaz?.gerado_em) {
    const meta = { gerado_em: estado.sefaz.gerado_em, status: "ok" };
    const frescor = frescorDaFonte(meta);
    if (frescor.desatualizada) lista.push({ nome: "Busca Preço AM / SEFAZ", meta, frescor });
  }
  if (estado.amazon?.gerado_em) {
    const meta = { gerado_em: estado.amazon.gerado_em, status: "ok" };
    const frescor = frescorDaFonte(meta);
    if (frescor.desatualizada) lista.push({ nome: "Amazon", meta, frescor });
  }
  return lista;
}

function preencherStatus(caixa) {
  caixa.replaceChildren();
  caixa.append(el("h2", {}, ["Atualização da base"]));
  const cobertura = contarCobertura();
  caixa.append(
    el("p", {}, [
      `${cobertura.produtos.toLocaleString("pt-BR")} produtos na base, com catálogo, notas e Amazon · ${cobertura.ofertas.toLocaleString("pt-BR")} ofertas · ${cobertura.mercados.toLocaleString("pt-BR")} mercados`,
    ]),
  );
  caixa.append(el("p", { class: "fonte-grupo" }, ["Sites dos mercados"]));
  const fontes = estado.doc?.fontes || {};
  if (!Object.keys(fontes).length) caixa.append(el("p", {}, ["Catálogo ainda sem fontes."]));
  for (const [id, meta] of Object.entries(fontes)) {
    const itens = Number.isFinite(meta.itens) ? `${meta.itens.toLocaleString("pt-BR")} itens` : "";
    caixa.append(linhaFonte(NOMES_FONTE[id] || id, meta, itens));
  }
  const notas = (estado.mercadosNota || []).length;
  const buscas = estado.sefaz?.itens?.length || 0;
  caixa.append(
    linhaFonte(
      "Busca Preço AM / SEFAZ",
      { gerado_em: estado.sefaz?.gerado_em, status: estado.sefaz?.gerado_em ? "ok" : "falhou" },
      estado.sefaz?.gerado_em ? `${notas.toLocaleString("pt-BR")} mercados · ${buscas.toLocaleString("pt-BR")} buscas` : "ainda sem consulta",
    ),
  );
  const ofertasAmazon = (estado.amazon?.itens || []).reduce((soma, item) => soma + (item.resultados || []).length, 0);
  caixa.append(
    linhaFonte(
      "Amazon",
      { gerado_em: estado.amazon?.gerado_em, status: estado.amazon?.gerado_em ? "ok" : "falhou" },
      estado.amazon?.gerado_em ? `${ofertasAmazon.toLocaleString("pt-BR")} ofertas` : "ainda sem consulta",
    ),
  );
}

function renderStatus() {
  const painel = document.getElementById("painel-status");
  const botao = document.getElementById("atualizado");
  if (!painel || !botao) return;
  botao.setAttribute("aria-expanded", estado.statusAberto ? "true" : "false");
  painel.hidden = !estado.statusAberto;
  if (estado.statusAberto) preencherStatus(painel);
}

function atualizarQuando() {
  const quando = document.getElementById("atualizado");
  const iso = horarioGeral() || estado.doc?.gerado_em;
  if (!quando) return;
  if (iso) {
    quando.replaceChildren(
      "Atualizado ",
      el("span", { class: "so-estreito" }, [formatarDataCurta(iso)]),
      el("span", { class: "so-largo" }, [formatarData(iso)]),
    );
    quando.title = `Atualizado em ${formatarData(iso)}. Toque para ver cada fonte.`;
  } else {
    quando.textContent = "Catálogo sem data";
  }
  const idade = document.getElementById("idade-dados");
  if (!idade) return;
  const atrasadas = fontesDesatualizadas();
  if (!atrasadas.length) {
    idade.hidden = true;
    idade.textContent = "";
    return;
  }
  const mantidas = atrasadas.filter((fonte) => fonte.frescor.nivel === "mantido");
  const pior = atrasadas.reduce((atual, fonte) => (!atual || (fonte.frescor.horas || 0) > (atual.frescor.horas || 0) ? fonte : atual), null);
  idade.hidden = false;
  idade.textContent = mantidas.length
    ? `${mantidas.length === 1 ? "1 fonte com dado mantido" : `${mantidas.length} fontes com dado mantido`}`
    : `dados ${textoIdade(pior?.frescor.horas) || "antigos"}`;
}

function renderFontes() {
  const faixa = document.getElementById("faixa-fonte");
  const atrasadas = fontesDesatualizadas();
  if (!atrasadas.length) {
    faixa.hidden = true;
    faixa.textContent = "";
    return;
  }
  const mantidas = atrasadas.filter((fonte) => fonte.frescor.nivel === "mantido");
  faixa.hidden = false;
  faixa.textContent = mantidas.length
    ? `${mantidas.map((fonte) => fonte.nome).join(", ")}: dado mantido da última coleta boa. Toque em Atualizado para ver a data.`
    : "Há preços desatualizados. Toque em Atualizado para ver a última coleta de cada fonte.";
}

const URL_SEFAZ = "https://buscapreco.sefaz.am.gov.br/home";

function creditoSefaz(doc) {
  const linha = el("p", { class: "sefaz-credito" });
  const a = el("a", { href: doc?.url || URL_SEFAZ, target: "_blank", rel: "noopener noreferrer" }, ["Busca Preço AM, SEFAZ-AM"]);
  linha.append("Fonte: ", a);
  if (doc?.gerado_em) {
    linha.append(" · consulta de ");
    linha.append(el("span", { class: "so-estreito" }, [formatarDataCurta(doc.gerado_em)]));
    linha.append(el("span", { class: "so-largo" }, [formatarData(doc.gerado_em)]));
  }
  return linha;
}

function cartaoSefazItem(item) {
  const card = el("article", { class: "card sefaz-card" });
  card.append(el("h3", { class: "sefaz-busca" }, [item.busca]));
  const resumo = resultadosConfiaveis(item, estado.consulta || item.busca || "");
  const resultados = resumo.visiveis;
  if (resumo.mediana != null) {
    card.append(el("p", { class: "marca" }, [`Mediana das notas recentes: ${formatarReais(resumo.mediana)}`]));
  }
  if (resumo.ocultos) {
    card.append(el("p", { class: "aviso-embalagem" }, [`${resumo.ocultos} notas ocultas: mais de 1 dia, fora do padrão ou de outra categoria.`]));
  }
  if (!resultados.length) {
    card.append(el("p", { class: "marca" }, ["Sem preço recente de nota fiscal nesta consulta."]));
    return card;
  }
  const lista = el("ol", { class: "sefaz-lista" });
  resultados.forEach((r) => {
    const li = el("li", { class: "sefaz-item" });
    const info = el("div", { class: "sefaz-info" });
    const nome = el("p", { class: "loja" }, [r.estabelecimento || "Estabelecimento não informado"]);
    info.append(nome);
    if (r.descricao) info.append(el("p", { class: "marca" }, [r.descricao]));
    const endereco = [r.endereco, r.cep].filter(Boolean).join(" · ");
    if (endereco) info.append(el("p", { class: "sefaz-endereco" }, [endereco]));
    const acoes = el("p", { class: "local-oferta" });
    if (r.horas != null) acoes.append(el("span", { class: "distancia" }, [`há ${Math.max(1, Math.round(r.horas))} h`]));
    else if (r.ha) acoes.append(el("span", { class: "distancia" }, [r.ha]));
    if (estado.posicao && temCoordenada(r)) {
      acoes.append(el("span", { class: "distancia" }, [`${formatarDistancia(haversineKm(estado.posicao, r))} em linha reta`]));
    }
    const rota = temCoordenada(r)
      ? `https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}`
      : linkMapsEndereco(r);
    acoes.append(
      el("a", { class: "rota", href: rota, target: "_blank", rel: "noopener noreferrer" }, [icone(ICONE_ROTA), "Como chegar"]),
    );
    info.append(acoes);
    const preco = el("div", { class: "oferta-preco" });
    preco.append(el("p", { class: "preco" }, [formatarReais(Number(r.preco))]));
    li.append(info, preco);
    lista.append(li);
  });
  card.append(lista);
  return card;
}

function cabecalhoSefaz(doc) {
  const topo = el("div", { class: "sefaz-topo" });
  topo.append(el("h2", { class: "secao" }, ["Notas fiscais (SEFAZ)"]));
  topo.append(creditoSefaz(doc));
  topo.append(el("p", { class: "sefaz-aviso" }, ["Preço praticado em nota fiscal; pode variar."]));
  topo.append(el("p", { class: "composicao-vazia" }, ["Itens de nota fiscal não trazem composição."]));
  return topo;
}

function blocoSefazBusca(consulta) {
  const itens = itensSefazParaConsulta(estado.sefaz, consulta);
  if (!itens.length) return null;
  const bloco = el("section", { class: "sefaz-bloco", "aria-label": "Notas fiscais (SEFAZ)" });
  bloco.append(cabecalhoSefaz(estado.sefaz));
  for (const item of itens) bloco.append(cartaoSefazItem(item));
  return bloco;
}

function renderSefazMercados(painel) {
  const doc = estado.sefaz;
  if (!sefazDisponivel(doc)) return;
  const bloco = el("section", { class: "sefaz-bloco", "aria-label": "Notas fiscais (SEFAZ)" });
  bloco.append(cabecalhoSefaz(doc));
  bloco.append(
    el("p", { class: "lead" }, [
      `${doc.itens.length} ${doc.itens.length === 1 ? "item pesquisado" : "itens pesquisados"} nas notas fiscais. Na busca, eles aparecem junto com os preços dos sites.`,
    ]),
  );
  for (const item of doc.itens) bloco.append(cartaoSefazItem(item));
  painel.append(bloco);
}

function cartaoAmazonItem(item) {
  const card = el("article", { class: "card amazon-card" });
  card.append(el("h3", { class: "sefaz-busca" }, [item.busca]));
  const lista = el("ol", { class: "sefaz-lista" });
  const ofertas = ofertasAmazonCompativeis(item);
  if (!ofertas.length) {
    card.append(el("p", { class: "marca" }, ["Nenhum anúncio com peso ou volume parecido com a busca."]));
    card.append(lista);
    return card;
  }
  ofertas.forEach((r, i, todas) => {
    const li = el("li", { class: i === 0 && todas.length > 1 ? "sefaz-item menor" : "sefaz-item" });
    const info = el("div", { class: "sefaz-info" });
    const selos = el("p", { class: "loja" }, [r.titulo]);
    info.append(selos);
    const marcas = el("p", { class: "amazon-selos" });
    if (r.prime) marcas.append(el("span", { class: "selo-amz prime" }, ["Prime"]));
    if (r.frete_gratis) marcas.append(el("span", { class: "selo-amz frete" }, ["Frete grátis"]));
    if (r.similar) marcas.append(el("span", { class: "selo-amz similar" }, ["Similar"]));
    if (marcas.childNodes.length) info.append(marcas);
    info.append(
      el("p", { class: "local-oferta" }, [
        el("a", { class: "rota", href: r.url, target: "_blank", rel: "noopener noreferrer" }, ["Ver na Amazon"]),
      ]),
    );
    const preco = el("div", { class: "oferta-preco" });
    preco.append(el("p", { class: "preco" }, [formatarReais(Number(r.preco))]));
    if (r.porBase != null && r.medida) {
      const unidade = r.medida.unidade === "kg" ? "kg" : "L";
      preco.append(el("p", { class: "meta" }, [`${formatarReais(r.porBase)}/${unidade}`]));
    }
    li.append(info, preco);
    lista.append(li);
  });
  card.append(lista);
  return card;
}

function blocoAmazonBusca(consulta) {
  const itens = itensAmazonParaConsulta(estado.amazon, consulta);
  if (!itens.length) return null;
  const bloco = el("section", { class: "sefaz-bloco amazon-bloco", "aria-label": "Amazon Brasil" });
  const topo = el("div", { class: "sefaz-topo" });
  topo.append(el("h2", { class: "secao" }, ["Amazon Brasil"]));
  const cred = el("p", { class: "sefaz-credito" });
  cred.append("Fonte: ", el("a", { href: estado.amazon.url || "https://www.amazon.com.br/", target: "_blank", rel: "noopener noreferrer" }, ["amazon.com.br"]));
  if (estado.amazon.gerado_em) {
    cred.append(" · consulta de ");
    cred.append(el("span", { class: "so-estreito" }, [formatarDataCurta(estado.amazon.gerado_em)]));
    cred.append(el("span", { class: "so-largo" }, [formatarData(estado.amazon.gerado_em)]));
  }
  topo.append(cred);
  topo.append(el("p", { class: "sefaz-aviso" }, ["Preço e frete podem mudar; confira na Amazon."]));
  bloco.append(topo);
  for (const item of itens) bloco.append(cartaoAmazonItem(item));
  if (itens.some((item) => itemFreteAmazonDesconhecido(item))) {
    bloco.append(el("p", { class: "amazon-nota" }, ["Frete só conferido nas buscas de arroz, feijão e açúcar. Nos outros itens, sem o selo não quer dizer que há frete."]));
  }
  return bloco;
}

function itemFreteAmazonDesconhecido(item) {
  return !/^(arroz|feij[aã]o|a[cç][uú]car)\b/i.test(String(item.busca || "").trim());
}

function renderAlertaQuedas() {
  const caixa = document.getElementById("alerta-quedas");
  if (!caixa) return;
  caixa.replaceChildren();
  if (!estado.porId.size) {
    caixa.hidden = true;
    return;
  }
  const quedas = quedasNosFavoritos(estado.porId, menorOfertaSite);
  if (!quedas.length) {
    caixa.hidden = true;
    return;
  }
  caixa.hidden = false;
  caixa.append(
    el("p", { class: "alerta-titulo" }, [
      `${quedas.length} ${quedas.length === 1 ? "favorito baixou" : "favoritos baixaram"} de preço!`,
    ]),
  );
  const ul = el("ul", { class: "alerta-lista" });
  for (const q of quedas.slice(0, 5)) {
    ul.append(
      el("li", {}, [
        el("span", {}, [q.produto.nome]),
        el("strong", {}, [`${formatarPreco(q.atual)} (-${q.pct}% em ${nomeMercado(q.mercado)})`]),
      ]),
    );
  }
  caixa.append(ul);
}

function destaquesDoDia() {
  const candidatos = [];
  for (const p of estado.base || []) {
    const fisicas = (p.ofertas || []).filter((o) => !o.pago && !o.sefaz && !o.amazon && o.preco > 0);
    if (fisicas.length < 2) continue;
    const ord = [...fisicas].sort((a, b) => a.preco - b.preco);
    const min = ord[0].preco;
    const max = ord[ord.length - 1].preco;
    if (max / min > 2.5 || max - min < 200 || min > 8000) continue;
    if (/whisky|whiskey|vinho|vodka|gin\b|licor|espumante|champagne|conhaque|tequila/i.test(p.nome || "")) continue;
    candidatos.push({ produto: p, dif: max - min });
  }
  return candidatos
    .sort((a, b) => b.dif - a.dif)
    .slice(0, 6)
    .map((c) => c.produto);
}

function montarCestaBasica() {
  // v2.4: cesta básica completa (13 itens do DIEESE + essenciais do carrinho),
  // cada item casado por regras próprias em js/cesta_basica.js.
  let adicionados = 0;
  for (const { produto } of montarCestaBasicaCompleta([...(estado.porId?.values() || [])])) {
    adicionar(produto.id, produto.nome);
    adicionados += 1;
  }
  if (adicionados) {
    atualizarBadge();
    renderLista();
    renderResumoLateral();
  }
}

function renderInicioExtras() {
  const box = document.getElementById("inicio-extras");
  if (!box) return;
  box.replaceChildren();
  if (estado.consulta.trim().length >= 2 || !estado.indice) {
    box.hidden = true;
    return;
  }
  box.hidden = false;

  // Favoritos salvos
  const favIds = lerFavoritos();
  const favProdutos = favIds.map((id) => estado.porId.get(id)).filter(Boolean);
  if (favProdutos.length) {
    const secFav = el("section", { class: "bloco-inicio" });
    secFav.append(el("h2", { class: "secao-inicio" }, [`Seus favoritos (${favProdutos.length})`]));
    const grade = el("div", { class: "grade-destaques" });
    for (const p of favProdutos.slice(0, 6)) grade.append(cartao(p));
    secFav.append(grade);
    box.append(secFav);
  }

  // Destaques de economia hoje
  const destaques = destaquesDoDia();
  if (destaques.length) {
    const sec = el("section", { class: "bloco-inicio" });
    sec.append(el("h2", { class: "secao-inicio" }, ["Maiores diferenças entre mercados hoje"]));
    const grade = el("div", { class: "grade-destaques" });
    for (const p of destaques) grade.append(cartao(p));
    sec.append(grade);
    box.append(sec);
  }
}

function renderResultados() {
  renderSugestoes();
  renderAlertaQuedas();
  const caixa = document.getElementById("resultados");
  const resumo = document.getElementById("resumo");
  caixa.replaceChildren();
  const consulta = estado.consulta.trim();
  if (!estado.indice) {
    resumo.textContent = "";
    caixa.append(el("p", { class: "vazio" }, ["Carregando catálogo…"]));
    return;
  }
  if (consulta.length < 2) {
    const totalBusca = estado.porId?.size || estado.doc?.total_produtos;
    resumo.textContent = totalBusca
      ? `${totalBusca.toLocaleString("pt-BR")} produtos em Manaus. Digite para comparar preços.`
      : "";
    renderInicioExtras();
    renderResumoLateral();
    return;
  }
  const extras = document.getElementById("inicio-extras");
  if (extras) {
    extras.hidden = true;
    extras.replaceChildren();
  }
  const encontrados = ordenar(filtrar(buscar(estado.indice, consulta)));
  if (!encontrados.length) {
    resumo.textContent = "";
    const vazio = el("div", { class: "vazio estado-vazio" });
    if (estado.dieta) {
      const qual = estado.dieta === "gluten" ? "sem glúten" : "sem lactose";
      vazio.append(el("p", { class: "estado-titulo" }, [`Nenhum produto confirmado ${qual} para “${consulta}”`]));
      vazio.append(el("p", {}, ["Por segurança, o filtro só exibe produtos com ingredientes confirmados sem o alérgeno."]));
    } else {
      vazio.append(el("p", { class: "estado-titulo" }, [`Nada encontrado para “${consulta}”`]));
      vazio.append(el("p", {}, ["Tente a marca, o código de barras ou um termo mais curto."]));
    }
    caixa.append(vazio);
    caixa.append(el("a", { class: "amazon-link vazio-amazon", href: linkBuscaAmazon(consulta), target: "_blank", rel: "noopener noreferrer" }, ["Buscar na Amazon"]));
    return;
  }
  resumo.textContent = `${encontrados.length} ${encontrados.length === 1 ? "produto" : "produtos"}`;
  const visiveis = encontrados.slice(0, estado.limite);
  for (const produto of visiveis) caixa.append(cartao(produto));
  if (encontrados.length > visiveis.length) {
    caixa.append(
      el(
        "button",
        {
          type: "button",
          class: "mais",
          onclick: () => {
            estado.limite += 20;
            renderResultados();
          },
        },
        [`Mostrar mais ${Math.min(20, encontrados.length - visiveis.length)}`],
      ),
    );
  }
  renderResumoLateral();
}

function renderResumoLateral() {
  const aside = document.getElementById("resumo-lateral");
  if (!aside) return;
  aside.replaceChildren();
  const lista = lerLista();
  const card = el("div", { class: "lateral-card" });
  card.append(el("h2", { class: "lateral-titulo" }, ["Sua lista de compras"]));
  if (!lista.length) {
    card.append(el("p", { class: "lateral-vazio" }, ["Adicione produtos da busca para ver em qual mercado tudo sai mais barato."]));
    if (estado.indice) {
      card.append(
        el("button", { type: "button", class: "acao-secundaria", onclick: montarCestaBasica }, ["Testar com cesta básica"]),
      );
    }
    aside.append(card);
    return;
  }
  const mercadosLista = mercadosAtivos().filter((m) => !(estado.semOnline && m.online));
  const comp = compararCesta(lista, estado.porId, mercadosLista, estado.semOnline);
  card.append(el("p", { class: "lateral-meta" }, [`${lista.length} ${lista.length === 1 ? "item" : "itens"} na lista`]));
  if (comp.melhorCompleto) {
    const maisCaro = comp.completos[comp.completos.length - 1];
    const econ = maisCaro && maisCaro.total > comp.melhorCompleto.total ? maisCaro.total - comp.melhorCompleto.total : 0;
    card.append(
      el("div", { class: "lateral-destaque" }, [
        el("span", { class: "kicker" }, ["Mais barato para tudo"]),
        el("strong", {}, [comp.melhorCompleto.mercado.nome]),
        el("p", { class: "lateral-preco" }, [formatarPreco(comp.melhorCompleto.total)]),
        econ > 0 ? el("p", { class: "lateral-economia" }, [`Economia de ${formatarPreco(econ)} vs ${maisCaro.mercado.nome}`]) : null,
      ]),
    );
  } else {
    card.append(
      el("div", { class: "lateral-destaque" }, [
        el("span", { class: "kicker" }, ["Item a item no mais barato"]),
        el("p", { class: "lateral-preco" }, [formatarPreco(comp.totalItens)]),
      ]),
    );
  }
  card.append(
    el("button", { type: "button", class: "adicionar", onclick: () => mostrar("lista") }, ["Ver comparativo completo"]),
  );
  aside.append(card);
}

async function compartilharListaTexto() {
  const lista = lerLista();
  if (!lista.length) return;
  const mercadosLista = mercadosAtivos().filter((m) => !(estado.semOnline && m.online));
  const comp = compararCesta(lista, estado.porId, mercadosLista, estado.semOnline);
  const linhas = ["Lista de compras — Cesta Manaus", ""];
  for (const item of lista) {
    const p = estado.porId.get(item.id);
    const o = p ? menorOferta(p, "todos", estado.semOnline) : null;
    linhas.push(`- ${item.qtd}x ${p?.nome || item.nome || item.id}${o ? ` (${formatarPreco(o.preco * item.qtd)} em ${nomeMercado(o.mercado)})` : ""}`);
  }
  if (comp.melhorCompleto) {
    linhas.push("", `Mais barato para tudo: ${comp.melhorCompleto.mercado.nome} — ${formatarPreco(comp.melhorCompleto.total)}`);
  }
  const texto = linhas.join("\n");
  try {
    if (navigator.share) {
      await navigator.share({ title: "Lista — Cesta Manaus", text: texto });
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(texto);
      const btn = document.getElementById("compartilhar-lista");
      if (btn) {
        btn.textContent = "Copiado!";
        setTimeout(() => (btn.textContent = "Compartilhar"), 2000);
      }
    }
  } catch {
    /* usuário cancelou */
  }
}


function pctBr(valor) {
  return valor.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
}

function atualizarTudoLista() {
  atualizarBadge();
  renderLista();
  renderResumoLateral();
}

// Montagem da Lista da Semana: busca sem acento, preset e exportação.
function montarPainelSemana() {
  const caixa = el("section", { class: "semana-montar", "aria-labelledby": "titulo-montar-semana" });
  caixa.append(el("h2", { id: "titulo-montar-semana" }, ["Montar a Lista da Semana"]));
  const busca = el("div", { class: "semana-busca" });
  const input = el("input", {
    type: "search",
    id: "semana-busca",
    placeholder: "Digite um item: arroz, feijao, oleo…",
    autocomplete: "off",
    "aria-label": "Buscar item para a Lista da Semana",
    "aria-controls": "semana-sugestoes",
  });
  const sugestoes = el("ul", { class: "semana-sugestoes", id: "semana-sugestoes", "aria-label": "Itens encontrados" });
  const status = el("p", { class: "semana-status", role: "status", id: "semana-status" });
  const redesenharSugestoes = () => {
    sugestoes.replaceChildren();
    const consulta = input.value.trim();
    if (fold(consulta).length < 2) return;
    const produtos = [...estado.porId.values()].filter((p) => !p.avulso || p.assai);
    const achados = buscarSemAcento(produtos, consulta, 8);
    if (!achados.length) {
      sugestoes.append(el("li", { class: "semana-status" }, ["Nenhum item monitorado com esse nome."]));
      return;
    }
    const lista = lerLista();
    for (const achado of achados) {
      const ja = lista.some((i) => i.id === achado.produto.id);
      sugestoes.append(
        el("li", {}, [
          el(
            "button",
            {
              type: "button",
              disabled: ja,
              onclick: () => {
                adicionar(achado.produto.id, achado.produto.nome);
                const termo = input.value;
                atualizarTudoLista();
                const novo = document.getElementById("semana-busca");
                if (novo) {
                  novo.value = termo;
                  novo.dispatchEvent(new Event("input"));
                  novo.focus();
                }
              },
            },
            [
              el("span", {}, [achado.produto.nome]),
              el("span", { class: "sug-preco" }, [ja ? "já na lista" : "a partir de " + formatarPreco(achado.menor)]),
            ],
          ),
        ]),
      );
    }
  };
  input.addEventListener("input", redesenharSugestoes);
  busca.append(input, sugestoes);
  caixa.append(busca);

  const acoes = el("div", { class: "semana-acoes" });
  acoes.append(
    el(
      "button",
      {
        type: "button",
        class: "acao-botao",
        id: "preset-essencial",
        onclick: () => {
          const produtos = [...estado.porId.values()].filter((p) => !p.avulso);
          const escolhidos = montarPreset(produtos);
          let n = 0;
          for (const p of escolhidos) {
            if (!lerLista().some((i) => i.id === p.id)) {
              adicionar(p.id, p.nome);
              n += 1;
            }
          }
          atualizarTudoLista();
          const st = document.getElementById("semana-status");
          if (st) st.textContent = n + (n === 1 ? " item adicionado" : " itens adicionados") + " da Cesta Essencial (" + escolhidos.length + " encontrados no catálogo).";
        },
      },
      ["Adicionar Cesta Essencial"],
    ),
  );
  if (lerLista().length) {
    acoes.append(
      el("button", { type: "button", class: "acao-botao", id: "copiar-lista", onclick: copiarListaSemana }, ["Copiar lista"]),
      el("button", { type: "button", class: "acao-botao", id: "whatsapp-lista", onclick: enviarListaWhatsApp }, ["Enviar pelo WhatsApp"]),
    );
  }
  caixa.append(acoes, status);
  return caixa;
}

function textoListaSemana() {
  const lista = lerLista();
  const mercadosLista = mercadosAtivos().filter((m) => !(estado.semOnline && m.online));
  const rank = rankingMercadoUnico(lista, estado.porId, mercadosLista, { semOnline: estado.semOnline });
  const par = melhorPar(lista, estado.porId, mercadosLista, { semOnline: estado.semOnline });
  const linhas = ["Lista da Semana — Cesta Manaus", ""];
  for (const item of lista) {
    const p = estado.porId.get(item.id);
    linhas.push("- " + item.qtd + "x " + (p?.nome || item.nome || "Item fora do catálogo"));
  }
  if (rank.melhorCompleto) {
    linhas.push("", "Mercado único mais barato: " + rank.melhorCompleto.mercado.nome + " — " + formatarPreco(rank.melhorCompleto.total) + " (" + rank.melhorCompleto.encontrados + "/" + lista.length + " itens)");
  } else if (rank.melhorCobertura) {
    linhas.push("", "Maior cobertura num só mercado: " + rank.melhorCobertura.mercado.nome + " — " + rank.melhorCobertura.encontrados + "/" + lista.length + " itens, " + formatarPreco(rank.melhorCobertura.total) + " pelos itens com registro");
  }
  if (par && par.valeAPena) {
    linhas.push("Dividindo em 2: " + par.a.nome + " + " + par.b.nome + " — " + formatarPreco(par.total) + ", economia de " + formatarPreco(par.economia) + " (" + pctBr(par.economiaPct) + ")");
    for (const [m, itens] of [[par.a, par.itensA], [par.b, par.itensB]]) {
      linhas.push("  " + m.nome + ":");
      for (const it of itens) linhas.push("  - " + it.qtd + "x " + it.nome + " — " + formatarPreco(it.subtotal));
    }
  }
  linhas.push("", "Preços das coletas do Cesta; confira na loja.");
  return linhas.join("\n");
}

async function copiarTexto(texto) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    /* tenta alternativa */
  }
  try {
    const area = document.createElement("textarea");
    area.value = texto;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

async function copiarListaSemana() {
  const ok = await copiarTexto(textoListaSemana());
  const st = document.getElementById("semana-status");
  if (st) st.textContent = ok ? "Lista copiada. Cole no WhatsApp ou nas notas." : "Não foi possível copiar automaticamente.";
}

function enviarListaWhatsApp() {
  const url = "https://wa.me/?text=" + encodeURIComponent(textoListaSemana());
  window.open(url, "_blank", "noopener");
}

// Ranking de mercado único e melhor par, com cobertura explícita.
function painelOtimizador(lista, mercadosLista) {
  const frag = document.createDocumentFragment();
  const rank = rankingMercadoUnico(lista, estado.porId, mercadosLista, { semOnline: estado.semOnline });
  const semRegistro = itensSemRegistro(lista, estado.porId, mercadosLista, { semOnline: estado.semOnline });
  const sec = el("section", { class: "otimizador comparacao", "aria-labelledby": "titulo-ranking" });
  sec.append(el("h2", { class: "secao", id: "titulo-ranking" }, ["Mercado único: ranking"]));
  if (semRegistro.length) {
    sec.append(el("p", { class: "lead" }, ["Sem registro de preço em nenhuma rede: " + semRegistro.join(", ") + "."]));
  }
  if (!rank.melhorCompleto) {
    sec.append(el("p", { class: "lead" }, ["Nenhum mercado sozinho tem registro de todos os itens. O ranking ordena por cobertura e depois pelo total dos itens com registro."]));
  }
  const wrap = el("div", { class: "rank-wrap" });
  const tabela = el("table", { class: "rank-semana" });
  tabela.append(
    el("thead", {}, [
      el("tr", {}, [
        el("th", { scope: "col" }, ["Mercado"]),
        el("th", { scope: "col", class: "num" }, ["Itens"]),
        el("th", { scope: "col", class: "num" }, ["Total"]),
        el("th", { scope: "col", class: "num" }, ["Economia vs. mais caro"]),
      ]),
    ]),
  );
  const corpo = el("tbody");
  const melhorId = rank.melhorCompleto?.mercado.id;
  const idsPrincipais = new Set((estado.doc?.mercados || []).map((m) => m.id));
  const ehPrincipal = (m) => idsPrincipais.has(m.id) || Boolean(m.assai);
  const principais = rank.linhas.filter((l) => ehPrincipal(l.mercado));
  const outras = rank.linhas.filter((l) => !ehPrincipal(l.mercado));
  // Sem rede principal com registro, mostra as 5 de maior cobertura.
  const visiveisRank = principais.length ? principais : rank.linhas.slice(0, 5);
  const recolhidas = principais.length ? outras : rank.linhas.slice(5);
  const linhaRank = (linha) => {
    const tr = el("tr", { class: linha.mercado.id === melhorId ? "melhor" : "" });
    const nome = el("td", {}, [el("span", { class: "ranking-loja" }, [emblemaMercado(linha.mercado), linha.mercado.nome])]);
    if (linha.faltando.length) nome.append(el("span", { class: "faltam" }, ["Sem registro: " + linha.faltando.join(", ")]));
    tr.append(
      nome,
      el("td", { class: "num" }, [linha.encontrados + "/" + linha.totalItens + " itens"]),
      el("td", { class: "num" }, [formatarPreco(linha.total)]),
      el("td", { class: "num" }, [
        linha.comparaveis < 2
          ? "—"
          : linha.economiaVsMaisCaro > 0
            ? formatarPreco(linha.economiaVsMaisCaro) + " (" + pctBr(linha.economiaPct) + ")"
            : "mais caro da mesma cesta",
      ]),
    );
    return tr;
  };
  for (const linha of visiveisRank) corpo.append(linhaRank(linha));
  tabela.append(corpo);
  wrap.append(tabela);
  sec.append(wrap);
  if (recolhidas.length) {
    const det = el("details", { class: "sobre-dados", id: "ranking-outros" });
    det.append(el("summary", {}, ["Ver todos os mercados (" + recolhidas.length + " com preço de nota fiscal)"]));
    const w2 = el("div", { class: "rank-wrap" });
    const t2 = el("table", { class: "rank-semana" });
    const c2 = el("tbody");
    for (const linha of recolhidas) c2.append(linhaRank(linha));
    t2.append(c2);
    w2.append(t2);
    det.append(w2);
    sec.append(det);
  }
  sec.append(el("p", { class: "semana-status" }, ["“Sem registro” significa que a rede não tem preço coletado para o item; nada é estimado. A economia compara só redes com registro dos mesmos itens."]));
  frag.append(sec);

  const par = melhorPar(lista, estado.porId, mercadosLista, { semOnline: estado.semOnline });
  const cardDiv = el("section", { class: "divisao-card", "aria-labelledby": "titulo-par" });
  cardDiv.append(el("h2", { class: "secao", id: "titulo-par" }, ["Dividir em até 2 mercados"]));
  if (!par) {
    cardDiv.append(el("p", { class: "lead" }, ["Não há combinação de 2 mercados que cubra a lista melhor que um mercado só."]));
  } else {
    cardDiv.append(el("p", { class: "vencedor-preco" }, [formatarPreco(par.total)]));
    cardDiv.append(el("p", { class: "semana-status" }, ["Total do par nos " + par.encontrados + "/" + par.totalItens + " itens que ele cobre."]));
    const refNome = par.referencia.mercado.nome;
    if (par.valeAPena) {
      cardDiv.append(
        el("p", { class: "economia-destaque" }, [
          "Economia líquida de " + formatarPreco(par.economia) + " (" + pctBr(par.economiaPct) + ") comprando em " + par.a.nome + " e " + par.b.nome + ", em relação a " + refNome + " (" + formatarPreco(par.baseReferencia) + "), comparando os mesmos " + par.itensComparados + " itens.",
        ]),
      );
    } else {
      cardDiv.append(el("p", { class: "lead" }, ["Dividir entre " + par.a.nome + " e " + par.b.nome + " não sai mais barato que " + refNome + "."]));
    }
    if (!par.cobreReferencia) {
      cardDiv.append(el("p", { class: "lead" }, ["O par não cobre todos os " + par.itensReferencia + " itens de " + refNome + "; a comparação usa só os " + par.itensComparados + " em comum."]));
    }
    if (!par.completo) {
      cardDiv.append(el("p", { class: "lead" }, ["O par cobre " + par.encontrados + "/" + par.totalItens + " itens. Sem registro nos dois: " + par.faltando.join(", ") + "."]));
    }
    if (par.itensExtras.length) {
      cardDiv.append(el("p", { class: "lead" }, ["Fora da comparação, porque " + refNome + " não tem registro: " + par.nomesExtras.join(", ") + "."]));
    }
    const cols = el("div", { class: "divisao-cols" });
    for (const [m, itensM] of [[par.a, par.itensA], [par.b, par.itensB]]) {
      const sub = itensM.reduce((s, it) => s + it.subtotal, 0);
      cols.append(
        el("div", { class: "divisao-col" }, [
          el("p", { class: "divisao-loja" }, [emblemaMercado(m), el("strong", {}, [m.nome]), el("span", {}, [formatarPreco(sub)])]),
          el("ul", {}, itensM.map((it) => el("li", {}, [it.qtd + "× " + it.nome + " — " + formatarPreco(it.subtotal)]))),
        ]),
      );
    }
    cardDiv.append(cols);
  }
  frag.append(cardDiv);
  return frag;
}

function renderLista() {
  const painel = document.getElementById("painel-lista");
  if (!painel) return;
  painel.replaceChildren();
  painel.classList.remove("com-itens");
  const lista = lerLista();
  const btnComp = document.getElementById("compartilhar-lista");
  const btnModo = document.getElementById("modo-mercado");
  if (btnComp) btnComp.hidden = !lista.length;
  if (btnModo) {
    btnModo.hidden = !lista.length;
    btnModo.setAttribute("aria-pressed", estado.modoMercado ? "true" : "false");
  }

  if (!lista.length) {
    const vazio = el("div", { class: "vazio estado-vazio" }, [
      el("p", { class: "estado-titulo" }, ["Sua lista está vazia"]),
      el("p", {}, ["Adicione produtos na busca para descobrir onde comprar tudo mais barato ou como dividir em 2 mercados."]),
      el("div", { class: "acoes-vazio" }, [
        el(
          "button",
          {
            type: "button",
            class: "adicionar",
            onclick: () => {
              mostrar("busca");
              document.getElementById("q")?.focus();
            },
          },
          ["Buscar produtos"],
        ),
        estado.indice
          ? el("button", { type: "button", class: "acao-secundaria", onclick: montarCestaBasica }, ["Montar cesta básica"])
          : null,
      ]),
    ]);
    painel.append(montarPainelSemana());
    painel.append(vazio);
    return;
  }
  painel.append(montarPainelSemana());
  painel.classList.add("com-itens");

  const mercadosLista = mercadosAtivos().filter((m) => !(estado.semOnline && m.online));
  const comp = compararCesta(lista, estado.porId, mercadosLista, estado.semOnline);

  // Modo Supermercado (checklist de corredor)
  if (estado.modoMercado) {
    const marcados = lista.filter((i) => i.comprado);
    let totalParcial = 0;
    let totalPrevisto = 0;
    for (const item of lista) {
      const p = estado.porId.get(item.id);
      const o = p ? menorOferta(p, "todos", estado.semOnline) : null;
      const sub = o ? o.preco * item.qtd : 0;
      totalPrevisto += sub;
      if (item.comprado) totalParcial += sub;
    }
    const barra = el("div", { class: "mercado-progresso" }, [
      el("div", {}, [
        el("p", { class: "kicker" }, ["Modo Supermercado"]),
        el("p", { class: "vencedor-preco" }, [`${marcados.length} de ${lista.length} no carrinho`]),
        el("p", { class: "lead" }, [`No carrinho: ${formatarPreco(totalParcial)} · Previsto total: ${formatarPreco(totalPrevisto)}`]),
      ]),
      marcados.length
        ? el("button", { type: "button", class: "acao-secundaria", onclick: () => { limparComprados(); renderLista(); } }, ["Desmarcar tudo"])
        : null,
    ]);
    painel.append(barra);

    const checkList = el("div", { class: "checklist-mercado" });
    const ordenados = [...lista].sort((a, b) => Number(a.comprado) - Number(b.comprado));
    for (const item of ordenados) {
      const p = estado.porId.get(item.id);
      const o = p ? menorOferta(p, "todos", estado.semOnline) : null;
      const row = el(
        "button",
        {
          type: "button",
          class: item.comprado ? "check-item marcado" : "check-item",
          "aria-pressed": item.comprado ? "true" : "false",
          onclick: () => {
            alternarComprado(item.id);
            renderLista();
          },
        },
        [
          el("span", { class: "check-box", "aria-hidden": "true" }, [item.comprado ? "✓" : ""]),
          el("span", { class: "check-info" }, [
            el("strong", {}, [`${item.qtd}× ${p?.nome || item.nome || "Item fora do catálogo"}`]),
            o ? el("span", { class: "check-sub" }, [`Menor preço: ${formatarPreco(o.preco * item.qtd)} em ${nomeMercado(o.mercado)}`]) : null,
          ]),
        ],
      );
      checkList.append(row);
    }
    painel.append(checkList);
    return;
  }

  // Modo Comparativo normal
  const resumo = el("div", { class: "resumo-lista-wrap" });
  resumo.append(
    el(
      "button",
      {
        type: "button",
        class: "chip",
        "aria-pressed": estado.semOnline ? "true" : "false",
        onclick: () => {
          estado.semOnline = !estado.semOnline;
          renderLista();
          renderResumoLateral();
        },
      },
      ["Ignorar online"],
    ),
  );

  // Destaque principal: melhor mercado único + economia real em R$
  const hero = el("div", { class: "comparacao" });
  if (comp.melhorCompleto) {
    const maisCaro = comp.completos[comp.completos.length - 1];
    const economia = maisCaro && maisCaro.total > comp.melhorCompleto.total ? maisCaro.total - comp.melhorCompleto.total : 0;
    hero.append(el("p", { class: "kicker" }, ["Mais barato para comprar tudo num só lugar"]));
    hero.append(el("p", { class: "vencedor-nome" }, [emblemaMercado(comp.melhorCompleto.mercado), comp.melhorCompleto.mercado.nome]));
    hero.append(el("p", { class: "vencedor-preco" }, [formatarPreco(comp.melhorCompleto.total)]));
    if (economia > 0) {
      hero.append(
        el("p", { class: "economia-destaque" }, [
          `Você economiza ${formatarPreco(economia)} em relação ao ${maisCaro.mercado.nome} (${formatarPreco(maisCaro.total)})`,
        ]),
      );
    }
  } else {
    hero.append(el("p", { class: "kicker" }, ["Item a item, cada um no mais barato"]));
    hero.append(el("p", { class: "vencedor-preco" }, [formatarPreco(comp.totalItens)]));
    hero.append(el("p", { class: "lead" }, ["Nenhum mercado sozinho tem todos os itens desta lista."]));
  }

  resumo.append(painelOtimizador(lista, mercadosLista));

  painel.append(resumo);

  // Itens da lista
  const itensBox = el("div", { class: "itens-lista" });
  itensBox.append(el("h2", { class: "secao" }, [`Itens (${lista.length})`]));
  for (const item of lista) {
    const produto = estado.porId.get(item.id);
    const menor = produto ? menorOferta(produto, "todos", estado.semOnline) : null;
    const linha = el("article", { class: "item-lista" });
    const info = el("div", { class: "item-info" }, [
      el("strong", {}, [produto?.nome || item.nome || "Item fora do catálogo"]),
      menor
        ? el("p", { class: "item-preco" }, [`${formatarPreco(menor.preco * item.qtd)} (${nomeMercado(menor.mercado)})`])
        : el("p", { class: "item-preco" }, ["Sem preço disponível hoje"]),
    ]);
    const controles = el("div", { class: "item-controles" }, [
      el("button", { type: "button", class: "qtd-btn", "aria-label": "Diminuir quantidade", onclick: () => { alterarQtd(item.id, item.qtd - 1); atualizarBadge(); renderLista(); renderResumoLateral(); } }, ["−"]),
      el("span", { class: "qtd-val" }, [String(item.qtd)]),
      el("button", { type: "button", class: "qtd-btn", "aria-label": "Aumentar quantidade", onclick: () => { alterarQtd(item.id, item.qtd + 1); atualizarBadge(); renderLista(); renderResumoLateral(); } }, ["+"]),
      el("button", { type: "button", class: "remover-btn", "aria-label": "Remover item", onclick: () => { remover(item.id); atualizarBadge(); renderLista(); renderResumoLateral(); } }, ["Remover"]),
    ]);
    linha.append(info, controles);
    itensBox.append(linha);
  }
  itensBox.append(
    el("button", { type: "button", class: "limpar-lista", onclick: () => { limpar(); atualizarBadge(); renderLista(); renderResumoLateral(); } }, ["Limpar lista"]),
  );
  painel.append(itensBox);
}

function cartaoMercado(mercado) {
  const card = el("article", { class: "mercado" });
  const topo = el("div", { class: "mercado-topo" });
  const identidade = el("div", { class: "mercado-id" });
  identidade.append(emblemaMercado(mercado), el("h3", {}, [mercado.nome]));
  topo.append(identidade);
  const coleta = mercado.coleta;
  let pill = "sem dados";
  let classe = "pill";
  const frescor = frescorDaFonte(coleta);
  if (frescor.nivel === "mantido") {
    pill = "dado mantido";
    classe = "pill aviso";
  } else if (frescor.nivel === "velho" || frescor.nivel === "atrasado") {
    pill = "desatualizado";
    classe = "pill aviso";
  } else if (coleta?.status === "ok") {
    pill = "coleta ok";
    classe = "pill ok";
  } else if (coleta?.status === "falhou") {
    pill = "coleta falhou";
    classe = "pill aviso";
  }
  topo.append(el("p", { class: classe }, [pill]));
  card.append(topo);
  if (mercado.grupo) card.append(el("p", { class: "grupo" }, [mercado.grupo]));
  card.append(el("p", {}, [mercado.nota]));
  if (coleta) {
    const itens = Number.isFinite(coleta.itens) ? `${coleta.itens.toLocaleString("pt-BR")} itens` : "";
    card.append(el("p", { class: frescor.desatualizada ? "quando-mercado atrasada" : "quando-mercado" }, [[itens, textoFrescor(coleta)].filter(Boolean).join(" · ")]));
    if (coleta.erro) card.append(el("p", { class: "erro" }, [coleta.erro]));
    if (coleta.aviso) card.append(el("p", { class: "erro" }, [coleta.aviso]));
  }
  const lojas = listaDeLojas(mercado.id);
  if (lojas) {
    const bloco = el("div", { class: "lojas-bloco" });
    const n = estado.lojasPorMercado.get(mercado.id)?.length || 0;
    bloco.append(el("p", { class: "lojas-titulo" }, [n === 1 ? "Endereço da loja" : `${n} lojas`]));
    bloco.append(lojas);
    card.append(bloco);
  }
  if (mercado.site) {
    const link = el("a", { href: mercado.site, target: "_blank", rel: "noopener noreferrer" }, ["site da loja"]);
    card.append(link);
  }
  return card;
}

function cartaoNota(mercado) {
  const card = el("article", { class: "mercado nota" });
  const topo = el("div", { class: "mercado-topo" });
  const identidade = el("div", { class: "mercado-id" });
  identidade.append(emblemaMercado(mercado), el("h3", {}, [mercado.nome]));
  topo.append(identidade);
  topo.append(el("p", { class: "pill nota" }, ["SEFAZ (nota fiscal)"]));
  card.append(topo);
  if (mercado.razao && foldNome(mercado.razao) !== foldNome(mercado.grupo)) {
    card.append(el("p", { class: "grupo" }, [capitalizarRazao(mercado.razao)]));
  }
  const quando = mercado.gerado_em ? formatarDataCurta(mercado.gerado_em) : "";
  const recente = textoIdade(mercado.horas);
  const consultaVelha = Boolean(mercado.gerado_em && frescorDaFonte({ gerado_em: mercado.gerado_em }).desatualizada);
  const antiga = (mercado.horas != null && mercado.horas > 24) || consultaVelha;
  card.append(
    el("p", { class: antiga ? "quando-mercado atrasada" : "quando-mercado" }, [
      [
        `${mercado.produtos} ${mercado.produtos === 1 ? "produto" : "produtos"}`,
        quando && `consulta de ${quando}`,
        recente && `último preço ${recente}`,
        antiga && "preço antigo",
      ]
        .filter(Boolean)
        .join(" · "),
    ]),
  );
  if (mercado.endereco) {
    card.append(el("p", { class: "loja-endereco" }, [mercado.endereco]));
    card.append(
      el("p", { class: "local-oferta" }, [
        el("a", { class: "rota", href: linkMapsEndereco({ estabelecimento: mercado.nome, endereco: mercado.endereco, cep: mercado.cep }), target: "_blank", rel: "noopener noreferrer" }, [icone(ICONE_ROTA), "Como chegar"]),
      ]),
    );
  }
  return card;
}

function foldNome(texto) {
  return (texto || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function capitalizarRazao(texto) {
  return String(texto || "")
    .toLocaleLowerCase("pt-BR")
    .replace(/\b\p{L}/gu, (letra) => letra.toLocaleUpperCase("pt-BR"));
}

function renderMercadosNota(painel) {
  const mercados = estado.mercadosNota || [];
  const outros = estado.outrosNota || [];
  if (!mercados.length && !outros.length) return;
  painel.append(el("h2", { class: "secao", id: "mercados-nota" }, ["Preço de nota fiscal (SEFAZ)"]));
  painel.append(
    el("p", { class: "lead" }, [
      `${mercados.length} ${mercados.length === 1 ? "estabelecimento" : "estabelecimentos"} com preço de nota em Manaus. O nome é o da rede ou da loja, com o bairro. Farmácia, posto e tabacaria ficam de fora da comparação.`,
    ]),
  );
  for (const mercado of mercados) painel.append(cartaoNota(mercado));
  if (outros.length) {
    painel.append(el("h2", { class: "secao" }, ["Fora do supermercado"]));
    painel.append(el("p", { class: "lead" }, ["Aparecem na nota fiscal, mas não entram no filtro nem na lista."]));
    for (const mercado of outros) {
      const card = el("article", { class: "mercado sem" });
      card.append(el("h3", {}, [mercado.nome]));
      card.append(el("p", { class: "quando-mercado" }, [`${mercado.produtos} ${mercado.produtos === 1 ? "produto" : "produtos"} na nota`]));
      painel.append(card);
    }
  }
}

function renderMercados() {
  const painel = document.getElementById("painel-mercados");
  painel.replaceChildren();
  if (!estado.doc) {
    painel.append(el("p", { class: "vazio" }, ["Carregando mercados…"]));
    return;
  }

  // Campo de busca por mercado ou bairro
  const buscaInput = el("input", {
    type: "search",
    class: "busca-mercados-tela",
    placeholder: "Filtrar por nome do mercado ou bairro…",
    "aria-label": "Filtrar mercados ou bairros",
    value: estado.filtroMercadosTela,
  });
  buscaInput.addEventListener("input", (e) => {
    estado.filtroMercadosTela = e.target.value;
    renderMercadosListaFiltrada(listaContainer);
  });
  painel.append(buscaInput);

  painel.append(painelCobertura());
  const listaContainer = el("div", { class: "mercados-container" });
  painel.append(listaContainer);
  renderMercadosListaFiltrada(listaContainer);

  // Detalhes técnicos recolhidos para manter a tela limpa
  const detalhes = el("details", { class: "sobre-dados" }, [
    el("summary", {}, ["Sobre os dados e atualização das fontes"]),
  ]);
  const status = el("section", { class: "painel-status", id: "status-mercados" });
  preencherStatus(status);
  detalhes.append(status);
  detalhes.append(
    el("p", { class: "lead" }, [
      "As fichas nutricionais vêm do ",
      el("a", { href: "https://world.openfoodfacts.org", target: "_blank", rel: "noopener noreferrer" }, ["Open Food Facts"]),
      " (licença ODbL). Para consultar notas fiscais direto na SEFAZ-AM, acesse o ",
      el("a", { href: estado.doc.busca_preco || "https://buscapreco.sefaz.am.gov.br/", target: "_blank", rel: "noopener noreferrer" }, ["Busca Preço AM"]),
      ".",
    ]),
  );
  const cobertos = new Set((estado.mercadosNota || []).map((m) => m.redeId).filter(Boolean));
  const semFonte = (estado.doc.sem_coleta || []).filter((m) => !cobertos.has(m.id));
  if (semFonte.length) {
    detalhes.append(el("h3", { class: "secao-menor" }, ["Redes ainda sem catálogo diário"]));
    for (const m of semFonte) {
      detalhes.append(el("p", { class: "lead" }, [el("strong", {}, [m.nome]), ": ", m.motivo]));
    }
  }
  painel.append(detalhes);
}

function cartaoAssai(q = "") {
  const info = estado.doc?.assai;
  const itens = estado.assaiItens || [];
  if (!info && !itens.length) return null;
  if (q && !"assai atacadista encarte app meu assai".includes(q) && !q.includes("assa")) return null;
  const ofertas = itens.flatMap((p) => p.ofertas || []);
  const encarte = ofertas.filter((o) => o.canal !== "app").length;
  const app = ofertas.filter((o) => o.canal === "app").length;
  const bloco = el("section", { class: "assai-bloco", "aria-label": "Assaí Atacadista" });
  bloco.append(el("h2", { class: "secao" }, ["Assaí Atacadista · encartes de Manaus"]));
  const card = el("article", { class: "mercado assai" });
  const topo = el("div", { class: "mercado-topo" });
  const identidade = el("div", { class: "mercado-id" });
  identidade.append(emblemaMercado({ id: "assai", nome: "Assaí" }), el("h3", {}, ["Assaí Atacadista"]));
  topo.append(identidade);
  card.append(topo);
  const selos = el("p", { class: "assai-selos" });
  selos.append(el("span", { class: "selo selo-assai" }, ["Assaí · Site/Encarte"]));
  selos.append(el("span", { class: "selo selo-assai app" }, ["Assaí · App Meu Assaí"]));
  card.append(selos);
  const lojas = (info?.lojas || []).map((l) => l.nome).filter(Boolean);
  if (lojas.length) card.append(el("p", { class: "lead" }, ["Lojas: " + lojas.join(", ") + "."]));
  if (info?.status === "falhou") {
    card.append(el("p", { class: "lead" }, [info.mantido ? "A última leitura dos encartes falhou; seguem as ofertas vigentes da leitura anterior." : "Os encartes do Assaí não puderam ser lidos agora."]));
  }
  card.append(
    el("p", { class: "lead" }, [
      encarte + (encarte === 1 ? " oferta" : " ofertas") + " do encarte (Site/Encarte) e " + app + (app === 1 ? " oferta" : " ofertas") + " do App Meu Assaí vigentes hoje. " +
        (estado.assaiCasadas ? estado.assaiCasadas + " foram ligadas a produtos do catálogo; " : "") +
        "as demais aparecem como itens próprios na busca.",
    ]),
  );
  const encartes = info?.encartes || [];
  if (encartes.length) {
    const ul = el("ul", { class: "assai-encartes" });
    for (const e of encartes) {
      const periodo = [e.valido_de, e.valido_ate].map((d) => (d ? d.slice(8, 10) + "/" + d.slice(5, 7) : "")).join(" a ");
      const li = el("li", {}, ["Encarte válido de " + periodo + " "]);
      for (const [i, url] of (e.imagens || []).entries()) {
        const seguro = urlSegura(url);
        if (seguro) li.append(el("a", { href: seguro, target: "_blank", rel: "noopener noreferrer" }, ["página " + (i + 1)]), " ");
      }
      ul.append(li);
    }
    card.append(ul);
  }
  card.append(
    el("p", { class: "lead" }, [
      "Fonte: ",
      el("a", { href: "https://www.assai.com.br/ofertas", target: "_blank", rel: "noopener noreferrer" }, ["ofertas do site do Assaí"]),
      ". Preço de encarte vale só no período indicado e pode mudar na loja. Itens vendidos por quilo aparecem como preço por kg.",
    ]),
  );
  card.append(
    el("p", { class: "lead assai-nota-app" }, [
      info?.nota_app ||
        "O app Meu Assaí exige cadastro (e CPF para os descontos do clube) para mostrar ofertas personalizadas. O Cesta mostra apenas os preços \"No app Meu Assaí\" impressos nos encartes públicos do site, com o selo de preço do app.",
    ]),
  );
  bloco.append(card);
  return bloco;
}

function renderMercadosListaFiltrada(container) {
  container.replaceChildren();
  const q = fold(estado.filtroMercadosTela || "").trim();
  const principais = (estado.doc.mercados || []).filter(
    (m) => !q || fold(m.nome).includes(q) || fold(m.nota || "").includes(q),
  );
  if (principais.length) {
    container.append(el("h2", { class: "secao" }, ["Catálogo diário"]));
    const grade = el("div", { class: "grade-mercados" });
    for (const mercado of principais) grade.append(cartaoMercado(mercado));
    container.append(grade);
  }
  const cartao = cartaoAssai(q);
  if (cartao) container.append(cartao);
  const notas = (estado.mercadosNota || []).filter(
    (m) => !q || fold(m.nome).includes(q) || fold(m.endereco || "").includes(q) || fold(m.bairro || "").includes(q),
  );
  if (notas.length) {
    container.append(el("h2", { class: "secao" }, [`Com preços de nota fiscal (${notas.length})`]));
    const gradeNotas = el("div", { class: "grade-mercados" });
    for (const mercado of notas.slice(0, q ? 60 : 24)) gradeNotas.append(cartaoNota(mercado));
    container.append(gradeNotas);
    if (!q && notas.length > 24) {
      container.append(el("p", { class: "lead" }, [`Mostrando 24 de ${notas.length} estabelecimentos. Use a busca acima para encontrar seu bairro.`]));
    }
  }
  if (!principais.length && !notas.length && !container.querySelector(".assai-bloco")) {
    container.append(el("p", { class: "vazio" }, ["Nenhum mercado encontrado para esse filtro."]));
  }
}

function atualizarBadge() {
  const n = lerLista().length;
  for (const id of ["badge-topo", "badge-baixo"]) {
    const badge = document.getElementById(id);
    badge.hidden = n === 0;
    badge.textContent = n ? String(n) : "";
  }
}

function mostrar(tela) {
  for (const nome of ["busca", "lista", "mercados", "radar"]) {
    const sec = document.getElementById(`tela-${nome}`);
    if (sec) sec.hidden = nome !== tela;
  }
  document.querySelectorAll("[data-tela]").forEach((botao) => {
    if (botao.dataset.tela === tela) botao.setAttribute("aria-current", "page");
    else botao.removeAttribute("aria-current");
  });
  if (tela === "lista") renderLista();
  if (tela === "mercados") renderMercados();
  if (tela === "radar") renderRadar();
  window.scrollTo(0, 0);
}

function renderHistorico() {
  const painel = document.getElementById("painel-historico");
  painel.replaceChildren();
  const dias = estado.historico.dias || [];
  painel.append(el("p", { class: "grafico-nota" }, [
    dias.length
      ? `${dias.length} ${dias.length === 1 ? "coleta guardada" : "coletas guardadas"}, de ${dias[0]} a ${dias[dias.length - 1]}.`
      : "O histórico começa na próxima coleta diária.",
  ]));
  const campo = el("input", { type: "search", "aria-label": "Produto no histórico", placeholder: "Ex.: arroz 5kg" });
  painel.append(campo);
  const grafico = el("div", {});
  painel.append(grafico);
  const desenhar = () => {
    grafico.replaceChildren();
    const consulta = campo.value.trim();
    if (consulta.length < 2 || !estado.indice) return;
    const produto = ordenar(filtrar(buscar(estado.indice, consulta)))[0];
    if (!produto) {
      grafico.append(el("p", { class: "grafico-nota" }, ["Nenhum produto para este termo."]));
      return;
    }
    const serie = serieParaGrafico(estado.historico.series?.[produto.id]);
    grafico.append(el("h2", { class: "nome" }, [produto.nome]));
    grafico.append(svgGrafico(serie));
    grafico.append(el("p", { class: "grafico-nota" }, [
      serie.length ? serie.map((ponto) => `${ponto.dia}: ${formatarPreco(ponto.preco)}`).join(" · ") : "Ainda sem ponto neste produto.",
    ]));
  };
  campo.addEventListener("input", desenhar);
}

async function carregar() {
  const resposta = await fetch("data/precos.json", { cache: "no-cache" });
  if (!resposta.ok) throw new Error("catálogo ausente");
  const doc = await resposta.json();
  if (Array.isArray(doc.partes) && doc.partes.length) {
    const produtos = [];
    for (const nome of doc.partes) {
      const parte = await fetch(`data/partes/${nome}`, { cache: "no-cache" });
      if (!parte.ok) throw new Error(nome);
      produtos.push(...(await parte.json()));
    }
    doc.produtos = produtos;
    doc.total_produtos = produtos.length;
  }
  doc.produtos = doc.produtos || [];
  for (const produto of doc.produtos) {
    if (produto && typeof produto.nome === "string") produto.nome = decodificarEntidades(produto.nome);
    if (produto && typeof produto.marca === "string") produto.marca = decodificarEntidades(produto.marca);
  }
  const separado = separarAssai(doc.produtos);
  doc.produtos = separado.catalogo;
  // Palavras grudadas do OCR do encarte do Assaí ("CHESTERCONGELADO") são
  // separadas antes de casar com o catálogo e de entrar na busca.
  const dicionario = criarDicionario(separado.catalogo.map((produto) => produto.nome));
  estado.assaiItens = separado.assai.map((item) => ({ ...item, nome: separarPalavrasColadas(item.nome, dicionario) }));
  return doc;
}

function montarIndice() {
  const produtos = aplicarCupons(estado.base, lerCupons());
  estado.porId = new Map(produtos.map((produto) => [produto.id, produto]));
  aplicarNotas();
}

function aplicarNotas() {
  const base = [...estado.porId.values()].filter((produto) => !produto.avulso);
  for (const produto of base) {
    produto.ofertas = produto.ofertas.filter((oferta) => !oferta.sefaz && !oferta.amazon && !ehOfertaAssai(oferta));
  }
  const preparado = prepararNotas(estado.sefaz);
  estado.mercadosNota = preparado.mercados;
  estado.outrosNota = preparado.outros;
  anexarOfertas(base, preparado.mercados);
  const notas = avulsosDasNotas(preparado.mercados);
  const comNotas = [...base, ...notas];
  const amazon = anexarAmazon(comNotas, estado.amazon);
  const comAmazon = [...comNotas, ...amazon];
  const assai = anexarAssai(comAmazon, estado.assaiItens || []);
  estado.assaiCasadas = assai.casadas;
  const aberto = aplicarSefazAberto([...comAmazon, ...assai.avulsos], estado.sefazAberto);
  estado.lojasAbertas = aberto.lojas;
  estado.lojasAbertasPorId = new Map(aberto.lojas.map((loja) => [loja.id, loja]));
  estado.lojasAbertas = aberto.lojas;
  const dedup = deduplicarProdutos([...comAmazon, ...assai.avulsos, ...aberto.novos]);
  const produtos = dedup.produtos;
  estado.dedup = dedup;
  // v2.5: a mesma filial (notas da busca diária, dados abertos da SEFAZ e site)
  // fica uma vez só dentro de cada card.
  estado.identidadeLojas = montarIdentidadeLojas(estado.doc, preparado.mercados, aberto.lojas);
  estado.filiais = deduplicarFiliais(produtos, estado.identidadeLojas);
  estado.porId = new Map(produtos.map((produto) => [produto.id, produto]));
  estado.indice = criarIndice(produtos);
  const mercados = [...(estado.doc?.mercados || []), ...preparado.mercados];
  if (produtos.some((produto) => produto.ofertas.some((oferta) => oferta.amazon))) {
    mercados.push({ id: "amazon", nome: "Amazon", online: true, fonte: "amazon" });
  }
  mercados.push(...mercadosAssaiComOferta(estado.assaiItens || []));
  estado.mercados = mercados;
  registrarLojasNota();
}

function montarIdentidadeLojas(doc, mercadosNota, lojasAbertas) {
  const lojas = new Map();
  for (const m of doc?.mercados || []) lojas.set(m.id, { nome: m.nome, grupo: m.id === "patio_gourmet" ? "Pátio Gourmet" : m.grupo || m.nome, endereco: "", fonte: "site" });
  for (const m of mercadosNota || []) lojas.set(m.id, { ...m, fonte: "nota" });
  for (const m of lojasAbertas || []) lojas.set(m.id, { ...m, fonte: "aberto" });
  return criarIdentidadeLojas(lojas, estado.lojasFisicas || []);
}

function registrarLojasNota() {
  for (const mercado of [...(estado.mercadosNota || []), ...(estado.lojasAbertas || [])]) {
    if (!mercado.endereco || estado.lojasPorMercado.has(mercado.id)) continue;
    estado.lojasPorMercado.set(mercado.id, [
      { mercado: mercado.id, nome: mercado.nome, endereco: [mercado.endereco, mercado.cep].filter(Boolean).join(" · ") },
    ]);
  }
}

function aplicarDocumento(doc) {
  estado.doc = doc;
  estado.base = doc.produtos || [];
  montarIndice();
  atualizarQuando();
  renderStatus();
  renderFiltros();
  renderFontes();
  renderResultados();
  atualizarBadge();
  window.__cestaPronto = true;
}

function statusCupom(texto) {
  document.getElementById("cupom-status").textContent = texto;
}

async function lerNota(link) {
  const destino = urlConsulta(link);
  if (!destino) {
    statusCupom("Esse link não é a consulta da NFC-e da SEFAZ-AM.");
    return;
  }
  statusCupom("Consultando a SEFAZ…");
  let html = "";
  try {
    const resposta = await fetch(destino);
    if (!resposta.ok) throw new Error("http");
    html = await resposta.text();
  } catch {
    const proxy = lerProxy();
    if (!proxy) {
      statusCupom("O navegador bloqueou a leitura da SEFAZ (CORS). O worker em workers/nfce-proxy.js está pronto e não foi implantado. Quando publicar, cole o endereço dele no campo de proxy.");
      return;
    }
    try {
      const resposta = await fetch(`${proxy.replace(/\/$/, "")}/?url=${encodeURIComponent(destino)}`);
      if (!resposta.ok) throw new Error("proxy");
      html = await resposta.text();
    } catch {
      statusCupom("Não consegui ler a nota nem pelo proxy.");
      return;
    }
  }
  const nota = analisarNfce(html);
  if (!nota.ok) {
    statusCupom(nota.erro);
    return;
  }
  gravarCupom(nota, destino);
  montarIndice();
  renderResultados();
  statusCupom(`${nota.itens.length} itens guardados neste aparelho. Eles aparecem na busca como preço pago.`);
}

let leitorQr = null;
let cargaQr = null;

// O leitor de QR (376 KB) só é baixado quando a pessoa abre o cupom.
function carregarLeitorQr() {
  if (window.Html5Qrcode) return Promise.resolve(true);
  if (!cargaQr) {
    cargaQr = new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = "vendor/html5-qrcode.min.js";
      script.onload = () => resolve(true);
      script.onerror = () => {
        cargaQr = null;
        resolve(false);
      };
      document.head.append(script);
    });
  }
  return cargaQr;
}

async function abrirCamera() {
  if (!window.Html5Qrcode) await carregarLeitorQr();
  if (!window.Html5Qrcode) {
    statusCupom("A leitura pela câmera não carregou. Cole o link do QR.");
    return;
  }
  const leitor = new window.Html5Qrcode("leitor");
  leitorQr = leitor;
  try {
    await leitor.start(
      { facingMode: "environment" },
      { fps: 8, qrbox: { width: 220, height: 220 } },
      async (texto) => {
        try {
          await leitor.stop();
        } catch {
          /* a câmera já pode ter parado */
        }
        leitorQr = null;
        await lerNota(texto);
      },
      () => {},
    );
  } catch {
    statusCupom("Não foi possível abrir a câmera. Cole o link do QR.");
  }
}

async function lerCodigoBarras() {
  const aplicar = (texto) => {
    const digitos = String(texto || "").replace(/\D/g, "");
    if (digitos.length < 8) {
      statusCupom("Não reconheci um código de barras.");
      return;
    }
    const campo = document.getElementById("q");
    campo.value = digitos;
    estado.consulta = digitos;
    estado.limite = 20;
    mostrar("busca");
    renderResultados();
    document.getElementById("cupom").close();
  };
  if ("BarcodeDetector" in window && navigator.mediaDevices) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      const video = document.createElement("video");
      video.setAttribute("playsinline", "");
      video.srcObject = stream;
      document.getElementById("leitor").replaceChildren(video);
      await video.play();
      const detector = new window.BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
      const ler = async () => {
        if (!video.srcObject) return;
        try {
          const codigos = await detector.detect(video);
          if (codigos[0]?.rawValue) {
            stream.getTracks().forEach((trilha) => trilha.stop());
            video.srcObject = null;
            aplicar(codigos[0].rawValue);
            return;
          }
        } catch {
          /* tenta de novo no próximo quadro */
        }
        requestAnimationFrame(() => { ler(); });
      };
      ler();
      statusCupom("Aponte a câmera para o código de barras.");
      return;
    } catch {
      /* segue para a biblioteca */
    }
  }
  if (!window.Html5Qrcode) await carregarLeitorQr();
  if (!window.Html5Qrcode) {
    statusCupom("Este aparelho não leu o código. Digite os números na busca.");
    return;
  }
  const leitor = new window.Html5Qrcode("leitor");
  leitorQr = leitor;
  const formatos = window.Html5QrcodeSupportedFormats;
  try {
    await leitor.start(
      { facingMode: "environment" },
      { fps: 8, qrbox: { width: 240, height: 120 }, formatsToSupport: formatos ? [formatos.EAN_13, formatos.EAN_8, formatos.UPC_A] : undefined },
      (texto) => {
        leitor.stop().catch(() => {});
        leitorQr = null;
        aplicar(texto);
      },
      () => {},
    );
  } catch {
    statusCupom("Não foi possível abrir a câmera para o código de barras.");
  }
}

function ligarCupom() {
  const dialogo = document.getElementById("cupom");
  document.getElementById("abrir-cupom").addEventListener("click", () => {
    carregarLeitorQr();
    document.getElementById("proxy-cupom").value = lerProxy();
    statusCupom("");
    dialogo.showModal();
  });
  document.getElementById("fechar-cupom").addEventListener("click", async () => {
    if (leitorQr) {
      try {
        await leitorQr.stop();
      } catch {
        /* ignora */
      }
      leitorQr = null;
    }
    dialogo.close();
  });
  document.getElementById("ligar-camera").addEventListener("click", () => {
    abrirCamera();
  });
  document.getElementById("ler-barras").addEventListener("click", () => {
    lerCodigoBarras();
  });
  document.getElementById("ler-link").addEventListener("click", () => {
    lerNota(document.getElementById("link-cupom").value);
  });
  document.getElementById("salvar-proxy").addEventListener("click", () => {
    salvarProxy(document.getElementById("proxy-cupom").value);
    statusCupom("Endereço do proxy guardado neste aparelho.");
  });
}

function statusLocal(texto) {
  const linha = document.getElementById("local-status");
  if (!linha) return;
  linha.textContent = texto || "";
  linha.hidden = !texto;
}

function atualizarBotaoLocal() {
  const botao = document.getElementById("usar-local");
  const texto = document.getElementById("usar-local-texto");
  if (!botao || !texto) return;
  const ativo = !!estado.posicao;
  botao.setAttribute("aria-pressed", ativo ? "true" : "false");
  texto.textContent = ativo ? "Localização ativada" : "Usar minha localização";
  botao.title = ativo ? "Toque para apagar sua localização deste aparelho" : "Usada só neste aparelho para calcular a distância até as lojas";
}

function redesenharTudo() {
  atualizarQuando();
  renderStatus();
  renderFontes();
  renderFiltros();
  renderResultados();
  if (!document.getElementById("tela-lista").hidden) renderLista();
  if (!document.getElementById("tela-mercados").hidden) renderMercados();
}

function pedirLocalizacao() {
  if (estado.posicao) {
    estado.posicao = null;
    salvarLocalizacao(null);
    statusLocal("Localização apagada deste aparelho.");
    atualizarBotaoLocal();
    redesenharTudo();
    return;
  }
  if (!("geolocation" in navigator)) {
    statusLocal("Este navegador não informa a localização. As lojas continuam com o link “Como chegar”.");
    return;
  }
  const botao = document.getElementById("usar-local");
  botao.disabled = true;
  statusLocal("Pedindo sua localização…");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      botao.disabled = false;
      estado.posicao = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      salvarLocalizacao(estado.posicao);
      statusLocal("Distâncias em linha reta até você. Sua localização fica só neste aparelho.");
      atualizarBotaoLocal();
      redesenharTudo();
    },
    (erro) => {
      botao.disabled = false;
      const negada = erro && erro.code === 1;
      statusLocal(
        negada
          ? "Localização não autorizada. O app segue normal, com o link “Como chegar” de cada loja."
          : "Não consegui obter sua localização agora. Tente de novo ou use “Como chegar”.",
      );
      atualizarBotaoLocal();
    },
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 },
  );
}

async function carregarLojas() {
  try {
    const resposta = await fetch("data/lojas.json", { cache: "no-cache" });
    if (!resposta.ok) return;
    const doc = await resposta.json();
    estado.lojasPorMercado = agruparPorMercado(doc.lojas || []);
    estado.lojasFisicas = doc.lojas || [];
    if (estado.indice) aplicarNotas();
    registrarLojasNota();
  } catch {
    estado.lojasPorMercado = new Map();
    registrarLojasNota();
  }
}

function ligar() {
  document.body.addEventListener("click", (event) => {
    const botao = event.target.closest("[data-tela]");
    if (!botao) return;
    mostrar(botao.dataset.tela);
  });
  const form = document.getElementById("form-busca");
  const campo = document.getElementById("q");
  form?.addEventListener("submit", (event) => event.preventDefault());
  campo?.addEventListener("input", () => {
    window.clearTimeout(estado.timer);
    estado.timer = window.setTimeout(() => {
      estado.consulta = campo.value;
      estado.limite = 20;
      renderResultados();
    }, 120);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "/" && document.activeElement !== campo) {
      event.preventDefault();
      mostrar("busca");
      campo?.focus();
    }
  });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  document.getElementById("abrir-filtros")?.addEventListener("click", () => {
    estado.filtrosAbertos = !estado.filtrosAbertos;
    renderFiltros();
  });
  document.getElementById("botao-mercado")?.addEventListener("click", () => {
    estado.seletorAberto = !estado.seletorAberto;
    renderFiltros();
    if (estado.seletorAberto) document.getElementById("busca-mercado")?.focus();
  });
  document.getElementById("busca-mercado")?.addEventListener("input", (event) => {
    desenharListaMercados(event.target.value);
  });
  document.getElementById("atualizado")?.addEventListener("click", () => {
    estado.statusAberto = !estado.statusAberto;
    renderStatus();
  });
  document.getElementById("usar-local")?.addEventListener("click", pedirLocalizacao);
  document.getElementById("modo-mercado")?.addEventListener("click", () => {
    estado.modoMercado = !estado.modoMercado;
    renderLista();
  });
  document.getElementById("compartilhar-lista")?.addEventListener("click", compartilharListaTexto);
  estado.posicao = lerLocalizacao();
  atualizarBotaoLocal();
}

ligar();
ligarAcoesTopo(estado);
renderSugestoes();

// Carregamento paralelo sem travar na abertura e sem baixar histórico antecipadamente.
Promise.allSettled([
  carregar(),
  carregarLojas(),
  carregarSefaz(),
  carregarAmazon(),
  carregarComposicao(),
  carregarSefazAberto(),
]).then(([resCat, , resSefaz, resAmz, resComp, resAberto]) => {
  if (resAberto?.status === "fulfilled") estado.sefazAberto = resAberto.value;
  if (resSefaz.status === "fulfilled") estado.sefaz = resSefaz.value;
  if (resAmz.status === "fulfilled") estado.amazon = amazonDisponivel(resAmz.value) ? resAmz.value : null;
  if (resComp.status === "fulfilled") estado.composicao = resComp.value;
  if (resCat.status === "fulfilled") {
    aplicarDocumento(resCat.value);
  } else {
    const atu = document.getElementById("atualizado");
    const res = document.getElementById("resumo");
    if (atu) atu.textContent = "Catálogo indisponível";
    if (res) res.textContent = "Abra o Cesta uma vez online para guardar a última coleta.";
    window.__cestaPronto = true;
  }
});

// ===== Radar de quedas reais =====
estado.series = null;
estado.radarSoLista = false;
estado.radarLimite = 30;

function dataBr(dia) {
  const m = String(dia || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[3] + "/" + m[2] + "/" + m[1] : "";
}

async function renderRadar() {
  const painel = document.getElementById("painel-radar");
  if (!painel) return;
  if (!estado.series) {
    painel.replaceChildren(el("p", { class: "vazio" }, ["Carregando o histórico de preços…"]));
    estado.series = (await carregarSeries()) || { dias: [], series: {} };
  }
  painel.replaceChildren();
  const dias = [...(estado.series.dias || [])].sort();
  if (!dias.length) {
    painel.append(el("p", { class: "vazio" }, ["Histórico por mercado indisponível."]));
    return;
  }
  const quedas = calcularQuedas(estado.series, estado.porId);
  const lista = lerLista();
  const idsLista = new Set(lista.map((i) => i.id));
  const nomesLista = lista.map((i) => fold(estado.porId.get(i.id)?.nome || i.nome || "")).filter(Boolean);
  const daLista = (q) => idsLista.has(q.id) || nomesLista.includes(fold(q.produto.nome || ""));
  const visiveis = estado.radarSoLista ? quedas.filter(daLista) : quedas;

  painel.append(
    el("p", { class: "semana-status" }, [
      "Série real de " + dataBr(dias[0]) + " a " + dataBr(dias[dias.length - 1]) + " (" + dias.length + " coletas diárias). Comparação sempre dentro do mesmo mercado. " + quedas.length + (quedas.length === 1 ? " queda encontrada." : " quedas encontradas."),
    ]),
  );
  const filtros = el("div", { class: "radar-filtros" });
  filtros.append(
    el(
      "button",
      {
        type: "button",
        class: "chip",
        id: "radar-so-lista",
        "aria-pressed": estado.radarSoLista ? "true" : "false",
        onclick: () => {
          estado.radarSoLista = !estado.radarSoLista;
          renderRadar();
        },
      },
      ["Só itens da minha Lista da Semana"],
    ),
  );
  filtros.append(el("span", { class: "semana-status" }, [visiveis.length + " em exibição"]));
  painel.append(filtros);

  if (!visiveis.length) {
    painel.append(
      el("p", { class: "vazio" }, [
        estado.radarSoLista
          ? lista.length
            ? "Nenhum item da sua Lista da Semana caiu de preço na última coleta."
            : "Sua Lista da Semana está vazia. Monte a lista para acompanhar quedas dos seus itens."
          : "Nenhuma queda real na última coleta.",
      ]),
    );
    return;
  }
  const grade = el("div", { class: "radar-lista" });
  for (const q of visiveis.slice(0, estado.radarLimite)) {
    const naLista = idsLista.has(q.id);
    grade.append(
      el("article", { class: "radar-item" }, [
        el("p", { class: "radar-nome" }, [q.produto.nome]),
        el("p", { class: "radar-precos" }, [
          el("s", {}, [formatarPreco(q.anterior)]),
          el("strong", {}, [formatarPreco(q.atual)]),
          el("span", { class: "radar-queda" }, ["-" + pctBr(q.pct)]),
        ]),
        el("p", { class: "radar-meta" }, [
          nomeMercado(q.mercado) + " · " + (q.tipo === "média recente" ? "média recente" : "coleta anterior") + " de " + dataBr(q.diaAnterior) + " → " + dataBr(q.dia) + " · economia de " + formatarPreco(q.queda),
        ]),
        el(
          "button",
          {
            type: "button",
            class: "adicionar",
            disabled: naLista,
            onclick: () => {
              adicionar(q.id, q.produto.nome);
              atualizarBadge();
              renderRadar();
            },
          },
          [naLista ? "Na Lista da Semana" : "+ Adicionar à Lista da Semana"],
        ),
      ]),
    );
  }
  painel.append(grade);
  if (visiveis.length > estado.radarLimite) {
    painel.append(
      el("button", { type: "button", class: "mais", onclick: () => { estado.radarLimite += 30; renderRadar(); } }, ["Mostrar mais quedas"]),
    );
  }
}

// ===== Cobertura real por rede =====
function horaManaus(iso) {
  if (!iso) return "sem data";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Manaus",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d).replace(",", "");
}

function painelCobertura() {
  const sec = el("section", { class: "cobertura-secao", "aria-labelledby": "titulo-cobertura" });
  sec.append(el("h2", { class: "secao", id: "titulo-cobertura" }, ["Cobertura por rede"]));
  const grade = el("div", { class: "cobertura-redes" });
  const produtos = [...estado.porId.values()];
  const conta = (teste) => produtos.filter((p) => (p.ofertas || []).some(teste)).length;
  for (const m of estado.doc?.mercados || []) {
    const meta = estado.doc?.fontes?.[m.fonte] || m.coleta || {};
    const n = conta((o) => o.mercado === m.id);
    grade.append(
      el("div", { class: "cobertura-card" }, [
        el("strong", {}, [m.nome]),
        el("span", {}, [n.toLocaleString("pt-BR") + " produtos com preço"]),
        el("span", {}, ["Coleta: " + horaManaus(meta.coletado_em) + " (Manaus, UTC-4)"]),
      ]),
    );
  }
  const info = estado.doc?.assai;
  if (info) {
    const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Manaus" });
    const vigentes = (estado.assaiItens || []).reduce(
      (s, item) => s + (item.ofertas || []).filter((o) => (!o.valido_ate || o.valido_ate >= hoje) && (!o.valido_de || o.valido_de <= hoje)).length,
      0,
    );
    for (const [id, nome] of [["assai", "Assaí (Site/Encarte)"], ["assai_app", "Assaí (App Meu Assaí)"]]) {
      const n = conta((o) => o.mercado === id && ehOfertaAssai(o));
      if (!n && id === "assai_app") continue;
      grade.append(
        el("div", { class: "cobertura-card" }, [
          el("strong", {}, [nome]),
          el("span", {}, [n + (n === 1 ? " oferta vigente" : " ofertas vigentes")]),
          el("span", {}, ["Leitura dos encartes: " + horaManaus(info.gerado_em) + " (Manaus, UTC-4)"]),
        ]),
      );
    }
    grade.append(
      el("div", { class: "cobertura-card" }, [
        el("strong", {}, ["Assaí no comparador"]),
        el("span", {}, [vigentes + " ofertas vigentes no total"]),
        el("span", {}, [(estado.assaiCasadas || 0) + " ligadas a produtos do catálogo (casamento rígido)"]),
      ]),
    );
  }
  if (estado.sefaz?.gerado_em) {
    const notas = (estado.mercadosNota || []).length;
    grade.append(
      el("div", { class: "cobertura-card" }, [
        el("strong", {}, ["Notas fiscais (SEFAZ-AM)"]),
        el("span", {}, [notas + " estabelecimentos com preços de nota fiscal"]),
        el("span", {}, ["Atualizado: " + horaManaus(estado.sefaz.gerado_em) + " (Manaus, UTC-4)"]),
      ]),
    );
  }
  if (estado.amazon?.gerado_em) {
    grade.append(
      el("div", { class: "cobertura-card" }, [
        el("strong", {}, ["Amazon (online)"]),
        el("span", {}, [(estado.amazon.itens || []).length + " buscas monitoradas"]),
        el("span", {}, ["Atualizado: " + horaManaus(estado.amazon.gerado_em) + " (Manaus, UTC-4)"]),
      ]),
    );
  }
  sec.append(grade);
  return sec;
}

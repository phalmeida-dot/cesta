import { buscar, criarIndice, fold, relevancia } from "./busca.js";
import { aplicarCupons, gravarCupom, lerCupons, lerProxy, salvarProxy } from "./cupons.js";
import { formatarData, formatarDataCurta, formatarPreco, formatarReais, precoPorBase, rotuloBase, rotuloMedida } from "./formato.js";
import { adicionar, alterarQtd, compararCesta, lerLista, limpar, planos, remover } from "./lista.js";
import { alternarFavorito, ehFavorito } from "./favoritos.js";
import { carregarHistorico, quedaPercentual, serieParaGrafico, svgGrafico } from "./historico.js";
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
import { analisarNfce, urlConsulta } from "./nfce.js";
import { NOVA, apresentar, carregarComposicao, fichaDoEan, temAlergeno } from "./composicao.js";
import { marcaDoMercado } from "./emblema.js";
import { frescorDaFonte, horasDaNotaAgora, textoIdade } from "./frescor.js";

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
  statusAberto: false,
  composicao: { itens: {} },
  origem: "todos",
  semOnline: false,
  dieta: "",
  aberta: null,
  fichas: new Map(),
  consultando: new Set(),
};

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
  return estado.mercados?.find((mercado) => mercado.id === id)?.nome || estado.doc?.mercados?.find((mercado) => mercado.id === id)?.nome || id;
}

function mercadoPorId(id) {
  return mercadosAtivos().find((mercado) => mercado.id === id) || estado.doc?.mercados?.find((mercado) => mercado.id === id) || { id, nome: nomeMercado(id) };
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
  if (estado.origem === "loja" || estado.origem === "nota" || estado.origem === "online") {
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
      if (!ficha || temAlergeno(ficha, estado.dieta)) return false;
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
  if (origem === "nota") {
    const idade = idadeNota(oferta.horas);
    const partes = ["Nota fiscal"];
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
    ["nota", "Nota fiscal"],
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
  loja.append(document.createTextNode(oferta.pago ? oferta.rotulo : oferta.amazon ? "Amazon" : nomeMercado(oferta.mercado)));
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
  } else if (origem === "loja" && oferta.url) {
    const link = el("a", { class: "ver", href: oferta.url, target: "_blank", rel: "noopener noreferrer" }, ["ver no site"]);
    link.setAttribute("aria-label", `Ver ${produto.nome} no site ${nomeMercado(oferta.mercado)}`);
    bloco.append(link);
  }
  linha.append(info, bloco);
  return linha;
}

function cartao(produto) {
  const embalagem = compararEmbalagem(produto);
  const menor = embalagem.absurdo ? null : menorOferta(produto);
  const card = el("article", { class: "card" });
  const cabeca = el("div", { class: "cabeca" });
  const texto = el("div");
  texto.append(el("h2", { class: "nome" }, [produto.nome]));
  const lojas = produto.ofertas.filter((oferta) => !oferta.pago && origemDa(oferta) !== "online").length + (produto.ofertas.some((oferta) => origemDa(oferta) === "online") ? 1 : 0);
  const cupons = produto.ofertas.filter((oferta) => oferta.pago).length;
  const detalhes = [
    produto.marca,
    rotuloMedida(produto),
    lojas ? `${lojas} ${lojas === 1 ? "loja" : "lojas"}` : "",
    cupons ? "cupom" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  texto.append(el("p", { class: "marca" }, [detalhes]));
  cabeca.append(foto(produto), texto);
  card.append(cabeca);
  const filtrosOrigem = chipsOrigem(produto);
  if (filtrosOrigem) card.append(filtrosOrigem);
  const lista = el("div", { class: "ofertas" });
  const visiveis = ofertasVisiveis(produto);
  const pagas = visiveis.filter((oferta) => !oferta.pago);
  const melhorVisivel = embalagem.absurdo || pagas.length < 2 ? null : pagas[0];
  for (const oferta of visiveis) {
    const destaque = Boolean(melhorVisivel) && oferta === melhorVisivel;
    lista.append(linhaOferta(produto, oferta, destaque));
  }
  if (!visiveis.length) lista.append(el("p", { class: "composicao-vazia" }, ["Nenhuma oferta nesta origem."]));
  if (embalagem.absurdo) {
    lista.append(el("p", { class: "aviso-embalagem" }, ["Embalagens diferentes ou preços fora do padrão. O selo de menor preço fica de fora."]));
  }
  const queda = menor ? quedaPercentual(estado.historico.series?.[produto.id], menor.preco) : 0;
  if (queda) card.append(el("p", { class: "selo" }, [`caiu ${queda}% em 7 dias`]));
  card.append(lista);
  const naLista = lerLista().some((item) => item.id === produto.id);
  const botao = el(
    "button",
    {
      type: "button",
      class: naLista ? "adicionar na-lista" : "adicionar",
      onclick: () => {
        if (!lerLista().some((item) => item.id === produto.id)) adicionar(produto.id);
        atualizarBadge();
        renderResultados();
      },
    },
    [naLista ? "Na lista" : "Adicionar à lista"],
  );
  const favorito = el(
    "button",
    {
      type: "button",
      class: ehFavorito(produto.id) ? "estrela ativo" : "estrela",
      onclick: () => {
        alternarFavorito(produto.id);
        renderResultados();
      },
    },
    [icone(ehFavorito(produto.id) ? ICONE_ESTRELA_ON : ICONE_ESTRELA), ehFavorito(produto.id) ? "Nos favoritos" : "Favoritar"],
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
  card.append(botao, el("div", { class: "acoes-ficha" }, [favorito, composicao]));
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

function renderFiltros() {
  const barra = document.getElementById("filtros");
  barra.replaceChildren();
  const aberto = Boolean(estado.seletorAberto);
  barra.append(
    el(
      "button",
      {
        type: "button",
        id: "abrir-mercado",
        class: "escolher-mercado",
        "aria-expanded": aberto ? "true" : "false",
        "aria-controls": "seletor-mercado",
        onclick: () => {
          estado.seletorAberto = !estado.seletorAberto;
          renderFiltros();
          if (estado.seletorAberto) document.getElementById("busca-mercado")?.focus();
        },
      },
      estado.mercado === "todos" ? [nomeDoFiltro()] : [emblemaMercado(mercadoPorId(estado.mercado)), nomeDoFiltro()],
    ),
  );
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
  const painel = document.getElementById("seletor-mercado");
  if (painel) {
    painel.hidden = !estado.seletorAberto;
    if (estado.seletorAberto) desenharListaMercados(document.getElementById("busca-mercado")?.value || "");
  }
  atualizarFadeFiltros();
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
};

function horarioGeral() {
  return [estado.doc?.gerado_em, estado.sefaz?.gerado_em, estado.amazon?.gerado_em].filter(Boolean).sort().at(-1) || null;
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

function renderResultados() {
  renderSugestoes();
  const caixa = document.getElementById("resultados");
  const resumo = document.getElementById("resumo");
  caixa.replaceChildren();
  const consulta = estado.consulta.trim();
  if (!estado.indice) {
    resumo.textContent = "";
    caixa.append(el("p", { class: "vazio" }, ["O catálogo ainda não chegou."]));
    return;
  }
  if (consulta.length < 2) {
    resumo.textContent = estado.doc?.total_produtos
      ? `${estado.doc.total_produtos.toLocaleString("pt-BR")} produtos no catálogo. Digite para comparar.`
      : "";
    return;
  }
  const encontrados = ordenar(filtrar(buscar(estado.indice, consulta)));
  if (!encontrados.length) {
    resumo.textContent = "";
    const vazio = el("div", { class: "vazio estado-vazio" });
    if (estado.dieta) {
      const qual = estado.dieta === "gluten" ? "sem glúten" : "sem lactose";
      vazio.append(el("p", { class: "estado-titulo" }, [`Nenhuma ficha ${qual} para “${consulta}”`]));
      vazio.append(el("p", {}, ["O filtro só olha produtos que já têm composição. Os demais ficam de fora, sem erro."]));
    } else {
      vazio.append(el("p", { class: "estado-titulo" }, [`Nada encontrado para “${consulta}”`]));
      vazio.append(el("p", {}, ["Tente a marca, o EAN ou um termo mais curto."]));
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
}

function renderLista() {
  const resumo = document.getElementById("resumo-lista");
  const caixa = document.getElementById("itens-lista");
  resumo.replaceChildren();
  caixa.replaceChildren();
  const lista = lerLista();
  if (!lista.length) {
    resumo.append(el("p", { class: "vazio" }, ["Sua lista está vazia. Adicione produtos na busca."]));
    return;
  }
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
        },
      },
      ["Ignorar online"],
    ),
  );
  const distancias = {};
  let mercadosLista = mercadosAtivos();
  if (estado.semOnline) mercadosLista = mercadosLista.filter((mercado) => !mercado.online);
  for (const mercado of mercadosLista) {
    const d = distanciaDoMercado(estado.lojasPorMercado, mercado.id, estado.posicao);
    if (d != null) distancias[mercado.id] = d;
  }
  const conta = planos(lista, estado.porId, mercadosLista, distancias);
  conta.linhas = [
    ...conta.linhas.filter((linha) => !linha.mercado.sefaz),
    ...conta.linhas
      .filter((linha) => linha.mercado.sefaz && linha.faltam < lista.length)
      .sort((a, b) => a.faltam - b.faltam || a.total - b.total),
  ];
  const comparacao = compararCesta(lista, estado.porId, mercadosLista, estado.semOnline);
  const painelCompra = el("div", { class: "comparacao" });
  painelCompra.append(el("p", { class: "kicker" }, ["Item a item, cada um no mais barato"]));
  painelCompra.append(el("p", { class: "vencedor-preco" }, [formatarPreco(comparacao.totalItens)]));
  if (comparacao.itensSemPreco) {
    painelCompra.append(el("p", { class: "lead" }, [`${comparacao.itensSemPreco} ${comparacao.itensSemPreco === 1 ? "item sem preço" : "itens sem preço"} nesta seleção.`]));
  }
  if (comparacao.melhorCompleto) {
    const extra = comparacao.melhorCompleto.total - comparacao.totalItens;
    const pct = comparacao.totalItens ? Math.round((extra / comparacao.totalItens) * 100) : 0;
    painelCompra.append(
      el("p", { class: "lead" }, [
        extra > 0
          ? `Comprar tudo em ${comparacao.melhorCompleto.mercado.nome} sai ${formatarPreco(comparacao.melhorCompleto.total)}, ${formatarPreco(extra)} a mais (${pct}%) do que pegar cada item no mais barato.`
          : `Comprar tudo em ${comparacao.melhorCompleto.mercado.nome} sai ${formatarPreco(comparacao.melhorCompleto.total)}, o mesmo que pegar cada item no mais barato.`,
      ]),
    );
  } else {
    painelCompra.append(el("p", { class: "lead" }, ["Nenhum mercado tem a lista inteira. Abaixo, quem cobre mais itens aparece primeiro, sem misturar com quem tem tudo."]));
  }
  resumo.append(painelCompra);
  if (conta.vencedor) {
    const banner = el("div", { class: "vencedor" });
    banner.append(el("p", { class: "kicker" }, ["Mais barato para a lista inteira"]));
    const nomeVencedor = el("p", { class: "vencedor-nome" });
    nomeVencedor.append(emblemaMercado(conta.vencedor.mercado), conta.vencedor.mercado.nome);
    banner.append(nomeVencedor);
    banner.append(el("p", { class: "vencedor-preco" }, [formatarPreco(conta.vencedor.total)]));
    const lojasVencedor = lojasDoMercado(estado.lojasPorMercado, conta.vencedor.mercado.id, estado.posicao);
    if (lojasVencedor.length) {
      const perto = lojasVencedor[0];
      const linha = el("p", { class: "vencedor-local" });
      if (estado.posicao && perto.distancia != null) {
        const extra = lojasVencedor.length > 1 ? ` · loja mais perto de ${lojasVencedor.length}` : "";
        linha.append(el("span", { class: "distancia" }, [icone(ICONE_PINO), `${formatarDistancia(perto.distancia)} em linha reta${extra}`]));
      }
      linha.append(linkRota(perto));
      banner.append(linha);
    }
    resumo.append(banner);
    if (conta.par) {
      resumo.append(el("p", { class: "lead" }, [
        `Dividir entre ${conta.par.a.nome} e ${conta.par.b.nome}: ${formatarPreco(conta.par.total)}, já com um acréscimo pela distância.`,
      ]));
    }
  } else {
    resumo.append(el("p", { class: "vazio" }, ["Nenhum mercado cobre a lista inteira com o estoque online desta coleta."]));
  }
  const tabela = el("div", { class: "totais" });
  const desenharLinha = (linha, parcial) => {
    const row = el("div", { class: linha.completo ? "total-linha" : "total-linha incompleta" });
    const nomeLinha = el("span", { class: "total-nome" });
    const tituloLinha = el("span", { class: "total-titulo" });
    tituloLinha.append(emblemaMercado(linha.mercado), linha.mercado.nome);
    nomeLinha.append(tituloLinha);
    if (linha.mercado.sefaz) nomeLinha.append(el("small", { class: "selo nota" }, ["nota fiscal"]));
    if (linha.mercado.online) nomeLinha.append(el("small", { class: "selo nota" }, ["online"]));
    nomeLinha.append(el("small", { class: "cobertura" }, [`${linha.encontrados} de ${lista.length} ${lista.length === 1 ? "item" : "itens"}`]));
    if (parcial && linha.faltando.length) {
      const nomes = linha.faltando.slice(0, 2).join(", ");
      const resto = linha.faltando.length > 2 ? ` e mais ${linha.faltando.length - 2}` : "";
      nomeLinha.append(el("small", { class: "cobertura" }, [`faltam: ${nomes}${resto}`]));
    }
    const dLinha = distanciaDoMercado(estado.lojasPorMercado, linha.mercado.id, estado.posicao);
    if (dLinha != null) nomeLinha.append(el("small", { class: "distancia" }, [`${formatarDistancia(dLinha)} em linha reta`]));
    row.append(nomeLinha);
    const direita = el("span", { class: "total-valor" });
    direita.append(el("strong", {}, [formatarPreco(linha.total)]));
    if (linha.completo && comparacao.melhorCompleto) {
      const extra = linha.total - comparacao.melhorCompleto.total;
      direita.append(el("small", {}, [extra === 0 ? "mais barato com a lista inteira" : `${formatarPreco(extra)} a mais`]));
    } else if (parcial) {
      const extra = linha.total - linha.totalMesmos;
      direita.append(el("small", {}, [extra > 0 ? `${formatarPreco(extra)} a mais só nestes itens` : "mais barato nestes itens"]));
    }
    row.append(direita);
    tabela.append(row);
  };
  if (comparacao.completos.length) {
    resumo.append(el("p", { class: "grupo-total" }, ["Lista inteira num mercado"]));
    for (const linha of comparacao.completos) desenharLinha(linha, false);
  }
  if (comparacao.parciais.length) {
    resumo.append(el("p", { class: "grupo-total" }, ["Só parte da lista"]));
    for (const linha of comparacao.parciais.slice(0, 12)) desenharLinha(linha, true);
    if (comparacao.parciais.length > 12) {
      resumo.append(el("p", { class: "lead" }, [`Mais ${comparacao.parciais.length - 12} mercados com só parte dos itens.`]));
    }
  }
  resumo.append(tabela);

  for (const item of lista) {
    const produto = estado.porId.get(item.id);
    const card = el("article", { class: "item-lista" });
    if (!produto) {
      card.append(el("p", {}, ["Este item saiu do catálogo."]));
      card.append(el("button", { type: "button", class: "texto", onclick: () => { remover(item.id); atualizarBadge(); renderLista(); } }, ["Remover"]));
      caixa.append(card);
      continue;
    }
    const info = el("div");
    info.append(el("h2", {}, [produto.nome]));
    const menor = menorOferta(produto, "todos", estado.semOnline);
    if (menor) {
      const marca = el("p", { class: "marca marca-loja" });
      marca.append(emblemaDaOferta(menor), `a partir de ${formatarPreco(menor.preco)} · ${menor.amazon ? "Amazon" : nomeMercado(menor.mercado)}`);
      info.append(marca);
    } else {
      info.append(el("p", { class: "marca" }, ["sem preço nesta seleção"]));
    }
    const passo = el("div", { class: "passo" });
    passo.append(el("button", { type: "button", "aria-label": "Diminuir quantidade", onclick: () => { alterarQtd(item.id, item.qtd - 1); renderLista(); atualizarBadge(); } }, ["–"]));
    passo.append(el("span", {}, [String(item.qtd)]));
    passo.append(el("button", { type: "button", "aria-label": "Aumentar quantidade", onclick: () => { alterarQtd(item.id, Math.min(99, item.qtd + 1)); renderLista(); } }, ["+"]));
    const removerBtn = el("button", { type: "button", class: "texto", onclick: () => { remover(item.id); atualizarBadge(); renderLista(); } }, ["Remover"]);
    card.append(info, passo, removerBtn);
    caixa.append(card);
  }
  caixa.append(el("button", { type: "button", class: "texto perigo", onclick: () => { limpar(); atualizarBadge(); renderLista(); } }, ["Limpar lista"]));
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
  topo.append(el("p", { class: "pill nota" }, ["preço de nota fiscal (Sefaz)"]));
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
    painel.append(el("p", { class: "vazio" }, ["O catálogo ainda não foi carregado."]));
    return;
  }
  const buscaPreco = el(
    "a",
    {
      class: "busca-preco",
      href: estado.doc.busca_preco || "https://buscapreco.sefaz.am.gov.br/",
      target: "_blank",
      rel: "noopener noreferrer",
    },
    ["Conferir no Busca Preço AM (SEFAZ)"],
  );
  const status = el("section", { class: "painel-status", id: "status-mercados" });
  preencherStatus(status);
  painel.append(status);
  painel.append(el("p", { class: "lead" }, ["Preços de nota fiscal, no site da SEFAZ. A busca de lá tem captcha e não entra na coleta."]));
  painel.append(buscaPreco);
  renderMercadosNota(painel);
  painel.append(el("h2", { class: "secao" }, ["Com coleta automática"]));
  painel.append(
    el("p", { class: "lead" }, [
      "A composição, quando existe, vem do ",
      el("a", { href: "https://world.openfoodfacts.org", target: "_blank", rel: "noopener noreferrer" }, ["Open Food Facts"]),
      ", licença ODbL. Carne, hortifrúti e itens sem código ficam sem ficha.",
    ]),
  );
  for (const mercado of estado.doc.mercados || []) painel.append(cartaoMercado(mercado));
  painel.append(el("h2", { class: "secao" }, ["Ainda sem fonte"]));
  painel.append(
    el("p", { class: "lead" }, ["Estes mercados não têm catálogo com preço que dê para coletar todo dia. Nenhum valor é estimado."]),
  );
  const desligadas = estado.doc.desligadas || [
    {
      nome: "Ofertas de encarte",
      motivo:
        "O módulo existe e está desligado. Os termos do Ofertas Manaus proíbem copiar e exibir o material sem autorização, então nada dessa fonte é coletado nem publicado.",
    },
  ];
  if (desligadas.length) {
    painel.append(el("h2", { class: "secao" }, ["Preparado, ainda desligado"]));
    for (const fonte of desligadas) {
      const card = el("article", { class: "mercado sem" });
      const topo = el("div", { class: "mercado-topo" });
      topo.append(el("h3", {}, [fonte.nome]));
      topo.append(el("p", { class: "pill fora" }, ["Desligada"]));
      card.append(topo, el("p", {}, [fonte.motivo]));
      painel.append(card);
    }
  }
  const cobertos = new Set((estado.mercadosNota || []).map((mercado) => mercado.redeId).filter(Boolean));
  for (const mercado of estado.doc.sem_coleta || []) {
    if (cobertos.has(mercado.id)) continue;
    const card = el("article", { class: "mercado sem" });
    const topo = el("div", { class: "mercado-topo" });
    topo.append(el("h3", {}, [mercado.nome]));
    topo.append(el("p", { class: "pill fora" }, ["Sem coleta"]));
    card.append(topo, el("p", {}, [mercado.motivo]));
    painel.append(card);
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
  for (const nome of ["busca", "lista", "mercados", "historico"]) {
    document.getElementById(`tela-${nome}`).hidden = nome !== tela;
  }
  document.querySelectorAll("[data-tela]").forEach((botao) => {
    if (botao.dataset.tela === tela) botao.setAttribute("aria-current", "page");
    else botao.removeAttribute("aria-current");
  });
  if (tela === "lista") renderLista();
  if (tela === "mercados") renderMercados();
  if (tela === "historico") renderHistorico();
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
    produto.ofertas = produto.ofertas.filter((oferta) => !oferta.sefaz && !oferta.amazon);
  }
  const preparado = prepararNotas(estado.sefaz);
  estado.mercadosNota = preparado.mercados;
  estado.outrosNota = preparado.outros;
  anexarOfertas(base, preparado.mercados);
  const notas = avulsosDasNotas(preparado.mercados);
  const comNotas = [...base, ...notas];
  const amazon = anexarAmazon(comNotas, estado.amazon);
  const produtos = [...comNotas, ...amazon];
  estado.porId = new Map(produtos.map((produto) => [produto.id, produto]));
  estado.indice = criarIndice(produtos);
  const mercados = [...(estado.doc?.mercados || []), ...preparado.mercados];
  if (produtos.some((produto) => produto.ofertas.some((oferta) => oferta.amazon))) {
    mercados.push({ id: "amazon", nome: "Amazon", online: true, fonte: "amazon" });
  }
  estado.mercados = mercados;
  registrarLojasNota();
}

function registrarLojasNota() {
  for (const mercado of estado.mercadosNota || []) {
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
  form.addEventListener("submit", (event) => event.preventDefault());
  campo.addEventListener("input", () => {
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
      campo.focus();
    }
  });
  let adiar;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    adiar = event;
    const botao = document.getElementById("instalar");
    botao.hidden = false;
    botao.onclick = async () => {
      adiar.prompt();
      await adiar.userChoice;
      botao.hidden = true;
    };
  });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  ligarCupom();
  ligarFadeFiltros();
  document.getElementById("busca-mercado")?.addEventListener("input", (event) => {
    desenharListaMercados(event.target.value);
  });
  document.getElementById("atualizado")?.addEventListener("click", () => {
    estado.statusAberto = !estado.statusAberto;
    renderStatus();
  });
  document.getElementById("usar-local")?.addEventListener("click", pedirLocalizacao);
  estado.posicao = lerLocalizacao();
  atualizarBotaoLocal();
}

ligar();
renderSugestoes();
carregarAmazon().then((doc) => {
  estado.amazon = amazonDisponivel(doc) ? doc : null;
  if (estado.doc) {
    aplicarNotas();
    redesenharTudo();
  }
});
carregarSefaz().then((doc) => {
  estado.sefaz = doc;
  if (estado.doc) {
    aplicarNotas();
    redesenharTudo();
  }
});
carregarLojas().then(() => {
  if (estado.doc) redesenharTudo();
});
carregarHistorico().then((historico) => {
  estado.historico = historico;
  if (estado.doc) redesenharTudo();
});
carregarComposicao().then((doc) => {
  estado.composicao = doc;
  if (estado.doc) {
    renderFiltros();
    renderResultados();
  }
});
carregar()
  .then(aplicarDocumento)
  .catch(() => {
    document.getElementById("atualizado").textContent = "Catálogo indisponível neste aparelho";
    document.getElementById("resumo").textContent = "Abra o Cesta uma vez online para guardar a última coleta.";
    window.__cestaPronto = true;
  });

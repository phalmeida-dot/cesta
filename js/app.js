import { buscar, criarIndice, relevancia } from "./busca.js";
import { aplicarCupons, gravarCupom, lerCupons, lerProxy, salvarProxy } from "./cupons.js";
import { formatarData, formatarDataCurta, formatarPreco, precoPorBase, rotuloBase, rotuloMedida } from "./formato.js";
import { adicionar, alterarQtd, lerLista, limpar, remover, totais } from "./lista.js";
import { analisarNfce, urlConsulta } from "./nfce.js";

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
  return estado.doc?.mercados?.find((mercado) => mercado.id === id)?.nome || id;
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

function menorOferta(produto, mercado = "todos") {
  return ofertasComparaveis(produto, mercado).reduce((melhor, oferta) => (oferta.preco < melhor.preco ? oferta : melhor));
}

function ofertasVisiveis(produto) {
  return [...produto.ofertas].sort((a, b) => a.preco - b.preco);
}

function filtrar(lista) {
  return lista.filter((produto) => {
    let ofertas = produto.ofertas;
    if (estado.mercado !== "todos") {
      ofertas = ofertas.filter((oferta) => oferta.mercado === estado.mercado);
      if (!ofertas.length) return false;
    }
    if (estado.promo && !ofertas.some((oferta) => oferta.lista && oferta.lista > oferta.preco)) return false;
    return true;
  });
}

function ordenar(lista) {
  const copia = [...lista];
  // Relevância primeiro (nome começa pelo termo / termo é o produto principal,
  // depois ingredientes e complementos, pet no fim), preço dentro de cada grupo.
  const rel = new Map(copia.map((produto) => [produto, relevancia(produto, estado.consulta)]));
  const chavePreco = (produto) => menorOferta(produto, estado.mercado).preco;
  const chaveBase = (produto) => {
    const oferta = menorOferta(produto, estado.mercado);
    return precoPorBase(oferta, produto);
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
  } else {
    copia.sort((a, b) => rel.get(a) - rel.get(b) || chavePreco(a) - chavePreco(b));
  }
  return copia;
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

function linhaOferta(produto, oferta, menor) {
  const linha = el("div", { class: oferta.pago ? "oferta pago" : menor ? "oferta menor" : "oferta", "data-mercado": oferta.mercado });
  const info = el("div", { class: "oferta-info" });
  const loja = el("p", { class: "loja" });
  loja.append(el("span", { class: "ponto", "data-mercado": oferta.pago ? "cupom" : oferta.mercado }));
  loja.append(document.createTextNode(oferta.pago ? oferta.rotulo : nomeMercado(oferta.mercado)));
  if (oferta.pago) loja.append(el("span", { class: "selo pago" }, ["cupom"]));
  else if (menor) loja.append(el("span", { class: "selo" }, ["menor preço"]));
  info.append(loja);
  const meta = el("p", { class: "meta" });
  const base = precoPorBase(oferta, produto);
  if (base != null) meta.append(document.createTextNode(rotuloBase(base, produto.unidade)));
  if (oferta.lista && oferta.lista > oferta.preco) {
    meta.append(el("span", { class: "promo" }, ["promo"]));
    meta.append(el("s", {}, [formatarPreco(oferta.lista)]));
  }
  if (meta.childNodes.length) info.append(meta);
  const bloco = el("div", { class: "oferta-preco" });
  bloco.append(el("p", { class: "preco" }, [formatarPreco(oferta.preco)]));
  if (oferta.url) {
    const link = el("a", { class: "ver", href: oferta.url, target: "_blank", rel: "noopener noreferrer" }, [oferta.pago ? "ver a nota" : "ver no site"]);
    link.setAttribute("aria-label", oferta.pago ? `Ver a NFC-e de ${produto.nome}` : `Ver ${produto.nome} no site ${nomeMercado(oferta.mercado)}`);
    bloco.append(link);
  }
  linha.append(info, bloco);
  return linha;
}

function cartao(produto) {
  const menor = menorOferta(produto);
  const card = el("article", { class: "card" });
  const cabeca = el("div", { class: "cabeca" });
  const texto = el("div");
  texto.append(el("h2", { class: "nome" }, [produto.nome]));
  const lojas = produto.ofertas.filter((oferta) => !oferta.pago).length;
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
  const lista = el("div", { class: "ofertas" });
  for (const oferta of ofertasVisiveis(produto)) {
    lista.append(linhaOferta(produto, oferta, oferta === menor && produto.ofertas.length > 1 ? true : oferta.mercado === menor.mercado && oferta.preco === menor.preco));
  }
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
  card.append(botao);
  return card;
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

function renderFiltros() {
  const barra = document.getElementById("filtros");
  barra.replaceChildren();
  const mercados = [{ id: "todos", nome: "Todos" }, ...(estado.doc?.mercados || [])];
  for (const mercado of mercados) {
    barra.append(
      el(
        "button",
        {
          type: "button",
          class: "chip",
          "aria-pressed": estado.mercado === mercado.id ? "true" : "false",
          onclick: () => {
            estado.mercado = mercado.id;
            estado.limite = 20;
            renderFiltros();
            renderResultados();
          },
        },
        [mercado.nome],
      ),
    );
  }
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
  const select = el("select", {
    "aria-label": "Ordenar",
    onchange: (event) => {
      estado.ordem = event.target.value;
      renderResultados();
    },
  });
  select.append(new Option("Menor preço", "preco"));
  select.append(new Option("Menor preço por kg/L", "base"));
  select.value = estado.ordem;
  barra.append(select);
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

function renderFontes() {
  const faixa = document.getElementById("faixa-fonte");
  const atrasadas = Object.entries(estado.doc?.fontes || {}).filter(([, meta]) => meta.status === "falhou");
  if (!atrasadas.length) {
    faixa.hidden = true;
    faixa.textContent = "";
    return;
  }
  const texto = atrasadas
    .map(([id, meta]) => {
      const nome = id === "atacadao" ? "Atacadão" : id === "nova_era" ? "Super Nova Era" : "Pátio Gourmet";
      if (meta.mantido && meta.coletado_em) {
        return `${nome}: a coleta de hoje falhou. Preços de ${formatarData(meta.coletado_em)}.`;
      }
      return `${nome}: sem dados nesta coleta.`;
    })
    .join(" ");
  faixa.hidden = false;
  faixa.textContent = texto;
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
    resumo.textContent = `Nada encontrado para “${consulta}”.`;
    caixa.append(el("p", { class: "vazio" }, ["Tente a marca, o EAN ou um termo mais curto."]));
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
  const conta = totais(lista, estado.porId, estado.doc?.mercados || []);
  if (conta.vencedor) {
    const banner = el("div", { class: "vencedor" });
    banner.append(el("p", { class: "kicker" }, ["Mais barato para a lista inteira"]));
    banner.append(el("p", { class: "vencedor-nome" }, [conta.vencedor.mercado.nome]));
    banner.append(el("p", { class: "vencedor-preco" }, [formatarPreco(conta.vencedor.total)]));
    resumo.append(banner);
  } else {
    resumo.append(el("p", { class: "vazio" }, ["Nenhum mercado cobre a lista inteira com o estoque online desta coleta."]));
  }
  const tabela = el("div", { class: "totais" });
  for (const linha of conta.linhas) {
    const row = el("div", { class: linha.completo ? "total-linha" : "total-linha incompleta" });
    row.append(el("span", {}, [linha.mercado.nome]));
    row.append(
      el("strong", {}, [
        linha.faltam ? `faltam ${linha.faltam}` : formatarPreco(linha.total),
      ]),
    );
    tabela.append(row);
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
    const menor = menorOferta(produto);
    info.append(el("p", { class: "marca" }, [`a partir de ${formatarPreco(menor.preco)} · ${nomeMercado(menor.mercado)}`]));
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
  topo.append(el("h3", {}, [mercado.nome]));
  const coleta = mercado.coleta;
  let pill = "sem dados";
  let classe = "pill";
  if (coleta?.status === "ok") {
    pill = "coleta ok";
    classe = "pill ok";
  } else if (coleta?.status === "falhou" && coleta.mantido) {
    pill = "preço anterior";
    classe = "pill aviso";
  } else if (coleta?.status === "falhou") {
    pill = "coleta falhou";
    classe = "pill aviso";
  }
  topo.append(el("p", { class: classe }, [pill]));
  card.append(topo);
  if (mercado.grupo) card.append(el("p", { class: "grupo" }, [mercado.grupo]));
  card.append(el("p", {}, [mercado.nota]));
  if (coleta) {
    const quando = coleta.coletado_em ? formatarData(coleta.coletado_em) : "sem data";
    const itens = Number.isFinite(coleta.itens) ? `${coleta.itens.toLocaleString("pt-BR")} itens` : "";
    card.append(el("p", { class: "quando-mercado" }, [[itens, quando].filter(Boolean).join(" · ")]));
    if (coleta.erro) card.append(el("p", { class: "erro" }, [coleta.erro]));
    if (coleta.aviso) card.append(el("p", { class: "erro" }, [coleta.aviso]));
  }
  if (mercado.site) {
    const link = el("a", { href: mercado.site, target: "_blank", rel: "noopener noreferrer" }, ["site da loja"]);
    card.append(link);
  }
  return card;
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
  painel.append(el("p", { class: "lead" }, ["Preços de nota fiscal, no site da SEFAZ. A busca de lá tem captcha e não entra na coleta."]));
  painel.append(buscaPreco);
  painel.append(el("h2", { class: "secao" }, ["Com coleta automática"]));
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
  for (const mercado of estado.doc.sem_coleta || []) {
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
  for (const nome of ["busca", "lista", "mercados"]) {
    document.getElementById(`tela-${nome}`).hidden = nome !== tela;
  }
  document.querySelectorAll("[data-tela]").forEach((botao) => {
    if (botao.dataset.tela === tela) botao.setAttribute("aria-current", "page");
    else botao.removeAttribute("aria-current");
  });
  if (tela === "lista") renderLista();
  if (tela === "mercados") renderMercados();
  window.scrollTo(0, 0);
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
  estado.indice = criarIndice(produtos);
}

function aplicarDocumento(doc) {
  estado.doc = doc;
  estado.base = doc.produtos || [];
  montarIndice();
  const quando = document.getElementById("atualizado");
  if (doc.gerado_em) {
    // No celular cabe "Atualizado 09/12 10:26"; a data completa fica no title.
    quando.replaceChildren(
      "Atualizado ",
      el("span", { class: "so-estreito" }, [formatarDataCurta(doc.gerado_em)]),
      el("span", { class: "so-largo" }, [formatarData(doc.gerado_em)]),
    );
    quando.title = `Atualizado ${formatarData(doc.gerado_em)}`;
  } else {
    quando.textContent = "Catálogo sem data";
  }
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

async function abrirCamera() {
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

function ligarCupom() {
  const dialogo = document.getElementById("cupom");
  document.getElementById("abrir-cupom").addEventListener("click", () => {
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
  document.getElementById("ler-link").addEventListener("click", () => {
    lerNota(document.getElementById("link-cupom").value);
  });
  document.getElementById("salvar-proxy").addEventListener("click", () => {
    salvarProxy(document.getElementById("proxy-cupom").value);
    statusCupom("Endereço do proxy guardado neste aparelho.");
  });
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
}

ligar();
renderSugestoes();
carregar()
  .then(aplicarDocumento)
  .catch(() => {
    document.getElementById("atualizado").textContent = "Catálogo indisponível neste aparelho";
    document.getElementById("resumo").textContent = "Abra o Cesta uma vez online para guardar a última coleta.";
    window.__cestaPronto = true;
  });

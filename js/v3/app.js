// Cesta v3 — app enxuto: abre na hora com o início já embutido na página e
// carrega o catálogo completo em segundo plano (trabalhador), sem travar a tela.
import { formatarPreco, rotuloMedida, precoPorBase, dataCurta, textoQuando, fold } from "./nucleo.js";

const VERSAO = "v3.1 · 25/12/2026";
const CHAVE_LISTA = "cesta.v3.lista";
const $ = (id) => document.getElementById(id);
const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date());

const estado = { inicio: null, pronto: false, consulta: "", limite: 30, pedido: 0, aba: "inicio", aberto: new Set(), filtro: null, catalogo: null, modoLojas: "rede", rankTipo: "rede", rankTodos: false, selA: null, selB: null };

function el(tag, attrs = {}, filhos = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const f of [].concat(filhos)) if (f != null && f !== false) n.append(f.nodeType ? f : String(f));
  return n;
}

// ---------- lista (localStorage) ----------
function lerLista() {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_LISTA) || "null");
    if (Array.isArray(v)) return v.filter((i) => i && typeof i.k === "string").map((i) => ({ k: i.k, nome: String(i.nome || ""), qtd: Math.max(1, Math.min(99, Math.round(i.qtd) || 1)) }));
  } catch {}
  // migração da lista da versão clássica (ids "ean:...")
  try {
    const velha = JSON.parse(localStorage.getItem("cesta.lista.v1") || "[]");
    if (Array.isArray(velha) && velha.length) {
      return velha.filter((i) => i && /^ean:/.test(i.id)).map((i) => ({ k: "ean:" + i.id.slice(4).replace(/^0+/, ""), nome: i.nome || "", qtd: Math.max(1, Math.round(i.qtd) || 1) }));
    }
  } catch {}
  return [];
}
function salvarLista(l) {
  try { localStorage.setItem(CHAVE_LISTA, JSON.stringify(l)); } catch {}
  atualizarBadge();
}
function naLista(k) { return lerLista().some((i) => i.k === k); }
function adicionar(k, nome) {
  const l = lerLista();
  const i = l.find((x) => x.k === k);
  if (i) i.qtd = Math.min(99, i.qtd + 1); else l.push({ k, nome, qtd: 1 });
  salvarLista(l);
  avisar("Adicionado à lista: " + nome);
}
function atualizarBadge() {
  const n = lerLista().length;
  const b = $("badge");
  b.textContent = String(n);
  b.hidden = n === 0;
}

let timerAviso = 0;
function avisar(texto) {
  const a = $("aviso");
  a.textContent = texto;
  a.hidden = false;
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => { a.hidden = true; }, 2200);
}

// ---------- apresentação de uma oferta ----------
const TIPO = { site: "site", nota: "nota fiscal", online: "Amazon", encarte: "encarte" };
function linhaLoja(loja) {
  if (!loja) return "";
  return loja[1] ? loja[0] + " · " + loja[1] : loja[0];
}
function origem(loja, dia, ate) {
  const tipo = loja?.[2];
  if (tipo === "encarte") return "encarte" + (ate ? " até " + dataCurta(ate) : "");
  const quando = dia ? textoQuando(dia, hoje) : "";
  return (TIPO[tipo] || "") + (quando ? " · " + quando : "");
}
function idadeClasse(dia) {
  if (!dia) return "";
  const d = Math.round((Date.parse(hoje + "T12:00:00Z") - Date.parse(dia + "T12:00:00Z")) / 86400000);
  return d > 7 ? "velho" : "";
}
function linkMapa(loja) {
  const q = [loja[0], loja[3], loja[1], "Manaus - AM"].filter(Boolean).join(", ");
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
}

// ---------- início (vem embutido no HTML: zero requisição) ----------
function lerInicio() {
  try {
    const t = $("inicio-dados").textContent;
    const v = JSON.parse(t);
    if (v && v.itens) return v;
  } catch {}
  return null;
}

function cartaoEssencial(item, ini) {
  const top = item.top || [];
  const m = top[0];
  const loja = ini.lojas[m.loja];
  // modo: kg = granel (preço já é por kg); un / embalagem-un = por unidade; medida = por kg/L; embalagem = mesmo tamanho
  const modo = item.modo || "embalagem";
  const unid = modo === "kg" ? "/kg" : "";
  const sufixo = modo === "kg" ? "/kg" : (modo === "un" || modo === "embalagem-un") ? "/un" : modo === "medida" ? (item.base === "l" ? "/L" : "/kg") : "";
  const porBase = modo === "un" || modo === "embalagem-un" ? formatarPreco(Math.round(m.cmp)) + "/un" : modo === "medida" ? precoPorBase(m.preco, m.qtd, m.un) : "";
  const outros = top.slice(1).map((o) => {
    const lj = ini.lojas[o.loja];
    return el("li", {}, [el("b", {}, formatarPreco(o.preco)), " ", linhaLoja(lj), el("span", { class: "quando " + idadeClasse(ini.dias[o.dia]) }, " · " + origem(lj, ini.dias[o.dia]))]);
  });
  const amz = item.amazon;
  const dif = amz ? Math.round((amz.cmp / m.cmp - 1) * 100) : null;
  return el("article", { class: "card essencial" }, [
    el("header", {}, [
      el("h2", {}, item.nome),
      el("button", { type: "button", class: "add", "aria-label": "Adicionar " + m.nome + " à lista", onclick: () => adicionar(chaveDoTop(m), m.nome) }, "+ Lista"),
    ]),
    el("p", { class: "preco" }, [formatarPreco(m.preco), el("small", {}, unid)]),
    el("p", { class: "produto" }, [m.nome, porBase ? el("span", { class: "base" }, " · " + porBase) : null]),
    el("p", { class: "loja" }, [el("strong", {}, linhaLoja(loja)), el("span", { class: "quando " + idadeClasse(ini.dias[m.dia]) }, " · " + origem(loja, ini.dias[m.dia]))]),
    outros.length ? el("ul", { class: "outros" }, outros) : null,
    el("p", { class: "rodape-card" }, [
      amz ? el("a", { href: amz.url || "https://www.amazon.com.br/", target: "_blank", rel: "noopener" }, "Amazon " + formatarPreco(amz.preco) + (dif != null ? " (" + (dif > 0 ? "+" : "") + dif + "%)" : "")) : el("span", {}, "Amazon: sem item equivalente"),
      el("span", {}, " · mediana em Manaus " + formatarPreco(item.mediana) + sufixo + " (" + item.amostras + " preços)"),
    ]),
    el("button", { type: "button", class: "ver", onclick: () => buscarAgora(item.nome.replace(/\(.*?\)/g, "").trim()) }, "Ver todos os preços"),
  ]);
}
function chaveDoTop(m) { return m.k || "nome:" + fold(m.nome); }

function renderInicio() {
  const ini = estado.inicio;
  const box = $("essenciais");
  if (!ini) { box.replaceChildren(el("p", { class: "sub" }, "Carregando preços…")); return; }
  box.replaceChildren(...ini.itens.filter((i) => i.top && i.top.length).map((i) => cartaoEssencial(i, ini)));
  const t = ini.totais || {};
  $("sub-inicio").textContent = "Menor preço de cada item básico em Manaus nos últimos 10 dias, com loja, bairro e data. Base: " + (t.produtos || 0).toLocaleString("pt-BR") + " produtos em " + (t.lojas || 0).toLocaleString("pt-BR") + " lojas.";
  $("frescor").textContent = "Preços até " + dataCurta(ini.dados_ate);
}

function renderFontes() {
  const ini = estado.inicio;
  const fmt = (iso) => iso ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Manaus", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)).replace(",", "") : "—";
  const lista = el("ul", { class: "fontes" }, (ini?.fontes || []).map((f) => el("li", {}, [el("strong", {}, f.nome), el("span", {}, " — " + f.tipo + " · " + fmt(f.quando) + (f.itens ? " · " + f.itens.toLocaleString("pt-BR") + " itens" : "") + (f.status && f.status !== "ok" ? " · " + f.status : ""))])));
  $("fontes-lista").replaceChildren(
    lista,
    el("p", { class: "sub" }, "Horários de Manaus (UTC-4). \"Nota fiscal\" é preço pago de verdade em compra registrada na SEFAZ-AM, com a data da nota; \"site\" é o preço anunciado no site do mercado no dia da coleta. Preços abaixo da metade ou acima de 2,5× a mediana do mesmo produto são descartados como erro de nota ou de embalagem (" + (ini?.totais?.outliers || 0) + " nesta coleta). Nenhum preço é estimado."),
    el("p", { class: "sub" }, "Versão do app: " + VERSAO),
  );
}

// ---------- trabalhador (catálogo completo) ----------
const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
const esperando = new Map();
worker.onmessage = (ev) => {
  const m = ev.data;
  if (m.t === "pronto") {
    estado.pronto = true;
    window.__cestaPronto = true;
    if (estado.consulta || estado.filtro) pedirBusca();
    if (estado.aba === "lista") renderLista();
    atualizarBarraFiltro();
    return;
  }
  if (m.t === "erro") {
    $("busca-status").textContent = "Não consegui carregar o catálogo completo: " + m.msg;
    return;
  }
  const cb = esperando.get(m.id);
  if (cb) { esperando.delete(m.id); cb(m); }
};
function pedir(msg) {
  return new Promise((res) => {
    const id = ++estado.pedido;
    esperando.set(id, res);
    worker.postMessage({ ...msg, id, hoje });
  });
}

// ---------- busca ----------
function mostrarVista(qual) {
  for (const v of ["inicio", "busca", "lista"]) $("v-" + v).hidden = v !== qual;
  for (const b of document.querySelectorAll("[data-aba]")) b.toggleAttribute("aria-current", b.dataset.aba === (qual === "busca" ? "inicio" : qual));
}

function buscarAgora(texto) {
  $("q").value = texto;
  estado.consulta = texto;
  estado.limite = 30;
  estado.aba = "inicio";
  $("limpar").hidden = !texto;
  mostrarVista(texto.trim() || estado.filtro ? "busca" : "inicio");
  pedirBusca();
  window.scrollTo({ top: 0 });
}

let ultimaBusca = 0;
async function pedirBusca() {
  const q = estado.consulta.trim();
  const filtro = estado.filtro;
  if (!q && !filtro) { mostrarVista("inicio"); return; }
  mostrarVista("busca");
  if (!estado.pronto) { $("busca-status").textContent = "Carregando o catálogo completo…"; $("resultados").replaceChildren(); return; }
  const meu = ++ultimaBusca;
  const r = await pedir({ t: "busca", q, limite: estado.limite, filtro: filtro ? filtroEnvio(filtro) : null });
  if (meu !== ultimaBusca) return;
  const onde = filtro ? " em " + filtro.rotulo : "";
  if (!q && filtro) {
    $("busca-status").textContent = r.total.toLocaleString("pt-BR") + " produtos com preço" + onde + " · digite um produto para buscar só nesse supermercado";
  } else {
    $("busca-status").textContent = r.total ? r.total.toLocaleString("pt-BR") + (r.total === 1 ? " produto encontrado" : " produtos encontrados") + onde + (filtro ? " · preço nesse supermercado em destaque" : " · menor preço primeiro em cada produto") : "Nada encontrado para \"" + q + "\"" + onde + ". Tente uma palavra só (ex.: \"arroz\")" + (filtro ? " ou volte para todos os supermercados." : ".");
  }
  $("resultados").replaceChildren(...r.itens.map((p) => cartaoProduto(p, r.lojas)));
  $("mais").hidden = r.total <= r.itens.length;
}

function filtroEnvio(f) {
  return f.tipo === "loja" ? { tipo: "loja", li: f.li } : { tipo: "rede", chave: f.chave };
}

function pct(v) {
  return Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
}

function linhaOferta(o, lojas, produto, destaque) {
  const loja = lojas[o[0]];
  const tipo = loja?.[2];
  const acao = tipo === "online" && o[3]
    ? el("a", { href: o[3], target: "_blank", rel: "noopener" }, "abrir")
    : tipo === "nota" || (tipo === "site" && loja[1]) ? el("a", { href: linkMapa(loja), target: "_blank", rel: "noopener", title: loja[3] || "" }, "mapa") : null;
  return el("li", { class: destaque ? "melhor" : "" }, [
    el("b", {}, formatarPreco(o[1])),
    el("span", { class: "onde" }, [linhaLoja(loja), el("span", { class: "quando " + idadeClasse(o[2]) }, " · " + origem(loja, o[2], o[4]))]),
    acao,
  ]);
}

function cartaoProduto(p, lojas) {
  if (estado.filtro && p.filtro) return cartaoProdutoFiltrado(p, lojas);
  const ofertas = p.ofertas;
  const fisicas = ofertas.filter((o) => lojas[o[0]]?.[2] !== "online");
  const melhor = (fisicas[0] || ofertas[0]);
  const loja = lojas[melhor[0]];
  const amz = ofertas.find((o) => lojas[o[0]]?.[2] === "online");
  const aberto = estado.aberto.has(p.k);
  const medida = rotuloMedida(p.qtd, p.un);
  const base = precoPorBase(melhor[1], p.qtd, p.un);
  const resto = ofertas.filter((o) => o !== melhor);
  const visiveis = aberto ? resto : resto.slice(0, 2);
  const maior = ofertas[ofertas.length - 1][1];
  return el("article", { class: "card produto-card" }, [
    el("header", {}, [
      el("div", {}, [el("h2", {}, p.nome), el("p", { class: "meta" }, [p.marca, medida].filter(Boolean).join(" · "))]),
      el("button", { type: "button", class: "add" + (naLista(p.k) ? " ok" : ""), "aria-label": "Adicionar " + p.nome + " à lista", onclick: (e) => { adicionar(p.k, p.nome); e.currentTarget.classList.add("ok"); } }, "+ Lista"),
    ]),
    el("p", { class: "preco" }, [formatarPreco(melhor[1]), base ? el("small", {}, " " + base) : null]),
    el("p", { class: "loja" }, [el("strong", {}, linhaLoja(loja)), el("span", { class: "quando " + idadeClasse(melhor[2]) }, " · " + origem(loja, melhor[2], melhor[4]))]),
    amz && amz !== melhor ? el("p", { class: "amz" }, ["Amazon: ", el("a", { href: amz[3] || "https://www.amazon.com.br/", target: "_blank", rel: "noopener" }, formatarPreco(amz[1])), " (" + Math.round((amz[1] / melhor[1] - 1) * 100) + "% vs. loja física)"]) : null,
    visiveis.length ? el("ul", { class: "ofertas" }, visiveis.map((o) => linhaOferta(o, lojas, p, false))) : null,
    resto.length > 2 ? el("button", { type: "button", class: "ver", onclick: () => { aberto ? estado.aberto.delete(p.k) : estado.aberto.add(p.k); pedirBusca(); } },
      aberto ? "Mostrar menos" : "Ver os " + ofertas.length + " preços (até " + formatarPreco(maior) + ")") : null,
  ]);
}

function cartaoProdutoFiltrado(p, lojas) {
  const f = estado.filtro;
  const aqui = p.filtro.noFiltro;
  const ofertas = p.ofertas;
  const medida = rotuloMedida(p.qtd, p.un);
  if (!aqui) return cartaoProduto({ ...p, filtro: null }, lojas);
  const loja = lojas[aqui[0]];
  const base = precoPorBase(aqui[1], p.qtd, p.un);
  const menorGeral = p.filtro.menorGeral;
  const fora = p.filtro.menorFora;
  let aviso;
  if (menorGeral && menorGeral[1] < aqui[1] && fora) {
    const dif = aqui[1] - fora[1];
    aviso = el("p", { class: "dif-menor" }, ["Mais barato em outro lugar: ", el("b", {}, formatarPreco(fora[1])), " · " + linhaLoja(lojas[fora[0]]) + " — ", el("b", {}, formatarPreco(dif) + " a menos (" + pct((dif / aqui[1]) * 100) + ")")]);
  } else {
    aviso = el("p", { class: "dif-igual" }, "✓ Menor preço de Manaus está aqui");
  }
  const aberto = estado.aberto.has(p.k);
  const resto = ofertas.filter((o) => !(o[0] === aqui[0] && o[1] === aqui[1]));
  const visiveis = aberto ? resto : resto.slice(0, 3);
  return el("article", { class: "card produto-card filtrado" }, [
    el("header", {}, [
      el("div", {}, [el("h2", {}, p.nome), el("p", { class: "meta" }, [p.marca, medida].filter(Boolean).join(" · "))]),
      el("button", { type: "button", class: "add" + (naLista(p.k) ? " ok" : ""), "aria-label": "Adicionar " + p.nome + " à lista", onclick: (e) => { adicionar(p.k, p.nome); e.currentTarget.classList.add("ok"); } }, "+ Lista"),
    ]),
    el("p", { class: "rotulo-aqui" }, "Preço em " + f.rotulo),
    el("p", { class: "preco" }, [formatarPreco(aqui[1]), base ? el("small", {}, " " + base) : null]),
    el("p", { class: "loja" }, [el("strong", {}, linhaLoja(loja)), el("span", { class: "quando " + idadeClasse(aqui[2]) }, " · " + origem(loja, aqui[2], aqui[4]))]),
    aviso,
    resto.length ? el("ul", { class: "ofertas" }, visiveis.map((o) => linhaOferta(o, lojas, p, menorGeral && o[0] === menorGeral[0] && o[1] === menorGeral[1]))) : null,
    resto.length > 3 ? el("button", { type: "button", class: "ver", onclick: () => { aberto ? estado.aberto.delete(p.k) : estado.aberto.add(p.k); pedirBusca(); } },
      aberto ? "Mostrar menos" : "Ver os " + ofertas.length + " preços em Manaus") : null,
  ]);
}

// ---------- filtro por supermercado ----------
async function carregarCatalogo() {
  if (estado.catalogo || !estado.pronto) return estado.catalogo;
  estado.catalogo = await pedir({ t: "lojas" });
  return estado.catalogo;
}

function atualizarBarraFiltro() {
  const f = estado.filtro;
  const b = $("abrir-lojas");
  $("rotulo-filtro").textContent = f ? "Supermercado: " + f.rotulo : "Supermercado: todos";
  b.classList.toggle("ativo", !!f);
  b.disabled = !estado.pronto;
  $("limpar-loja").hidden = !f;
}

function definirFiltro(f) {
  estado.filtro = f;
  estado.limite = 30;
  atualizarBarraFiltro();
  const q = $("q").value.trim();
  estado.consulta = $("q").value;
  if (estado.aba === "lista" && !q) { return; }
  estado.aba = "inicio";
  mostrarVista(q || f ? "busca" : "inicio");
  pedirBusca();
  window.scrollTo({ top: 0 });
}

function renderOpcoesLojas() {
  const box = $("lojas-opcoes");
  const cat = estado.catalogo;
  if (!cat) { box.replaceChildren(el("p", { class: "sub" }, estado.pronto ? "Carregando supermercados…" : "O catálogo ainda está carregando…")); return; }
  const termos = fold($("busca-loja").value).split(/[^a-z0-9]+/).filter(Boolean);
  const casa = (...txts) => { const t = " " + fold(txts.filter(Boolean).join(" ")).replace(/[^a-z0-9]+/g, " ") + " "; return termos.every((q) => t.includes(q)); };
  const atual = estado.filtro;
  const itens = [];
  if (estado.modoLojas === "rede") {
    for (const r of cat.redes) {
      if (!casa(r.nome, r.bairros.join(" "))) continue;
      const sel = atual && atual.tipo === "rede" && atual.chave === r.chave;
      itens.push(el("button", { type: "button", class: "opcao-loja" + (sel ? " sel" : ""), onclick: () => { $("dlg-lojas").close(); definirFiltro({ tipo: "rede", chave: r.chave, rotulo: r.nome + (r.unidades > 1 ? " (rede)" : "") }); } }, [
        el("strong", {}, r.nome),
        el("span", { class: "sub" }, (r.unidades > 1 ? r.unidades + " lojas" : "1 loja") + (r.bairros.length ? " · " + r.bairros.slice(0, 3).join(", ") + (r.bairros.length > 3 ? "…" : "") : "")),
      ]));
    }
  } else {
    for (const u of cat.unidades) {
      const nome = u.bairro ? u.nome + " · " + u.bairro : u.nome;
      if (!casa(nome, u.redeNome, u.endereco)) continue;
      const sel = atual && atual.tipo === "loja" && atual.li === u.li;
      itens.push(el("button", { type: "button", class: "opcao-loja" + (sel ? " sel" : ""), onclick: () => { $("dlg-lojas").close(); definirFiltro({ tipo: "loja", li: u.li, rotulo: nome }); } }, [
        el("strong", {}, u.nome),
        el("span", { class: "sub" }, [u.bairro || (u.tipo === "site" ? "site da rede" : "bairro não informado"), u.endereco ? " · " + u.endereco : ""].join("")),
      ]));
    }
  }
  const total = itens.length;
  box.replaceChildren(...(total ? itens.slice(0, 120) : [el("p", { class: "sub" }, "Nenhum supermercado encontrado.")]));
  if (total > 120) box.append(el("p", { class: "sub" }, "Mostrando 120 de " + total + ". Digite para refinar."));
}

async function abrirLojas() {
  $("dlg-lojas").showModal();
  for (const b of document.querySelectorAll("[data-modo]")) b.setAttribute("aria-pressed", String(b.dataset.modo === estado.modoLojas));
  renderOpcoesLojas();
  await carregarCatalogo();
  renderOpcoesLojas();
  if (window.innerWidth >= 720) $("busca-loja").focus();
}

// ---------- lista ----------
let pedidoLista = 0;
async function renderLista() {
  const box = $("lista");
  const lista = lerLista();
  if (!lista.length) {
    box.replaceChildren(el("div", { class: "vazio" }, [
      el("p", {}, "Sua lista está vazia."),
      el("p", { class: "sub" }, "Busque um produto e toque em \"+ Lista\", ou comece com a cesta básica."),
      el("button", { type: "button", class: "btn", onclick: montarCestaBasica }, "Montar cesta básica"),
    ]));
    return;
  }
  if (!estado.pronto) { box.replaceChildren(el("p", { class: "sub" }, "Calculando com o catálogo completo…")); return; }
  const meu = ++pedidoLista;
  const r = await pedir({ t: "lista", itens: lista, a: estado.selA, b: estado.selB });
  if (meu !== pedidoLista) return;
  const L = r.lojas;
  const nomeLoja = (i) => linhaLoja(L[i]);
  const linhas = r.itens.map((it) => {
    const melhor = (it.ofertas || []).find((o) => L[o[0]]?.[2] !== "online");
    return el("li", { class: "item" }, [
      el("div", { class: "item-txt" }, [
        el("strong", {}, it.nome),
        el("span", { class: "sub" }, it.falta ? "sem preço no catálogo atual" : melhor ? "menor: " + formatarPreco(melhor[1]) + " · " + nomeLoja(melhor[0]) : "só online"),
      ]),
      el("div", { class: "qtd" }, [
        el("button", { type: "button", "aria-label": "Diminuir", onclick: () => mudarQtd(it.k, -1) }, "−"),
        el("span", {}, String(it.qtd)),
        el("button", { type: "button", "aria-label": "Aumentar", onclick: () => mudarQtd(it.k, 1) }, "+"),
      ]),
    ]);
  });
  const partes = [el("ul", { class: "itens" }, linhas)];
  partes.push(el("div", { class: "card resumo" }, [
    el("h2", {}, "Comprando cada item onde é mais barato (cesta mista)"),
    el("p", { class: "preco" }, formatarPreco(r.separado)),
    el("p", { class: "sub" }, (r.total - r.semPreco) + " de " + r.total + " itens com preço em lojas físicas." + (r.equiv ? " Inclui o mesmo produto em outras embalagens de cadastro (mesma marca e tamanho)." : "")),
  ]));
  const v = r.v31;
  if (v && v.a) {
    partes.push(cartaoRanking(r));
    partes.push(cartaoComparativo(r));
  }
  const bairros = (filiais) => [...new Set(filiais.map((i) => L[i]?.[1]).filter(Boolean))];
  const itensTxt = (n) => n + (n === 1 ? " item" : " itens");
  if (r.par && lista.length > 1) {
    const p = r.par;
    const deA = p.divisao.filter((d) => d.grupo === p.a).length;
    const deB = p.divisao.filter((d) => d.grupo === p.b).length;
    const nomes = new Map(r.itens.map((i) => [i.k, i.nome]));
    partes.push(el("div", { class: "card resumo" }, [
      el("h2", {}, "Dividindo em 2 mercados"),
      el("p", { class: "preco" }, formatarPreco(p.total)),
      el("p", { class: "loja" }, [el("strong", {}, p.nomeA), " (" + itensTxt(deA) + ") + ", el("strong", {}, p.nomeB), " (" + itensTxt(deB) + ") · " + p.cobertos + " de " + r.total + " itens"]),
      el("ul", { class: "outros" }, p.divisao.filter((d) => d.grupo != null).map((d) => el("li", {}, [el("b", {}, formatarPreco(d.preco)), " " + (nomes.get(d.k) || "") + " → " + linhaLoja(L[d.filial])]))),
    ]));
  }
  partes.push(el("div", { class: "acoes-lista" }, [
    el("a", { class: "btn", href: "https://wa.me/?text=" + encodeURIComponent(textoLista(r)), target: "_blank", rel: "noopener" }, "Enviar no WhatsApp"),
    el("button", { type: "button", class: "btn-sec", onclick: () => { if (confirm("Limpar a lista?")) { salvarLista([]); estado.selA = null; estado.selB = null; renderLista(); } } }, "Limpar lista"),
  ]));
  box.replaceChildren(...partes);
}

function nomeSel(sel, v, L) {
  if (!sel) return "";
  const lista = sel.tipo === "rede" ? v.opcoes.redes : v.opcoes.lojas;
  const o = lista.find((x) => x.id === sel.id);
  if (!o) return "";
  return sel.tipo === "loja" && o.bairro ? o.nome + " · " + o.bairro : o.nome + (sel.tipo === "rede" ? "" : "");
}
function mesmoSel(x, y) { return !!x && !!y && x.tipo === y.tipo && x.id === y.id; }
function reais(c) { return formatarPreco(Math.round(c)); }
function indiceTxt(i) { return i == null ? "—" : Math.round(i * 100) + "%"; }

function cartaoRanking(r) {
  const v = r.v31;
  const tipo = estado.rankTipo;
  const todas = tipo === "loja" ? v.rkLoja : v.rkRede;
  const n = tipo === "loja" ? v.nLoja : v.nRede;
  const mostrar = estado.rankTodos ? todas : todas.slice(0, 6);
  const itensDe = (c) => c + " de " + r.total + (r.total === 1 ? " item" : " itens");
  const linhas = mostrar.map((l, i) => {
    const sel = { tipo: l.tipo, id: l.id };
    const escolhida = mesmoSel(sel, v.a);
    const nome = l.tipo === "loja" && l.bairro ? l.nome + " · " + l.bairro : l.nome;
    const vsMed = l.economiaMedianaPct;
    const partesMed = vsMed == null ? "" : vsMed >= 0.05 ? pct(vsMed) + " abaixo da mediana" : vsMed <= -0.05 ? pct(vsMed) + " acima da mediana" : "na mediana";
    return el("li", { class: "rank-linha" + (escolhida ? " escolhida" : "") }, [
      el("button", { type: "button", class: "rank-btn", "aria-pressed": String(escolhida), onclick: () => { estado.selA = sel; if (mesmoSel(estado.selB, sel)) estado.selB = null; renderLista(); document.getElementById("comparativo")?.scrollIntoView({ behavior: "smooth", block: "start" }); } }, [
        el("span", { class: "rank-pos" }, String(i + 1)),
        el("span", { class: "rank-corpo" }, [
          el("span", { class: "rank-nome" }, [el("strong", {}, nome),
            l.seloMedia ? el("span", { class: "selo selo-media" }, "Mais barato na média") : null,
            l.seloCobertura && !l.seloMedia ? el("span", { class: "selo selo-cob" }, "Melhor cobertura") : null,
            l.seloCobertura && l.seloMedia ? el("span", { class: "selo selo-cob" }, "Melhor cobertura") : null,
            escolhida ? el("span", { class: "selo selo-sel" }, "Escolhido") : null]),
          el("span", { class: "rank-det" }, "tem " + itensDe(l.cobertos) + " · índice " + indiceTxt(l.indice) + " da mediana de Manaus" + (partesMed ? " (" + partesMed + ")" : "")),
          l.maisCara && l.economiaMaisCara > 0 ? el("span", { class: "rank-det" }, "Nos " + l.maisCara.comuns + " itens em comum, " + reais(l.economiaMaisCara) + " (" + pct(l.economiaMaisCaraPct) + ") a menos que " + l.maisCara.nome + (l.maisCara.bairro ? " · " + l.maisCara.bairro : "") + ", a mais cara com a mesma cobertura") : null,
        ]),
        el("span", { class: "rank-total" }, [el("b", {}, reais(l.total)), el("small", {}, l.cobertos < r.total ? "só esses itens" : "lista toda")]),
      ]),
    ]);
  });
  return el("section", { class: "card ranking", id: "ranking-lojas" }, [
    el("h2", {}, "Onde sua lista sai mais barata"),
    el("p", { class: "sub" }, "Supermercados ordenados por cobertura (quem tem mais itens da lista vem primeiro) e, dentro da mesma cobertura, pelo preço médio em relação à mediana de Manaus. Toque em um para comparar."),
    el("div", { class: "modos", role: "group", "aria-label": "Ranking por rede ou por loja" }, [
      el("button", { type: "button", "aria-pressed": String(tipo === "rede"), onclick: () => { estado.rankTipo = "rede"; estado.rankTodos = false; renderLista(); } }, "Por rede (" + v.nRede + ")"),
      el("button", { type: "button", "aria-pressed": String(tipo === "loja"), onclick: () => { estado.rankTipo = "loja"; estado.rankTodos = false; renderLista(); } }, "Por loja (" + v.nLoja + ")"),
    ]),
    el("ol", { class: "rank-lista" }, linhas),
    n > 6 ? el("button", { type: "button", class: "ver", onclick: () => { estado.rankTodos = !estado.rankTodos; renderLista(); } }, estado.rankTodos ? "Mostrar menos" : "Ver mais (" + todas.length + (n > todas.length ? " de " + n : "") + ")") : null,
  ]);
}

function seletor(id, rotulo, atual, v, excluir, aoMudar) {
  const opt = (o, tipo) => {
    const val = tipo + "|" + o.id;
    const nome = tipo === "loja" && o.bairro ? o.nome + " · " + o.bairro : o.nome;
    return el("option", { value: val, selected: atual && atual.tipo === tipo && atual.id === o.id }, nome + " (" + o.cobertos + "/" + v.cmp.total + ")");
  };
  const s = el("select", { id, class: "seletor", onchange: (e) => { const [tipo, idv] = e.target.value.split("|"); aoMudar(e.target.value ? { tipo, id: tipo === "loja" ? Number(idv) : idv } : null); } }, [
    el("optgroup", { label: "Redes" }, v.opcoes.redes.filter((o) => !(excluir && excluir.tipo === "rede" && excluir.id === o.id)).map((o) => opt(o, "rede"))),
    el("optgroup", { label: "Lojas (unidades)" }, v.opcoes.lojas.filter((o) => !(excluir && excluir.tipo === "loja" && excluir.id === o.id)).map((o) => opt(o, "loja"))),
  ]);
  return el("label", { class: "campo-sel", for: id }, [el("span", {}, rotulo), s]);
}

function cartaoComparativo(r) {
  const v = r.v31;
  const c = v.cmp;
  const L = r.lojas;
  const nomeA = nomeSel(v.a, v, L);
  const nomeB = v.b ? nomeSel(v.b, v, L) : "";
  const faltam = (lado) => c.linhas.filter((ln) => !ln[lado]).map((ln) => v.nomes[ln.pos]);
  const faltamA = faltam("a"), faltamB = faltam("b");
  const aviso = (nomes, nome) => nomes.length ? el("p", { class: "aviso-falta" }, "Sem oferta registrada em " + nome + " (" + nomes.length + "): " + nomes.slice(0, 4).join(", ") + (nomes.length > 4 ? " e mais " + (nomes.length - 4) : "")) : null;
  const blocos = [
    el("div", { class: "cmp-lado lado-a" }, [
      el("span", { class: "cmp-rot" }, "Supermercado A"),
      el("strong", {}, nomeA),
      el("p", { class: "preco" }, reais(c.totalA)),
      el("p", { class: "sub" }, "tem " + c.cobA + " de " + c.total + " itens"),
      aviso(faltamA, nomeA),
    ]),
  ];
  if (v.b) blocos.push(el("div", { class: "cmp-lado lado-b" }, [
    el("span", { class: "cmp-rot" }, "Supermercado B"),
    el("strong", {}, nomeB),
    el("p", { class: "preco" }, reais(c.totalB)),
    el("p", { class: "sub" }, "tem " + c.cobB + " de " + c.total + " itens"),
    aviso(faltamB, nomeB),
  ]));
  blocos.push(el("div", { class: "cmp-lado lado-m" }, [
    el("span", { class: "cmp-rot" }, "Cesta mista"),
    el("strong", {}, "Menor preço item a item"),
    el("p", { class: "preco" }, reais(r.separado)),
    el("p", { class: "sub" }, c.comPreco + " de " + c.total + " itens com preço"),
  ]));

  const frases = [];
  if (v.b && c.comuns) {
    if (c.economia > 0) frases.push(el("p", { class: "frase economia" }, ["Economia de ", el("b", {}, reais(c.economia) + " (" + pct(c.economiaPct) + ")"), " escolhendo ", el("b", {}, nomeA), " em vez de ", el("b", {}, nomeB), c.cobA !== c.cobB || c.comuns < Math.max(c.cobA, c.cobB) ? " (nos " + c.comuns + " itens que os dois têm)" : ""]));
    else if (c.economia < 0) frases.push(el("p", { class: "frase economia ruim" }, [el("b", {}, nomeB), " sai ", el("b", {}, reais(-c.economia) + " (" + pct(((-c.economia) / c.totalAComuns) * 100) + ")"), " mais barato que ", el("b", {}, nomeA), " (nos " + c.comuns + " itens que os dois têm)"]));
    else frases.push(el("p", { class: "frase economia" }, [el("b", {}, nomeA), " e ", el("b", {}, nomeB), " custam o mesmo nos " + c.comuns + " itens que os dois têm"]));
    frases.push(el("p", { class: "sub" }, nomeA + " vence em " + c.venceA + ", " + nomeB + " vence em " + c.venceB + (c.empate ? ", empate em " + c.empate : "") + " dos " + c.comuns + " itens em comum."));
  } else if (v.b) {
    frases.push(el("p", { class: "frase" }, "Os dois supermercados não têm itens em comum da sua lista; compare cada um com a cesta mista."));
  }
  if (c.cobA) {
    const cv = c.convenienciaA;
    frases.push(el("p", { class: "frase conveniencia" }, cv > 0
      ? ["Custo da conveniência de comprar tudo em ", el("b", {}, nomeA), ": ", el("b", {}, reais(cv) + (c.convenienciaAPct != null ? " (" + pct(c.convenienciaAPct) + ")" : "")), " a mais que a cesta mista nos " + c.cobA + " itens que ele tem (" + reais(c.totalA) + " contra " + reais(c.mistaA) + ")."]
      : [el("b", {}, nomeA), " iguala a cesta mista nos " + c.cobA + " itens que ele tem."]));
  }

  const cel = (valor, classe) => el("td", { class: classe || "" }, valor == null ? el("span", { class: "sem" }, "sem oferta") : reais(valor));
  const tabela = el("table", { class: "cmp-tab" }, [
    el("thead", {}, el("tr", {}, [el("th", {}, "Item"), el("th", {}, "A · " + nomeA), v.b ? el("th", {}, "B · " + nomeB) : null, el("th", {}, "Menor em Manaus")])),
    el("tbody", {}, c.linhas.map((ln) => {
      const menorA = ln.a && ln.menor != null && ln.a.preco <= ln.menor;
      return el("tr", {}, [
        el("td", { class: "cmp-item" }, [v.nomes[ln.pos], ln.qtd > 1 ? el("span", { class: "sub" }, " ×" + ln.qtd) : null]),
        cel(ln.a ? ln.a.preco * ln.qtd : null, ln.vencedor === "a" || ln.vencedor === "empate" ? "vence" : ""),
        v.b ? cel(ln.b ? ln.b.preco * ln.qtd : null, ln.vencedor === "b" || ln.vencedor === "empate" ? "vence" : "") : null,
        el("td", { class: menorA ? "menor aqui" : "menor" }, ln.menor == null ? el("span", { class: "sem" }, "—") : [reais(ln.menor * ln.qtd), ln.menorLoja != null ? el("small", {}, linhaLoja(L[ln.menorLoja])) : null]),
      ]);
    })),
  ]);
  return el("section", { class: "card comparativo", id: "comparativo" }, [
    el("h2", {}, "Comparar supermercados"),
    el("div", { class: "seletores" }, [
      seletor("sel-a", "Comprar tudo em:", v.a, v, null, (s) => { estado.selA = s; if (mesmoSel(estado.selB, s)) estado.selB = null; renderLista(); }),
      seletor("sel-b", "Comparar com:", v.b, v, v.a, (s) => { estado.selB = s; renderLista(); }),
    ]),
    el("div", { class: "cmp-lados" }, blocos),
    ...frases,
    el("div", { class: "tab-wrap" }, tabela),
    el("p", { class: "sub legenda" }, "Verde = menor preço entre A e B naquele item. Totais consideram a quantidade de cada item."),
  ]);
}

function textoLista(r) {
  const L = r.lojas;
  const linhas = r.itens.map((i) => {
    const m = (i.ofertas || []).find((o) => L[o[0]]?.[2] !== "online");
    return "• " + i.qtd + "× " + i.nome + (m ? " — " + formatarPreco(m[1]) + " (" + linhaLoja(L[m[0]]) + ")" : "");
  });
  return "Minha lista (Cesta, preços de Manaus):\n" + linhas.join("\n") + "\nTotal no mais barato: " + formatarPreco(r.separado);
}
function mudarQtd(k, d) {
  const l = lerLista();
  const i = l.find((x) => x.k === k);
  if (!i) return;
  i.qtd += d;
  salvarLista(i.qtd <= 0 ? l.filter((x) => x.k !== k) : l);
  renderLista();
}
function montarCestaBasica() {
  const ini = estado.inicio;
  if (!ini) return;
  const l = lerLista();
  for (const it of ini.itens) {
    // produto representativo (marca presente em mais mercados) facilita achar um mercado com tudo
    const m = it.rep || it.top?.[0];
    if (!m) continue;
    const k = m.k || chaveDoTop(m);
    if (!l.some((x) => x.k === k)) l.push({ k, nome: m.nome, qtd: 1 });
  }
  salvarLista(l);
  renderLista();
}

// ---------- navegação ----------
function irPara(aba) {
  estado.aba = aba;
  if (aba === "lista") { mostrarVista("lista"); renderLista(); }
  else { estado.consulta = $("q").value; mostrarVista(estado.consulta.trim() || estado.filtro ? "busca" : "inicio"); if (estado.filtro) pedirBusca(); }
  window.scrollTo({ top: 0 });
}

function ligar() {
  let timer = 0;
  $("q").addEventListener("input", () => {
    clearTimeout(timer);
    $("limpar").hidden = !$("q").value;
    timer = setTimeout(() => { estado.consulta = $("q").value; estado.limite = 30; estado.aba = "inicio"; mostrarVista(estado.consulta.trim() || estado.filtro ? "busca" : "inicio"); pedirBusca(); }, 90);
  });
  $("form-busca").addEventListener("submit", (e) => { e.preventDefault(); $("q").blur(); });
  $("limpar").addEventListener("click", () => { buscarAgora(""); $("q").focus(); });
  $("abrir-lojas").addEventListener("click", abrirLojas);
  $("limpar-loja").addEventListener("click", () => definirFiltro(null));
  $("busca-loja").addEventListener("input", renderOpcoesLojas);
  for (const b of document.querySelectorAll("[data-modo]")) b.addEventListener("click", () => {
    estado.modoLojas = b.dataset.modo;
    for (const x of document.querySelectorAll("[data-modo]")) x.setAttribute("aria-pressed", String(x === b));
    renderOpcoesLojas();
  });
  $("dlg-lojas").addEventListener("close", () => { if ($("dlg-lojas").returnValue === "todos" && estado.filtro) definirFiltro(null); $("dlg-lojas").returnValue = ""; });
  $("mais").addEventListener("click", () => { estado.limite += 30; pedirBusca(); });
  for (const b of document.querySelectorAll("[data-aba]")) b.addEventListener("click", () => irPara(b.dataset.aba));
  const abrirFontes = () => { renderFontes(); $("fontes").showModal(); };
  $("frescor").addEventListener("click", abrirFontes);
  $("abrir-fontes").addEventListener("click", abrirFontes);
}

estado.inicio = lerInicio();
$("versao").textContent = VERSAO;
ligar();
atualizarBarraFiltro();
renderInicio();
atualizarBadge();
window.__cestaUtilMs = Math.round(performance.now());
if (!estado.inicio) {
  fetch("data/v3/inicio.json").then((r) => r.json()).then((v) => { estado.inicio = v; renderInicio(); }).catch(() => {});
}
if ("serviceWorker" in navigator && location.protocol === "https:") {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

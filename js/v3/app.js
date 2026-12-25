// Cesta v3 — app enxuto: abre na hora com o início já embutido na página e
// carrega o catálogo completo em segundo plano (trabalhador), sem travar a tela.
import { formatarPreco, rotuloMedida, precoPorBase, dataCurta, textoQuando, fold } from "./nucleo.js";

const VERSAO = "v3.0 · 25/12/2026";
const CHAVE_LISTA = "cesta.v3.lista";
const $ = (id) => document.getElementById(id);
const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date());

const estado = { inicio: null, pronto: false, consulta: "", limite: 30, pedido: 0, aba: "inicio", aberto: new Set() };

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
    if (estado.consulta) pedirBusca();
    if (estado.aba === "lista") renderLista();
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
  mostrarVista(texto.trim() ? "busca" : "inicio");
  pedirBusca();
  window.scrollTo({ top: 0 });
}

let ultimaBusca = 0;
async function pedirBusca() {
  const q = estado.consulta.trim();
  if (!q) { mostrarVista("inicio"); return; }
  if (!estado.pronto) { $("busca-status").textContent = "Carregando o catálogo completo…"; $("resultados").replaceChildren(); return; }
  const meu = ++ultimaBusca;
  const r = await pedir({ t: "busca", q, limite: estado.limite });
  if (meu !== ultimaBusca) return;
  $("busca-status").textContent = r.total ? r.total.toLocaleString("pt-BR") + (r.total === 1 ? " produto encontrado" : " produtos encontrados") + " · menor preço primeiro em cada produto" : "Nada encontrado para \"" + q + "\". Tente uma palavra só (ex.: \"arroz\").";
  $("resultados").replaceChildren(...r.itens.map((p) => cartaoProduto(p, r.lojas)));
  $("mais").hidden = r.total <= r.itens.length;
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

// ---------- lista ----------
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
  const r = await pedir({ t: "lista", itens: lista });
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
    el("h2", {}, "Comprando cada item onde é mais barato"),
    el("p", { class: "preco" }, formatarPreco(r.separado)),
    el("p", { class: "sub" }, (r.total - r.semPreco) + " de " + r.total + " itens com preço em lojas físicas." + (r.equiv ? " Inclui o mesmo produto em outras embalagens de cadastro (mesma marca e tamanho)." : "")),
  ]));
  const bairros = (filiais) => [...new Set(filiais.map((i) => L[i]?.[1]).filter(Boolean))];
  const itensTxt = (n) => n + (n === 1 ? " item" : " itens");
  if (r.unica.length) {
    const u = r.unica[0];
    const bs = bairros(u.filiais);
    partes.push(el("div", { class: "card resumo destaque" }, [
      el("h2", {}, "Melhor mercado único"),
      el("p", { class: "preco" }, formatarPreco(u.total)),
      el("p", { class: "loja" }, [el("strong", {}, u.nome), " · tem " + u.cobertos + " de " + r.total + " itens" + (u.cobertos < r.total ? " (sem preço registrado dos demais)" : "")]),
      bs.length ? el("p", { class: "sub" }, "Preços vistos nas lojas de: " + bs.join(", ")) : null,
      r.unica.length > 1 ? el("ul", { class: "outros" }, r.unica.slice(1, 4).map((x) => el("li", {}, [el("b", {}, formatarPreco(x.total)), " " + x.nome + " · " + x.cobertos + "/" + r.total + " itens"]))) : null,
    ]));
  }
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
    el("button", { type: "button", class: "btn-sec", onclick: () => { if (confirm("Limpar a lista?")) { salvarLista([]); renderLista(); } } }, "Limpar lista"),
  ]));
  box.replaceChildren(...partes);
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
  else { estado.consulta = $("q").value; mostrarVista(estado.consulta.trim() ? "busca" : "inicio"); }
  window.scrollTo({ top: 0 });
}

function ligar() {
  let timer = 0;
  $("q").addEventListener("input", () => {
    clearTimeout(timer);
    $("limpar").hidden = !$("q").value;
    timer = setTimeout(() => { estado.consulta = $("q").value; estado.limite = 30; estado.aba = "inicio"; mostrarVista(estado.consulta.trim() ? "busca" : "inicio"); pedirBusca(); }, 90);
  });
  $("form-busca").addEventListener("submit", (e) => { e.preventDefault(); $("q").blur(); });
  $("limpar").addEventListener("click", () => { buscarAgora(""); $("q").focus(); });
  $("mais").addEventListener("click", () => { estado.limite += 30; pedirBusca(); });
  for (const b of document.querySelectorAll("[data-aba]")) b.addEventListener("click", () => irPara(b.dataset.aba));
  const abrirFontes = () => { renderFontes(); $("fontes").showModal(); };
  $("frescor").addEventListener("click", abrirFontes);
  $("abrir-fontes").addEventListener("click", abrirFontes);
}

estado.inicio = lerInicio();
$("versao").textContent = VERSAO;
ligar();
renderInicio();
atualizarBadge();
window.__cestaUtilMs = Math.round(performance.now());
if (!estado.inicio) {
  fetch("data/v3/inicio.json").then((r) => r.json()).then((v) => { estado.inicio = v; renderInicio(); }).catch(() => {});
}
if ("serviceWorker" in navigator && location.protocol === "https:") {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

// Cesta v3 — app enxuto: abre na hora com o início já embutido na página e
// carrega o catálogo completo em segundo plano (trabalhador), sem travar a tela.
import { limiteDeIdade, TEXTO_PRAZO, formatarPreco, textoMedida, precoPorBase, dataCurta, textoQuando, idadeDias, idadeTexto, fold, redeDaLoja } from "./nucleo.js";
import { marcaDoMercado } from "../comum/emblema.js";
import {
  alternarFavorito, apagarLocalizacao, chaveDaClassica, comDistancia, copiarTexto, ehFavorito, gravarJson, importarFavoritos, lerFavoritos, lerJson, lerLocalizacao,
  ligarInstalacao, ligarTema, pedirLocalizacao, textoKm,
} from "./aparelho.js";
import { abrirFicha } from "./ficha.js";
import { compararMercado, opcoesMercados, selecionarMercado, textoDiferenca, textoItens } from "./mercado-lista.js";
import { carregarOfertas, renderMercados, renderOfertas } from "./telas.js";
import { el, pintar, iconeGrupo, semMovimento } from "./tela.js";

/** A montagem escreve a versão de versao.json no rodapé; o resto do app lê de lá. */
const VERSAO = document.getElementById("versao").textContent;
const CHAVE_LISTA = "cesta.v3.lista";
const CHAVE_IMPORTADOS = "cesta.v3.importados";
const $ = (id) => document.getElementById(id);
const diaDeHoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date());
let hoje = diaDeHoje();

const estado = { inicio: null, erroInicio: false, pronto: false, erro: "", consulta: "", limite: 30, pedido: 0, aba: "inicio", aberto: new Set(), filtro: null, catalogo: null, modoLojas: "rede", rankTipo: "rede", rankTodos: false, selA: null, selB: null, antigos: false, so: { promo: false, favoritos: false, gluten: false, leite: false }, ordem: "", distancias: null, ofertas: { aba: "quedas", soLista: false, limite: 30 }, compra: false };

// ---------- lista (localStorage) ----------
const qtdValida = (q) => Math.max(1, Math.min(99, Math.round(q) || 1));
function lerLista() {
  const v = lerJson(CHAVE_LISTA);
  return Array.isArray(v) ? v.filter((i) => i && typeof i.k === "string").map((i) => ({ k: i.k, nome: String(i.nome || ""), qtd: qtdValida(i.qtd), ...(i.ok ? { ok: true } : {}) })) : [];
}
function salvarLista(l) {
  if (!gravarJson(CHAVE_LISTA, l)) avisar("Não consegui guardar a lista neste aparelho.");
  atualizarBotoes();
}

/**
 * Traz os itens novos da lista da clássica. Cada um entra uma vez só: o que for
 * retirado aqui não volta. Devolve quantos entraram.
 */
function importarDaClassica() {
  const velha = lerJson("cesta.lista.v1");
  if (!Array.isArray(velha) || !velha.length) return 0;
  const jaVistos = new Set(lerJson(CHAVE_IMPORTADOS) || []);
  const lista = lerLista();
  let novos = 0, semNome = 0;
  for (const i of velha) {
    if (!i || typeof i.id !== "string" || jaVistos.has(i.id)) continue;
    const k = chaveDaClassica(i);
    if (!k) { semNome += 1; continue; }
    jaVistos.add(i.id);
    if (lista.some((x) => x.k === k)) continue;
    lista.push({ k, nome: String(i.nome || ""), qtd: qtdValida(i.qtd) });
    novos += 1;
  }
  if (novos) salvarLista(lista);
  gravarJson(CHAVE_IMPORTADOS, [...jaVistos]);
  if (semNome) avisar(semNome + (semNome === 1 ? " item antigo sem nome não pôde ser trazido." : " itens antigos sem nome não puderam ser trazidos."));
  return novos;
}

function qtdNaLista(k) { return lerLista().find((i) => i.k === k)?.qtd || 0; }
function adicionar(k, nome) {
  const l = lerLista();
  const i = l.find((x) => x.k === k);
  if (i) i.qtd = Math.min(99, i.qtd + 1); else l.push({ k, nome, qtd: 1 });
  salvarLista(l);
  avisar(i ? nome + ": " + i.qtd + " na lista" : "Adicionado à lista: " + nome);
}
/** O mesmo botão no início e na busca: "+ Lista" ou "✓ Na lista · 2". */
function vestirBotao(b) {
  const n = qtdNaLista(b.dataset.add);
  const nome = b.dataset.nome;
  b.classList.toggle("ok", n > 0);
  const texto = n ? "✓ Na lista · " + n : "+ Lista";
  if (b.textContent !== texto) b.textContent = texto;
  b.setAttribute("aria-label", n ? "Adicionar mais um " + nome + ". Na lista: " + n : "Adicionar " + nome + " à lista");
  return b;
}
function botaoAdicionar(k, nome) {
  return vestirBotao(el("button", { type: "button", class: "add", "data-add": k, "data-nome": nome, onclick: () => adicionar(k, nome) }));
}
/** Estrela de favorito, igual na busca, na ficha e em Ofertas. */
function vestirEstrela(b) {
  const sim = ehFavorito(b.dataset.fav);
  b.setAttribute("aria-pressed", String(sim));
  b.setAttribute("aria-label", (sim ? "Tirar dos favoritos: " : "Marcar como favorito: ") + b.dataset.nome);
  const t = sim ? "★" : "☆";
  if (b.textContent !== t) b.textContent = t;
  return b;
}
function botaoFavorito(k, nome, preco) {
  return vestirEstrela(el("button", { type: "button", class: "estrela", "data-fav": k, "data-nome": nome, onclick: () => {
    const entrou = alternarFavorito(k, nome, preco);
    for (const b of document.querySelectorAll("[data-fav]")) vestirEstrela(b);
    avisar(entrou ? "Nos favoritos: " + nome : "Fora dos favoritos: " + nome);
    if (estado.aba === "ofertas" && estado.ofertas.aba === "favoritos") mostrarOfertas();
    if (estado.so.favoritos && estado.aba === "inicio") pedirBusca();
  } }));
}
let contagemAnterior = null;
function atualizarBotoes() {
  for (const b of document.querySelectorAll("[data-add]")) vestirBotao(b);
  const n = lerLista().length;
  const b = $("badge");
  b.textContent = String(n);
  b.hidden = n === 0;
  if (contagemAnterior != null && n > contagemAnterior) { b.classList.remove("pulo"); void b.offsetWidth; b.classList.add("pulo"); }
  contagemAnterior = n;
}

let timerAviso = 0;
/** Aviso no rodapé. Com `acao`, mostra um botão por 6 segundos. */
function avisar(texto, acao = null) {
  const a = $("aviso");
  // Com uma folha aberta, o aviso precisa estar dentro dela para aparecer por cima.
  (document.querySelector("dialog[open]") || document.body).append(a);
  a.replaceChildren(el("span", {}, texto));
  if (acao) a.append(el("button", { type: "button", class: "aviso-acao", onclick: () => { a.hidden = true; acao.fazer(); } }, acao.texto));
  a.hidden = false;
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => { a.hidden = true; }, acao ? 6000 : 2600);
}

// ---------- apresentação de uma oferta ----------
const TIPO = { site: "site", nota: "nota fiscal", online: "online", encarte: "encarte" };
const siteDaRede = (loja) => loja?.[2] === "site" && !loja[1];
function linhaLoja(loja) {
  if (!loja) return "";
  return loja[1] ? loja[0] + " · " + loja[1] : loja[0];
}
/** semanal: nota dos dados abertos da SEFAZ, que tem prazo próprio. */
function velho(dia, semanal = false) {
  const d = dia ? idadeDias(dia, hoje) : null;
  return d == null || d > limiteDeIdade(semanal);
}
/** Origem com a cor da função e a data: "nota fiscal · 20/12". Sem data ou fora do prazo, em alerta. */
function origem(loja, dia, ate, semanal) {
  const tipo = loja?.[2] || "";
  const nome = siteDaRede(loja) ? "site da rede" : TIPO[tipo] || "";
  const quando = !dia ? "data não informada" : (velho(dia, semanal) ? "preço antigo, " + dataCurta(dia) : textoQuando(dia, hoje));
  return el("span", { class: "quando" }, [" ", el("span", { class: "origem o-" + tipo }, nome), " ",
    el("span", { class: velho(dia, semanal) ? "velho" : "" }, quando), tipo === "encarte" && ate ? " · vale até " + dataCurta(ate) : ""]);
}
function selosEncartes(o) {
  const selos = String(o?.[8] || "").split(" · ").filter(Boolean);
  const unidades = o?.[9] || "";
  const cond = o?.[10] || "";
  if (!selos.length && !unidades && !cond) return null;
  return el("span", { class: "quando selos-encarte" }, [
    ...selos.map((s) => el("span", { class: "selo selo-encarte" }, s)),
    unidades ? " · " + unidades : "",
    cond ? " · " + cond : "",
  ]);
}
function emblema(loja) {
  const rede = redeDaLoja(loja?.[0] || "");
  const m = marcaDoMercado({ id: loja?.[2] === "online" ? "amazon" : rede.chave === "n:patio gourmet" || rede.chave.startsWith("r:") ? rede.chave.slice(2).replace(/ /g, "_") : "", nome: rede.nome });
  return el("span", { class: "emblema", "aria-hidden": "true", style: "--cor:" + m.cor }, m.letras);
}
function lojaComOrigem(loja, dia, ate, semanal) {
  return [emblema(loja), el("span", { class: "loja-txt" }, [el("strong", {}, linhaLoja(loja)), origem(loja, dia, ate, semanal)])];
}
/** Aviso de preço em dúvida: poucas redes e valores muito distantes. */
const avisoDuvida = (ex) => (ex?.d ? el("p", { class: "duvida" }, "Preços muito diferentes entre as lojas: confira a embalagem.") : null);
/** "menor entre N lojas com nota na semana", só quando o preço em destaque é dessas notas. */
const entreLojas = (o, ex) => (o[6] && ex?.n > 1 ? el("p", { class: "meta" }, "Menor entre " + ex.n + " lojas com nota na semana.") : null);
const precoCheio = (o) => (o[7] ? el("small", {}, [" ", el("s", { "aria-label": "preço anterior no site" }, formatarPreco(o[7]))]) : null);
function linkMapa(loja) {
  const q = [loja[0], loja[3], loja[1], "Manaus - AM"].filter(Boolean).join(", ");
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
}
function periodo(de, ate) {
  if (!de) return "";
  return de === ate ? "Preços de " + dataCurta(de) : "Preços de " + dataCurta(de) + " a " + dataCurta(ate);
}

// ---------- espera e erro ----------
function esqueletos(n = 3) {
  return Array.from({ length: n }, (_, i) => el("div", { class: "card esqueleto", "aria-hidden": "true", "data-k": "esq" + i }, [el("i", {}), el("i", {}), el("i", {})]));
}
function cartaoErro(tentar, texto = "Não consegui carregar os preços. Confira a internet e tente de novo.") {
  return el("div", { class: "card erro", role: "alert", "data-k": "erro" }, [
    el("h2", {}, "Os preços não abriram"),
    el("p", {}, texto),
    el("button", { type: "button", class: "btn", onclick: tentar }, "Tentar de novo"),
  ]);
}
const TEXTO_VERSAO = "O app foi atualizado enquanto estava aberto. Toque para abrir a versão nova.";
function erroCatalogo() {
  return estado.erro === "versao" ? cartaoErro(() => location.reload(), TEXTO_VERSAO) : cartaoErro(tentarDeNovo);
}
function tentarDeNovo() {
  iniciarTrabalhador();
  if (!estado.inicio) buscarInicio();
  redesenhar();
}

// ---------- início (vem embutido no HTML: zero requisição) ----------
function lerInicio() {
  try {
    const v = JSON.parse($("inicio-dados").textContent);
    if (v && v.itens) return v;
  } catch {}
  return null;
}
async function buscarInicio() {
  estado.erroInicio = false;
  renderInicio();
  try {
    const r = await fetch("data/v3/inicio.json");
    if (!r.ok) throw new Error("resposta " + r.status);
    const v = await r.json();
    if (!Array.isArray(v?.itens)) throw new Error("formato");
    estado.inicio = v;
  } catch { estado.erroInicio = true; }
  renderInicio();
}

/** Preço do início ainda dentro do prazo hoje (a página pode ter sido montada há dias). */
const ehSemanal = (o, ini) => (ini.semanais || []).includes(o.dia);
function topoValido(o, ini) {
  return Boolean(o) && !velho(ini.dias[o.dia], ehSemanal(o, ini)) && !(o.ate && o.ate < hoje);
}

function cartaoEssencial(item, ini) {
  const top = (item.top || []).filter((o) => topoValido(o, ini));
  const verTodos = el("button", { type: "button", class: "ver", onclick: () => buscarAgora(item.nome.replace(/\(.*?\)/g, "").trim()) }, "Ver todos os preços");
  const titulo = el("div", { class: "titulo-card" }, [iconeGrupo(item.grupo), el("div", {}, [el("h2", {}, item.nome), el("p", { class: "meta" }, item.grupo.replace(" (DIEESE)", ""))])]);
  const m = top[0];
  if (!m) return el("article", { class: "card essencial", "data-k": item.nome }, [el("header", {}, titulo), el("p", { class: "produto" }, "Sem preço dos últimos " + TEXTO_PRAZO + "."), verTodos]);
  const loja = ini.lojas[m.loja];
  // modo: kg = granel (preço já é por kg); un / embalagem-un = por unidade; medida = por kg/L; embalagem = mesmo tamanho
  const modo = item.modo || "embalagem";
  const unid = modo === "kg" ? "/kg" : "";
  const sufixo = modo === "kg" ? "/kg" : (modo === "un" || modo === "embalagem-un") ? "/un" : modo === "medida" ? (item.base === "l" ? "/L" : "/kg") : "";
  const porBase = modo === "un" || modo === "embalagem-un" ? formatarPreco(Math.round(m.cmp)) + "/un" : modo === "medida" ? precoPorBase(m.preco, m.qtd, m.un) : "";
  const outros = top.slice(1).map((o) => el("li", {}, [el("b", {}, formatarPreco(o.preco)), emblema(ini.lojas[o.loja]), el("span", { class: "onde" }, [linhaLoja(ini.lojas[o.loja]), origem(ini.lojas[o.loja], ini.dias[o.dia], o.ate, ehSemanal(o, ini))])]));
  const amz = topoValido(item.amazon, ini) ? item.amazon : null;
  const dif = amz ? Math.round((amz.cmp / m.cmp - 1) * 100) : null;
  return el("article", { class: "card essencial", "data-k": item.nome }, [
    el("header", {}, [titulo, botaoAdicionar(chaveDoTop(m), m.nome)]),
    el("p", { class: "preco" }, [formatarPreco(m.preco), el("small", {}, unid)]),
    el("p", { class: "produto" }, [m.nome, porBase ? el("span", { class: "base" }, " · " + porBase) : null]),
    el("p", { class: "loja" }, lojaComOrigem(loja, ini.dias[m.dia], m.ate, ehSemanal(m, ini))),
    outros.length ? el("ul", { class: "ofertas" }, outros) : null,
    el("p", { class: "rodape-card" }, [
      amz ? el("a", { href: amz.url || "https://www.amazon.com.br/", target: "_blank", rel: "noopener" }, "Amazon " + formatarPreco(amz.preco) + (dif != null ? " (" + (dif > 0 ? "+" : "") + dif + "%)" : "")) : el("span", {}, "Amazon: sem item equivalente"),
      el("span", {}, " · mediana em Manaus " + formatarPreco(item.mediana) + sufixo + " (" + item.amostras + " preços)"),
    ]),
    verTodos,
  ]);
}
function chaveDoTop(m) { return m.k || "nome:" + fold(m.nome); }

function classeIdade(dia, semanal) {
  return velho(dia, semanal) ? "f-velho" : idadeDias(dia, hoje) <= 3 ? "f-novo" : "f-medio";
}

function renderInicio() {
  const ini = estado.inicio;
  const box = $("essenciais");
  if (!ini) {
    pintar(box, estado.erroInicio ? cartaoErro(tentarDeNovo) : esqueletos(3));
    return;
  }
  const itens = ini.itens.filter((i) => i.top && i.top.length);
  pintar(box, itens.map((i) => cartaoEssencial(i, ini)));
  const t = ini.totais || {};
  $("sub-inicio").textContent = "Menor preço de cada item básico nos últimos " + TEXTO_PRAZO + ", com loja, bairro e data. Base: " + (t.produtos || 0).toLocaleString("pt-BR") + " produtos em " + (t.lojas || 0).toLocaleString("pt-BR") + " lojas de Manaus.";
  const datas = itens.flatMap((i) => i.top.filter((o) => topoValido(o, ini)).map((o) => ini.dias[o.dia])).sort();
  pintar($("frescor"), [el("span", { class: "ponto " + classeIdade(datas[datas.length - 1], true), "aria-hidden": "true" }), datas.length ? periodo(datas[0], datas[datas.length - 1]) : "Preços desatualizados"]);
  // As datas acima já passaram pelo prazo de cada fonte.
  // Só a fonte mais atrasada, e só quando passa do limite.
  const atrasada = (ini.fontes || []).filter((f) => f.vazia || (f.dia && velho(f.dia, f.semanal))).sort((a, b) => (a.dia || "").localeCompare(b.dia || ""))[0];
  $("fonte-atrasada").hidden = !atrasada;
  if (atrasada) $("fonte-atrasada").textContent = atrasada.vazia ? atrasada.nome + ": sem preços nesta coleta." : "Fonte atrasada: " + atrasada.nome + ", " + idadeTexto(atrasada.dia, hoje) + ". Os preços dela não entram nas contas.";
}

/** Quantos preços ficaram de fora nesta coleta e por quê. */
function textoDescartes(d) {
  const motivos = [
    [d.abaixo, "muito abaixo do que a maioria das redes cobra"], [d.acima, "muito acima do que a maioria das redes cobra"], [d.online, "da Amazon, longe do preço das lojas"],
    [d.vencido, "de encarte vencido"], [d.busca_faixa, "do Busca Preço fora da faixa do item"], [d.busca_pet, "do Busca Preço que eram ração"],
  ].filter((m) => m[0]);
  return el("details", { class: "descartes" }, [
    el("summary", {}, "Preços deixados de fora nesta coleta: " + motivos.reduce((t, m) => t + m[0], 0).toLocaleString("pt-BR")),
    el("ul", {}, motivos.map(([n, texto]) => el("li", {}, n.toLocaleString("pt-BR") + " " + texto))),
    el("p", { class: "sub" }, "Com menos de três redes não dá para saber qual preço está errado: todos ficam, com o aviso \"confira a embalagem\"."),
  ]);
}

function renderFontes() {
  const ini = estado.inicio;
  const fmt = (iso) => iso ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Manaus", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)).replace(",", "") : "sem registro";
  const situacao = { parcial: "coleta parcial", falhou: "última coleta falhou" };
  const lista = el("ul", { class: "fontes" }, (ini?.fontes || []).map((f) => el("li", {}, [
    el("span", { class: "ponto " + classeIdade(f.dia, f.semanal), "aria-hidden": "true" }),
    el("div", {}, [
      el("strong", {}, f.nome), " ", el("span", { class: "origem o-" + f.tipo }, TIPO[f.tipo] || f.tipo),
      el("p", { class: "meta" + (f.vazia ? " velho" : "") }, (f.vazia ? "Sem preços nesta coleta" : "Preços mais novos: " + idadeTexto(f.dia, hoje)) + " · lido em " + fmt(f.quando) + (f.itens ? " · " + f.itens.toLocaleString("pt-BR") + " itens" : "") + (situacao[f.status] ? " · " + situacao[f.status] : "")),
      f.aviso ? el("p", { class: "meta velho" }, f.aviso) : null,
    ]),
  ])));
  pintar($("fontes-lista"), [
    ini ? lista : el("p", {}, "As datas das fontes não abriram. Confira a internet e tente de novo."),
    el("p", { class: "sub" }, "Horários de Manaus. \"Nota fiscal\" é preço pago em compra registrada na SEFAZ-AM, com a data da nota. \"Site\" é o preço anunciado no site do mercado no dia da coleta. \"Encarte\" vale até a data impressa. Preços com mais de " + TEXTO_PRAZO + " ou sem data não entram nas contas. Nenhum preço é estimado."),
    ini ? textoDescartes(ini.totais?.descartes || {}) : null,
    el("p", { class: "versao" }, "App " + VERSAO),
  ]);
}

// ---------- trabalhador (catálogo completo) ----------
let trabalhador = null;
const esperando = new Map();
function falhouCatalogo(msg) {
  estado.pronto = false;
  estado.erro = msg || "erro";
  estado.catalogo = null;
  atualizarBarraFiltro();
  redesenhar();
}
function iniciarTrabalhador() {
  trabalhador?.terminate();
  esperando.clear();
  estado.erro = "";
  estado.pronto = false;
  trabalhador = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  trabalhador.onerror = (e) => { e.preventDefault?.(); falhouCatalogo("trabalhador"); };
  trabalhador.onmessage = (ev) => {
    const m = ev.data;
    if (m.t === "pronto") {
      estado.pronto = true;
      window.__cestaPronto = true;
      atualizarBarraFiltro();
      redesenhar();
      guardarParaUsoSemRede();
      return;
    }
    if (m.t === "erro") { falhouCatalogo(m.msg); return; }
    const cb = esperando.get(m.id);
    if (cb) { esperando.delete(m.id); if (m.t === "falha") cb.nao(new Error(m.msg)); else cb.sim(m); }
  };
}
function pedir(msg) {
  return new Promise((sim, nao) => {
    const id = ++estado.pedido;
    esperando.set(id, { sim, nao });
    trabalhador.postMessage({ ...msg, id, hoje });
  });
}

// ---------- busca ----------
const filtrosAtivos = () => Object.values(estado.so).filter(Boolean).length;
/** Há algo a mostrar na busca: texto, supermercado ou filtro. A ordem sozinha não abre a busca. */
const temBusca = () => Boolean(estado.consulta.trim() || estado.filtro || filtrosAtivos());
/** Refaz a tela aberta com os dados e o dia atuais. */
function redesenhar() {
  if (estado.aba === "lista") renderLista();
  else if (estado.aba === "ofertas") mostrarOfertas();
  else if (estado.aba === "mercados") renderMercados(ui);
  else if (temBusca()) pedirBusca();
}
function mostrarVista(qual) {
  $("barra-filtro").hidden = qual !== "inicio" && qual !== "busca";
  for (const v of ["inicio", "busca", "ofertas", "mercados", "lista"]) $("v-" + v).hidden = v !== qual;
  for (const b of document.querySelectorAll("[data-aba]")) {
    if (b.dataset.aba === (qual === "busca" ? "inicio" : qual)) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
}

function buscarAgora(texto) {
  $("q").value = texto;
  estado.consulta = texto;
  estado.limite = 30;
  estado.aba = "inicio";
  $("limpar").hidden = !texto;
  mostrarVista(temBusca() ? "busca" : "inicio");
  pedirBusca();
  window.scrollTo({ top: 0 });
}

let ultimaBusca = 0;
async function pedirBusca() {
  const q = estado.consulta.trim();
  const filtro = estado.filtro;
  if (!temBusca()) { mostrarVista("inicio"); return; }
  mostrarVista("busca");
  const status = $("busca-status");
  const parar = (texto, conteudo) => { status.textContent = texto; pintar($("sugestao"), []); pintar($("resultados"), conteudo); $("mais").hidden = true; };
  if (estado.erro) { parar("", erroCatalogo()); return; }
  if (!estado.pronto) { parar("Carregando o catálogo completo…", esqueletos(3)); return; }
  const meu = ++ultimaBusca;
  let r;
  try {
    r = await pedir({ t: "busca", q, limite: estado.limite, filtro: filtro ? filtroEnvio(filtro) : null, ordem: estado.ordem, distancias: estado.distancias, so: { ...estado.so, favoritos: estado.so.favoritos ? lerFavoritos() : null } });
  } catch {
    if (meu === ultimaBusca) parar("", cartaoErro(pedirBusca, "A busca falhou. Tente de novo."));
    return;
  }
  if (meu !== ultimaBusca) return;
  const onde = filtro ? " em " + filtro.rotulo : "";
  const n = r.total.toLocaleString("pt-BR");
  const ativos = filtrosAtivos();
  const comFiltro = ativos ? (ativos === 1 ? " · 1 filtro ligado" : " · " + ativos + " filtros ligados") : "";
  if (!q && r.total) status.textContent = n + (r.total === 1 ? " produto" : " produtos") + (filtro ? " com preço" + onde : "") + comFiltro + (filtro && !ativos ? " · digite um produto para buscar só nesse supermercado" : "");
  else if (r.total) status.textContent = n + (r.total === 1 ? " produto encontrado" : " produtos encontrados") + onde + comFiltro + (filtro ? " · preço nesse supermercado em destaque" : " · menor preço primeiro em cada produto");
  else if (ativos) status.textContent = "Nenhum produto" + (q ? " \"" + q + "\"" : "") + onde + " passa nos filtros ligados. Desligue um em Filtros.";
  else status.textContent = "Nada encontrado para \"" + q + "\"" + onde + ". " + (/^[\d\s.-]{8,}$/.test(q) ? "Esse código de barras não está no catálogo." : "Tente uma palavra só, como \"arroz\"") + (filtro ? ", ou volte para todos os supermercados." : ".");
  pintar($("sugestao"), r.sugestao ? [el("span", {}, "Você quis dizer "), el("button", { type: "button", class: "btn-sec", onclick: () => buscarAgora(r.sugestao) }, r.sugestao), el("span", {}, "?")] : []);
  pintar($("resultados"), r.itens.map((p) => cartaoProduto(p, r.lojas)));
  $("mais").hidden = r.total <= r.itens.length;
}

function filtroEnvio(f) {
  return f.tipo === "loja" ? { tipo: "loja", li: f.li } : { tipo: "rede", chave: f.chave };
}

function pct(v) {
  return Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
}

const kmDe = (loja) => estado.distancias?.[loja?.[0] + "|" + loja?.[1]];
function linhaOferta(o, lojas, destaque, url = "") {
  const loja = lojas[o[0]];
  const tipo = loja?.[2];
  const km = kmDe(loja);
  const acao = url && /^https:/.test(url) ? el("a", { href: url, target: "_blank", rel: "noopener", "aria-label": "Ver no site de " + linhaLoja(loja) }, "site")
    : tipo === "online" && o[3]
    ? el("a", { href: o[3], target: "_blank", rel: "noopener", "aria-label": "Abrir na Amazon" }, "abrir")
    : tipo === "nota" || (tipo === "site" && loja[1]) ? el("a", { href: linkMapa(loja), target: "_blank", rel: "noopener", title: loja[3] || "", "aria-label": "Mapa de " + linhaLoja(loja) }, "mapa") : null;
  return el("li", { class: destaque ? "melhor" : "" }, [
    el("b", {}, formatarPreco(o[1])),
    emblema(loja),
    el("span", { class: "onde" }, [linhaLoja(loja), origem(loja, o[2], o[4], o[6]), selosEncartes(o), o[7] ? el("span", { class: "quando" }, [" · de ", el("s", {}, formatarPreco(o[7]))]) : null, km != null ? el("span", { class: "quando" }, " · a " + textoKm(km)) : null]),
    acao,
  ]);
}

function cabecaProduto(p) {
  return el("header", {}, [
    el("div", {}, [el("h2", {}, el("button", { type: "button", class: "nome-link", "aria-haspopup": "dialog", onclick: () => abrirFicha({ k: p.k, nome: p.nome }, ui) }, p.nome)), el("p", { class: "meta" }, [p.marca, textoMedida(p.qtd, p.un, p.ex)].filter(Boolean).join(" · "))]),
    botaoAdicionar(p.k, p.nome),
  ]);
}
/** Rodapé do cartão: histórico, rótulo e estrela. */
function acoesDoCartao(p, mais = null) {
  return el("p", { class: "card-acoes" }, [
    mais,
    el("button", { type: "button", class: "ver detalhes", "aria-haspopup": "dialog", "aria-label": "Detalhes de " + p.nome, onclick: () => abrirFicha({ k: p.k, nome: p.nome }, ui) }, "Histórico e rótulo"),
    botaoFavorito(p.k, p.nome, melhorOferta(p)?.[1]),
  ]);
}
/** O menor preço físico no prazo; o worker já entrega os válidos primeiro, do menor ao maior. */
const melhorOferta = (p, lojas = null) => p.ofertas.find((o) => !o[5] && !(lojas ? lojas[o[0]]?.[2] === "online" : o[3])) || p.ofertas.find((o) => !o[5]) || p.ofertas[0];
function botaoVerPrecos(p, aberto, texto) {
  return el("button", { type: "button", class: "ver", "aria-expanded": String(aberto), onclick: () => { if (aberto) estado.aberto.delete(p.k); else estado.aberto.add(p.k); pedirBusca(); } }, aberto ? "Mostrar menos" : texto);
}

function cartaoProduto(p, lojas) {
  if (estado.filtro && p.filtro?.oferta) return cartaoProdutoFiltrado(p, lojas);
  const ofertas = p.ofertas;
  if (!ofertas.length) return el("article", { class: "card produto-card", "data-k": p.k }, [cabecaProduto(p), el("p", { class: "produto velho" }, "Sem oferta vigente.")]);
  const online = (o) => lojas[o[0]]?.[2] === "online";
  const melhor = melhorOferta(p, lojas);
  const amz = ofertas.find(online);
  const aberto = estado.aberto.has(p.k);
  const base = precoPorBase(melhor[1], p.qtd, p.un, p.ex);
  const resto = ofertas.filter((o) => o !== melhor);
  const visiveis = aberto ? resto : resto.slice(0, 2);
  const maior = Math.max(...ofertas.map((o) => o[1]));
  return el("article", { class: "card produto-card", "data-k": p.k }, [
    cabecaProduto(p),
    el("p", { class: "preco" + (melhor[5] ? " antigo" : "") }, [formatarPreco(melhor[1]), base ? el("small", {}, " " + base) : null, precoCheio(melhor)]),
    el("p", { class: "loja" }, lojaComOrigem(lojas[melhor[0]], melhor[2], melhor[4], melhor[6])),
    selosEncartes(melhor),
    entreLojas(melhor, p.ex),
    avisoDuvida(p.ex),
    amz && amz !== melhor && !amz[5] ? el("p", { class: "amz" }, ["Amazon: ", el("a", { href: amz[3] || "https://www.amazon.com.br/", target: "_blank", rel: "noopener" }, formatarPreco(amz[1])), " (" + Math.round((amz[1] / melhor[1] - 1) * 100) + "% vs. loja física)"]) : null,
    visiveis.length ? el("ul", { class: "ofertas" }, visiveis.map((o) => linhaOferta(o, lojas, false))) : null,
    acoesDoCartao(p, resto.length > 2 ? botaoVerPrecos(p, aberto, "Ver os " + ofertas.length + " preços (até " + formatarPreco(maior) + ")") : null),
  ]);
}

function cartaoProdutoFiltrado(p, lojas) {
  const f = estado.filtro;
  const aqui = p.filtro.oferta;
  const loja = lojas[aqui[0]];
  const base = precoPorBase(aqui[1], p.qtd, p.un, p.ex);
  const { menorGeral, menorFora: fora } = p.filtro;
  const fisicas = p.ofertas.filter((o) => !o[5] && lojas[o[0]]?.[2] !== "online");
  let aviso;
  if (aqui[5]) aviso = el("p", { class: "dif-menor" }, fora ? ["Preço atual em outro lugar: ", el("b", {}, formatarPreco(fora[1])), " · " + linhaLoja(lojas[fora[0]])] : "Sem preço atual em outra loja do Cesta.");
  else if (menorGeral && menorGeral[1] < aqui[1] && fora) {
    const dif = aqui[1] - fora[1];
    aviso = el("p", { class: "dif-menor" }, ["Mais barato em outro lugar: ", el("b", {}, formatarPreco(fora[1])), " · " + linhaLoja(lojas[fora[0]]) + ", ", el("b", {}, formatarPreco(dif) + " a menos (" + pct((dif / aqui[1]) * 100) + ")")]);
  } else aviso = el("p", { class: "dif-igual" }, fisicas.length > 1 ? "✓ Menor preço entre as " + fisicas.length + " lojas do Cesta com este produto" : "Só encontramos aqui");
  const aberto = estado.aberto.has(p.k);
  const resto = p.ofertas.filter((o) => o !== aqui);
  const visiveis = aberto ? resto : resto.slice(0, 3);
  const doSite = siteDaRede(loja);
  return el("article", { class: "card produto-card filtrado", "data-k": p.k }, [
    cabecaProduto(p),
    el("p", { class: "rotulo-aqui" }, doSite ? "Preço do site da rede" : "Preço em " + f.rotulo),
    el("p", { class: "preco" + (aqui[5] ? " antigo" : "") }, [formatarPreco(aqui[1]), base ? el("small", {}, " " + base) : null, precoCheio(aqui)]),
    el("p", { class: "loja" }, lojaComOrigem(loja, aqui[2], aqui[4], aqui[6])),
    doSite ? el("p", { class: "confirme" }, "Confirme na unidade" + (f.tipo === "loja" ? ": " + f.rotulo : "") + ".") : null,
    aviso,
    avisoDuvida(p.ex),
    visiveis.length ? el("ul", { class: "ofertas" }, visiveis.map((o) => linhaOferta(o, lojas, menorGeral && o[0] === menorGeral[0] && o[1] === menorGeral[1]))) : null,
    acoesDoCartao(p, resto.length > 3 ? botaoVerPrecos(p, aberto, "Ver os " + p.ofertas.length + " preços em Manaus") : null),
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
  const n = filtrosAtivos() + (estado.ordem ? 1 : 0);
  $("abrir-filtros").textContent = n ? "Filtros · " + n : "Filtros";
  $("abrir-filtros").classList.toggle("ativo", n > 0);
}

function definirFiltro(f) {
  estado.filtro = f;
  estado.limite = 30;
  atualizarBarraFiltro();
  const q = $("q").value.trim();
  estado.consulta = $("q").value;
  estado.aba = "inicio";
  mostrarVista(temBusca() ? "busca" : "inicio");
  pedirBusca();
  window.scrollTo({ top: 0 });
}

/** Filtros e ordem valem na hora; "Mais perto" pede a localização na primeira vez. */
async function mudarFiltros() {
  for (const c of document.querySelectorAll("[data-so]")) estado.so[c.dataset.so] = c.checked;
  estado.ordem = $("ordem").value;
  if (estado.ordem === "perto" && !estado.distancias) {
    if (!lerLocalizacao()) {
      const erro = await pedirLocalizacao();
      if (erro) { estado.ordem = ""; $("ordem").value = ""; avisar(erro); }
    }
    await lerDistancias();
  }
  estado.limite = 30;
  atualizarBarraFiltro();
  pedirBusca();
}
/** Distância de cada loja com endereço conhecido, com a chave "nome|bairro" do índice. */
async function lerDistancias() {
  const pos = lerLocalizacao();
  estado.distancias = null;
  if (!pos) return;
  try {
    const d = {};
    for (const f of comDistancia((await carregarOfertas()).fisicas, pos)) if (f.km != null && !(f.loja in d)) d[f.loja] = f.km;
    estado.distancias = d;
  } catch { /* sem o arquivo das lojas, segue sem distância */ }
}
async function alternarLocal() {
  let recado = "";
  if (lerLocalizacao()) { apagarLocalizacao(); recado = "Localização apagada deste aparelho."; }
  else { renderMercados(ui, "Pedindo sua localização…"); recado = await pedirLocalizacao(); }
  await lerDistancias();
  if (estado.ordem === "perto" && !estado.distancias) { estado.ordem = ""; $("ordem").value = ""; atualizarBarraFiltro(); }
  if (estado.aba === "mercados") renderMercados(ui, recado);
}
async function verProdutosDe(chave) {
  const [nome, bairro] = chave.split("|");
  const cat = await carregarCatalogo().catch(() => null);
  const u = bairro && cat?.unidades.find((x) => x.nome === nome && x.bairro === bairro && x.tipo === "site");
  definirFiltro(u ? { tipo: "loja", li: u.li, rotulo: nome + " · " + bairro } : { tipo: "rede", chave: redeDaLoja(nome).chave, rotulo: nome });
}
const mostrarOfertas = () => renderOfertas(estado.ofertas, ui);

/** O que as telas e a ficha usam daqui. */
const ui = {
  pedir, pct, velho, emblema, esqueletos, cartaoErro, linhaLoja, linhaOferta, lojaComOrigem, lerLista, botaoAdicionar, botaoFavorito, abrirLojas, alternarLocal,
  abrir: (item) => abrirFicha({ k: item.k, nome: item.nome }, ui),
  verProdutos: verProdutosDe,
  topo(p, lojas) {
    const m = melhorOferta(p, lojas);
    const base = m ? precoPorBase(m[1], p.qtd, p.un, p.ex) : "";
    return [
      el("p", { class: "meta" }, [p.marca, textoMedida(p.qtd, p.un, p.ex), p.ean ? "código " + p.ean : ""].filter(Boolean).join(" · ")),
      m ? el("p", { class: "preco" + (m[5] ? " antigo" : "") }, [formatarPreco(m[1]), base ? el("small", {}, " " + base) : null, precoCheio(m)]) : el("p", { class: "velho" }, "Sem oferta vigente."),
      m ? el("p", { class: "loja" }, lojaComOrigem(lojas[m[0]], m[2], m[4], m[6])) : null,
      m ? entreLojas(m, p.ex) : null,
      avisoDuvida(p.ex),
      el("p", { class: "card-acoes" }, [botaoAdicionar(p.k, p.nome), botaoFavorito(p.k, p.nome, m?.[1])]),
    ];
  },
};

function renderOpcoesLojas() {
  const box = $("lojas-opcoes");
  const cat = estado.catalogo;
  if (!cat) { pintar(box, el("p", { class: "sub" }, estado.pronto ? "Carregando supermercados…" : "O catálogo ainda está carregando…")); return; }
  const termos = fold($("busca-loja").value).split(/[^a-z0-9]+/).filter(Boolean);
  const casa = (...txts) => { const t = " " + fold(txts.filter(Boolean).join(" ")).replace(/[^a-z0-9]+/g, " ") + " "; return termos.every((q) => t.includes(q)); };
  const atual = estado.filtro;
  const itens = [];
  const opcao = (sel, filtro, titulo, detalhe) => el("button", { type: "button", class: "opcao-loja" + (sel ? " sel" : ""), "aria-pressed": String(Boolean(sel)), onclick: () => { $("dlg-lojas").close(); definirFiltro(filtro); } }, [el("strong", {}, titulo), el("span", { class: "sub" }, detalhe)]);
  if (estado.modoLojas === "rede") {
    for (const r of cat.redes) {
      if (!casa(r.nome, r.bairros.join(" "))) continue;
      itens.push(opcao(atual?.tipo === "rede" && atual.chave === r.chave, { tipo: "rede", chave: r.chave, rotulo: r.nome + (r.unidades > 1 ? " (rede)" : "") }, r.nome,
        (r.unidades > 1 ? r.unidades + " lojas" : "1 loja") + (r.bairros.length ? " · " + r.bairros.slice(0, 3).join(", ") + (r.bairros.length > 3 ? "…" : "") : "")));
    }
  } else {
    for (const u of cat.unidades) {
      const nome = u.bairro ? u.nome + " · " + u.bairro : u.nome;
      if (!casa(nome, u.redeNome, u.endereco)) continue;
      itens.push(opcao(atual?.tipo === "loja" && atual.li === u.li, { tipo: "loja", li: u.li, rotulo: nome }, u.nome,
        (u.bairro || (u.tipo === "site" ? "site da rede" : "bairro não informado")) + (u.endereco ? " · " + u.endereco : "")));
    }
  }
  const total = itens.length;
  pintar(box, [...(total ? itens.slice(0, 120) : [el("p", { class: "sub" }, "Nenhum supermercado encontrado.")]), total > 120 ? el("p", { class: "sub" }, "Mostrando 120 de " + total + ". Digite para refinar.") : null]);
}

async function abrirLojas() {
  $("dlg-lojas").showModal();
  for (const b of document.querySelectorAll("[data-modo]")) b.setAttribute("aria-pressed", String(b.dataset.modo === estado.modoLojas));
  renderOpcoesLojas();
  try { await carregarCatalogo(); } catch { return; }
  renderOpcoesLojas();
  if (window.innerWidth >= 720) $("busca-loja").focus();
}

// ---------- lista ----------
function linhaItem(it, L) {
  const nome = it.nome || "Item sem nome";
  const det = [];
  if (it.usado) {
    const u = it.usado;
    det.push(el("span", { class: "item-loja" }, [emblema(L[u.loja]), el("span", { class: "loja-txt" }, [linhaLoja(L[u.loja]), origem(L[u.loja], u.dia, u.ate, u.semanal)])]));
    det.push(el("span", { class: "item-conta", "data-total": String(u.preco * it.qtd) }, it.qtd > 1 ? [it.qtd + " × " + formatarPreco(u.preco) + " = ", el("b", {}, formatarPreco(u.preco * it.qtd))] : el("b", {}, formatarPreco(u.preco))));
    if (u.outro) det.push(el("span", { class: "meta" }, "Na conta como: " + u.nome));
    if (u.ex?.g) det.push(el("span", { class: "meta" }, "Vendido por " + (u.un === "l" ? "litro" : "kg") + ": cada unidade da lista conta 1 " + (u.un === "l" ? "litro" : "kg") + (u.ex.g > 1 ? "; a peça tem cerca de " + String(+Number(u.ex.g).toFixed(1)).replace(".", ",") + " kg." : ".")));
    if (u.duvida) det.push(el("span", { class: "duvida" }, "Preços muito diferentes entre as lojas: confira a embalagem."));
  } else if (it.velho) {
    const v = it.velho;
    det.push(el("span", { class: "meta velho" }, "Preço antigo, fora do total: " + formatarPreco(v.preco) + " · " + linhaLoja(L[v.loja]) + " · " + (v.dia ? dataCurta(v.dia) : "data não informada")));
  } else if (it.falta) det.push(el("span", { class: "meta velho" }, "Não encontramos este item no catálogo atual. Fora do total."));
  else if (it.opcoes) {
    det.push(el("span", { class: "meta velho" }, it.opcoes.length > 1 ? "Há mais de uma embalagem. Qual é a sua?" : "A embalagem deste item mudou no catálogo. É esta?"));
    det.push(el("span", { class: "escolhas" }, it.opcoes.map((o) => el("button", { type: "button", class: "btn-sec", onclick: () => trocarItem(it.k, o.k, o.nome) }, [o.nome, textoMedida(o.qtd, o.un, o.ex)].filter(Boolean).join(" · ") + (o.preco ? " · " + formatarPreco(o.preco) : "")))));
  } else if (it.ofertas) det.push(el("span", { class: "meta" }, "Só tem preço online. Fora do total."));
  if (it.parecido) {
    const s = it.parecido;
    det.push(el("span", { class: "parecido" }, [el("span", {}, ["Existe parecido por menos: " + s.nome + ", ", el("b", {}, formatarPreco(s.preco)), " · " + linhaLoja(L[s.loja]) + " · " + textoQuando(s.dia, hoje)]),
      el("button", { type: "button", class: "btn-sec", "aria-label": "Trocar " + nome + " por " + s.nome, onclick: () => trocarItem(it.k, s.k, s.nome) }, "Trocar")]));
  }
  if (estado.compra) {
    return el("li", { class: "item" + (it.ok ? " comprado" : ""), "data-k": it.k }, el("label", { class: "marcar" }, [
      el("input", { type: "checkbox", checked: Boolean(it.ok), "aria-label": "Comprado: " + nome, onchange: (e) => marcarComprado(it.k, e.target.checked) }),
      el("span", { class: "item-txt" }, [el("strong", {}, (it.qtd > 1 ? it.qtd + "× " : "") + nome), ...(it.ok ? [] : det.filter((d) => !d.querySelector?.("button")))]),
    ]));
  }
  return el("li", { class: "item", "data-k": it.k }, [
    el("div", { class: "item-txt" }, [it.ofertas ? el("button", { type: "button", class: "nome-link", "aria-haspopup": "dialog", onclick: () => abrirFicha({ k: it.k, nome }, ui) }, nome) : el("strong", {}, nome), ...det]),
    el("div", { class: "qtd" }, [
      el("button", { type: "button", "aria-label": (it.qtd > 1 ? "Diminuir " : "Retirar ") + nome, onclick: () => mudarQtd(it.k, -1) }, "−"),
      el("span", { "data-anima": "numero", "aria-label": "Quantidade" }, String(it.qtd)),
      el("button", { type: "button", "aria-label": "Aumentar " + nome, onclick: () => mudarQtd(it.k, 1) }, "+"),
    ]),
  ]);
}

function acoesDaLista(r) {
  return el("div", { class: "acoes-lista", "data-k": "acoes" }, [
    r ? el("a", { class: "btn", id: "enviar-whatsapp", href: "https://wa.me/?text=" + encodeURIComponent(textoLista(r)), target: "_blank", rel: "noopener" }, "Enviar no WhatsApp") : null,
    r ? el("button", { type: "button", class: "btn-sec", onclick: async () => avisar((await copiarTexto(textoLista(r))) ? "Lista copiada" : "Não consegui copiar neste navegador.") }, "Copiar lista") : null,
    el("button", { type: "button", class: "btn-sec", onclick: limparLista }, "Limpar lista"),
  ]);
}

/** Modo compra: só os itens, com caixa de marcar e o que falta. */
function barraCompra(lista) {
  const feitos = lista.filter((i) => i.ok).length;
  return el("div", { class: "barra-compra", "data-k": "compra" }, [
    el("button", { type: "button", class: estado.compra ? "btn" : "btn-sec", id: "modo-compra", "aria-pressed": String(estado.compra), onclick: () => { estado.compra = !estado.compra; renderLista(); } }, estado.compra ? "Sair do modo compra" : "Modo compra"),
    estado.compra ? el("span", { class: "progresso", role: "status" }, feitos + " de " + lista.length + (lista.length === 1 ? " item no carrinho" : " itens no carrinho")) : el("span", { class: "sub" }, "Marque cada item no mercado."),
    estado.compra && feitos ? el("button", { type: "button", class: "btn-sec", onclick: retirarComprados }, "Retirar comprados") : null,
  ]);
}
function marcarComprado(k, ok) {
  const l = lerLista();
  const i = l.find((x) => x.k === k);
  if (!i) return;
  if (ok) i.ok = true; else delete i.ok;
  salvarLista(l);
  renderLista();
}
function retirarComprados() {
  const antes = lerLista();
  salvarLista(antes.filter((i) => !i.ok));
  renderLista();
  avisar("Itens comprados retirados", { texto: "Desfazer", fazer: () => { salvarLista(antes); renderLista(); } });
}

let pedidoLista = 0;
async function renderLista({ emSequencia = false } = {}) {
  const box = $("lista");
  const lista = lerLista();
  if (!lista.length) {
    pedidoLista += 1;
    estado.compra = false;
    pintar(box, el("div", { class: "vazio", "data-k": "vazio" }, [
      el("p", {}, "Sua lista está vazia."),
      el("p", { class: "sub" }, "Busque um produto e toque em \"+ Lista\", ou comece com a cesta básica."),
      estado.inicio ? el("button", { type: "button", class: "btn", onclick: montarCestaBasica }, "Montar cesta básica") : null,
    ]));
    return;
  }
  // Sem catálogo, os itens guardados continuam na tela.
  const soItens = () => el("ul", { class: "itens", "data-k": "itens" }, lista.map((i) => linhaItem(i, {})));
  if (estado.erro) { pintar(box, [erroCatalogo(), soItens(), acoesDaLista(null)]); return; }
  if (!estado.pronto) { pintar(box, [soItens(), ...esqueletos(2)]); return; }
  const meu = ++pedidoLista;
  let r;
  try {
    r = await pedir({ t: "lista", itens: lista, a: estado.selA, b: estado.selB, antigos: estado.antigos });
  } catch {
    if (meu === pedidoLista) pintar(box, [cartaoErro(() => renderLista(), "A conta da lista falhou. Tente de novo."), soItens(), acoesDaLista(null)]);
    return;
  }
  if (meu !== pedidoLista) return;
  atualizarChaves(r.itens);
  const L = r.lojas;
  if (estado.compra) {
    // O que falta primeiro; dentro de cada parte, junto por loja.
    const feitos = new Map(lerLista().map((i) => [i.k, i.ok]));
    const itens = r.itens.map((it) => ({ ...it, ok: feitos.get(it.k) }));
    itens.sort((x, y) => Number(Boolean(x.ok)) - Number(Boolean(y.ok)) || (x.usado?.loja ?? 1e6) - (y.usado?.loja ?? 1e6));
    pintar(box, [barraCompra(lerLista()), el("ul", { class: "itens", "data-k": "itens" }, itens.map((it) => linhaItem(it, L)))]);
    return;
  }
  const ul = el("ul", { class: "itens" + (emSequencia ? " sequencia" : ""), "data-k": "itens" }, r.itens.map((it) => linhaItem(it, L)));
  if (emSequencia) [...ul.children].forEach((li, i) => { li.style.setProperty("--atraso", Math.min(i * 30, 400) + "ms"); });
  const comPreco = r.calculados - r.semPreco;
  const duvidas = r.itens.filter((i) => i.usado?.duvida).length;
  const partes = [barraCompra(lista), ul, el("div", { class: "card resumo destaque", "data-k": "total" }, [
    el("h2", {}, "Cada item onde é mais barato (cesta mista)"),
    el("p", { class: "preco", id: "total-lista", "data-anima": "total" }, formatarPreco(r.separado)),
    el("p", { class: "periodo" }, comPreco ? periodo(r.de, r.ate) : "Nenhum item com preço dos últimos " + TEXTO_PRAZO + "."),
    el("p", { class: "sub" }, comPreco + " de " + r.total + (r.total === 1 ? " item" : " itens") + " com preço em lojas físicas. A soma das linhas acima fecha com este total."),
    duvidas ? el("p", { class: "duvida" }, duvidas + (duvidas === 1 ? " item tem" : " itens têm") + " preços muito diferentes entre as lojas: confira a embalagem.") : null,
    el("label", { class: "opcao" }, [el("input", { type: "checkbox", id: "incluir-antigos", checked: estado.antigos, onchange: (e) => { estado.antigos = e.target.checked; renderLista(); } }), "Incluir preços com mais de " + TEXTO_PRAZO]),
  ])];
  const v = r.v31;
  if (v && v.a) {
    partes.push(cartaoComparativo(r));
    partes[0].append(el("button", { type: "button", class: "mc-atalho", id: "ir-comparativo", onclick: () => irComparativo(true) }, "Comparar por mercado ↓"));
  }
  if (r.par && r.calculados > 1) {
    const p = r.par;
    const itensTxt = (g) => { const n = p.divisao.filter((d) => d.loja === g).length; return n + (n === 1 ? " item" : " itens"); };
    partes.push(el("div", { class: "card resumo", "data-k": "par", id: "dois-mercados" }, [
      el("h2", {}, "Dividindo em 2 mercados"),
      el("p", { class: "preco", "data-anima": "total" }, formatarPreco(p.total)),
      el("p", {}, [el("strong", {}, nomeDaLoja(L[p.a])), " (" + itensTxt(p.a) + ") + ", el("strong", {}, nomeDaLoja(L[p.b])), " (" + itensTxt(p.b) + ") · " + p.cobertos + " de " + r.total + " itens"]),
      el("ul", { class: "ofertas" }, p.divisao.filter((d) => d.loja != null).map((d) => el("li", { "data-total": String(d.preco * d.qtd) }, [
        el("b", {}, formatarPreco(d.preco * d.qtd)), emblema(L[d.loja]),
        el("span", { class: "onde" }, [(d.qtd > 1 ? d.qtd + "× " : "") + d.nome + " → " + linhaLoja(L[d.loja]), origem(L[d.loja], d.dia, "", d.semanal)]),
      ]))),
    ]));
  }
  partes.push(acoesDaLista(r));
  pintar(box, partes);
  if (estado.rankBusca) filtrarMercados();
}

/** Troca chaves antigas pelas atuais, sem mexer no que a pessoa mudou enquanto a conta rodava. */
function atualizarChaves(itens) {
  const nova = new Map();
  for (const it of itens) for (const k of it.de || []) if (k !== it.k) nova.set(k, it);
  if (!nova.size) return;
  const saida = [];
  for (const i of lerLista()) {
    const it = nova.get(i.k);
    const k = it ? it.k : i.k;
    const igual = saida.find((x) => x.k === k);
    if (igual) igual.qtd = Math.min(99, igual.qtd + i.qtd); else saida.push({ ...i, k, nome: it ? it.nome : i.nome });
  }
  salvarLista(saida);
}

const nomeDaLoja = (loja) => linhaLoja(loja) + (siteDaRede(loja) ? " (site da rede)" : "");
function mesmoSel(x, y) { return !!x && !!y && x.tipo === y.tipo && x.id === y.id; }
function reais(c) { return formatarPreco(Math.round(c)); }

const mcReais = (c) => reais(c).replace("R$ ", "R$\u00a0");

function detalheMercado(id, titulo, filhos) {
  return el("details", {
    class: "mc-detalhe", id,
    open: estado.aberto.has(id),
    ontoggle: (e) => { if (e.target.open) estado.aberto.add(id); else estado.aberto.delete(id); },
  }, [el("summary", {}, titulo), ...filhos]);
}

function irComparativo(focar = false) {
  const alvo = $("comparativo");
  if (!alvo) return;
  alvo.scrollIntoView({ behavior: semMovimento() ? "auto" : "smooth", block: "start" });
  if (focar) alvo.focus({ preventScroll: true });
}

function escolherMercado(m, rolar = false) {
  estado.selA = selecionarMercado(m);
  estado.rankTipo = m.tipo;
  estado.rankTodos = false;
  estado.rankBusca = "";
  renderLista().then(() => { if (rolar) irComparativo(true); });
}

const classeDif = (d) => "mc-dif " + (d == null ? "mc-sem" : d < 0 ? "mc-barato" : d > 0 ? "mc-caro" : "mc-igual");

function cartaoComparativo(r) {
  const dados = r.v31.mercados;
  const tipo = estado.rankTipo;
  const c = compararMercado(dados, r.v31.a, { tipo });
  const m = c.mercado;
  const L = r.lojas;
  const opcoes = opcoesMercados(dados);
  const cobertura = (n) => n + " de " + textoItens(c.totalLista) + " " + (c.totalLista === 1 ? (n ? "encontrado" : "") : "encontrados");
  const cob = (n) => c.totalLista === 1 ? (n ? "1 de 1 item encontrado" : "0 de 1 item encontrado") : cobertura(n);
  const nome = m.tipo === "rede" ? m.nome : m.base;

  const select = el("select", {
    id: "sel-a", class: "seletor",
    onchange: (e) => {
      const [t, ...resto] = e.target.value.split("|");
      const idv = resto.join("|");
      const lista = t === "loja" ? dados.lojas : dados.redes;
      const novo = lista.find((o) => String(o.id) === idv);
      if (novo) escolherMercado(novo);
    },
  }, [
    el("optgroup", { label: "Redes (uma loja de cada rede)" }, opcoes.redes.map((o) => opcao(o))),
    el("optgroup", { label: "Lojas (unidades)" }, opcoes.lojas.map((o) => opcao(o))),
  ]);
  function opcao(o) {
    return el("option", { value: o.tipo + "|" + o.id, selected: o.tipo === m.tipo && o.id === m.id },
      o.base + " — " + o.cobertos + "/" + c.totalLista + (c.totalLista === 1 ? " item" : " itens"));
  }

  const escolhido = el("div", { class: "mc-escolhido", id: "mc-escolhido", "aria-live": "polite" }, [
    el("h3", {}, "Comprar tudo em " + nome),
    el("p", { class: "mc-local" }, m.local),
    el("p", { class: "mc-rotulo" }, c.completo ? "Total estimado" : "Total estimado dos itens encontrados"),
    el("p", { class: "preco mc-total", id: "mc-total", "data-total": String(c.total) }, mcReais(c.total)),
    el("p", { class: "mc-cobertura", id: "mc-cobertura" }, cob(c.cobertos)),
    c.faltam.length
      ? el("p", { class: "mc-faltam", id: "mc-faltam" }, [
          el("strong", {}, (c.faltam.length === 1 ? "Falta 1 item" : "Faltam " + c.faltam.length + " itens") + " (fora do total): "),
          c.faltam.map((f) => f.nome + (f.emOutro ? "" : " (sem preço atual em nenhum mercado)")).join("; ") + ".",
        ])
      : null,
  ]);

  const d = c.dividido;
  const dividido = el("div", { class: "mc-dividido", id: "mc-dividido" }, [
    el("h3", {}, "Dividindo nos mais baratos"),
    el("p", { class: "mc-local" }, "Cada item no menor preço" + (d.mercados ? " · " + d.mercados + (d.mercados === 1 ? " loja" : " lojas") : "")),
    el("p", { class: "preco", id: "mc-dividido-total", "data-total": String(d.total) }, mcReais(d.total)),
    el("p", { class: "mc-cobertura" }, cob(d.cobertos)),
    d.mesmaCobertura
      ? el("p", { class: classeDif(d.diferenca) }, d.diferenca === 0 ? "Mesmo preço do mercado escolhido" : textoDiferenca(d.diferenca) + " que o mercado escolhido")
      : el("div", { class: "mc-comum" }, [
          el("p", {}, el("strong", {}, "Cobertura diferente.")),
          el("p", {}, [
            (d.comuns === 1 ? "No 1 item encontrado no mercado escolhido, dividir custa " : "Nos " + d.comuns + " itens encontrados no mercado escolhido, dividir custa "),
            el("b", {}, mcReais(d.outroComuns)), " em vez de ", el("b", {}, mcReais(d.escolhidoComuns)), ": ",
            el("span", { class: classeDif(d.diferenca) }, textoDiferenca(d.diferenca)), ".",
          ].map((x) => typeof x === "string" ? el("span", {}, x) : x)),
          d.soB ? el("p", {}, "Dividindo, há preço para " + textoItens(d.soB) + (d.soB === 1 ? " que falta" : " que faltam") + " no mercado escolhido.") : null,
        ]),
  ]);

  const modo = (t, texto) => el("button", {
    type: "button", "aria-pressed": String(tipo === t),
    onclick: () => { estado.rankTipo = t; estado.rankTodos = false; estado.rankBusca = ""; renderLista(); },
  }, texto);

  const limite = 6;
  const visiveis = estado.rankTodos ? c.outros : c.outros.slice(0, limite);
  const linha = (o) => el("li", { "data-k": o.tipo + "|" + o.id, "data-busca": fold(o.base + " " + o.local) }, [
    el("button", {
      type: "button", class: "mc-outro", "data-mercado": o.tipo + "|" + o.id,
      "data-total": String(o.total), "data-diferenca": o.diferenca == null ? null : String(o.diferenca),
      onclick: () => escolherMercado(o, true),
    }, [
      el("span", { class: "mc-outro-nome" }, [
        el("strong", {}, o.base),
        el("small", {}, (o.tipo === "rede" ? o.local + " · " : "") + cob(o.cobertos)),
      ]),
      el("span", { class: "mc-outro-valor" }, [
        el("b", {}, mcReais(o.total)),
        o.mesmaCobertura ? el("span", { class: classeDif(o.diferenca) }, textoDiferenca(o.diferenca)) : null,
      ]),
      !o.mesmaCobertura ? el("span", { class: "mc-outro-comum" }, o.comuns
        ? [
            el("span", {}, "Cobertura diferente. " + (o.comuns === 1 ? "No 1 item em comum" : "Nos " + o.comuns + " itens em comum") + ": " + mcReais(o.outroComuns) + " neste mercado contra " + mcReais(o.escolhidoComuns) + " no mercado escolhido. "),
            el("span", { class: classeDif(o.diferenca) }, textoDiferenca(o.diferenca)),
          ]
        : "Nenhum item em comum com o mercado escolhido: não é possível comparar os preços.") : null,
    ]),
  ]);

  const grupo = (iguais) => {
    const itens = visiveis.filter((o) => o.mesmaCobertura === iguais);
    if (!itens.length) return null;
    return el("div", { class: "mc-grupo", "data-k": iguais ? "iguais" : "diferentes" }, [
      el("h4", {}, iguais ? "Mesmos itens do mercado escolhido — do mais barato ao mais caro" : "Itens diferentes do mercado escolhido — compare só os itens em comum"),
      el("ol", { class: "mc-lista" }, itens.map(linha)),
    ]);
  };

  const busca = estado.rankTodos && c.outros.length > limite
    ? el("input", {
        type: "search", id: "mc-busca", class: "mc-busca", value: estado.rankBusca || "",
        placeholder: "Buscar mercado ou bairro", "aria-label": "Buscar mercado ou bairro",
        oninput: (e) => { estado.rankBusca = e.target.value; filtrarMercados(); },
      })
    : null;
  if (busca) busca.value = estado.rankBusca || "";

  const tabela = el("table", { class: "cmp-tab" }, [
    el("thead", {}, el("tr", {}, ["Item", nome, "Menor em Manaus"].map((t) => el("th", { scope: "col" }, t)))),
    el("tbody", {}, c.linhas.map((ln) => el("tr", {}, [
      el("th", { class: "cmp-item", scope: "row" }, ln.nome + (ln.qtd > 1 ? " ×" + ln.qtd : "")),
      el("td", { "data-rot": nome }, ln.valor == null ? el("span", { class: "sem" }, "sem preço") : [mcReais(ln.valor), el("small", {}, ln.dia ? dataCurta(ln.dia) : "data não informada")]),
      el("td", { "data-rot": "Menor em Manaus" }, ln.menor == null ? el("span", { class: "sem" }, "sem preço") : [mcReais(ln.menor), el("small", {}, linhaLoja(L[ln.menorLoja]) + (ln.menorDia ? " · " + dataCurta(ln.menorDia) : ""))]),
    ]))),
  ]);

  const mudou = estado.selA && !mesmoSel(estado.selA, r.v31.a);
  return el("section", { class: "card comparativo", id: "comparativo", "data-k": "comparativo", tabindex: "-1", "aria-labelledby": "mc-titulo" }, [
    el("h2", { id: "mc-titulo" }, "Quanto custa comprar tudo em um mercado"),
    mudou ? el("p", { class: "mc-faltam" }, "O mercado escolhido antes não tem preço para os itens atuais. Mostrando outro mercado.") : null,
    el("div", { class: "mc-seletor" }, [el("label", { class: "campo-sel", for: "sel-a" }, [el("span", {}, "Escolha uma rede ou uma loja"), select])]),
    el("div", { class: "mc-cenarios" }, [escolhido, dividido]),
    el("div", { class: "mc-ranking", id: "ranking-lojas" }, [
      el("h3", {}, "Comparar com os outros mercados"),
      el("p", { class: "sub" }, "As diferenças são em relação a " + nome + ". Toque em outro mercado para ver a compra nele."),
      el("div", { class: "modos", role: "group", "aria-label": "Comparar por rede ou por loja" }, [
        modo("rede", "Por rede (" + dados.redes.length + ")"),
        modo("loja", "Por loja (" + dados.lojas.length + ")"),
      ]),
      busca,
      el("div", { class: "mc-grupos" }, [grupo(true), grupo(false)].filter(Boolean)),
      el("p", { class: "sub mc-vazio", id: "mc-vazio", hidden: c.outros.length > 0 }, c.outros.length ? "Nenhum mercado encontrado com esse nome." : "Nenhum outro mercado tem preço para os itens desta lista."),
      c.outros.length > limite ? el("button", {
        type: "button", class: "ver", id: "mc-ver-todos", "aria-expanded": String(estado.rankTodos),
        onclick: () => { estado.rankTodos = !estado.rankTodos; estado.rankBusca = ""; renderLista(); },
      }, estado.rankTodos ? "Mostrar menos mercados" : "Ver todos os outros mercados (" + c.outros.length + ")") : null,
    ]),
    detalheMercado("mc-itens", "Ver preço de cada item neste mercado", [
      el("div", { class: "tab-wrap" }, tabela),
      el("p", { class: "sub legenda" }, "Os valores consideram a quantidade. Preço de site pode mudar na loja."),
    ]),
  ]);
}

function filtrarMercados() {
  const raiz = $("ranking-lojas");
  if (!raiz) return;
  const termos = fold(estado.rankBusca || "").trim().split(/\s+/).filter(Boolean);
  let n = 0;
  for (const g of raiz.querySelectorAll(".mc-grupo")) {
    let tem = 0;
    for (const li of g.querySelectorAll(".mc-lista > li")) {
      const ok = termos.every((t) => (li.getAttribute("data-busca") || "").includes(t));
      li.hidden = !ok;
      if (ok) tem += 1;
    }
    g.hidden = tem === 0;
    n += tem;
  }
  const vazio = $("mc-vazio");
  if (vazio) vazio.hidden = n > 0;
}

function textoLista(r) {
  const L = r.lojas;
  const linhas = r.itens.map((i) => {
    const nome = "• " + i.qtd + "× " + (i.usado?.outro ? i.usado.nome : i.nome);
    if (i.usado) return nome + " — " + formatarPreco(i.usado.preco) + (i.qtd > 1 ? " cada, " + formatarPreco(i.usado.preco * i.qtd) : "") + " · " + linhaLoja(L[i.usado.loja]) + (siteDaRede(L[i.usado.loja]) ? " (site da rede)" : "") + " · " + (dataCurta(i.usado.dia) || "data não informada");
    if (i.velho) return nome + " — preço antigo, fora do total: " + formatarPreco(i.velho.preco) + " · " + linhaLoja(L[i.velho.loja]) + " · " + (dataCurta(i.velho.dia) || "data não informada");
    return nome + " — sem preço, fora do total";
  });
  return ["Minha lista (Cesta, preços de Manaus):", ...linhas, "Total no mais barato: " + formatarPreco(r.separado), periodo(r.de, r.ate) + ". Confirme na loja: o preço da gôndola pode ser outro."].join("\n");
}

function trocarItem(kAntigo, kNovo, nome) {
  const saida = [];
  for (const i of lerLista()) {
    const novo = i.k === kAntigo ? { ...i, k: kNovo, nome } : i;
    const igual = saida.find((x) => x.k === novo.k);
    if (igual) igual.qtd = Math.min(99, igual.qtd + novo.qtd); else saida.push(novo);
  }
  const antes = lerLista();
  salvarLista(saida);
  renderLista();
  avisar("Trocado por: " + nome, { texto: "Desfazer", fazer: () => { salvarLista(antes); renderLista(); } });
}
function mudarQtd(k, d) {
  const l = lerLista();
  const pos = l.findIndex((x) => x.k === k);
  if (pos < 0) return;
  if (l[pos].qtd + d >= 1) {
    l[pos].qtd = Math.min(99, l[pos].qtd + d);
    salvarLista(l);
    renderLista();
    return;
  }
  const [item] = l.splice(pos, 1);
  const li = [...document.querySelectorAll("#lista .item")].find((n) => n.dataset.k === k);
  const vizinho = li?.nextElementSibling || li?.previousElementSibling;
  salvarLista(l);
  const terminar = () => { renderLista(); (vizinho?.isConnected ? vizinho.querySelector(".qtd button") : null)?.focus({ preventScroll: true }); };
  if (li && !semMovimento()) { li.style.height = li.offsetHeight + "px"; void li.offsetHeight; li.classList.add("saindo"); setTimeout(terminar, 180); } else terminar();
  avisar("Retirado: " + item.nome, { texto: "Desfazer", fazer: () => {
    const atual = lerLista();
    if (!atual.some((x) => x.k === item.k)) atual.splice(Math.min(pos, atual.length), 0, item);
    salvarLista(atual);
    renderLista();
  } });
}
function limparLista() {
  const antes = lerLista();
  salvarLista([]);
  estado.selA = null;
  estado.selB = null;
  estado.rankTipo = "rede";
  estado.rankTodos = false;
  estado.rankBusca = "";
  renderLista();
  avisar("Lista limpa", { texto: "Desfazer", fazer: () => { salvarLista(antes); renderLista(); } });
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
  renderLista({ emSequencia: true });
}

// ---------- navegação ----------
function irPara(aba) {
  estado.aba = aba;
  if (aba !== "inicio") { if (aba === "lista") importarDaClassica(); mostrarVista(aba); redesenhar(); }
  else { estado.consulta = $("q").value; mostrarVista(temBusca() ? "busca" : "inicio"); if (temBusca()) pedirBusca(); }
  window.scrollTo({ top: 0 });
}

/** App deixado aberto: ao voltar, "hoje" é recalculado e a tela acompanha. */
function conferirDia() {
  const d = diaDeHoje();
  if (document.hidden || d === hoje) return;
  hoje = d;
  renderInicio();
  redesenhar();
}

function ligar() {
  let timer = 0;
  $("q").addEventListener("input", () => {
    clearTimeout(timer);
    $("limpar").hidden = !$("q").value;
    timer = setTimeout(() => { estado.consulta = $("q").value; estado.limite = 30; estado.aba = "inicio"; mostrarVista(temBusca() ? "busca" : "inicio"); pedirBusca(); }, 90);
  });
  $("form-busca").addEventListener("submit", (e) => { e.preventDefault(); $("q").blur(); });
  $("limpar").addEventListener("click", () => { buscarAgora(""); $("q").focus(); });
  $("abrir-lojas").addEventListener("click", abrirLojas);
  $("limpar-loja").addEventListener("click", () => { definirFiltro(null); $("abrir-lojas").focus(); });
  $("busca-loja").addEventListener("input", renderOpcoesLojas);
  for (const b of document.querySelectorAll("[data-modo]")) b.addEventListener("click", () => {
    estado.modoLojas = b.dataset.modo;
    for (const x of document.querySelectorAll("[data-modo]")) x.setAttribute("aria-pressed", String(x === b));
    renderOpcoesLojas();
  });
  $("dlg-lojas").addEventListener("close", () => { if ($("dlg-lojas").returnValue === "todos" && estado.filtro) definirFiltro(null); $("dlg-lojas").returnValue = ""; });
  $("abrir-filtros").addEventListener("click", () => {
    for (const c of document.querySelectorAll("[data-so]")) c.checked = estado.so[c.dataset.so];
    $("ordem").value = estado.ordem;
    $("dlg-filtros").showModal();
  });
  $("ordem").addEventListener("change", mudarFiltros);
  for (const c of document.querySelectorAll("[data-so]")) c.addEventListener("change", mudarFiltros);
  $("dlg-filtros").addEventListener("close", () => {
    if ($("dlg-filtros").returnValue === "limpar") { for (const c of document.querySelectorAll("[data-so]")) c.checked = false; $("ordem").value = ""; mudarFiltros(); }
    $("dlg-filtros").returnValue = "";
  });
  $("ficha").addEventListener("close", () => { delete $("ficha").dataset.k; });
  for (const d of document.querySelectorAll("dialog")) d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  ligarTema($("tema"));
  ligarInstalacao($("instalar"), avisar);
  $("compartilhar").addEventListener("click", (e) => { e.currentTarget.href = "https://wa.me/?text=" + encodeURIComponent("Cesta: onde está mais barato em Manaus. " + location.origin + location.pathname); });
  $("mais").addEventListener("click", () => { estado.limite += 30; pedirBusca(); });
  for (const b of document.querySelectorAll("[data-aba]")) b.addEventListener("click", () => irPara(b.dataset.aba));
  const abrirFontes = () => { renderFontes(); $("fontes").showModal(); };
  $("frescor").addEventListener("click", abrirFontes);
  $("abrir-fontes").addEventListener("click", abrirFontes);
  document.addEventListener("visibilitychange", conferirDia);
  addEventListener("pageshow", conferirDia);
}

// ---------- uso sem rede ----------
// ?sw=1 liga o service worker também em http local, para os testes.
const usarSW = "serviceWorker" in navigator && (location.protocol === "https:" || new URLSearchParams(location.search).get("sw") === "1");
/** O índice da primeira visita baixou antes de o service worker assumir: pede que ele o guarde. */
function guardarParaUsoSemRede() {
  if (!usarSW) return;
  navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ t: "guardar" })).catch(() => {});
}

estado.inicio = lerInicio();
ligar();
importarFavoritos();
lerDistancias();
const importados = importarDaClassica();
if (importados) avisar(importados + (importados === 1 ? " item trazido" : " itens trazidos") + " da sua lista antiga");
iniciarTrabalhador();
atualizarBarraFiltro();
renderInicio();
atualizarBotoes();
window.__cestaUtilMs = Math.round(performance.now());
if (!estado.inicio) buscarInicio();
if (usarSW) {
  const tinhaControle = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (tinhaControle) avisar("Versão nova pronta", { texto: "Atualizar", fazer: () => location.reload() });
  });
  const registrar = () => navigator.serviceWorker.register("sw.js").catch(() => {});
  if (document.readyState === "complete") registrar(); else addEventListener("load", registrar);
}

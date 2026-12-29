// Ficha do produto: todos os preços, histórico, rótulo e links. Baixa só a fatia do produto aberto.
import { apresentar, consultarOff, NOVA } from "../comum/composicao.js";
import { svgGrafico } from "../comum/historico.js";
import { dataCurta, fatiaDaChave, formatarPreco } from "./nucleo.js";
import { el, pintar } from "./tela.js";

const fatias = new Map();
const consultados = new Map(); // ean -> ficha, null (não existe) ou "erro"

function detalhe(k) {
  const n = fatiaDaChave(k);
  if (!fatias.has(n)) {
    fatias.set(n, fetch("data/v3/detalhes/" + n + ".json").then((r) => { if (!r.ok) throw new Error("resposta " + r.status); return r.json(); })
      .catch((e) => { fatias.delete(n); throw e; }));
  }
  return fatias.get(n).then((f) => f[k] || {});
}

function historico(h) {
  if (!h) return el("p", { class: "sub" }, "Ainda não há histórico deste produto. Ele é formado pelos sites dos supermercados, dia a dia.");
  const precos = h.map((x) => x[1]);
  const menor = Math.min(...precos), maior = Math.max(...precos);
  const svg = svgGrafico(h.map(([dia, preco]) => ({ dia, preco })));
  const resumo = menor === maior ? "Preço estável em " + formatarPreco(menor) + " de " + dataCurta(h[0][0]) + " a " + dataCurta(h[h.length - 1][0]) + "."
    : "De " + dataCurta(h[0][0]) + " a " + dataCurta(h[h.length - 1][0]) + ": menor " + formatarPreco(menor) + ", maior " + formatarPreco(maior) + ", último " + formatarPreco(precos[precos.length - 1]) + ".";
  svg.setAttribute("aria-label", "Gráfico do menor preço nos sites. " + resumo);
  return [svg, el("p", { class: "sub" }, resumo + " Menor preço do dia entre os sites dos supermercados.")];
}

const faixa = (rotulo, itens) => (itens.length ? el("p", { class: "alergenos" }, [el("b", {}, rotulo + ": "), itens.map((i) => i.nome).join(", ")]) : null);
const credito = () => el("p", { class: "sub" }, ["Fonte: ", el("a", { href: "https://world.openfoodfacts.org", target: "_blank", rel: "noopener" }, "Open Food Facts"), ", cadastro colaborativo que pode estar incompleto. Confira sempre a embalagem."]);

function rotulo(p, ficha, consultar) {
  if (!p.ean) return el("p", { class: "sub" }, "Produto sem código de barras: não há rótulo cadastrado.");
  if (ficha === undefined) return [el("p", { class: "sub" }, "O rótulo não está guardado no Cesta."), el("button", { type: "button", class: "btn-sec", onclick: consultar }, "Consultar no Open Food Facts")];
  if (ficha === "erro") return [el("p", { class: "sub" }, "A ficha não pôde ser consultada agora."), el("button", { type: "button", class: "btn-sec", onclick: consultar }, "Tentar de novo")];
  if (!ficha) return [el("p", { class: "sub" }, "Sem ficha para este código."), credito()];
  const v = apresentar(ficha, { liquido: p.un === "l" });
  const porcao = Boolean(v.porcao) && v.linhas.some((l) => l.porcao);
  return [
    faixa("Contém", v.alergenos), faixa("O texto do rótulo cita", v.rotulo), faixa("Pode conter", v.tracos),
    v.alergenos.length || v.rotulo.length || v.tracos.length ? null : el("p", { class: "sub" }, "Nenhum alérgeno informado nesta ficha. Isso não garante que o produto não tenha."),
    v.nutriscore || v.nova || v.altoEm.length ? el("p", { class: "notas-rotulo" }, [
      ...v.altoEm.map((n) => el("span", { class: "selo selo-alto" }, "Alto em " + n)),
      v.nutriscore ? el("span", { class: "selo selo-sel" }, "Nutri-Score " + v.nutriscore.toUpperCase()) : null,
      v.nova ? el("span", { class: "selo selo-sel" }, NOVA[v.nova][0].toUpperCase() + NOVA[v.nova].slice(1)) : null,
    ]) : null,
    v.linhas.length ? el("table", { class: "cmp-tab nutri" }, [
      el("caption", {}, porcao ? "Por 100 g e por porção de " + v.porcao : "Por 100 " + (p.un === "l" ? "ml" : "g")),
      el("tbody", {}, v.linhas.map((l) => el("tr", {}, [el("th", { scope: "row" }, l.nome), el("td", {}, l.cem), porcao ? el("td", {}, l.porcao) : null]))),
    ]) : null,
    v.ingredientes ? el("details", {}, [el("summary", {}, "Ingredientes"), el("p", {}, v.trechos.map((t) => (t.marca ? el("mark", {}, t.texto) : t.texto)))])
      : el("p", { class: "sub" }, v.ingredientesRuins ? "Ingredientes sem qualidade para leitura." : "Ingredientes não informados."),
    credito(),
  ];
}

/**
 * Abre a ficha. `ui` traz do app o que é comum às telas: pedir, topo(p, lojas) e
 * linhaOferta(o, lojas, melhor, url).
 */
export async function abrirFicha(item, ui) {
  const dlg = document.getElementById("ficha");
  const caixa = document.getElementById("ficha-corpo");
  const titulo = document.getElementById("ficha-titulo");
  titulo.textContent = item.nome;
  pintar(caixa, el("p", { class: "sub" }, "Carregando…"));
  if (!dlg.open) dlg.showModal();
  dlg.dataset.k = item.k;
  let r;
  try { r = await ui.pedir({ t: "produtos", itens: [item] }); } catch { r = null; }
  if (dlg.dataset.k !== item.k) return;
  const p = r?.itens[0];
  if (!p || p.falta) { pintar(caixa, el("p", {}, r ? "Este produto não está no catálogo de hoje." : "A ficha não abriu. Feche e tente de novo.")); return; }
  titulo.textContent = p.nome;
  let d = null, falhou = false;
  const desenhar = () => {
    if (dlg.dataset.k !== item.k) return;
    const ficha = consultados.has(p.ean) ? consultados.get(p.ean) : d?.c;
    const consultar = async () => {
      let f;
      try { f = await consultarOff(p.ean); } catch { f = "erro"; }
      consultados.set(p.ean, f);
      desenhar();
    };
    const espera = el("p", { class: "sub" }, falhou ? "Não abriu agora. Confira a internet e tente de novo." : "Carregando…");
    const secao = (k, h, filhos) => el("section", { class: "ficha-parte", "data-k": k }, [el("h3", {}, h), ...[].concat(filhos)]);
    pintar(caixa, [
      el("div", { class: "ficha-topo", "data-k": "topo" }, ui.topo(p, r.lojas)),
      secao("precos", p.ofertas.length === 1 ? "1 preço em Manaus" : p.ofertas.length + " preços em Manaus", el("ul", { class: "ofertas" }, p.ofertas.map((o) => ui.linhaOferta(o, r.lojas, false, d?.u?.[o[0]])))),
      secao("historico", "Histórico de preço", d ? historico(d.h) : espera),
      secao("rotulo", "Rótulo e nutrição", d ? rotulo(p, ficha, consultar) : espera.cloneNode(true)),
      el("p", { "data-k": "amazon" }, el("a", { class: "link", href: "https://www.amazon.com.br/s?k=" + encodeURIComponent(p.nome), target: "_blank", rel: "noopener" }, "Buscar na Amazon")),
    ]);
  };
  desenhar();
  try { d = await detalhe(p.k); } catch { falhou = true; }
  desenhar();
}

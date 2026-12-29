// Telas Ofertas e Mercados. Os dados vêm prontos de data/v3/ofertas.json, baixado na primeira visita a uma delas.
import { linkComoChegar } from "../comum/lojas.js";
import { comDistancia, lerFavoritos, lerLocalizacao, textoKm } from "./aparelho.js";
import { dataCurta, formatarPreco } from "./nucleo.js";
import { el, pintar } from "./tela.js";

let promessa = null;
export function carregarOfertas() {
  promessa = promessa || fetch("data/v3/ofertas.json").then((r) => { if (!r.ok) throw new Error("resposta " + r.status); return r.json(); })
    .catch((e) => { promessa = null; throw e; });
  return promessa;
}

const ABAS = [["quedas", "Quedas"], ["promocoes", "Promoções"], ["diferencas", "Diferenças"], ["favoritos", "Favoritos"]];
const EXPLICA = {
  quedas: "Ficaram mais baratos no mesmo supermercado, comparando com a coleta anterior.",
  promocoes: "O próprio site do supermercado anuncia preço antigo e preço novo.",
  diferencas: "O mesmo produto, hoje, em dois supermercados.",
  favoritos: "Produtos que você marcou com a estrela, com o menor preço de hoje.",
};

function linhaDeOferta(o, lojas, ui) {
  const queda = o.antes > o.preco ? "−" + ui.pct((1 - o.preco / o.antes) * 100) : "";
  return el("li", { class: "card oferta", "data-k": o.k + "|" + o.li }, [
    el("header", {}, [el("div", {}, el("h2", {}, el("button", { type: "button", class: "nome-link", onclick: () => ui.abrir(o) }, o.nome))), ui.botaoAdicionar(o.k, o.nome)]),
    el("p", { class: "preco" }, [formatarPreco(o.preco), o.antes > o.preco ? el("small", {}, [" ", el("s", {}, formatarPreco(o.antes)), " "]) : null, queda ? el("span", { class: "selo selo-queda" }, queda) : null]),
    el("p", { class: "loja" }, ui.lojaComOrigem(lojas[o.li], o.dia, "", false)),
    o.maior ? el("p", { class: "dif-menor" }, [el("b", {}, formatarPreco(o.maior - o.preco) + " a menos"), " que em " + ui.linhaLoja(lojas[o.liMaior]) + " (" + formatarPreco(o.maior) + ")"]) : null,
    o.de ? el("p", { class: "meta" }, o.media ? "Comparado com a média desde " + dataCurta(o.de) : "Preço anterior de " + dataCurta(o.de)) : null,
  ]);
}

async function favoritos(ui) {
  const guardados = lerFavoritos();
  if (!guardados.length) return el("div", { class: "vazio" }, [el("p", {}, "Você ainda não tem favoritos."), el("p", { class: "sub" }, "Toque na estrela de um produto na busca. O Cesta avisa aqui quando ele ficar mais barato.")]);
  const r = await ui.pedir({ t: "produtos", itens: guardados });
  const itens = r.itens.map((p, i) => ({ p, f: guardados[i], o: p.falta ? null : p.ofertas.find((x) => !x[5] && r.lojas[x[0]]?.[2] !== "online") }));
  const caiu = (x) => (x.o && x.f.preco > x.o[1] ? 1 - x.o[1] / x.f.preco : 0);
  itens.sort((a, b) => caiu(b) - caiu(a));
  return el("ul", { class: "grade ofertas-grade" }, itens.map(({ p, f, o }) => {
    const nome = p.nome || f.nome || "Produto favorito";
    const k = p.k || f.k;
    return el("li", { class: "card oferta", "data-k": k }, [
      el("header", {}, [el("div", {}, el("h2", {}, p.falta ? nome : el("button", { type: "button", class: "nome-link", onclick: () => ui.abrir({ k, nome }) }, nome))), p.falta ? null : ui.botaoAdicionar(k, nome)]),
      o ? el("p", { class: "preco" }, [formatarPreco(o[1]), caiu({ o, f }) ? el("span", { class: "selo selo-queda" }, "−" + ui.pct(caiu({ o, f }) * 100)) : null]) : el("p", { class: "produto velho" }, p.falta ? "Fora do catálogo de hoje." : "Sem preço recente."),
      o ? el("p", { class: "loja" }, ui.lojaComOrigem(r.lojas[o[0]], o[2], o[4], o[6])) : null,
      f.preco && o && o[1] !== f.preco ? el("p", { class: "meta" }, "Quando você marcou: " + formatarPreco(f.preco)) : null,
      el("p", { class: "card-acoes" }, ui.botaoFavorito(k, nome, f.preco)),
    ]);
  }));
}

/** `est` = { aba, soLista, limite }. */
export async function renderOfertas(est, ui) {
  const box = document.getElementById("ofertas");
  const trocar = (mudanca) => { Object.assign(est, mudanca); renderOfertas(est, ui); };
  const topo = [
    el("div", { class: "modos rolavel", role: "group", "aria-label": "Tipo de oferta", "data-k": "modos" }, ABAS.map(([id, nome]) => el("button", { type: "button", "data-oferta": id, "aria-pressed": String(est.aba === id), onclick: () => trocar({ aba: id, limite: 30 }) }, nome))),
    el("p", { class: "sub", "data-k": "explica" }, EXPLICA[est.aba]),
  ];
  const vez = (est.vez = (est.vez || 0) + 1);
  if (!box.childNodes.length) pintar(box, [...topo, ...ui.esqueletos(3)]);
  let corpo;
  try {
    if (est.aba === "favoritos") corpo = [await favoritos(ui)];
    else {
      const d = await carregarOfertas();
      const naLista = new Set(ui.lerLista().map((i) => i.k));
      const todos = d[est.aba].filter((o) => !ui.velho(o.dia));
      const itens = est.soLista ? todos.filter((o) => naLista.has(o.k)) : todos;
      corpo = [
        el("label", { class: "opcao", "data-k": "so-lista" }, [el("input", { type: "checkbox", id: "so-lista", checked: est.soLista, onchange: (e) => trocar({ soLista: e.target.checked, limite: 30 }) }), "Só itens da minha lista"]),
        itens.length ? el("ul", { class: "grade ofertas-grade", "data-k": "itens" }, itens.slice(0, est.limite).map((o) => linhaDeOferta(o, d.lojas, ui)))
          : el("p", { class: "vazio", "data-k": "nada" }, est.soLista ? "Nenhum item da sua lista aparece aqui hoje." : "Nada para mostrar na coleta de hoje."),
        itens.length > est.limite ? el("button", { type: "button", class: "btn-sec", "data-k": "mais", onclick: () => trocar({ limite: est.limite + 30 }) }, "Mostrar mais") : null,
      ];
    }
  } catch { corpo = [ui.cartaoErro(() => renderOfertas(est, ui), "As ofertas não abriram. Confira a internet e tente de novo.")]; }
  if (vez === est.vez) pintar(box, [...topo, ...corpo.map((c, i) => { if (c && !c.dataset.k) c.dataset.k = est.aba + i; return c; })]);
}

export async function renderMercados(ui, recado = "") {
  const box = document.getElementById("mercados");
  if (!box.childNodes.length) pintar(box, ui.esqueletos(3));
  let d;
  try { d = await carregarOfertas(); } catch { pintar(box, ui.cartaoErro(() => renderMercados(ui), "Os mercados não abriram. Confira a internet e tente de novo.")); return; }
  const pos = lerLocalizacao();
  const lojas = comDistancia(d.fisicas, pos);
  const a = d.assai;
  pintar(box, [
    el("div", { class: "acoes-lista", "data-k": "acoes" }, [
      el("button", { type: "button", class: "btn", id: "perto", "aria-pressed": String(Boolean(pos)), onclick: ui.alternarLocal }, pos ? "Apagar minha localização" : "Perto de mim"),
      el("button", { type: "button", class: "btn-sec", onclick: ui.abrirLojas }, "Escolher entre todas as lojas"),
    ]),
    el("p", { class: "sub", role: "status", id: "status-local", "data-k": "status" }, recado || (pos ? "Distâncias em linha reta. Sua localização fica só neste aparelho." : "A localização é pedida só quando você toca e fica só neste aparelho.")),
    el("ul", { class: "grade mercados-grade", "data-k": "lojas" }, lojas.map((f) => el("li", { class: "card", "data-k": f.nome }, [
      el("header", {}, [el("div", { class: "titulo-card" }, [ui.emblema(f.loja.split("|")), el("div", {}, [el("h2", {}, f.nome), f.km != null ? el("p", { class: "meta km" }, "a " + textoKm(f.km)) : null])])]),
      el("p", { class: "produto" }, f.endereco),
      el("p", { class: "card-acoes" }, [
        f.loja.split("|")[0] ? el("button", { type: "button", class: "ver", onclick: () => ui.verProdutos(f.loja) }, "Ver produtos") : null,
        el("a", { class: "link", href: linkComoChegar(f), target: "_blank", rel: "noopener", "aria-label": "Como chegar em " + f.nome }, "Como chegar"),
      ]),
    ]))),
    a ? el("section", { class: "card", id: "assai", "data-k": "assai" }, [
      el("h2", {}, "Assaí: encartes de Manaus"),
      el("p", { class: "produto" }, "Lojas: " + a.lojas.map((n) => n.replace(/^Assaí Manaus\s*/, "") || n).join(", ") + "."),
      a.encartes.length ? el("ul", { class: "encartes" }, a.encartes.map((e) => el("li", {}, ["Válido de " + dataCurta(e.de) + " a " + dataCurta(e.ate) + ": ", ...e.imagens.map((u, i) => el("a", { class: "link", href: u, target: "_blank", rel: "noopener" }, "página " + (i + 1)))])))
        : el("p", { class: "sub" }, "Nenhum encarte vigente nesta coleta."),
      el("p", { class: "sub" }, [a.nota + " ", el("a", { href: "https://www.assai.com.br/ofertas", target: "_blank", rel: "noopener" }, "Ofertas no site do Assaí")]),
    ]) : null,
    d.sem_coleta.length ? el("details", { class: "card", "data-k": "sem" }, [el("summary", {}, "Mercados sem preço de site (" + d.sem_coleta.length + ")"), el("p", { class: "sub" }, "Os preços deles entram só pelas notas fiscais, quando há."), el("ul", { class: "sem-coleta" }, d.sem_coleta.map((s) => el("li", {}, [el("b", {}, s.nome + ": "), s.motivo])))]) : null,
  ]);
}

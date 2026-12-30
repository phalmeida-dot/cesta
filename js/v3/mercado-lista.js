// Cesta v3.4 — compra em um mercado e comparação com os demais.
// Cada mercado é uma única loja; valores em centavos já multiplicados pela quantidade.
import { formatarPreco } from "./nucleo.js";

const chaveSel = (s) => s.tipo + "|" + String(s.id);
export const textoItens = (n) => n + (n === 1 ? " item" : " itens");

export function textoDiferenca(d) {
  if (d == null || !Number.isFinite(d)) return "Sem itens em comum";
  const v = Math.round(d);
  if (v === 0) return "Mesmo preço";
  const valor = formatarPreco(Math.abs(v)).replace("R$ ", "R$\u00a0");
  return (v > 0 ? "+" + valor + " mais caro" : "-" + valor + " mais barato");
}

/** Prepara todos os mercados com preço para algum item da lista, sem limite de quantidade. */
export function prepararMercados(precos, itens, rkRede, rkLoja, lojas, chaveRedeDe, { nomes = [], naoResolvidos = [], dias = [] } = {}) {
  const unidades = {};
  for (const [li, m] of precos.porUnidade) {
    unidades[li] = {
      valores: itens.map((it, pos) => (m.has(pos) ? m.get(pos)[0] * it.qtd : null)),
      datas: itens.map((it, pos) => (m.has(pos) ? dias[m.get(pos)[3]] || "" : "")),
    };
  }
  const montar = (l) => {
    const loja = lojas[l.li] || [];
    const bairro = loja[1] || "";
    const base = l.tipo === "rede" ? l.nome : l.nome + (bairro ? " · " + bairro : site(loja) ? " · site da rede" : "");
    return {
      id: l.id, tipo: l.tipo, li: l.li, rede: chaveRedeDe(l.li),
      nome: l.nome, base,
      local: site(loja) ? "Preços do site da rede" : (loja[0] || l.nome) + (bairro ? " · " + bairro : loja[3] ? " · " + loja[3] : ""),
      endereco: loja[3] || "",
    };
  };
  const redes = rkRede.map(montar), individuais = rkLoja.map(montar);
  // Unidades diferentes podem ter o mesmo nome e bairro: o endereço as distingue.
  for (const grupo of [individuais]) {
    const cont = new Map();
    for (const m of grupo) cont.set(m.base, (cont.get(m.base) || 0) + 1);
    const usados = new Map();
    for (const m of grupo) {
      if (cont.get(m.base) > 1) {
        const end = m.endereco.split(" · CEP")[0].split(/\s+[–—-]\s+|,\s*Manaus/i)[0].trim();
        const n = (usados.get(m.base) || 0) + 1;
        usados.set(m.base, n);
        m.base += " · " + (end || "unidade " + n);
        if (end) m.local += " · " + end;
      }
      delete m.endereco;
    }
  }
  for (const m of redes) delete m.endereco;
  // Garante rótulos únicos mesmo se dois endereços forem iguais.
  const vistos = new Map();
  for (const m of individuais) {
    const n = (vistos.get(m.base) || 0) + 1;
    vistos.set(m.base, n);
    if (n > 1) m.base += " (" + n + ")";
  }
  return {
    redes, lojas: individuais, unidades,
    itens: itens.map((it, pos) => {
      const inf = precos.info[pos];
      return {
        nome: nomes[pos] || "Item sem nome", qtd: it.qtd,
        menor: inf.menor != null ? inf.menor * it.qtd : null,
        menorLoja: inf.menorLoja,
        menorData: inf.menorLoja != null ? dias[inf.menorDia] || "" : "",
      };
    }),
    naoResolvidos,
  };
}
const site = (l) => l?.[2] === "site" && !l[1];

export function acharMercado(dados, sel) {
  if (!dados || !sel) return null;
  const grupo = sel.tipo === "rede" ? dados.redes : sel.tipo === "loja" ? dados.lojas : [];
  return grupo.find((m) => m.id === sel.id) || null;
}

/** Diferença sempre nos mesmos itens: o outro mercado menos o escolhido. */
function compararValores(a, b) {
  let comuns = 0, somaA = 0, somaB = 0, total = 0, cobertos = 0;
  let soA = 0, soB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i], y = b[i];
    const temA = x != null, temB = y != null;
    if (temB) { total += y; cobertos += 1; }
    if (temA && temB) { comuns += 1; somaA += x; somaB += y; }
    else if (temA) soA += 1;
    else if (temB) soB += 1;
  }
  const totalA = Math.round(somaA), totalB = Math.round(somaB);
  return {
    total: Math.round(total), cobertos, comuns, soA, soB,
    mesmaCobertura: soA === 0 && soB === 0,
    escolhidoComuns: totalA, outroComuns: totalB,
    diferenca: comuns ? totalB - totalA : null,
  };
}

export function compararMercado(dados, sel, { tipo = sel?.tipo || "rede" } = {}) {
  const m = acharMercado(dados, sel);
  if (!m) return null;
  const a = dados.unidades[m.li];
  const va = a.valores;
  const totalLista = dados.itens.length + dados.naoResolvidos.length;
  const faltam = [];
  const linhas = [];
  let soma = 0, cobertos = 0;
  dados.itens.forEach((it, pos) => {
    const v = va[pos];
    if (v == null) {
      faltam.push({ nome: it.nome, emOutro: it.menor != null });
    } else {
      soma += v;
      cobertos += 1;
    }
    linhas.push({
      pos, nome: it.nome, qtd: it.qtd,
      valor: v == null ? null : Math.round(v), dia: a.datas[pos],
      menor: it.menor == null ? null : Math.round(it.menor), menorLoja: it.menorLoja, menorDia: it.menorData,
    });
  });
  for (const nome of dados.naoResolvidos) faltam.push({ nome, emOutro: false });

  const menores = dados.itens.map((it) => it.menor);
  const dividido = compararValores(va, menores);
  dividido.mercados = new Set(dados.itens.filter((it) => it.menor != null).map((it) => it.menorLoja)).size;

  const outros = [];
  for (const o of tipo === "loja" ? dados.lojas : dados.redes) {
    if (chaveSel(o) === chaveSel(m) || o.li === m.li) continue;
    outros.push({ ...o, ...compararValores(va, dados.unidades[o.li].valores) });
  }
  // Primeiro quem tem exatamente os mesmos itens (do mais barato ao mais caro);
  // depois, quem tem mais itens. Diferenças de cobertura nunca entram como total direto.
  outros.sort((x, y) =>
    Number(y.mesmaCobertura) - Number(x.mesmaCobertura) ||
    (x.mesmaCobertura ? x.total - y.total : y.cobertos - x.cobertos) ||
    (x.diferenca ?? Infinity) - (y.diferenca ?? Infinity) ||
    x.base.localeCompare(y.base, "pt-BR")
  );
  return {
    mercado: m, total: Math.round(soma), cobertos, totalLista, faltam,
    completo: cobertos === totalLista,
    dividido, outros, linhas,
    contagens: {
      rede: dados.redes.filter((o) => chaveSel(o) !== chaveSel(m) && o.li !== m.li).length,
      loja: dados.lojas.filter((o) => chaveSel(o) !== chaveSel(m) && o.li !== m.li).length,
    },
  };
}

/** Total de cada opção do seletor. */
export function opcoesMercados(dados) {
  if (!dados) return { redes: [], lojas: [] };
  const mapear = (m) => {
    let total = 0, cobertos = 0;
    for (const v of dados.unidades[m.li].valores) if (v != null) { total += v; cobertos += 1; }
    return { ...m, total: Math.round(total), cobertos };
  };
  return { redes: dados.redes.map(mapear), lojas: dados.lojas.map(mapear) };
}

export const selecionarMercado = (m) => ({ tipo: m.tipo, id: m.id });

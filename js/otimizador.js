// Otimizador da Lista da Semana.
// Usa somente preços presentes nos dados. Item sem preço numa rede conta como
// "sem registro" e nunca entra como R$ 0.

function ofertaValida(oferta, semOnline) {
  if (!oferta || oferta.pago) return false;
  if (!Number.isFinite(oferta.preco) || oferta.preco <= 0) return false;
  if (semOnline && (oferta.amazon || oferta.origem === "amazon")) return false;
  return true;
}

export function precoNoMercado(produto, mercadoId, semOnline = false) {
  let melhor = null;
  for (const oferta of produto?.ofertas || []) {
    if (oferta.mercado !== mercadoId || !ofertaValida(oferta, semOnline)) continue;
    if (!melhor || oferta.preco < melhor.preco) melhor = oferta;
  }
  return melhor;
}

function nomeDoItem(item, produto) {
  return produto?.nome || item.nome || "Item fora do catálogo";
}

function qtdDe(item) {
  const q = Number(item.qtd);
  return Number.isFinite(q) && q > 0 ? q : 1;
}

// Ranking de mercado único. A economia vs. o mais caro só compara redes que
// têm registro de exatamente os mesmos itens (mesma cesta), para não premiar
// quem tem menos itens.
export function rankingMercadoUnico(lista, porId, mercados, { semOnline = true } = {}) {
  const itens = (lista || []).map((item) => {
    const produto = porId.get(item.id);
    return { id: item.id, qtd: qtdDe(item), nome: nomeDoItem(item, produto), produto };
  });
  const linhas = [];
  for (const mercado of mercados || []) {
    if (semOnline && mercado.online) continue;
    let total = 0;
    const faltando = [];
    const cobertos = [];
    for (const item of itens) {
      const oferta = precoNoMercado(item.produto, mercado.id, semOnline);
      if (!oferta) {
        faltando.push(item.nome);
        continue;
      }
      cobertos.push(item.id);
      total += oferta.preco * item.qtd;
    }
    if (!cobertos.length) continue;
    linhas.push({
      mercado,
      total,
      encontrados: cobertos.length,
      totalItens: itens.length,
      faltam: faltando.length,
      faltando,
      assinatura: cobertos.join("|"),
      completo: itens.length > 0 && cobertos.length === itens.length,
    });
  }
  for (const linha of linhas) {
    const mesmos = linhas.filter((outra) => outra.assinatura === linha.assinatura);
    const maisCaro = mesmos.reduce((a, b) => (b.total > a.total ? b : a), mesmos[0]);
    linha.maisCaroMesmaCesta = maisCaro;
    linha.comparaveis = mesmos.length;
    linha.economiaVsMaisCaro = maisCaro.total - linha.total;
    linha.economiaPct = maisCaro.total > 0 ? (linha.economiaVsMaisCaro / maisCaro.total) * 100 : 0;
  }
  linhas.sort(
    (a, b) => b.encontrados - a.encontrados || a.total - b.total || a.mercado.nome.localeCompare(b.mercado.nome, "pt-BR"),
  );
  const completos = linhas.filter((l) => l.completo).sort((a, b) => a.total - b.total);
  return {
    totalItens: itens.length,
    linhas,
    completos,
    melhorCompleto: completos[0] || null,
    melhorCobertura: linhas[0] || null,
  };
}

function pares(lista, porId, mercados, semOnline) {
  const itens = (lista || []).map((item) => {
    const produto = porId.get(item.id);
    return { id: item.id, qtd: qtdDe(item), nome: nomeDoItem(item, produto), produto };
  });
  const elegiveis = (mercados || []).filter((m) => !(semOnline && m.online));
  const saida = [];
  for (let i = 0; i < elegiveis.length; i += 1) {
    for (let j = i + 1; j < elegiveis.length; j += 1) {
      const a = elegiveis[i];
      const b = elegiveis[j];
      let total = 0;
      const itensA = [];
      const itensB = [];
      const faltando = [];
      const cobertos = [];
      for (const item of itens) {
        const oa = precoNoMercado(item.produto, a.id, semOnline);
        const ob = precoNoMercado(item.produto, b.id, semOnline);
        if (!oa && !ob) {
          faltando.push(item.nome);
          continue;
        }
        cobertos.push(item.id);
        const linha = { id: item.id, nome: item.nome, qtd: item.qtd };
        if (oa && (!ob || oa.preco <= ob.preco)) itensA.push({ ...linha, preco: oa.preco, subtotal: oa.preco * item.qtd, oferta: oa });
        else itensB.push({ ...linha, preco: ob.preco, subtotal: ob.preco * item.qtd, oferta: ob });
        total += (oa && (!ob || oa.preco <= ob.preco) ? oa.preco : ob.preco) * item.qtd;
      }
      if (!itensA.length || !itensB.length) continue;
      saida.push({
        a,
        b,
        total,
        itensA,
        itensB,
        faltando,
        encontrados: cobertos.length,
        totalItens: itens.length,
        assinatura: cobertos.join("|"),
        completo: itens.length > 0 && cobertos.length === itens.length,
      });
    }
  }
  return saida;
}

function qtdPorId(lista) {
  return new Map((lista || []).map((item) => [item.id, qtdDe(item)]));
}

function custoNoMercado(ids, lista, porId, mercadoId, semOnline) {
  const qtds = qtdPorId(lista);
  let total = 0;
  for (const id of ids) {
    const oferta = precoNoMercado(porId.get(id), mercadoId, semOnline);
    if (!oferta) return null;
    total += oferta.preco * (qtds.get(id) || 1);
  }
  return total;
}

function custoNoPar(ids, lista, porId, a, b, semOnline) {
  const qtds = qtdPorId(lista);
  let total = 0;
  for (const id of ids) {
    const produto = porId.get(id);
    const oa = precoNoMercado(produto, a.id, semOnline);
    const ob = precoNoMercado(produto, b.id, semOnline);
    if (!oa && !ob) return null;
    total += Math.min(oa ? oa.preco : Infinity, ob ? ob.preco : Infinity) * (qtds.get(id) || 1);
  }
  return total;
}

// Melhor estratégia dividida em até 2 mercados, com comparação justa:
// o par é comparado com o melhor mercado único somente sobre o subconjunto de
// itens que o mercado único de referência cobre (e que o par também cobre).
// Itens que o par cobre a mais aparecem separados e não entram na economia.
export function melhorPar(lista, porId, mercados, { semOnline = true } = {}) {
  if (!lista?.length) return null;
  const rank = rankingMercadoUnico(lista, porId, mercados, { semOnline });
  const todos = pares(lista, porId, mercados, semOnline);
  if (!todos.length) return null;
  const referencia = rank.melhorCompleto || rank.melhorCobertura;
  if (!referencia) return null;
  const idsRef = referencia.assinatura ? referencia.assinatura.split("|").filter(Boolean) : [];
  if (!idsRef.length) return null;

  const avaliados = [];
  for (const par of todos) {
    const idsPar = new Set(par.assinatura.split("|").filter(Boolean));
    const comuns = idsRef.filter((id) => idsPar.has(id));
    if (!comuns.length) continue;
    const cobreReferencia = comuns.length === idsRef.length;
    const totalComum = custoNoPar(comuns, lista, porId, par.a, par.b, semOnline);
    const baseReferencia = custoNoMercado(comuns, lista, porId, referencia.mercado.id, semOnline);
    if (totalComum == null || baseReferencia == null) continue;
    const extras = [...idsPar].filter((id) => !idsRef.includes(id));
    avaliados.push({ par, comuns, cobreReferencia, totalComum, baseReferencia, extras });
  }
  if (!avaliados.length) return null;
  // Prefere pares que cobrem tudo o que a referência cobre; depois, maior economia.
  avaliados.sort(
    (x, y) =>
      Number(y.cobreReferencia) - Number(x.cobreReferencia) ||
      y.comuns.length - x.comuns.length ||
      x.totalComum - y.totalComum ||
      y.par.encontrados - x.par.encontrados,
  );
  const e = avaliados[0];
  const economia = e.baseReferencia - e.totalComum;
  const nomes = new Map((lista || []).map((item) => [item.id, nomeDoItem(item, porId.get(item.id))]));
  return {
    ...e.par,
    referencia,
    referenciaCompleta: Boolean(rank.melhorCompleto),
    idsComparados: e.comuns,
    itensComparados: e.comuns.length,
    itensReferencia: idsRef.length,
    cobreReferencia: e.cobreReferencia,
    totalComparado: e.totalComum,
    baseReferencia: e.baseReferencia,
    itensExtras: e.extras,
    nomesExtras: e.extras.map((id) => nomes.get(id) || id),
    economia,
    economiaPct: e.baseReferencia > 0 ? (economia / e.baseReferencia) * 100 : 0,
    valeAPena: economia > 0,
  };
}

// Itens da lista sem preço em nenhuma rede considerada.
export function itensSemRegistro(lista, porId, mercados, { semOnline = true } = {}) {
  const elegiveis = (mercados || []).filter((m) => !(semOnline && m.online));
  return (lista || [])
    .filter((item) => {
      const produto = porId.get(item.id);
      return !elegiveis.some((m) => precoNoMercado(produto, m.id, semOnline));
    })
    .map((item) => nomeDoItem(item, porId.get(item.id)));
}

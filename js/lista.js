const CHAVE = "cesta.lista.v1";

export function lerLista() {
  try {
    const cru = localStorage.getItem(CHAVE);
    if (!cru) return [];
    const dados = JSON.parse(cru);
    if (!Array.isArray(dados)) return [];
    return dados
      .filter((item) => item && typeof item.id === "string" && Number.isFinite(item.qtd) && item.qtd > 0)
      .map((item) => ({
        id: item.id,
        qtd: Math.min(99, Math.round(item.qtd)),
        comprado: Boolean(item.comprado),
        nome: typeof item.nome === "string" ? item.nome : "",
      }));
  } catch {
    return [];
  }
}

export function salvarLista(itens) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(itens));
  } catch {
    /* armazenamento indisponível */
  }
}

export function adicionar(id, nome = "") {
  const itens = lerLista();
  if (itens.some((item) => item.id === id)) return itens;
  itens.push({ id, qtd: 1, comprado: false, nome });
  salvarLista(itens);
  return itens;
}

export function alternarComprado(id) {
  const itens = lerLista().map((item) => (item.id === id ? { ...item, comprado: !item.comprado } : item));
  salvarLista(itens);
  return itens;
}

export function limparComprados() {
  const itens = lerLista().map((item) => ({ ...item, comprado: false }));
  salvarLista(itens);
  return itens;
}

export function alterarQtd(id, qtd) {
  const itens = lerLista()
    .map((item) => (item.id === id ? { ...item, qtd } : item))
    .filter((item) => item.qtd > 0);
  salvarLista(itens);
  return itens;
}

export function remover(id) {
  const itens = lerLista().filter((item) => item.id !== id);
  salvarLista(itens);
  return itens;
}

export function limpar() {
  salvarLista([]);
}

export function totais(lista, porId, mercados) {
  const linhas = mercados.map((mercado) => {
    let total = 0;
    let faltam = 0;
    for (const item of lista) {
      const produto = porId.get(item.id);
      if (!produto) {
        faltam += 1;
        continue;
      }
      const oferta = produto.ofertas.find((o) => o.mercado === mercado.id && !o.pago);
      if (!oferta) {
        faltam += 1;
        continue;
      }
      total += oferta.preco * item.qtd;
    }
    return {
      mercado,
      total,
      faltam,
      completo: faltam === 0 && lista.length > 0,
    };
  });
  const completos = linhas.filter((linha) => linha.completo).sort((a, b) => a.total - b.total);
  return { linhas, vencedor: completos[0] || null, par: null };
}

function ofertaDo(produto, mercadoId, semOnline = false) {
  return (
    produto?.ofertas?.find((oferta) => {
      if (oferta.mercado !== mercadoId || oferta.pago) return false;
      if (semOnline && (oferta.amazon || oferta.origem === "amazon")) return false;
      return true;
    }) || null
  );
}

function ofertasDoItem(produto, semOnline) {
  return (produto?.ofertas || []).filter((oferta) => {
    if (oferta.pago) return false;
    if (semOnline && (oferta.amazon || oferta.origem === "amazon")) return false;
    return Number.isFinite(oferta.preco);
  });
}

// Totais por mercado sem misturar lista completa com lista parcial.
// O total "item a item" soma, para cada produto, o menor preço disponível.
export function compararCesta(lista, porId, mercados, semOnline = false) {
  const itens = lista.map((item) => {
    const produto = porId.get(item.id);
    const ofertas = ofertasDoItem(produto, semOnline);
    const melhor = ofertas.reduce((atual, oferta) => (!atual || oferta.preco < atual.preco ? oferta : atual), null);
    return { id: item.id, qtd: item.qtd, nome: produto?.nome || "Item fora do catálogo", melhor };
  });
  const comPreco = itens.filter((item) => item.melhor);
  const totalItens = comPreco.reduce((soma, item) => soma + item.melhor.preco * item.qtd, 0);
  const linhas = [];
  for (const mercado of mercados) {
    if (semOnline && mercado.online) continue;
    let total = 0;
    let totalMesmos = 0;
    let encontrados = 0;
    const faltando = [];
    for (const item of itens) {
      const produto = porId.get(item.id);
      const oferta = ofertaDo(produto, mercado.id, semOnline);
      if (!oferta) {
        faltando.push(item.nome);
        continue;
      }
      encontrados += 1;
      total += oferta.preco * item.qtd;
      if (item.melhor) totalMesmos += item.melhor.preco * item.qtd;
    }
    if (!encontrados) continue;
    linhas.push({
      mercado,
      total,
      totalMesmos,
      encontrados,
      faltam: lista.length - encontrados,
      faltando,
      completo: encontrados === lista.length && lista.length > 0,
    });
  }
  const completos = linhas.filter((linha) => linha.completo).sort((a, b) => a.total - b.total);
  const parciais = linhas.filter((linha) => !linha.completo).sort((a, b) => b.encontrados - a.encontrados || a.total - b.total);
  return {
    totalItens,
    itensComPreco: comPreco.length,
    itensSemPreco: itens.length - comPreco.length,
    completos,
    parciais,
    melhorCompleto: completos[0] || null,
  };
}

export function planos(lista, porId, mercados, distancias = {}) {
  const base = totais(lista, porId, mercados);
  const custo = (linha) => linha.total + Math.round((distancias[linha.mercado.id] || 0) * 150);
  const completos = base.linhas.filter((linha) => linha.completo).sort((a, b) => custo(a) - custo(b));
  let par = null;
  for (let i = 0; i < mercados.length; i += 1) {
    for (let j = i + 1; j < mercados.length; j += 1) {
      const a = mercados[i];
      const b = mercados[j];
      let total = 0;
      let faltam = 0;
      for (const item of lista) {
        const produto = porId.get(item.id);
        const oa = ofertaDo(produto, a.id);
        const ob = ofertaDo(produto, b.id);
        if (!oa && !ob) {
          faltam += 1;
          continue;
        }
        const precoA = oa ? oa.preco + Math.round((distancias[a.id] || 0) * 40) : Infinity;
        const precoB = ob ? ob.preco + Math.round((distancias[b.id] || 0) * 40) : Infinity;
        total += Math.min(precoA, precoB) * item.qtd;
      }
      if (faltam === 0 && lista.length && (!par || total < par.total)) {
        par = { a, b, total };
      }
    }
  }
  const vencedor = completos[0] || null;
  if (par && vencedor && par.total >= custo(vencedor)) par = null;
  return { ...base, vencedor, par };
}


// Divisão inteligente em até 2 mercados: mostra exatamente quais itens comprar em cada loja
// e quanto se economiza em relação ao melhor mercado único.
export function divisaoInteligente(lista, porId, mercados, semOnline = true) {
  if (!lista?.length) return null;
  const elegiveis = mercados.filter((m) => !(semOnline && m.online));
  const comp = compararCesta(lista, porId, elegiveis, semOnline);
  const melhorUnico = comp.melhorCompleto;
  let melhorPar = null;
  for (let i = 0; i < elegiveis.length; i += 1) {
    for (let j = i + 1; j < elegiveis.length; j += 1) {
      const a = elegiveis[i];
      const b = elegiveis[j];
      let total = 0;
      let faltam = 0;
      const itensA = [];
      const itensB = [];
      for (const item of lista) {
        const produto = porId.get(item.id);
        const oa = ofertaDo(produto, a.id, semOnline);
        const ob = ofertaDo(produto, b.id, semOnline);
        if (!oa && !ob) {
          faltam += 1;
          continue;
        }
        if (oa && (!ob || oa.preco <= ob.preco)) {
          total += oa.preco * item.qtd;
          itensA.push({ id: item.id, nome: produto?.nome || item.nome || "Item", qtd: item.qtd, preco: oa.preco });
        } else {
          total += ob.preco * item.qtd;
          itensB.push({ id: item.id, nome: produto?.nome || item.nome || "Item", qtd: item.qtd, preco: ob.preco });
        }
      }
      if (faltam === 0 && itensA.length && itensB.length && (!melhorPar || total < melhorPar.total)) {
        melhorPar = { a, b, total, itensA, itensB };
      }
    }
  }
  if (!melhorPar) return null;
  const economiaVsUnico = melhorUnico ? melhorUnico.total - melhorPar.total : 0;
  if (melhorUnico && economiaVsUnico <= 0) return null;
  return { ...melhorPar, melhorUnico, economiaVsUnico };
}

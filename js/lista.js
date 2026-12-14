const CHAVE = "cesta.lista.v1";

export function lerLista() {
  try {
    const cru = localStorage.getItem(CHAVE);
    if (!cru) return [];
    const dados = JSON.parse(cru);
    if (!Array.isArray(dados)) return [];
    return dados
      .filter((item) => item && typeof item.id === "string" && Number.isFinite(item.qtd) && item.qtd > 0)
      .map((item) => ({ id: item.id, qtd: Math.min(99, Math.round(item.qtd)) }));
  } catch {
    return [];
  }
}

export function salvarLista(itens) {
  localStorage.setItem(CHAVE, JSON.stringify(itens));
}

export function adicionar(id) {
  const itens = lerLista();
  if (itens.some((item) => item.id === id)) return itens;
  itens.push({ id, qtd: 1 });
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

function ofertaDo(produto, mercadoId) {
  return produto?.ofertas?.find((o) => o.mercado === mercadoId && !o.pago) || null;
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

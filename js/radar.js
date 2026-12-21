// Radar de quedas reais: compara o preço atual de cada produto em cada mercado
// com a coleta anterior do mesmo mercado e com a média recente da mesma série.
// Fonte: data/historico/series_mercados.json (snapshots diários reais).

export async function carregarSeries() {
  try {
    const r = await fetch("data/historico/series_mercados.json", { cache: "no-cache" });
    if (!r.ok) return null;
    const doc = await r.json();
    if (!doc || !Array.isArray(doc.dias)) return null;
    return doc;
  } catch {
    return null;
  }
}

// Opções: queda mínima de 3% e máxima de 60% (acima disso costuma ser erro de coleta/embalagem).
export function calcularQuedas(seriesDoc, porId, { minimoPct = 3, maximoPct = 60, referenciaDia = null } = {}) {
  if (!seriesDoc?.series) return [];
  const dias = [...seriesDoc.dias].sort();
  const diaAtual = referenciaDia || dias[dias.length - 1];
  const saida = [];
  for (const [id, mercados] of Object.entries(seriesDoc.series)) {
    const produto = porId?.get(id);
    if (!produto) continue;
    for (const [mercado, pontos] of Object.entries(mercados)) {
      const serie = [...pontos].filter(([d]) => d <= diaAtual).sort((a, b) => a[0].localeCompare(b[0]));
      const ultimo = serie[serie.length - 1];
      if (!ultimo || ultimo[0] !== diaAtual) continue;
      // O preço atual precisa continuar no catálogo atual, no mesmo mercado.
      const ofertaAtual = (produto.ofertas || []).find((o) => o.mercado === mercado && !o.sefaz && !o.amazon && o.preco > 0);
      if (!ofertaAtual || ofertaAtual.preco !== ultimo[1]) continue;
      const atual = ultimo[1];
      // coleta anterior do mesmo mercado: o ponto imediatamente anterior na série
      const antes = serie.slice(0, -1);
      const prev = antes[antes.length - 1] || null;
      const recentes = antes.slice(-4).map(([, p]) => p);
      const media = recentes.length ? recentes.reduce((s, p) => s + p, 0) / recentes.length : null;
      let base = null;
      let tipo = null;
      let diaBase = null;
      if (prev && prev[1] > atual) {
        base = prev[1];
        diaBase = prev[0];
        tipo = "coleta anterior";
      }
      if (media && media > atual && (!base || media > base)) {
        // média recente maior que o preço anterior: queda em relação à média
        if (!prev || prev[1] <= atual) {
          base = Math.round(media);
          diaBase = antes[Math.max(0, antes.length - recentes.length)][0];
          tipo = "média recente";
        }
      }
      if (!base || base <= atual) continue;
      const pct = ((base - atual) / base) * 100;
      if (pct < minimoPct || pct > maximoPct) continue;
      saida.push({
        id,
        produto,
        mercado,
        anterior: base,
        atual,
        queda: base - atual,
        pct,
        tipo,
        diaAnterior: diaBase,
        dia: diaAtual,
      });
    }
  }
  return saida.sort((a, b) => b.pct - a.pct || b.queda - a.queda);
}

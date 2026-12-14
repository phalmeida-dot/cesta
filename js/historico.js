export async function carregarHistorico() {
  try {
    const resposta = await fetch("data/historico/indice.json", { cache: "no-cache" });
    if (!resposta.ok) return { dias: [], series: {} };
    const indice = await resposta.json();
    const dias = Array.isArray(indice.dias) ? indice.dias : [];
    const series = {};
    for (const dia of dias.slice(-14)) {
      const parte = await fetch(`data/historico/${dia}.json`, { cache: "no-cache" });
      if (!parte.ok) continue;
      const mapa = await parte.json();
      for (const [id, valor] of Object.entries(mapa)) {
        if (!series[id]) series[id] = [];
        const preco = typeof valor === "number" ? valor : valor?.n;
        if (Number.isFinite(preco)) series[id].push({ dia, preco });
      }
    }
    return { dias, series };
  } catch {
    return { dias: [], series: {} };
  }
}

export function quedaPercentual(serie, atualCentavos, hoje = new Date()) {
  if (!serie?.length || !Number.isFinite(atualCentavos)) return null;
  const limite = new Date(hoje);
  limite.setDate(limite.getDate() - 7);
  const iso = limite.toISOString().slice(0, 10);
  const antigos = serie.filter((ponto) => ponto.dia <= iso).sort((a, b) => a.dia.localeCompare(b.dia));
  const base = antigos[antigos.length - 1];
  if (!base || base.preco <= atualCentavos) return null;
  const pct = Math.round(((base.preco - atualCentavos) / base.preco) * 100);
  return pct >= 5 ? pct : null;
}

export function serieParaGrafico(serie) {
  return [...(serie || [])].sort((a, b) => a.dia.localeCompare(b.dia));
}

export function svgGrafico(pontos) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 320 140");
  svg.setAttribute("class", "grafico");
  svg.setAttribute("role", "img");
  if (!pontos.length) return svg;
  const precos = pontos.map((p) => p.preco);
  const min = Math.min(...precos);
  const max = Math.max(...precos);
  const span = Math.max(max - min, 1);
  const coords = pontos.map((ponto, i) => {
    const x = pontos.length === 1 ? 160 : 16 + (i * 288) / (pontos.length - 1);
    const y = 120 - ((ponto.preco - min) / span) * 96;
    return [x, y];
  });
  const linha = document.createElementNS(ns, "polyline");
  linha.setAttribute("fill", "none");
  linha.setAttribute("stroke", "#1e4636");
  linha.setAttribute("stroke-width", "2.5");
  linha.setAttribute("points", coords.map((c) => c.join(",")).join(" "));
  svg.append(linha);
  for (const [x, y] of coords) {
    const circulo = document.createElementNS(ns, "circle");
    circulo.setAttribute("cx", x);
    circulo.setAttribute("cy", y);
    circulo.setAttribute("r", "4");
    circulo.setAttribute("fill", "#1e4636");
    svg.append(circulo);
  }
  return svg;
}

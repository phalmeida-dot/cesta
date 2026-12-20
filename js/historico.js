// Histórico diário de preços (carregado sob demanda e em paralelo).

let promessaHistorico = null;

export function formatarDiaBr(iso) {
  if (!iso || typeof iso !== "string") return "";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}` : iso;
}

function hojeEmManaus(hoje = new Date()) {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Manaus",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(hoje);
  return partes; // YYYY-MM-DD
}

export async function carregarHistorico() {
  if (promessaHistorico) return promessaHistorico;
  promessaHistorico = (async () => {
    try {
      const resposta = await fetch("data/historico/indice.json", { cache: "no-cache" });
      if (!resposta.ok) return { dias: [], series: {} };
      const indice = await resposta.json();
      const dias = Array.isArray(indice?.dias) ? indice.dias.slice(-30) : [];
      const arquivos = await Promise.all(
        dias.map(async (dia) => {
          try {
            const arq = await fetch(`data/historico/${dia}.json`, { cache: "no-cache" });
            if (!arq.ok) return [dia, null];
            return [dia, await arq.json()];
          } catch {
            return [dia, null];
          }
        }),
      );
      const series = {};
      for (const [dia, mapa] of arquivos) {
        if (!mapa) continue;
        for (const [id, ponto] of Object.entries(mapa)) {
          if (!series[id]) series[id] = [];
          series[id].push({ dia, preco: ponto.n, mercado: ponto.m });
        }
      }
      return { dias, series };
    } catch {
      return { dias: [], series: {} };
    }
  })();
  return promessaHistorico;
}

export function quedaPercentual(serie, atualCentavos, hoje = new Date()) {
  if (!serie?.length || !Number.isFinite(atualCentavos) || atualCentavos <= 0) return null;
  const baseHoje = new Date(`${hojeEmManaus(hoje)}T12:00:00-04:00`);
  baseHoje.setDate(baseHoje.getDate() - 7);
  const iso = hojeEmManaus(baseHoje);
  const antigos = serie.filter((ponto) => ponto.dia <= iso).sort((a, b) => a.dia.localeCompare(b.dia));
  const base = antigos[antigos.length - 1];
  if (!base || !base.preco || base.preco <= atualCentavos) return null;
  const pct = Math.round(((base.preco - atualCentavos) / base.preco) * 100);
  // Guarda contra outliers absurdos (quedas acima de 60% costumam indicar erro de coleta/embalagem)
  if (pct < 5 || pct > 60) return null;
  return pct;
}

export function serieParaGrafico(serie) {
  return [...(serie || [])].sort((a, b) => a.dia.localeCompare(b.dia));
}

export function svgGrafico(pontos) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 340 155");
  svg.setAttribute("class", "grafico");
  svg.setAttribute("role", "img");
  if (!pontos.length) return svg;
  const precos = pontos.map((p) => p.preco);
  const min = Math.min(...precos);
  const max = Math.max(...precos);
  const span = Math.max(max - min, 1);
  const tempos = pontos.map((p) => Date.parse(`${p.dia}T12:00:00Z`) || 0);
  const tMin = Math.min(...tempos);
  const tMax = Math.max(...tempos);
  const tSpan = Math.max(tMax - tMin, 1);

  // Linhas horizontais sutis
  for (const yGrid of [24, 72, 120]) {
    const g = document.createElementNS(ns, "line");
    g.setAttribute("x1", "18");
    g.setAttribute("x2", "322");
    g.setAttribute("y1", String(yGrid));
    g.setAttribute("y2", String(yGrid));
    g.setAttribute("stroke", "#e3ddd0");
    g.setAttribute("stroke-width", "1");
    svg.append(g);
  }

  const coords = pontos.map((ponto, i) => {
    const x = pontos.length === 1 ? 170 : 18 + ((tempos[i] - tMin) / tSpan) * 304;
    const y = max === min ? 72 : 120 - ((ponto.preco - min) / span) * 96;
    return [x, y, ponto];
  });

  const linha = document.createElementNS(ns, "polyline");
  linha.setAttribute("fill", "none");
  linha.setAttribute("stroke", "#1e4636");
  linha.setAttribute("stroke-width", "2.5");
  linha.setAttribute("stroke-linejoin", "round");
  linha.setAttribute("points", coords.map((c) => `${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(" "));
  svg.append(linha);

  for (let i = 0; i < coords.length; i += 1) {
    const [x, y, ponto] = coords[i];
    const circulo = document.createElementNS(ns, "circle");
    circulo.setAttribute("cx", x.toFixed(1));
    circulo.setAttribute("cy", y.toFixed(1));
    circulo.setAttribute("r", "4");
    circulo.setAttribute("fill", "#1e4636");
    svg.append(circulo);

    if (i === 0 || i === coords.length - 1 || coords.length <= 5) {
      const label = document.createElementNS(ns, "text");
      label.setAttribute("x", x.toFixed(1));
      label.setAttribute("y", "144");
      label.setAttribute("text-anchor", i === 0 ? "start" : i === coords.length - 1 ? "end" : "middle");
      label.setAttribute("font-size", "10");
      label.setAttribute("fill", "#5a554c");
      label.textContent = formatarDiaBr(ponto.dia);
      svg.append(label);
    }
  }
  return svg;
}

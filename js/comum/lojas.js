// Lojas físicas (data/lojas.json) e distância em linha reta até o usuário.
// A localização só é pedida quando a pessoa toca em "Usar minha localização".
// Ela fica só neste aparelho (localStorage) e não é enviada a servidor nenhum.

const CHAVE = "cesta-localizacao-v1";

export function haversineKm(a, b) {
  const R = 6371.0088;
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function formatarDistancia(km) {
  if (km == null || !Number.isFinite(km)) return "";
  if (km < 1) return `${Math.round(km * 1000 / 10) * 10} m`;
  return `${km.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
}

export function temCoordenada(loja) {
  return Number.isFinite(loja?.lat) && Number.isFinite(loja?.lng);
}

export function linkComoChegar(loja) {
  if (temCoordenada(loja)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${loja.lat},${loja.lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(loja.endereco || loja.nome)}`;
}

export function lerLocalizacao() {
  try {
    const bruto = JSON.parse(localStorage.getItem(CHAVE) || "null");
    if (bruto && Number.isFinite(bruto.lat) && Number.isFinite(bruto.lng)) return bruto;
  } catch {
    /* sem armazenamento */
  }
  return null;
}

export function salvarLocalizacao(pos) {
  try {
    if (pos) localStorage.setItem(CHAVE, JSON.stringify({ lat: pos.lat, lng: pos.lng }));
    else localStorage.removeItem(CHAVE);
  } catch {
    /* sem armazenamento */
  }
}

export function agruparPorMercado(lojas) {
  const mapa = new Map();
  for (const loja of lojas || []) {
    if (!mapa.has(loja.mercado)) mapa.set(loja.mercado, []);
    mapa.get(loja.mercado).push(loja);
  }
  return mapa;
}

// Lojas do mercado, com distância quando há localização e coordenada,
// ordenadas da mais perto para a mais longe (sem coordenada no fim).
export function lojasDoMercado(porMercado, mercado, pos) {
  const lojas = (porMercado.get(mercado) || []).map((loja) => ({
    ...loja,
    distancia: pos && temCoordenada(loja) ? haversineKm(pos, loja) : null,
  }));
  lojas.sort((a, b) => {
    if (a.distancia == null && b.distancia == null) return 0;
    if (a.distancia == null) return 1;
    if (b.distancia == null) return -1;
    return a.distancia - b.distancia;
  });
  return lojas;
}

export function distanciaDoMercado(porMercado, mercado, pos) {
  if (!pos) return null;
  const lojas = lojasDoMercado(porMercado, mercado, pos).filter((l) => l.distancia != null);
  return lojas.length ? lojas[0].distancia : null;
}

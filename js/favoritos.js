const CHAVE = "cesta.favoritos.v1";
const CHAVE_PRECOS = "cesta.favoritos.precos.v1";

function lerMapaPrecos() {
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE_PRECOS) || "{}");
    return dados && typeof dados === "object" ? dados : {};
  } catch {
    return {};
  }
}

function salvarMapaPrecos(mapa) {
  try {
    localStorage.setItem(CHAVE_PRECOS, JSON.stringify(mapa));
  } catch {
    /* armazenamento indisponível */
  }
}

export function lerFavoritos() {
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE) || "[]");
    return Array.isArray(dados) ? dados.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function alternarFavorito(id, precoAtual = null) {
  const atual = new Set(lerFavoritos());
  const precos = lerMapaPrecos();
  if (atual.has(id)) {
    atual.delete(id);
    delete precos[id];
  } else {
    atual.add(id);
    if (Number.isFinite(precoAtual) && precoAtual > 0) {
      precos[id] = precoAtual;
    }
  }
  const lista = [...atual];
  try {
    localStorage.setItem(CHAVE, JSON.stringify(lista));
  } catch {
    /* armazenamento indisponível */
  }
  salvarMapaPrecos(precos);
  return lista;
}

export function ehFavorito(id) {
  return lerFavoritos().includes(id);
}

export function quedasNosFavoritos(porId, menorSiteFn) {
  const ids = lerFavoritos();
  if (!ids.length) return [];
  const precos = lerMapaPrecos();
  const quedas = [];
  let mudou = false;
  for (const id of ids) {
    const produto = porId.get(id);
    if (!produto) continue;
    const oferta = menorSiteFn(produto);
    if (!oferta || !Number.isFinite(oferta.preco)) continue;
    const anterior = precos[id];
    if (Number.isFinite(anterior) && anterior > oferta.preco) {
      const dif = anterior - oferta.preco;
      const pct = Math.round((dif / anterior) * 100);
      if (pct >= 3 && pct <= 60) {
        quedas.push({ id, produto, anterior, atual: oferta.preco, dif, pct, mercado: oferta.mercado });
      }
    }
    if (!Number.isFinite(anterior) || oferta.preco < anterior) {
      precos[id] = oferta.preco;
      mudou = true;
    }
  }
  if (mudou) salvarMapaPrecos(precos);
  return quedas.sort((a, b) => b.dif - a.dif);
}

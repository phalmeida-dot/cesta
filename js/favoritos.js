const CHAVE = "cesta.favoritos.v1";

export function lerFavoritos() {
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE) || "[]");
    return Array.isArray(dados) ? dados.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function alternarFavorito(id) {
  const atual = new Set(lerFavoritos());
  if (atual.has(id)) atual.delete(id);
  else atual.add(id);
  const lista = [...atual];
  localStorage.setItem(CHAVE, JSON.stringify(lista));
  return lista;
}

export function ehFavorito(id) {
  return lerFavoritos().includes(id);
}

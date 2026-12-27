// Regra única do endereço aceito para a consulta da NFC-e. Usada pela tela e pelo proxy.
const HOST = "sistemas.sefaz.am.gov.br";
const CAMINHO = "/nfceweb/consultarnfce.jsp";

/** Endereço normalizado da consulta por QR, ou null. Só https, porta padrão, sem usuário e caminho exato. */
export function urlConsulta(entrada) {
  let url;
  try {
    url = new URL(String(entrada || "").trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== HOST || url.port || url.username || url.password) return null;
  if (url.pathname.toLowerCase() !== CAMINHO) return null;
  const p = url.searchParams.get("p");
  if (!p || p.length > 600) return null;
  return `https://${HOST}${url.pathname}?p=${url.searchParams.getAll("p").length === 1 ? url.search.match(/[?&]p=([^&]*)/)[1] : encodeURIComponent(p)}`;
}

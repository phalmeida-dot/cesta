/**
 * Proxy mínimo para a consulta pública da NFC-e da SEFAZ-AM.
 * Não está implantado. Só libera o domínio e o caminho da consulta por QR.
 *
 * Publicar, quando quiser, no plano gratuito da Cloudflare:
 *   npx wrangler deploy workers/nfce-proxy.js --name cesta-nfce
 * Depois grave a URL do worker no app (campo do cupom). O Cesta chama
 *   https://<worker>/?url=<link https do QR>
 */

const HOST = "sistemas.sefaz.am.gov.br";

export function destinoPermitido(valor) {
  let url;
  try {
    url = new URL(String(valor || ""));
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== HOST) return null;
  if (!url.pathname.toLowerCase().includes("/nfceweb/consultarnfce.jsp")) return null;
  if (!url.searchParams.get("p")) return null;
  return url.toString();
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors() });
    }
    if (request.method !== "GET") {
      return new Response("use GET", { status: 405, headers: cors() });
    }
    const destino = destinoPermitido(new URL(request.url).searchParams.get("url"));
    if (!destino) {
      return new Response("domínio não permitido", { status: 403, headers: cors() });
    }
    const resposta = await fetch(destino, {
      headers: {
        "User-Agent": "CestaManaus/1.0 (consulta de NFC-e pelo QR do cupom)",
        Accept: "text/html",
      },
    });
    const corpo = await resposta.text();
    const cabecalhos = cors();
    cabecalhos.set("Content-Type", "text/html; charset=utf-8");
    return new Response(corpo, { status: resposta.status, headers: cabecalhos });
  },
};

function cors() {
  return new Headers({
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
  });
}

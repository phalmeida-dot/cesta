/**
 * Proxy da consulta pública da NFC-e da SEFAZ-AM. GUARDADO: nunca foi implantado.
 * Só aceita o endereço de url_nota.js, não segue redirecionamento, limita tempo e tamanho
 * e devolve apenas a nota já lida em JSON, nunca o HTML da página.
 */
import { analisarNfce } from "./nfce.js";
import { urlConsulta } from "./url_nota.js";

export const TEMPO_MAXIMO_MS = 10000;
export const TAMANHO_MAXIMO = 1024 * 1024;

export default {
  async fetch(request, env = {}) {
    const origem = env.ORIGEM_PERMITIDA || "";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cabecalhos(origem) });
    if (request.method !== "GET") return erro(405, "Use GET.", origem);
    const destino = urlConsulta(new URL(request.url).searchParams.get("url"));
    if (!destino) return erro(403, "Endereço não permitido.", origem);
    let html;
    try {
      const resposta = await fetch(destino, {
        redirect: "manual",
        signal: AbortSignal.timeout(TEMPO_MAXIMO_MS),
        headers: { Accept: "text/html" },
      });
      if (resposta.status !== 200) return erro(502, "A SEFAZ não devolveu a nota.", origem);
      html = await lerLimitado(resposta, TAMANHO_MAXIMO);
    } catch {
      return erro(504, "A SEFAZ não respondeu a tempo.", origem);
    }
    if (html == null) return erro(502, "Resposta grande demais.", origem);
    const nota = analisarNfce(html);
    return new Response(JSON.stringify(nota), { status: nota.ok ? 200 : 422, headers: cabecalhos(origem) });
  },
};

async function lerLimitado(resposta, limite) {
  if (Number(resposta.headers.get("content-length")) > limite) return null;
  const leitor = resposta.body.getReader();
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > limite) {
      await leitor.cancel();
      return null;
    }
    partes.push(value);
  }
  const tudo = new Uint8Array(total);
  let pos = 0;
  for (const parte of partes) {
    tudo.set(parte, pos);
    pos += parte.byteLength;
  }
  return new TextDecoder().decode(tudo);
}

function erro(status, mensagem, origem) {
  return new Response(JSON.stringify({ ok: false, erro: mensagem }), { status, headers: cabecalhos(origem) });
}

function cabecalhos(origem) {
  const h = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", Vary: "Origin" });
  if (origem) {
    h.set("Access-Control-Allow-Origin", origem);
    h.set("Access-Control-Allow-Methods", "GET, OPTIONS");
  }
  return h;
}

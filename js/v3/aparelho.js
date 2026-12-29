// O que fica só neste aparelho: tema, favoritos, localização e instalação do app.
import { eanValido } from "../comum/regras.js";
import { fold } from "./nucleo.js";
import { formatarDistancia, haversineKm, lerLocalizacao, salvarLocalizacao, temCoordenada } from "../comum/lojas.js";

export function lerJson(chave) {
  try { return JSON.parse(localStorage.getItem(chave) || "null"); } catch { return null; }
}
export function gravarJson(chave, valor) {
  try { localStorage.setItem(chave, JSON.stringify(valor)); return true; } catch { return false; }
}

/** Chave atual para um item guardado pela versão clássica, inclusive os que não têm código de barras. */
export function chaveDaClassica(i) {
  const m = String(i.id || "").match(/^ean:(\d+)(:.+)?$/) || String(i.id || "").match(/^sefaz-aberto-(\d{7,})$/);
  const ean = m ? eanValido(m[1]) || eanValido(m[1].padStart(13, "0")) : "";
  if (ean) return "ean:" + ean + (m[2] || "");
  return i.nome ? "nome:" + fold(i.nome) : "";
}

// ---------- tema ----------
const CHAVE_TEMA = "cesta.tema.v1";
const TEMAS = [["", "automático"], ["claro", "claro"], ["escuro", "escuro"]];
function temaSalvo() {
  try { const t = localStorage.getItem(CHAVE_TEMA); return t === "claro" || t === "escuro" ? t : ""; } catch { return ""; }
}
function aplicarTema(t) {
  const raiz = document.documentElement;
  if (t) raiz.dataset.tema = t; else delete raiz.dataset.tema;
  const escuro = t ? t === "escuro" : matchMedia("(prefers-color-scheme: dark)").matches;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", escuro ? "#0b5a34" : "#0f7a45");
}
export function ligarTema(botao) {
  const vestir = () => { botao.textContent = "Tema: " + TEMAS.find((t) => t[0] === temaSalvo())[1]; };
  botao.addEventListener("click", () => {
    const novo = TEMAS[(TEMAS.findIndex((t) => t[0] === temaSalvo()) + 1) % TEMAS.length][0];
    try { if (novo) localStorage.setItem(CHAVE_TEMA, novo); else localStorage.removeItem(CHAVE_TEMA); } catch { /* vale só até fechar */ }
    aplicarTema(novo);
    vestir();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => aplicarTema(temaSalvo()));
  aplicarTema(temaSalvo());
  vestir();
}

// ---------- favoritos ----------
const CHAVE_FAVORITOS = "cesta.v3.favoritos";
/** [{ k, nome, preco }]: preco é o menor de quando a pessoa favoritou, para dizer quanto caiu. */
export function lerFavoritos() {
  const v = lerJson(CHAVE_FAVORITOS);
  return Array.isArray(v) ? v.filter((f) => f && typeof f.k === "string") : [];
}
export const ehFavorito = (k) => lerFavoritos().some((f) => f.k === k);
export const salvarFavoritos = (l) => gravarJson(CHAVE_FAVORITOS, l);
/** Devolve true quando o produto passou a ser favorito. */
export function alternarFavorito(k, nome, preco) {
  const l = lerFavoritos();
  const resto = l.filter((f) => f.k !== k);
  const entrou = resto.length === l.length;
  if (entrou) resto.push({ k, nome, preco: preco || null });
  salvarFavoritos(resto);
  return entrou;
}
/** Favoritos da versão clássica entram uma vez só. */
export function importarFavoritos() {
  if (lerJson(CHAVE_FAVORITOS)) return;
  const velhos = lerJson("cesta.favoritos.v1");
  if (!Array.isArray(velhos) || !velhos.length) return;
  const precos = lerJson("cesta.favoritos.precos.v1") || {};
  const l = [];
  for (const id of velhos) {
    const k = typeof id === "string" ? chaveDaClassica({ id }) : "";
    if (k && !l.some((f) => f.k === k)) l.push({ k, nome: "", preco: precos[id] || null });
  }
  salvarFavoritos(l);
}

// ---------- perto de mim ----------
export { lerLocalizacao };
/** Distância das lojas com endereço conhecido, da mais perto para a mais longe. */
export function comDistancia(fisicas, pos) {
  return (fisicas || []).map((f) => ({ ...f, km: pos && temCoordenada(f) ? haversineKm(pos, f) : null }))
    .sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9));
}
export const textoKm = formatarDistancia;
/** Pede a localização só quando a pessoa toca. Nada é enviado: a conta é feita no aparelho. */
export function pedirLocalizacao() {
  return new Promise((sim) => {
    if (!("geolocation" in navigator)) { sim("Este navegador não informa a localização. Use \"Como chegar\" em cada loja."); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => { salvarLocalizacao({ lat: p.coords.latitude, lng: p.coords.longitude }); sim(""); },
      (e) => sim(e?.code === 1 ? "Localização não autorizada. O app segue normal, com \"Como chegar\" em cada loja." : "Não consegui obter sua localização agora. Tente de novo ou use \"Como chegar\"."),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 },
    );
  });
}
export const apagarLocalizacao = () => salvarLocalizacao(null);

// ---------- instalar ----------
function passosDeInstalacao() {
  const ua = navigator.userAgent || "";
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "No Safari, toque em Compartilhar (o quadrado com a seta) e escolha \"Adicionar à Tela de Início\".";
  if (/Android/i.test(ua)) return "Abra o menu do navegador (⋮) e toque em \"Instalar aplicativo\" ou \"Adicionar à tela inicial\".";
  return "Abra o menu do navegador e escolha \"Instalar Cesta\" ou \"Instalar aplicativo\".";
}
export function ligarInstalacao(botao, avisar) {
  let convite = null;
  botao.hidden = ["standalone", "fullscreen", "minimal-ui"].some((m) => matchMedia("(display-mode: " + m + ")").matches) || navigator.standalone === true;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); convite = e; });
  addEventListener("appinstalled", () => { botao.hidden = true; });
  botao.addEventListener("click", async () => {
    if (!convite) { avisar(passosDeInstalacao(), { texto: "Entendi", fazer() {} }); return; }
    const c = convite;
    convite = null;
    try { await c.prompt(); } catch { /* convite já usado */ }
  });
}

export async function copiarTexto(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch { /* sem permissão: tenta do jeito antigo */ }
  const t = document.createElement("textarea");
  t.value = texto;
  t.style.cssText = "position:fixed;opacity:0";
  document.body.append(t);
  t.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { /* fica false */ }
  t.remove();
  return ok;
}

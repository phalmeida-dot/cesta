// Cesta v3 — criação e atualização de elementos sem refazer a tela inteira.
// `pintar` compara o que já está na página com o novo conteúdo e muda só a diferença:
// o foco, a posição e a escolha dos campos continuam onde estavam.

function despachar(ev) {
  this._acoes?.[ev.type]?.call(this, ev);
}

export function el(tag, attrs = {}, filhos = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "checked") n.checked = Boolean(v);
    else if (k.startsWith("on")) {
      n._acoes = n._acoes || {};
      n._acoes[k.slice(2)] = v;
      n.addEventListener(k.slice(2), despachar);
    } else n.setAttribute(k, v === true ? "" : v);
  }
  for (const f of [].concat(filhos)) if (f != null && f !== false) n.append(f.nodeType ? f : String(f));
  return n;
}

const chaveDe = (n) => (n.nodeType === 1 ? n.getAttribute("data-k") : null);

function realcar(n) {
  const alvo = n?.closest?.("[data-anima]");
  if (!alvo) return;
  alvo.classList.remove("mudou");
  void alvo.offsetWidth; // reinicia a animação
  alvo.classList.add("mudou");
}

function acertarFilhos(a, n) {
  const novos = [...n.childNodes];
  if (novos.some((c) => chaveDe(c) != null)) {
    const manter = new Set(novos.map(chaveDe).filter((k) => k != null));
    for (const c of [...a.childNodes]) if (!manter.has(chaveDe(c))) c.remove();
    const porChave = new Map([...a.childNodes].map((c) => [chaveDe(c), c]));
    let ref = a.firstChild;
    for (const c of novos) {
      const antigo = porChave.get(chaveDe(c));
      if (!antigo) { a.insertBefore(c, ref); continue; }
      if (antigo !== ref) a.insertBefore(antigo, ref);
      ref = acertar(antigo, c).nextSibling;
    }
    return;
  }
  let ref = a.firstChild;
  for (const c of novos) {
    if (!ref) { a.append(c); continue; }
    ref = acertar(ref, c).nextSibling;
  }
  while (ref) { const prox = ref.nextSibling; ref.remove(); ref = prox; }
}

function acertar(a, n) {
  if (a.nodeType !== n.nodeType || a.nodeName !== n.nodeName || chaveDe(a) !== chaveDe(n)) { a.replaceWith(n); return n; }
  if (a.nodeType !== 1) {
    if (a.data !== n.data) { a.data = n.data; realcar(a.parentElement); }
    return a;
  }
  for (const { name } of [...a.attributes]) if (!n.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of n.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  for (const tipo of Object.keys(n._acoes || {})) if (!a._acoes?.[tipo]) a.addEventListener(tipo, despachar);
  a._acoes = n._acoes;
  acertarFilhos(a, n);
  if (a.nodeName === "SELECT") a.value = n.value;
  if (a.nodeName === "INPUT" && a.type === "checkbox") a.checked = n.checked;
  return a;
}

/** Deixa o conteúdo de `caixa` igual a `filhos`, mexendo só no que mudou. */
export function pintar(caixa, filhos) {
  const novo = caixa.cloneNode(false);
  for (const f of [].concat(filhos)) if (f != null && f !== false) novo.append(f);
  acertarFilhos(caixa, novo);
}

export const semMovimento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const TRACOS = {
  "Cesta básica (DIEESE)": '<path d="M3.5 10h17l-2 9.2a1.6 1.6 0 0 1-1.6 1.3H7.1a1.6 1.6 0 0 1-1.6-1.3zM8 10l3-6M16 10l-3-6M9.5 13.5v4M14.5 13.5v4"/>',
  "Alimentos do dia a dia": '<path d="M7 3v7a2.5 2.5 0 0 0 5 0V3M9.500 3v18M17 21v-7M17 14c-2.200 0-2.500-2.500-2.500-5.500S16 3 17 3z"/>',
  "Limpeza e higiene": '<path d="M9 9h6l1.500 3v7.500a1.500 1.500 0 0 1-1.500 1.500H9a1.500 1.500 0 0 1-1.500-1.500V12zM10 9V5h4v4M14 5h3M19 4v2M8 15h8"/>',
};
const COR = { "Cesta básica (DIEESE)": "g-basica", "Alimentos do dia a dia": "g-alimentos", "Limpeza e higiene": "g-limpeza" };
/** Ícone do grupo do produto, desenhado no próprio app. O nome do grupo aparece ao lado. */
export function iconeGrupo(grupo) {
  const s = el("span", { class: "icone-grupo " + (COR[grupo] || ""), "aria-hidden": "true" });
  s.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (TRACOS[grupo] || "") + "</svg>";
  return s;
}

// Regras puras do plugin: quem é loja, o que entra na fila, o que segue para o Marvin.
export function soDigitos(v) {
  return String(v || "").replace(/\D/g, "");
}

export function variantesBr(numero) {
  const d = soDigitos(numero);
  if (!d) return [];
  const out = new Set([d]);
  if (d.startsWith("55") && d.length === 13) out.add(d.slice(0, 4) + d.slice(5)); // sem nono dígito
  if (d.startsWith("55") && d.length === 12) out.add(d.slice(0, 4) + "9" + d.slice(4));
  if (d.length === 11) {
    out.add("55" + d);
    out.add("55" + d.slice(0, 2) + d.slice(3));
  }
  if (d.length === 10) {
    out.add("55" + d);
    out.add("55" + d.slice(0, 2) + "9" + d.slice(2));
  }
  return [...out];
}

export function idsDe(contato) {
  const ids = new Set();
  for (const n of variantesBr(contato?.whatsapp)) ids.add(n);
  for (const lid of contato?.lids || []) if (lid) ids.add(String(lid));
  return ids;
}

export function acharContato(cadastro, remetente) {
  const bruto = String(remetente || "");
  const dig = soDigitos(bruto);
  const todos = [...(cadastro?.proprietarios || []), ...(cadastro?.lojas || [])];
  for (const c of todos) {
    const ids = idsDe(c);
    if (ids.has(bruto) || (dig && [...ids].some((id) => soDigitos(id) === dig || variantesBr(id).includes(dig)))) return c;
  }
  return null;
}

export function ehLoja(cadastro, remetente) {
  const c = acharContato(cadastro, remetente);
  return Boolean(c && (cadastro.lojas || []).some((l) => l.id === c.id));
}

export function ehDono(cadastro, remetente) {
  const c = acharContato(cadastro, remetente);
  return Boolean(c && (cadastro.proprietarios || []).some((p) => p.id === c.id));
}

const REDES = ["assai", "assaí", "db", "nova era", "atacadao", "atacadão", "carrefour"];

export function legendaDeOferta(texto, cfg = {}) {
  const t = String(texto || "").trim();
  const baixo = t.toLocaleLowerCase("pt-BR");
  const prefixos = cfg.prefixos || ["#cesta", "#oferta"];
  if (prefixos.some((p) => baixo.startsWith(p))) return true;
  const palavras = cfg.palavrasRede || ["cesta", "oferta"];
  for (const p of palavras) {
    if (!baixo.startsWith(p + " ") && baixo !== p) continue;
    const resto = baixo.slice(p.length).trim();
    if (REDES.some((r) => resto.startsWith(r))) return true;
  }
  return false;
}

export function temMidia(event) {
  const lista = event?.media || event?.originalMedia || [];
  if (Array.isArray(lista) && lista.length) return true;
  return Boolean(event?.mediaStagingPending);
}

export function encaminhada(event) {
  const m = event?.metadata || {};
  return Boolean(m.forwarded || m.isForwarded || m.encaminhada || event?.forwarded);
}

/**
 * Encaminhamento sem legenda NÃO entra: foto comum do Raphael segue para o Marvin.
 * Loja cadastrada: qualquer imagem/PDF/texto de oferta entra e nunca segue ao agente.
 */
export function classificar(event, ctx, cadastro, cfg = {}) {
  const primario = event?.senderId || event?.from || ctx?.senderId || "";
  const sessao = String(ctx?.sessionKey || event?.sessionKey || "").match(/:whatsapp:direct:(.+)$/);
  // WhatsApp pode identificar o remetente por LID; aceita também os identificadores
  // equivalentes fornecidos pelo próprio canal.
  const candidatos = event?.isGroup || String(ctx?.sessionKey || event?.sessionKey || "").includes(":whatsapp:group:")
    ? [primario, event?.metadata?.senderE164, ctx?.senderId]
    : [primario, event?.metadata?.senderE164, ctx?.senderId, event?.from, sessao?.[1]];
  const contatos = candidatos.filter(Boolean).map((v) => ({ v, c: acharContato(cadastro, v) })).filter((x) => x.c);
  const loja = contatos.find((x) => ehLoja(cadastro, x.v));
  const remetente = loja ? loja.v : contatos.length ? contatos[0].v : primario;
  const texto = event?.content || event?.body || event?.cleanedBody || "";
  if (ehLoja(cadastro, remetente)) {
    return { acao: "loja", silenciar: true, fila: temMidia(event) || Boolean(String(texto).trim()), remetente };
  }
  if (ehDono(cadastro, remetente) && legendaDeOferta(texto, cfg) && (temMidia(event) || String(texto).trim())) {
    return { acao: "dono-oferta", silenciar: true, fila: true, remetente };
  }
  return { acao: "seguir", silenciar: false, fila: false, remetente };
}

export function destinoEhLoja(cadastro, destino) {
  return ehLoja(cadastro, destino);
}

const CATALOGO = [
  ["Atacadão", /\batacadao\b/],
  ["Assaí", /\bassai\b/],
  ["Nova Era", /\bnova[\s-]*era\b/],
  ["DB", /\bdb\b/],
  ["Carrefour", /\bcarrefour\b/],
  ["Baratão", /\bbaratao\b/],
  ["Vitória", /\bvitoria\b/],
  ["Pátio Gourmet", /\bpatio gourmet\b/],
  ["Super Veneza", /\bsuper veneza\b/],
  ["Emporium Rodrigues", /\bemporium rodrigues\b/],
  ["Tupi", /\btupi\b/],
  ["Nobre", /\bnobre\b/],
  ["Yroyak", /\byroyak\b/],
  ["Karita", /\bkarita\b/],
  ["Adão e Eva", /\badao e eva\b/],
  ["Comepi", /\bcomepi\b/],
  ["Otavio", /\botavio\b/],
];
function simples(t) {
  return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function identificarOrigem(decisao, cadastro, texto = "") {
  if (decisao.acao === "loja") {
    const c = acharContato(cadastro, decisao.remetente);
    if (c) {
      const rede = c.rede || c.nome || "WhatsApp";
      const unidade = c.unidade || c.nome || rede;
      return { rede, unidades: Array.isArray(c.unidades) && c.unidades.length ? c.unidades : [unidade], loja: c.id || unidade };
    }
  }
  const t = simples(texto);
  let rede = "";
  let pos = Infinity;
  for (const [nome, re] of CATALOGO) {
    const m = re.exec(t);
    if (m && m.index < pos) { rede = nome; pos = m.index; }
  }
  for (const c of cadastro?.lojas || []) {
    if (rede && c.rede !== rede) continue;
    const unidade = simples(c.unidade || c.nome || "");
    const local = unidade.replace(simples(c.rede || ""), "").trim();
    if (local && t.includes(local) && (rede || simples(c.nome) && t.includes(simples(c.nome)))) {
      return { rede: c.rede || rede, unidades: [c.unidade || c.nome], loja: c.id || c.nome };
    }
  }
  if (rede === "Atacadão") {
    for (const [chave, nome] of [["japiim", "Japiim"], ["cidade nova", "Cidade Nova"], ["grande circular", "Grande Circular"], ["educandos", "Educandos"], ["centro", "Moderna/Centro"]]) {
      if (t.includes(chave)) return { rede, unidades: ["Atacadão " + nome], loja: "Atacadão " + nome };
    }
  }
  return { rede: rede || "WhatsApp", unidades: [rede || "WhatsApp"], loja: rede || "" };
}

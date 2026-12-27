// Casador rígido entre ofertas do encarte do Assaí e o catálogo dos outros mercados.
// Princípio: melhor deixar sem casar do que casar errado.
// Regras (todas obrigatórias):
//  1. O nome do encarte é comparado sem espaços/pontuação (o OCR gruda palavras).
//  2. Marca: se o produto do catálogo tem marca, ela precisa aparecer no encarte;
//     se o encarte cita outra marca conhecida, não casa.
//  3. Medida: os dois lados precisam ter peso/volume/unidades conhecidos e
//     compatíveis (tolerância de 8%). Sem medida de um dos lados, não casa.
//     Item vendido por kg só casa com produto de 1 kg.
//  4. Categoria/variedade: todas as palavras relevantes do produto precisam estar
//     no encarte (cobertura de 100%) e não pode haver conflito de variedade
//     (integral × desnatado, zero × original etc.).
//  5. Encarte com alternativas ("ou", "sabores", "tipos", "fragrâncias") só casa
//     se o produto não especificar uma das alternativas.
//  6. Preço fora de 0,4× a 2,5× a mediana do catálogo é recusado.
//  7. Empate entre dois produtos diferentes: não casa.

const GENERICAS_MARCA = new Set(["pesaveis", "pesavel", "sem marca", ""]);
const EMBALAGEM = new Set(
  (
    "de da do das dos com em e ou para tipo tipos cada pacote pacotes frasco caixa caixeta garrafa sache lata pet unidade unidades " +
    "embalagem fragrancias sabores kg g gr ml l lt un und tp pc pouch refil vidro pote cx tradicional pct c a o lv pg"
  ).split(" "),
);
const VARIEDADES = [
  ["integral", "desnatado", "semidesnatado"],
  ["zero", "diet", "light"],
  ["carioca", "preto", "vermelho", "fradinho", "rajado"],
  ["parboilizado", "integral", "agulhinha"],
  ["branco", "tinto", "rose"],
  ["com sal", "sem sal"],
  ["liquido", "po", "barra"],
];
const ALTERNATIVAS = ["sabores", "tipos", "fragrancias", "variedades"];

export function fold(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function compacto(texto) {
  return fold(texto).replace(/[^a-z0-9]/g, "");
}

function tokens(texto) {
  return fold(texto)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function ehMedida(token) {
  return /^\d+(?:[.,]\d+)?(?:kg|g|gr|ml|l|lt|un|und)?$/.test(token);
}

export function medidaNormalizada(quantidade, unidade) {
  const q = Number(quantidade);
  if (!Number.isFinite(q) || q <= 0 || !unidade) return null;
  if (unidade === "g") return { q: q / 1000, u: "kg" };
  if (unidade === "ml") return { q: q / 1000, u: "l" };
  if (["kg", "l", "un"].includes(unidade)) return { q, u: unidade };
  return null;
}

// Lê peso/volume/unidades escritos no nome ("PACOTE 1KG", "TP200G", "FRASCO2L").
// Se houver mais de uma medida diferente, não decide (devolve null).
export function medidaDoNome(nome) {
  const texto = fold(nome).replace(/(\d),(\d)/g, "$1.$2");
  const achados = [];
  for (const m of texto.matchAll(/(?<![a-z0-9])(\d+(?:\.\d+)?)\s*(kg|g|ml|l|lt)(?![a-z])/g)) {
    const v = medidaNormalizada(Number(m[1]), m[2] === "lt" ? "l" : m[2]);
    if (v) achados.push(v);
  }
  for (const m of texto.matchAll(/(?<![a-z0-9])(\d+)\s*(?:un|und|unidades)(?![a-z])/g)) {
    achados.push({ q: Number(m[1]), u: "un" });
  }
  if (!achados.length) return null;
  const primeira = achados[0];
  if (achados.some((x) => !medidasCompativeis(x, primeira, 0.001))) return null;
  return primeira;
}

export function medidasCompativeis(a, b, tolerancia = 0.08) {
  if (!a || !b || a.u !== b.u) return false;
  return Math.abs(a.q - b.q) / Math.max(a.q, b.q) <= tolerancia;
}

export function criarBase(produtos) {
  const marcas = new Map();
  for (const p of produtos || []) {
    const m = fold(p.marca || "").trim();
    if (GENERICAS_MARCA.has(m)) continue;
    const c = compacto(m);
    if (c.length >= 3) marcas.set(c, m);
  }
  const perfis = (produtos || [])
    .filter((p) => !p.assai && !p.avulso)
    .map((p) => {
      const toks = tokens(p.nome).filter((t) => !EMBALAGEM.has(t) && !ehMedida(t) && t.length >= 2);
      const marca = fold(p.marca || "").trim();
      const marcaCompacta = GENERICAS_MARCA.has(marca) ? "" : compacto(marca);
      return {
        produto: p,
        tokens: [...new Set(toks)],
        nomeCompacto: compacto(p.nome),
        marca: marcaCompacta,
        medida: medidaNormalizada(p.quantidade, p.unidade),
        precos: (p.ofertas || []).filter((o) => !o.pago && !o.sefaz && !o.amazon && o.preco > 0).map((o) => o.preco).sort((a, b) => a - b),
      };
    })
    .filter((perfil) => perfil.tokens.length >= 2);
  return { marcas, perfis };
}

function marcasNoTexto(base, textoCompacto) {
  const achadas = [];
  for (const marca of base.marcas.keys()) {
    if (textoCompacto.includes(marca)) achadas.push(marca);
  }
  // Remove marcas contidas em outra marca maior ("ype" dentro de "tixanype" continua valendo, mas evita substrings de marcas diferentes)
  // Descarta "marcas" curtas ou que só aparecem dentro de outra marca/palavra maior
  // (ex.: "lele" dentro de "integral elege").
  return achadas.filter((m) => m.length >= 5 && !achadas.some((o) => o !== m && o.length > m.length && o.includes(m)));
}

function conflitoVariedade(nomeEncarte, nomeProduto) {
  const a = " " + fold(nomeEncarte).replace(/[^a-z0-9]+/g, " ") + " ";
  const b = " " + fold(nomeProduto).replace(/[^a-z0-9]+/g, " ") + " ";
  const ac = compacto(nomeEncarte);
  for (const grupo of VARIEDADES) {
    const noA = grupo.filter((v) => (v.includes(" ") ? a.includes(" " + v + " ") : ac.includes(v)));
    const noB = grupo.filter((v) => (v.includes(" ") ? b.includes(" " + v + " ") : compacto(nomeProduto).includes(v)));
    if (noA.length && noB.length && !noA.some((v) => noB.includes(v))) return true;
    // Produto declara variedade e o encarte declara outra do mesmo grupo.
  }
  return false;
}

function temAlternativa(nome) {
  const t = new Set(tokens(nome));
  if (t.has("ou")) return true;
  // OCR gruda o "OU": "TRADICIONALOU", "FINOSOU", "OUEXTRAFORTE".
  if (tokens(nome).some((w) => w.length >= 5 && (w.endsWith("ou") || w.startsWith("ou")))) return true;
  return ALTERNATIVAS.some((a) => compacto(nome).includes(a));
}

export function pontuar(item, oferta, perfil, base) {
  const nome = item.nome || "";
  const a = compacto(nome);
  if (!a) return 0;
  // 5. encarte com alternativas ("ou", "sabores", "tipos", "fragrâncias"): não dá para
  //    saber qual variante está em oferta, então não casa.
  if (temAlternativa(nome)) return 0;
  // 2. marca
  if (perfil.marca && !a.includes(perfil.marca)) return 0;
  const citadas = marcasNoTexto(base, a);
  if (perfil.marca && citadas.length) {
    const outras = citadas.filter((m) => m !== perfil.marca && !perfil.marca.includes(m) && !m.includes(perfil.marca));
    // outra marca citada que não aparece no nome do produto
    if (outras.some((m) => !perfil.nomeCompacto.includes(m))) return 0;
  }
  if (!perfil.marca && citadas.some((m) => m.length >= 5 && !perfil.nomeCompacto.includes(m))) return 0;
  // Marcas escritas de formas diferentes no encarte e no catálogo (OCR).
  for (const [x, y] of [["mucarela", "mussarela"], ["mussarela", "mucarela"]]) {
    if (a.includes(x) && perfil.nomeCompacto.includes(y) && !perfil.nomeCompacto.includes(x)) return 0;
  }
  // 3. medida
  let medidaEncarte = medidaNormalizada(item.quantidade, item.unidade) || medidaDoNome(nome);
  if (oferta?.venda === "kg") medidaEncarte = { q: 1, u: "kg" };
  if (!medidaEncarte || !perfil.medida) return 0;
  if (!medidasCompativeis(medidaEncarte, perfil.medida)) return 0;
  // 4. categoria: todas as palavras relevantes do produto no encarte
  const faltando = perfil.tokens.filter((t) => !a.includes(t));
  if (faltando.length) return 0;
  if (conflitoVariedade(nome, perfil.produto.nome)) return 0;
  for (const atributo of ["leve", "zero", "diet", "light", "integral", "desnatado"]) {
    if (a.includes(atributo) && !perfil.nomeCompacto.includes(atributo)) return 0;
  }
  // 6. preço
  if (perfil.precos.length && oferta?.preco > 0) {
    const mediana = perfil.precos[Math.floor(perfil.precos.length / 2)];
    if (oferta.preco < mediana * 0.4 || oferta.preco > mediana * 2.5) return 0;
  }
  let pontos = perfil.tokens.reduce((s, t) => s + t.length, 0);
  if (perfil.marca) pontos += 3;
  return pontos;
}

// Devolve o produto casado ou null.
export function casarAssai(item, oferta, base) {
  let melhor = null;
  let melhorPontos = 0;
  let empate = false;
  for (const perfil of base.perfis) {
    const pts = pontuar(item, oferta, perfil, base);
    if (pts <= 0) continue;
    if (pts > melhorPontos) {
      melhor = perfil;
      melhorPontos = pts;
      empate = false;
    } else if (pts === melhorPontos && perfil.nomeCompacto !== melhor?.nomeCompacto) {
      empate = true;
    }
  }
  if (!melhor || empate) return null;
  return melhor.produto;
}

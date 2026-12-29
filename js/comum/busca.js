import Fuse from "../../vendor/fuse.min.js";

const PARADAS = new Set(["de", "da", "do", "das", "dos", "e", "em", "com", "para", "por", "tipo", "a", "o", "os", "as"]);

export function fold(texto) {
  return (texto || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

export function medidaDaConsulta(consulta) {
  // "1953 kg" é nome de linha, não peso; "1.350ml" usa ponto de milhar.
  const achado = [...consulta.matchAll(/(?<![\d.,])(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\b/g)].find((m) => !(/^(kg|l)$/.test(m[2]) && /^\d{3,}$/.test(m[1])));
  if (!achado) return null;
  const milhar = /^\d{1,2}[.,]\d{3}$/.test(achado[1]) && /^(g|ml)$/.test(achado[2]);
  let quantidade = Number(milhar ? achado[1].replace(/[.,]/, "") : achado[1].replace(",", "."));
  let unidade = achado[2];
  if (unidade === "g") {
    quantidade /= 1000;
    unidade = "kg";
  } else if (unidade === "ml") {
    quantidade /= 1000;
    unidade = "l";
  }
  if (!Number.isFinite(quantidade) || quantidade <= 0) return null;
  return { quantidade, unidade, bruto: achado[0] };
}

function rotuloBusca(produto) {
  if (!produto.quantidade || !produto.unidade) return "";
  const q = produto.quantidade;
  if (produto.unidade === "kg") return q < 1 ? `${Math.round(q * 1000)}g` : `${q}kg`;
  if (produto.unidade === "l") return q < 1 ? `${Math.round(q * 1000)}ml` : `${q}l`;
  return `${q}un`;
}

export function criarIndice(produtos) {
  const lista = produtos.map((produto) => ({
    ...produto,
    busca: fold([produto.nome, produto.marca, produto.ean, rotuloBusca(produto)].filter(Boolean).join(" ")),
  }));
  const tokens = new Map();
  const porLetra = new Map();
  lista.forEach((produto, indice) => {
    const vistos = new Set(produto.busca.split(/[^a-z0-9]+/).filter((token) => token.length >= 2));
    for (const token of vistos) {
      if (!tokens.has(token)) tokens.set(token, []);
      tokens.get(token).push(indice);
      const letra = token[0];
      if (!porLetra.has(letra)) porLetra.set(letra, new Set());
      porLetra.get(letra).add(token);
    }
  });
  const fusePorLetra = new Map();
  for (const [letra, conjunto] of porLetra) {
    fusePorLetra.set(
      letra,
      new Fuse([...conjunto], {
        threshold: 0.32,
        ignoreLocation: true,
        distance: 24,
        minMatchCharLength: 3,
        includeScore: true,
      }),
    );
  }
  return { lista, tokens, fusePorLetra };
}

function tokensParecidos(indice, parte) {
  const exatos = indice.tokens.get(parte);
  if (exatos) return exatos;
  if (parte.length < 4) return [];
  const fuse = indice.fusePorLetra.get(parte[0]);
  if (!fuse) return [];
  const achados = fuse.search(parte, { limit: 4 }).filter((item) => item.score <= 0.34);
  const ids = [];
  for (const achado of achados) ids.push(...(indice.tokens.get(achado.item) || []));
  return ids;
}

function mesmaMedida(produto, medida) {
  if (!produto.quantidade || produto.unidade !== medida.unidade) return false;
  const base = Math.max(medida.quantidade, 0.001);
  return Math.abs(produto.quantidade - medida.quantidade) / base < 0.03;
}

const PET = /\b(caes|cao|cachorro|cachorros|gata|gatas|gato|gatos|pet|pets|racao|racoes)\b/;

function palavras(texto) {
  return fold(texto).split(/[^a-z0-9]+/).filter(Boolean);
}

/**
 * Nota de relevância (menor = mais relevante) para reordenar, nunca esconder:
 *   0  o nome começa pelo termo, ou o termo é o produto principal
 *      (o nome começa pela primeira palavra do termo),
 *      por exemplo "Leite UHT Elegê Integral" para "leite integral"
 *   2  o termo só aparece como ingrediente ou complemento
 *      ("Sardinha com Óleo de Soja", "Biscoito de Arroz")
 * Pet (ração, "para cães/gatos") soma 10 quando a busca não fala em pet.
 */
export function relevancia(produto, consulta) {
  const q = fold(consulta).trim();
  const medida = medidaDaConsulta(q);
  const texto = medida ? q.replace(medida.bruto, " ") : q;
  const termo = palavras(texto);
  const conteudo = termo.filter((t) => !PARADAS.has(t) && !/^\d/.test(t));
  const base = conteudo.length ? conteudo : termo;
  let nota = 2;
  if (base.length) {
    let nome = palavras(produto.nome);
    const marca = palavras(produto.marca || "");
    if (marca.length && marca.length < nome.length && marca.every((t, i) => nome[i] === t) && !base.includes(marca[0])) {
      nome = nome.slice(marca.length);
    }
    const comeca = termo.length && nome.length >= termo.length && termo.every((t, i) => nome[i] === t);
    if (comeca || nome[0] === base[0]) nota = 0;
  }
  const pet = PET.test(palavras(`${produto.nome} ${produto.marca || ""}`).join(" "));
  const consultaPet = PET.test(palavras(q).join(" "));
  if (pet && !consultaPet) nota += 10;
  return nota;
}

export function buscar(indice, consulta) {
  const q = fold(consulta).trim();
  if (q.length < 2) return [];
  const soDigitos = q.replace(/\D/g, "");
  if (soDigitos.length >= 8 && soDigitos.length === q.replace(/\s/g, "").length) {
    const porEan = indice.lista.filter((produto) => produto.ean === soDigitos);
    if (porEan.length) return porEan;
  }
  const medida = medidaDaConsulta(q);
  const texto = medida ? q.replace(medida.bruto, " ") : q;
  const partes = texto.split(/[^a-z0-9]+/).filter((token) => token.length >= 2 && !PARADAS.has(token));
  if (!partes.length && medida) {
    return indice.lista.filter((produto) => mesmaMedida(produto, medida)).slice(0, 60);
  }
  if (!partes.length) return [];

  const placar = new Map();
  for (const parte of partes) {
    for (const id of new Set(tokensParecidos(indice, parte))) {
      placar.set(id, (placar.get(id) || 0) + 1);
    }
  }
  // Todas as palavras da busca precisam aparecer (a tolerância a acento vem de
  // fold() e a de pequenos erros de digitação, de tokensParecidos()).
  // Antes, com menos de 5 resultados completos, a busca aceitava produtos com
  // uma palavra a menos e, sem nenhum, mostrava os que tinham só uma palavra:
  // "frango defumado" trazia 276 frangos comuns, "ovos 30 unidades" trazia
  // filtro de papel e fralda, "carne patinho" trazia outras carnes.
  const todos = [...placar.entries()];
  let candidatos = todos.filter(([, nota]) => nota === partes.length);
  if (!candidatos.length && partes.length >= 3) {
    // Busca longa sem resultado completo: aceita faltar uma palavra, desde que
    // pelo menos duas palavras tenham aparecido.
    candidatos = todos.filter(([, nota]) => nota >= partes.length - 1 && nota >= 2);
  }
  let produtos = candidatos.map(([id, nota]) => ({ produto: indice.lista[id], nota }));
  if (medida) {
    const comMedida = produtos.filter((item) => mesmaMedida(item.produto, medida));
    if (comMedida.length) produtos = comMedida;
  }
  produtos.sort(
    (a, b) =>
      b.nota - a.nota ||
      relevancia(a.produto, consulta) - relevancia(b.produto, consulta) ||
      a.produto.nome.localeCompare(b.produto.nome, "pt"),
  );
  // Sem corte: a tela mostra 20 por vez ("Mostrar mais"). Cortar aqui por ordem
  // alfabética escondia, por exemplo, todo "Leite ..." na busca "leite".
  return produtos.map((item) => item.produto);
}

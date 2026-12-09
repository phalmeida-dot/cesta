import Fuse from "../vendor/fuse.min.js";

const PARADAS = new Set(["de", "da", "do", "das", "dos", "e", "em", "com", "para", "por", "tipo", "a", "o", "os", "as"]);

export function fold(texto) {
  return (texto || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

export function medidaDaConsulta(consulta) {
  const achado = consulta.match(/(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\b/);
  if (!achado) return null;
  let quantidade = Number(achado[1].replace(",", "."));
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
  let candidatos = [...placar.entries()].filter(([, nota]) => nota === partes.length);
  if (candidatos.length < 5 && partes.length >= 2) {
    const minimo = partes.length - 1;
    candidatos = [...placar.entries()].filter(([, nota]) => nota >= minimo);
  }
  if (!candidatos.length) {
    candidatos = [...placar.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30);
  }
  let produtos = candidatos.map(([id, nota]) => ({ produto: indice.lista[id], nota }));
  if (medida) {
    const comMedida = produtos.filter((item) => mesmaMedida(item.produto, medida));
    if (comMedida.length) produtos = comMedida;
  }
  produtos.sort((a, b) => b.nota - a.nota || a.produto.nome.localeCompare(b.produto.nome, "pt"));
  return produtos.map((item) => item.produto).slice(0, 80);
}

// Separa palavras grudadas pelo OCR dos encartes do Assaí (v2.4), por exemplo
// "CHESTERCONGELADO" -> "CHESTER CONGELADO" e "FILEDEPEITODE FRANGOCONGELADO"
// -> "FILE DE PEITO DE FRANGO CONGELADO". O dicionário vem dos nomes do próprio
// catálogo, então só separa quando cada pedaço é uma palavra conhecida.
import { fold } from "./busca.js";

const LIGACAO = new Set(["de", "do", "em", "com", "para", "sem", "ou"]);

export function criarDicionario(nomes) {
  const freq = new Map();
  for (const nome of nomes || []) {
    for (const t of fold(nome).split(/[^a-z]+/)) {
      if (t.length < 3) continue;
      freq.set(t, (freq.get(t) || 0) + 1);
    }
  }
  return freq;
}

function segmentar(palavra, dic) {
  const n = palavra.length;
  // melhor[i] = melhor segmentação de palavra[0..i)
  const melhor = new Array(n + 1).fill(null);
  melhor[0] = { partes: [], pontos: 0 };
  for (let i = 0; i < n; i += 1) {
    if (!melhor[i]) continue;
    for (let j = i + 1; j <= n; j += 1) {
      const pedaco = palavra.slice(i, j);
      const ligacao = LIGACAO.has(pedaco);
      const conhecida = pedaco.length >= 3 && (dic.get(pedaco) || 0) >= (pedaco.length >= 5 ? 1 : 2);
      if (!ligacao && !conhecida) continue;
      // ligação só no meio, entre duas palavras de conteúdo
      const pontos = melhor[i].pontos + (conhecida ? pedaco.length * pedaco.length : -2);
      if (!melhor[j] || pontos > melhor[j].pontos) melhor[j] = { partes: [...melhor[i].partes, pedaco], pontos };
    }
  }
  const fim = melhor[n];
  if (!fim || fim.partes.length < 2) return null;
  // precisa ter pelo menos duas palavras de conteúdo
  if (fim.partes.filter((p) => p.length >= 3 && !LIGACAO.has(p)).length < 2) return null;
  return fim.partes;
}

export function separarPalavrasColadas(nome, dic) {
  return String(nome || "")
    .split(/(\s+)/)
    .map((tok) => {
      if (!/^[A-Za-zÀ-ÿ]{7,}$/.test(tok)) return tok;
      const f = fold(tok);
      if ((dic.get(f) || 0) >= (f.length >= 5 ? 1 : 2)) return tok;
      const partes = segmentar(f, dic);
      return partes ? partes.join(" ").toLocaleUpperCase("pt-BR") : tok;
    })
    .join("");
}

// Dados abertos do Busca Preço AM (SEFAZ-AM): data/sefaz_aberto.json.
// Produtos vendidos em pelo menos 4 supermercados, mercadinhos, açougues, hortifrutis
// ou padarias de Manaus, com os 5 menores preços de nota e os 3 mais recentes por produto (um por loja).
// Formato compacto: l = [[razão social, endereço], ...];
// p = [[nome, gtin, [[índice da loja, preço em reais, data AAAA-MM-DD], ...], lojas vistas na semana], ...].
// O arquivo anterior à v3.3 não tem o último campo.
import { redeDe, bairroDe } from "./sefaz.js";
import { eanValido, IDADE_MAXIMA_SEMANAL_DIAS } from "./regras.js";

export async function carregarSefazAberto() {
  try {
    const resposta = await fetch("data/sefaz_aberto.json", { cache: "no-cache" });
    if (!resposta.ok) return null;
    const doc = await resposta.json();
    return doc && Array.isArray(doc.p) && Array.isArray(doc.l) ? doc : null;
  } catch {
    return null;
  }
}

const pequenos = new Set(["de", "da", "do", "das", "dos", "e", "em", "com", "para"]);
function capitalizar(texto) {
  return String(texto || "")
    .toLocaleLowerCase("pt-BR")
    .split(/\s+/)
    .filter(Boolean)
    .map((palavra, i) => (i > 0 && pequenos.has(palavra) ? palavra : palavra.charAt(0).toLocaleUpperCase("pt-BR") + palavra.slice(1)))
    .join(" ");
}

function gtinChave(valor) {
  return eanValido(valor);
}

/**
 * O mesmo código pode estar no catálogo em caixa e em unidade. A nota não diz qual é:
 * vai para a embalagem de preço mais próximo, nunca para as duas.
 */
function alvoMaisProximo(alvos, preco) {
  if (alvos.length === 1) return alvos[0];
  let melhor = alvos[0];
  let distancia = Infinity;
  for (const alvo of alvos) {
    for (const o of alvo.ofertas) {
      if (o.sefaz || !(o.preco > 0)) continue;
      const d = Math.abs(Math.log(preco / o.preco));
      if (d < distancia) { distancia = d; melhor = alvo; }
    }
  }
  return melhor;
}

function horasDesdeData(data, agora) {
  const t = Date.parse(`${data}T12:00:00-04:00`);
  if (Number.isNaN(t)) return null;
  return Math.max(0, (agora - t) / 3600000);
}

function cepDe(endereco) {
  const m = String(endereco || "").match(/CEP\s*(\d{5}-?\d{3})/i);
  return m ? m[1] : "";
}

/**
 * Junta os dados abertos ao catálogo:
 * - produto com o mesmo código de barras do catálogo recebe os preços de nota;
 * - os demais viram produtos próprios (avulsos), pesquisáveis pelo nome.
 * Devolve os produtos novos e as lojas (para nome, endereço e distância).
 */
export function aplicarSefazAberto(produtos, doc, agora = Date.now()) {
  if (!doc) return { novos: [], lojas: [], anexadas: 0, produtosNovos: 0 };
  const lojas = doc.l.map(([razao, endereco], i) => {
    const rede = redeDe(razao);
    const bairro = bairroDe(endereco);
    const fantasia = rede.fantasia || razao;
    return {
      id: `sefazx-${i}`,
      nome: bairro ? `${fantasia} · ${bairro}` : fantasia,
      grupo: fantasia,
      razao,
      bairro,
      redeId: rede.id,
      fonte: "sefaz",
      sefaz: true,
      aberto: true,
      endereco: endereco || "",
      cep: cepDe(endereco),
    };
  });
  const porGtin = new Map();
  for (const produto of produtos || []) {
    if (produto.avulso || produto.assai) continue;
    const chave = gtinChave(produto.ean);
    if (!chave) continue;
    if (!porGtin.has(chave)) porGtin.set(chave, []);
    porGtin.get(chave).push(produto);
  }
  const novos = [];
  let anexadas = 0;
  doc.p.forEach(([nome, gtin, ofertas, lojasVistas], indice) => {
    // Mesma regra das notas da busca diária: preço fora de 1/3 a 3x a mediana
    // do produto fica de fora (erro de digitação ou de unidade na nota).
    const validas = (ofertas || []).filter((o) => lojas[o[0]] && Number(o[1]) > 0);
    const ordenados = validas.map((o) => Number(o[1])).sort((a, b) => a - b);
    const mediana = ordenados.length ? ordenados[Math.floor(ordenados.length / 2)] : null;
    const lista = validas
      .filter((o) => ordenados.length < 3 || (Number(o[1]) >= mediana / 3 && Number(o[1]) <= mediana * 3))
      .map(([li, preco, data]) => {
        const horas = horasDesdeData(data, agora);
        return {
          mercado: lojas[li].id,
          preco: Math.round(Number(preco) * 100),
          sefaz: true,
          origem: "nota",
          aberto: true,
          descricao: nome,
          data_nota: data,
          horas,
          antiga: horas != null && horas > IDADE_MAXIMA_SEMANAL_DIAS * 24,
        };
      });
    if (!lista.length) return;
    const chave = gtinChave(gtin);
    const alvos = chave ? porGtin.get(chave) : null;
    if (alvos && alvos.length) {
      for (const oferta of lista) {
        const alvo = alvoMaisProximo(alvos, oferta.preco);
        if (lojasVistas > 0) alvo.lojasNota = lojasVistas;
        if (alvo.ofertas.some((o) => o.mercado === oferta.mercado && o.sefaz)) continue;
        alvo.ofertas.push({ ...oferta });
        anexadas += 1;
      }
      return;
    }
    novos.push({
      id: `sefaz-aberto-${chave || indice}`,
      nome: capitalizar(nome),
      marca: "",
      ean: chave ? String(gtin) : null,
      quantidade: null,
      unidade: null,
      ofertas: lista,
      avulso: true,
      aberto: true,
      ...(lojasVistas > 0 ? { lojasNota: lojasVistas } : {}),
    });
  });
  return { novos, lojas, anexadas, produtosNovos: novos.length };
}

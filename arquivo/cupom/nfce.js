export { urlConsulta } from "./url_nota.js";

function decode(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(tr|p|div|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+\n/g, "\n")
    .replace(/[ \t]+/g, " ");
}

function centavos(valor) {
  const limpo = String(valor).trim().replace(/\./g, "").replace(",", ".");
  const numero = Number(limpo);
  if (!Number.isFinite(numero) || numero < 0) return null;
  return Math.round(numero * 100);
}

function dataIso(texto) {
  const achado = String(texto || "").match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!achado) return null;
  return `${achado[3]}-${achado[2]}-${achado[1]}`;
}

function linhasTabela(html) {
  const linhas = [];
  const trechos = String(html || "").match(/<tr[\s\S]*?<\/tr>/gi) || [];
  for (const trecho of trechos) {
    const celulas = [...trecho.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((achado) =>
      decode(achado[1]).replace(/\s+/g, " ").trim(),
    );
    if (celulas.length >= 2) linhas.push(celulas.filter(Boolean));
  }
  return linhas;
}

function itemDeCelulas(celulas) {
  const texto = celulas.join(" ");
  if (/^(descri|produto|item|qtd|qtde|un|vl)/i.test(celulas[0] || "") && celulas.length <= 5) return null;
  const valores = [...texto.matchAll(/R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})|(\d{1,3}(?:\.\d{3})*,\d{2})/g)]
    .map((achado) => centavos(achado[1] || achado[2]))
    .filter((valor) => valor != null);
  if (!valores.length) return null;
  const nome = (celulas[0] || "").replace(/R\$\s*[\d.,]+/g, "").trim();
  if (nome.length < 3 || /^(cnpj|data|total|desconto|tributo)/i.test(nome)) return null;
  const qtdBruta = texto.match(/qtde?\.?\s*:?\s*(\d+(?:[.,]\d+)?)/i);
  const quantidade = qtdBruta ? Number(qtdBruta[1].replace(",", ".")) : null;
  const unidade = (texto.match(/\b(kg|g|ml|l|un|und)\b/i) || [])[1] || null;
  const unitario = valores.length >= 2 ? valores[valores.length - 2] : valores[0];
  if (!unitario) return null;
  return {
    nome,
    quantidade: Number.isFinite(quantidade) && quantidade > 0 ? quantidade : 1,
    unidade: unidade ? unidade.toLowerCase() : null,
    preco: unitario,
  };
}

function itensPorRotulo(html) {
  const blocos = String(html || "").split(/<tr[\s>]/i).slice(1);
  const itens = [];
  for (const bloco of blocos) {
    const nome = (bloco.match(/<span[^>]*class="txtTit"[^>]*>\s*([^<]{3,120})/i) || [])[1];
    if (!nome || /qtde|qtd|vl\.|un:|data|cnpj/i.test(nome)) continue;
    const unitario = (bloco.match(/vl\.?\s*unit\.?:?\s*<\/span>\s*<span[^>]*>([\d.,]+)/i) || [])[1]
      || (bloco.match(/unit[áa]rio[^0-9]{0,20}([\d.,]+)/i) || [])[1];
    if (!unitario) continue;
    const preco = centavos(unitario);
    if (!preco) continue;
    const qtd = (bloco.match(/qtde?\.?:?\s*<\/span>\s*<span[^>]*>([\d.,]+)/i) || [])[1];
    itens.push({
      nome: decode(nome).trim(),
      quantidade: qtd ? Number(qtd.replace(",", ".")) : 1,
      unidade: ((bloco.match(/\bUN\b|\bKG\b|\bML\b/i) || [])[0] || "").toLowerCase() || null,
      preco,
    });
  }
  return itens;
}

export function analisarNfce(html) {
  const bruto = String(html || "");
  const texto = decode(bruto);
  if (/nota n[ãa]o encontrada|problemas na chave de consulta/i.test(texto)) {
    return { ok: false, erro: "A SEFAZ não encontrou essa nota." };
  }
  const cnpj = (texto.match(/CNPJ[:\s]*(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})/i) || [])[1] || null;
  const data = dataIso((texto.match(/emiss[ãa]o[^0-9]{0,40}(\d{2}\/\d{2}\/\d{4})/i) || [])[1]);
  if (!data) return { ok: false, erro: "Não achei a data de emissão nessa página. A nota não foi guardada." };
  let estabelecimento = "";
  const antes = texto.split(/CNPJ/i)[0] || "";
  const candidatos = antes
    .split("\n")
    .map((linha) => linha.trim())
    .filter((linha) => linha.length >= 4 && !/sefaz|documento auxiliar|nota fiscal|consumidor/i.test(linha));
  estabelecimento = candidatos[candidatos.length - 1] || "";

  const porRotulo = itensPorRotulo(bruto);
  const porTabela = [];
  for (const celulas of linhasTabela(bruto)) {
    const item = itemDeCelulas(celulas);
    if (item) porTabela.push(item);
  }
  const itens = porRotulo.length >= porTabela.length ? porRotulo : porTabela;
  if (!itens.length) {
    return {
      ok: false,
      erro: "Não achei itens nessa página. O leitor ainda não foi validado com um cupom real.",
    };
  }
  // Soma dos itens tem de bater com o total impresso (tolerância de 1 centavo por item).
  const total = centavos((texto.match(/(?:valor total|total a pagar|valor a pagar)[^0-9]{0,30}([\d.]*\d,\d{2})/i) || [])[1] ?? "x");
  const desconto = centavos((texto.match(/descontos?[^0-9]{0,30}([\d.]*\d,\d{2})/i) || [])[1] ?? "x") || 0;
  const soma = itens.reduce((s, item) => s + Math.round(item.preco * item.quantidade), 0);
  if (total != null && Math.abs(soma - total) > itens.length && Math.abs(soma - desconto - total) > itens.length) {
    return { ok: false, erro: "A soma dos itens lidos não bate com o total da nota. Nada foi guardado." };
  }
  return {
    ok: true,
    totalConferido: total != null,
    cnpj,
    data,
    estabelecimento: estabelecimento || "Mercado do cupom",
    itens,
  };
}

export function rotuloPago(estabelecimento, data) {
  const quando = data && /^\d{4}-\d{2}-\d{2}$/.test(data)
    ? `${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}`
    : "data desconhecida";
  return `preço pago em ${estabelecimento || "mercado do cupom"} em ${quando}`;
}

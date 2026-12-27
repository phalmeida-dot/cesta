export function formatarPreco(centavos) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format((centavos || 0) / 100);
}

export function formatarReais(valor) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(valor);
}

export function formatarNumero(valor) {
  return new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits: 2,
  }).format(valor);
}

export function formatarData(iso) {
  if (!iso) return "sem data";
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Manaus",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(data);
}

export function formatarDataCurta(iso) {
  if (!iso) return "sem data";
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Manaus",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(data)
      .map((parte) => [parte.type, parte.value]),
  );
  return `${partes.day}/${partes.month} ${partes.hour}:${partes.minute}`;
}

export function rotuloMedida(produto) {
  if (!produto.quantidade || !produto.unidade) return "";
  const q = produto.quantidade;
  if (produto.unidade === "kg") {
    if (q < 1) return `${Math.round(q * 1000)} g`;
    return `${formatarNumero(q)} kg`;
  }
  if (produto.unidade === "l") {
    if (q < 1) return `${Math.round(q * 1000)} ml`;
    return `${formatarNumero(q)} L`;
  }
  return `${formatarNumero(q)} un`;
}

export function precoPorBase(oferta, produto) {
  if (!produto.quantidade || (produto.unidade !== "kg" && produto.unidade !== "l")) return null;
  return oferta.preco / 100 / produto.quantidade;
}

export function rotuloBase(valor, unidade) {
  if (valor == null) return "";
  const sufixo = unidade === "kg" ? "kg" : "L";
  return `${formatarReais(valor)}/${sufixo}`;
}

const ENTIDADES = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };

// Alguns nomes vêm do site da loja com entidade HTML ("Sul de Minas &amp; Espírito Santo").
export function decodificarEntidades(texto) {
  if (typeof texto !== "string" || !texto.includes("&")) return texto;
  return texto.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (todo, corpo) => {
    if (corpo[0] === "#") {
      const codigo = corpo[1].toLowerCase() === "x" ? parseInt(corpo.slice(2), 16) : parseInt(corpo.slice(1), 10);
      try {
        return codigo > 0 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : todo;
      } catch {
        return todo;
      }
    }
    const valor = ENTIDADES[corpo.toLowerCase()];
    return valor === undefined ? todo : valor;
  });
}

// Emblema de cada rede: iniciais e uma cor do próprio app (branco por cima passa de 4,5:1).
// Não copia logotipo de mercado nenhum.
const MARCAS = {
  nova_era: { letras: "NE", cor: "#0f7a45" },
  patio_gourmet: { letras: "PG", cor: "#b0306a" },
  atacadao: { letras: "AT", cor: "#1f6fb2" },
  atacadao_japiim: { letras: "AT", cor: "#1f6fb2" },
  atacadao_cidade_nova: { letras: "AT", cor: "#1f6fb2" },
  veneza: { letras: "SV", cor: "#7a3fb0" },
  assai: { letras: "AS", cor: "#a14a12" },
  db: { letras: "DB", cor: "#c8321f" },
  coema: { letras: "CO", cor: "#4d7c0f" },
  baratao: { letras: "BC", cor: "#a3265c" },
  amazon: { letras: "AZ", cor: "#37475a" },
  cupom: { letras: "CP", cor: "#5f5f6e" },
  carrefour: { letras: "CF", cor: "#2446b8" },
  bemol: { letras: "BE", cor: "#3b5bdb" },
  ibby: { letras: "IB", cor: "#5f5f6e" },
  karita: { letras: "KA", cor: "#2b7a5f" },
};

const PALETA = ["#0f7a45", "#b0306a", "#1f6fb2", "#7a3fb0", "#4d7c0f", "#c8321f", "#0b7285", "#3b5bdb", "#2b7a5f", "#9333a8"];

const IGNORAR = new Set(["de", "da", "do", "das", "dos", "e", "em", "ltda", "me", "sa", "s/a", "comercio", "supermercado", "supermercados", "mercado", "mercadinho", "loja"]);

function fold(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

export function iniciaisDoNome(nome) {
  const partes = fold(nome)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((parte) => parte && !IGNORAR.has(parte));
  if (!partes.length) return "?";
  if (partes.length === 1) return partes[0].slice(0, 2).toLocaleUpperCase("pt-BR");
  return `${partes[0][0]}${partes[1][0]}`.toLocaleUpperCase("pt-BR");
}

function corEstavel(chave) {
  let hash = 0;
  for (const letra of fold(chave)) hash = (hash * 31 + letra.charCodeAt(0)) >>> 0;
  return PALETA[hash % PALETA.length];
}

export function marcaDoMercado(mercado) {
  const id = mercado?.redeId || mercado?.id || "";
  if (MARCAS[id]) return { ...MARCAS[id], id };
  if (String(id).startsWith("atacadao")) return { ...MARCAS.atacadao, id: "atacadao" };
  const nome = mercado?.grupo || mercado?.nome || id || "Mercado";
  return { letras: iniciaisDoNome(nome), cor: corEstavel(mercado?.grupo || nome), id: id || nome };
}

const MARCAS = {
  nova_era: { letras: "NE", cor: "#1e4636" },
  patio_gourmet: { letras: "PG", cor: "#7a3e2e" },
  atacadao: { letras: "AT", cor: "#1f4e79" },
  atacadao_japiim: { letras: "AT", cor: "#1f4e79" },
  atacadao_cidade_nova: { letras: "AT", cor: "#1a456c" },
  veneza: { letras: "SV", cor: "#6b3f69" },
  assai: { letras: "AS", cor: "#c45c26" },
  db: { letras: "DB", cor: "#0f6a62" },
  coema: { letras: "CO", cor: "#4d6818" },
  baratao: { letras: "BC", cor: "#8d3b22" },
  amazon: { letras: "AZ", cor: "#232f3e" },
  cupom: { letras: "CP", cor: "#8a5a12" },
  carrefour: { letras: "CF", cor: "#1d4f91" },
  bemol: { letras: "BE", cor: "#3d4f66" },
  ibby: { letras: "IB", cor: "#5c4a3a" },
  karita: { letras: "KA", cor: "#3e5c4a" },
};

const PALETA = ["#1e4636", "#7a3e2e", "#1f4e79", "#6b3f69", "#4d6818", "#8a5a12", "#3d4f66", "#5c4a3a", "#0f6a62", "#8d3b22"];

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

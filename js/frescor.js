const HORA = 60 * 60 * 1000;

export function horasDesde(iso, agora = Date.now()) {
  if (!iso) return null;
  const instante = Date.parse(iso);
  if (Number.isNaN(instante)) return null;
  return (agora - instante) / HORA;
}

export function frescorDaFonte(meta, agora = Date.now()) {
  const horas = horasDesde(meta?.coletado_em || meta?.gerado_em, agora);
  const mantido = Boolean(meta?.mantido);
  const falhou = meta?.status === "falhou";
  let nivel = "ok";
  if (mantido) nivel = "mantido";
  else if (falhou && horas == null) nivel = "falhou";
  else if (horas != null && horas > 48) nivel = "velho";
  else if (horas != null && horas > 24) nivel = "atrasado";
  else if (falhou) nivel = "falhou";
  return { horas, mantido, falhou, nivel, desatualizada: nivel !== "ok" };
}

export function horasDaNotaAgora(horasNota, geradoEm, agora = Date.now()) {
  const extra = horasDesde(geradoEm, agora);
  if (horasNota == null && extra == null) return null;
  return Math.max(0, Number(horasNota) || 0) + Math.max(0, extra || 0);
}

export function textoIdade(horas) {
  if (horas == null || !Number.isFinite(horas)) return "";
  if (horas >= 48) return `há ${Math.max(2, Math.round(horas / 24))} dias`;
  if (horas >= 24) return "há 1 dia";
  return `há ${Math.max(1, Math.round(horas))} h`;
}

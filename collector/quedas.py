"""Radar de quedas reais: preço de cada produto em cada mercado, dia a dia.

Fontes da série (todas reais, já coletadas):
- snapshots diários de data/precos.json guardados no histórico do git;
- data/historico/series_mercados.json acumulado pelas coletas anteriores;
- a coleta atual (data/precos.json).

Saída: data/historico/series_mercados.json
  {"dias": [...], "atualizado_em": iso, "series": {produto: {mercado: [[dia, centavos], ...]}}}
Só entram séries em que o preço mudou pelo menos uma vez.
"""

from __future__ import annotations

import json
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path

FUSO = timezone(timedelta(hours=-4))
MAX_DIAS = 60


def _mapa(doc: dict) -> dict[str, dict[str, int]]:
    mapa: dict[str, dict[str, int]] = {}
    for produto in doc.get("produtos") or []:
        pid = produto.get("id")
        if not pid or produto.get("assai"):
            continue
        for oferta in produto.get("ofertas") or []:
            if oferta.get("fonte") == "assai" or oferta.get("sefaz") or oferta.get("amazon"):
                continue
            preco = oferta.get("preco")
            mercado = oferta.get("mercado")
            if not mercado or not isinstance(preco, int) or preco <= 0:
                continue
            atual = mapa.setdefault(pid, {}).get(mercado)
            if atual is None or preco < atual:
                mapa[pid][mercado] = preco
    return mapa


def snapshots_git(raiz: Path) -> dict[str, dict]:
    snaps: dict[str, dict] = {}
    try:
        saida = subprocess.run(
            ["git", "log", "--format=%h", "--", "data/precos.json"],
            cwd=raiz, capture_output=True, text=True, timeout=60, check=False,
        ).stdout.split()
    except (OSError, subprocess.SubprocessError):
        return snaps
    for commit in saida:
        try:
            bruto = subprocess.run(
                ["git", "show", f"{commit}:data/precos.json"],
                cwd=raiz, capture_output=True, text=True, timeout=60, check=False,
            ).stdout
            doc = json.loads(bruto)
        except (ValueError, subprocess.SubprocessError):
            continue
        dia = str(doc.get("gerado_em") or "")[:10]
        if len(dia) != 10 or dia in snaps:
            continue  # o commit mais recente do dia prevalece
        snaps[dia] = _mapa(doc)
    return snaps


def _acumulado(caminho: Path) -> dict[str, dict[str, dict[str, int]]]:
    """Converte o arquivo compacto de volta para {dia: {produto: {mercado: preco}}}."""
    if not caminho.exists():
        return {}
    try:
        dados = json.loads(caminho.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    por_dia: dict[str, dict] = {}
    for pid, mercados in (dados.get("series") or {}).items():
        for mercado, pontos in mercados.items():
            for dia, preco in pontos:
                por_dia.setdefault(dia, {}).setdefault(pid, {})[mercado] = preco
    return por_dia


def gerar(raiz: Path | str = ".", usar_git: bool = True) -> dict:
    raiz = Path(raiz)
    destino = raiz / "data" / "historico" / "series_mercados.json"
    por_dia = _acumulado(destino)
    if usar_git:
        for dia, mapa in snapshots_git(raiz).items():
            por_dia.setdefault(dia, mapa)
    atual = json.loads((raiz / "data" / "precos.json").read_text(encoding="utf-8"))
    dia_atual = str(atual.get("gerado_em") or "")[:10]
    if len(dia_atual) == 10:
        por_dia[dia_atual] = _mapa(atual)
    dias = sorted(por_dia)[-MAX_DIAS:]

    series: dict[str, dict[str, list]] = {}
    for dia in dias:
        for pid, mercados in por_dia[dia].items():
            for mercado, preco in mercados.items():
                series.setdefault(pid, {}).setdefault(mercado, []).append([dia, preco])
    mudou = {
        pid: {m: s for m, s in mercados.items() if len({p for _, p in s}) > 1}
        for pid, mercados in series.items()
    }
    mudou = {pid: m for pid, m in mudou.items() if m}
    saida = {
        "dias": dias,
        "atualizado_em": datetime.now(FUSO).replace(microsecond=0).isoformat(),
        "fuso": "America/Manaus (UTC-4)",
        "series": mudou,
    }
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return saida


if __name__ == "__main__":
    resultado = gerar(Path(__file__).resolve().parent.parent)
    print(f"dias={len(resultado['dias'])} produtos_com_mudanca={len(resultado['series'])}")

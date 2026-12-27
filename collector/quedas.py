"""Radar de quedas reais: preço de cada produto em cada mercado, dia a dia.

Fontes da série (todas reais, já coletadas):
- snapshots diários de data/precos.json guardados no histórico do git;
- data/historico/series_mercados.json acumulado pelas coletas anteriores;
- data/historico/ultimos_precos.json: último preço visto de cada produto em cada
  mercado, inclusive dos que nunca mudaram;
- a coleta atual (data/precos.json, inteira ou em partes).

Só conta como observação o preço visto no próprio dia.

Saída: data/historico/series_mercados.json
  {"dias": [...], "atualizado_em": iso, "series": {produto: {mercado: [[dia, centavos], ...]}}}
Só entram séries em que o preço mudou pelo menos uma vez.
"""

from __future__ import annotations

import json
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path

from .historico import visto_no_dia
from .salvar import carregar

FUSO = timezone(timedelta(hours=-4))
MAX_DIAS = 60


def _mapa(doc: dict, dia: str) -> dict[str, dict[str, int]]:
    fontes = doc.get("fontes") or {}
    mapa: dict[str, dict[str, int]] = {}
    for produto in doc.get("produtos") or []:
        pid = produto.get("id")
        if not pid or produto.get("assai"):
            continue
        for oferta in produto.get("ofertas") or []:
            if oferta.get("fonte") == "assai" or oferta.get("sefaz") or oferta.get("amazon"):
                continue
            if not visto_no_dia(oferta, fontes, dia):
                continue
            preco = oferta.get("preco")
            mercado = oferta.get("mercado")
            if not mercado or not isinstance(preco, int) or preco <= 0:
                continue
            atual = mapa.setdefault(pid, {}).get(mercado)
            if atual is None or preco < atual:
                mapa[pid][mercado] = preco
    return mapa


def _com_partes(raiz: Path, commit: str, doc: dict) -> dict:
    """Catálogo grande fica dividido em data/partes: junta as partes do mesmo commit."""
    nomes = doc.get("partes") or []
    if not nomes:
        return doc
    produtos: list = []
    for nome in nomes:
        try:
            bruto = subprocess.run(
                ["git", "show", f"{commit}:data/partes/{nome}"],
                cwd=raiz, capture_output=True, text=True, timeout=60, check=False,
            ).stdout
            produtos.extend(json.loads(bruto))
        except (ValueError, OSError, subprocess.SubprocessError):
            continue
    return dict(doc, produtos=produtos)


def _ler(caminho: Path) -> dict:
    if not caminho.exists():
        return {}
    try:
        dados = json.loads(caminho.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return dados if isinstance(dados, dict) else {}


def _somar(por_dia: dict, dia: str, mapa: dict) -> None:
    """Completa o dia sem trocar o que já estava registrado."""
    destino = por_dia.setdefault(dia, {})
    for pid, mercados in mapa.items():
        for mercado, preco in mercados.items():
            destino.setdefault(pid, {}).setdefault(mercado, preco)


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
        snaps[dia] = _mapa(_com_partes(raiz, commit, doc), dia)
    return snaps


def _acumulado(dados: dict) -> dict[str, dict[str, dict[str, int]]]:
    """Converte o arquivo compacto de volta para {dia: {produto: {mercado: preco}}}."""
    por_dia: dict[str, dict] = {dia: {} for dia in dados.get("dias") or []}
    for pid, mercados in (dados.get("series") or {}).items():
        for mercado, pontos in mercados.items():
            for dia, preco in pontos:
                por_dia.setdefault(dia, {}).setdefault(pid, {})[mercado] = preco
    return por_dia


def gerar(raiz: Path | str = ".", usar_git: bool = True, catalogo: Path | None = None) -> dict:
    raiz = Path(raiz)
    catalogo = Path(catalogo) if catalogo else raiz / "data" / "precos.json"
    destino = catalogo.parent / "historico" / "series_mercados.json"
    caminho_ultimos = destino.with_name("ultimos_precos.json")
    por_dia = _acumulado(_ler(destino))
    ultimos: dict = _ler(caminho_ultimos).get("precos") or {}
    for pid, mercados in ultimos.items():
        for mercado, (dia, preco) in mercados.items():
            _somar(por_dia, dia, {pid: {mercado: preco}})
    if usar_git:
        for dia, mapa in snapshots_git(raiz).items():
            _somar(por_dia, dia, mapa)
    atual = carregar(catalogo) or {}
    dia_atual = str(atual.get("gerado_em") or "")[:10]
    if len(dia_atual) == 10:
        mapa_atual = _mapa(atual, dia_atual)
        if mapa_atual:
            por_dia[dia_atual] = mapa_atual
    dias = sorted(por_dia)[-MAX_DIAS:]

    series: dict[str, dict[str, list]] = {}
    for dia in dias:
        for pid, mercados in por_dia[dia].items():
            for mercado, preco in mercados.items():
                series.setdefault(pid, {}).setdefault(mercado, []).append([dia, preco])
    ultimos = {pid: {m: s[-1] for m, s in mercados.items()} for pid, mercados in series.items()}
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
    caminho_ultimos.write_text(
        json.dumps({"dia": dias[-1] if dias else None, "precos": ultimos}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    return saida


if __name__ == "__main__":
    resultado = gerar(Path(__file__).resolve().parent.parent)
    print(f"dias={len(resultado['dias'])} produtos_com_mudanca={len(resultado['series'])}")

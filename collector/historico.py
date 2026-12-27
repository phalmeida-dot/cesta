"""Histórico diário compacto: menor preço de cada produto, em centavos.

Só entra o que foi visto no próprio dia. Preço preservado de coleta anterior não
vira observação nova.
"""

from __future__ import annotations

import json
from pathlib import Path


def visto_no_dia(oferta: dict, fontes: dict, dia: str) -> bool:
    """A oferta foi mesmo coletada neste dia?

    Documento antigo não tinha data por oferta: nele vale a data da fonte, e só
    quando a coleta dela foi completa.
    """
    if oferta.get("coletado_em"):
        return str(oferta["coletado_em"])[:10] == dia
    meta = fontes.get(oferta.get("fonte")) or {}
    return meta.get("status") == "ok" and str(meta.get("coletado_em") or "")[:10] == dia


def registrar(documento: dict, pasta: Path, dia: str) -> None:
    fontes = documento.get("fontes") or {}
    mapa = {}
    for produto in documento.get("produtos") or []:
        ofertas = [o for o in produto.get("ofertas") or [] if o.get("preco") and visto_no_dia(o, fontes, dia)]
        if not ofertas or not produto.get("id"):
            continue
        menor = min(ofertas, key=lambda o: o["preco"])
        mapa[produto["id"]] = {"n": menor["preco"], "m": menor.get("mercado")}
    if not mapa:
        print(f"  [historico] nenhum preço visto em {dia}; dia não registrado", flush=True)
        return
    pasta.mkdir(parents=True, exist_ok=True)
    (pasta / f"{dia}.json").write_text(
        json.dumps(mapa, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    indice = pasta / "indice.json"
    dias = []
    if indice.exists():
        try:
            dias = list(json.loads(indice.read_text(encoding="utf-8")).get("dias") or [])
        except json.JSONDecodeError:
            dias = []
    if dia not in dias:
        dias.append(dia)
    dias = sorted(set(dias))[-60:]
    manter = {f"{d}.json" for d in dias}
    for arquivo in pasta.glob("????-??-??.json"):
        if arquivo.name not in manter:
            try:
                arquivo.unlink()
            except OSError:
                pass
    indice.write_text(json.dumps({"dias": dias}, ensure_ascii=False), encoding="utf-8")

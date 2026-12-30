"""Adaptador opcional dos encartes públicos do Atacadão.

A página da loja traz storeInfo.flyers. O download do documento passa por
apigw.cloud.carrefour.com.br; se vier 403, a fonte é marcada e nada é contornado.
"""

from __future__ import annotations

import json
import re
from datetime import date, datetime

from .http import ErroHTTP, get_texto

SLUGS = (
    "manaus-cidade-nova",
    "manaus-japiim",
    "manaus",
    "manaus-educando",
    "manaus-moderna",
)


def _next_data(html: str) -> dict:
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html)
    if not m:
        return {}
    try:
        return json.loads(m.group(1))
    except ValueError:
        return {}


def flyers_da_loja(html: str) -> tuple[dict, list[dict]]:
    doc = _next_data(html)
    info = (((doc.get("props") or {}).get("pageProps") or {}).get("storeInfo")) or {}
    return info, list(info.get("flyers") or [])


def coletar(hoje: date) -> dict:
    ofertas = []
    falhas = []
    vistos = set()
    lojas = []
    for slug in SLUGS:
        try:
            html = get_texto(f"https://www.atacadao.com.br/loja/{slug}", timeout=45, tentativas=2)
        except Exception as erro:
            falhas.append({"encarte": slug, "pagina": None, "motivo": str(erro)[:160]})
            continue
        info, flyers = flyers_da_loja(html)
        nome = info.get("loja") or slug
        lojas.append(nome)
        for flyer in flyers:
            fid = str(flyer.get("id") or "")
            if not fid or fid in vistos:
                continue
            vistos.add(fid)
            url = flyer.get("urlFinalDocument") or ""
            validade = flyer.get("validity") or {}
            ate = str(validade.get("final") or "")[:10] or None
            de = str(validade.get("initial") or "")[:10] or None
            if ate and ate < hoje.isoformat():
                continue
            if not url:
                continue
            try:
                get_texto(url, timeout=30, tentativas=1)
                falhas.append({"encarte": fid, "pagina": None, "motivo": "API do encarte respondeu, mas o conteúdo não é lista estruturada de preços"})
            except ErroHTTP as erro:
                falhas.append({"encarte": fid, "pagina": None, "motivo": erro.motivo})
            except Exception as erro:
                falhas.append({"encarte": fid, "pagina": None, "motivo": str(erro)[:160]})
    status = "falhou" if not ofertas else "parcial"
    motivo = None
    if falhas:
        motivos = sorted({f["motivo"] for f in falhas})
        motivo = "Encarte do Atacadão não lido: " + ", ".join(motivos[:3])
    return {
        "ofertas": ofertas,
        "meta": {
            "status": status,
            "lojas": lojas,
            "itens": 0,
            "paginas_falhas": falhas,
            "motivo": motivo or "Sem preço estruturado no encarte público do Atacadão.",
        },
    }

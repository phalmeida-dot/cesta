"""Assaí no arquivo unificado. Somente baixa imagens para a fila privada, para leitura conferida por um bot."""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path

from collector.fontes.assai import (
    encartes_vigentes,
    tipo_do_erro,
)

from .http import ErroHTTP, get

UNIDADES = [
    "Assaí Manaus Torquato",
    "Assaí Manaus II",
    "Assaí Manaus Grande Circular",
    "Assaí Manaus Bola da Suframa",
]


def _baixar_imagem(url: str) -> bytes:
    try:
        codigo, corpo, tipo = get(
            url,
            timeout=45,
            tentativas=2,
            cabecalhos={"Referer": "https://www.assai.com.br/ofertas", "Accept": "image/*,*/*;q=0.8"},
        )
    except ErroHTTP:
        raise
    if codigo != 200 or not corpo or "html" in (tipo or "") or corpo[:1] in {b"<", b"{"}:
        raise ErroHTTP(codigo, "HTTP 403 CloudFront (bloqueio geográfico)" if codigo == 403 else f"HTTP {codigo}")
    return corpo


def ofertas_de_assai_json(caminho: Path, hoje: date) -> list[dict]:
    """O arquivo antigo só contém OCR desativado; não republica suas ofertas."""
    return []


def coletar(hoje: date, caminho_assai: Path, atualizar_legado: bool = True) -> dict:
    """Baixa imagens para a fila privada; não publica nenhum preço do Assaí sem leitura por bot."""
    erros = []
    try:
        bruto = get(
            "https://www.assai.com.br/sites/default/files/static/ofertas_assai.json?v=" + hoje.isoformat().replace("-", ""),
            tentativas=2,
            cabecalhos={"Referer": "https://www.assai.com.br/ofertas", "Accept": "application/json"},
        )[1]
        vigentes = encartes_vigentes(json.loads(bruto.decode("utf-8")), hoje)
    except Exception as erro:
        vigentes = []
        erros.append(str(erro)[:200])
    falhas = []
    pendentes = []
    total = 0
    aguardando = []
    for encarte in vigentes:
        for n, url in enumerate(encarte.get("imagens") or [], 1):
            total += 1
            aguardando.append({"encarte": encarte.get("id"), "pagina": n, "url": url, "ate": encarte.get("valido_ate")})
            try:
                img = _baixar_imagem(url)
                pendentes.append({"encarte": encarte.get("id"), "pagina": n, "url": url, "bytes": img,
                                  "de": encarte.get("valido_de"), "ate": encarte.get("valido_ate"),
                                  "unidades": encarte.get("lojas") or UNIDADES})
            except Exception as erro:
                motivo = erro.motivo if isinstance(erro, ErroHTTP) else tipo_do_erro(erro)
                falhas.append({"encarte": encarte.get("id"), "pagina": n, "url": url, "motivo": motivo})
    motivos = sorted({f["motivo"] for f in falhas} | set(erros))
    partes = []
    if falhas:
        partes.append(f"{len(pendentes)} de {total} páginas baixadas.")
    partes.extend(motivos)
    if any("403" in m for m in motivos):
        partes.append("O servidor CloudFront pode recusar downloads fora do Brasil; baixe as imagens no Zeroum.")
    partes.append("OCR antigo desativado. Imagens aguardam leitura conferida por um bot.")
    meta = {
        "status": "parcial" if pendentes or (not falhas and not erros and total) else ("falhou" if falhas or erros else "ok"),
        "itens": 0,
        "paginas_falhas": [],
        "motivo": " ".join(partes),
        "paginas_lidas": len(pendentes),
        "paginas_total": total,
        "download_falhas": falhas,
        "paginas_aguardando": aguardando,
        "aviso_legado": None,
    }
    return {"ofertas": [], "pendentes_visao": pendentes, "meta": meta}

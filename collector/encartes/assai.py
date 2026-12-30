"""Assaí no arquivo unificado.

As páginas de campanha ficam no CloudFront e, fora do Brasil, respondem
HTTP 403 com bloqueio geográfico. Não há disfarce nem proxy. O folheto
hospedado em www.assai.com.br continua acessível. Quando a imagem falha,
as ofertas válidas daquela página ficam e o Zeroum pode completar com Gemma.
"""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path

from collector.fontes.assai import (
    Assai,
    atualizar,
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
    if not caminho.exists():
        return []
    try:
        doc = json.loads(caminho.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    saida = []
    for o in doc.get("ofertas") or []:
        try:
            preco = int(o.get("preco") or 0)
        except (TypeError, ValueError):
            continue
        nome = str(o.get("nome") or "").strip()
        if preco <= 0 or not nome:
            continue
        saida.append(
            {
                "rede": "Assaí",
                "unidades": list(o.get("lojas") or UNIDADES),
                "produto": nome,
                "preco": preco,
                "condicoes": "preço do app Meu Assaí" if o.get("canal") == "app" else (o.get("venda") == "kg" and "preço por kg" or ""),
                "origem": o.get("imagem") or "https://www.assai.com.br/ofertas",
                "validade": {"de": o.get("valido_de"), "ate": o.get("valido_ate"), "recebido_em": hoje.isoformat()},
                "selos": ["Encarte"],
                "fonte": "assai",
                "encarte": str(o.get("encarte") or ""),
                "pagina": None,
                "canal": "encarte",
            }
        )
    return saida


def coletar(hoje: date, caminho_assai: Path, atualizar_legado: bool = True) -> dict:
    """Tenta a leitura clássica e registra o motivo real da falha das páginas."""
    meta = {
        "status": "falhou",
        "itens": 0,
        "paginas_falhas": [],
        "motivo": None,
        "paginas_lidas": 0,
        "paginas_total": 0,
    }
    pendentes = []
    if atualizar_legado:
        try:
            atualizar(caminho_assai, hoje)
        except Exception as erro:
            meta["motivo"] = str(erro)[:200]
    doc = {}
    if caminho_assai.exists():
        try:
            doc = json.loads(caminho_assai.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            doc = {}
    # Sondagem honesta das imagens vigentes, para o status dizer o 403 geográfico.
    try:
        bruto = get(
            "https://www.assai.com.br/sites/default/files/static/ofertas_assai.json?v=" + hoje.isoformat().replace("-", ""),
            tentativas=2,
            cabecalhos={"Referer": "https://www.assai.com.br/ofertas", "Accept": "application/json"},
        )[1]
        lista = json.loads(bruto.decode("utf-8"))
        vigentes = encartes_vigentes(lista, hoje)
    except Exception as erro:
        vigentes = []
        meta["motivo"] = meta["motivo"] or str(erro)[:200]
    falhas = []
    total = 0
    lidas = 0
    for encarte in vigentes:
        for n, url in enumerate(encarte.get("imagens") or [], 1):
            total += 1
            try:
                img = _baixar_imagem(url)
                lidas += 1
                pendentes.append({"encarte": encarte.get("id"), "pagina": n, "url": url, "bytes": img, "de": encarte.get("valido_de"), "ate": encarte.get("valido_ate"), "unidades": encarte.get("lojas") or UNIDADES})
            except Exception as erro:
                motivo = tipo_do_erro(erro) if not isinstance(erro, ErroHTTP) else str(erro)
                if isinstance(erro, ErroHTTP):
                    motivo = erro.motivo
                falhas.append({"encarte": encarte.get("id"), "pagina": n, "motivo": motivo})
    ofertas = ofertas_de_assai_json(caminho_assai, hoje)
    paginas_lidas_legado = int(doc.get("paginas_lidas") or 0)
    paginas_total_legado = int(doc.get("paginas_total") or total or 0)
    if falhas and not ofertas:
        status = "falhou"
    elif falhas or (paginas_total_legado and paginas_lidas_legado < paginas_total_legado):
        status = "parcial" if ofertas else "falhou"
    elif ofertas:
        status = "ok"
    else:
        status = "falhou"
    motivos = sorted({f["motivo"] for f in falhas})
    motivo = None
    if falhas:
        motivo = (
            f"{lidas} de {total} páginas baixadas. "
            + ", ".join(motivos)
            + ". O servidor CloudFront recusa downloads fora do Brasil. Ofertas válidas anteriores foram preservadas; as imagens aguardam leitura por um bot no Zeroum."
        )
    elif not ofertas:
        motivo = doc.get("aviso") or doc.get("erro") or "Nenhuma oferta vigente lida no encarte do Assaí."
    meta.update(
        {
            "status": status,
            "itens": len(ofertas),
            "paginas_falhas": falhas,
            "paginas_lidas": lidas or paginas_lidas_legado,
            "paginas_total": total or paginas_total_legado,
            "motivo": motivo,
            "aviso_legado": doc.get("aviso") or doc.get("erro"),
        }
    )
    return {"ofertas": ofertas, "pendentes_visao": pendentes, "meta": meta, "legado": doc}

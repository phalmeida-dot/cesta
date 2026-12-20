"""Monta o catálogo e, se uma fonte falhar, preserva a última coleta boa dela."""

from __future__ import annotations

from dataclasses import dataclass, field

from .casar import agrupar
from .mercados import AVISO, BUSCA_PRECO, FONTES_DESLIGADAS, MERCADOS, SEM_COLETA


@dataclass
class Coleta:
    fonte: str
    status: str
    itens: list = field(default_factory=list)
    erro: str | None = None
    aviso: str | None = None
    duracao_s: float | None = None


def classificar(coleta: Coleta) -> Coleta:
    """Coleta vazia não apaga o arquivo anterior."""
    if coleta.status == "ok" and not coleta.itens:
        coleta.status = "falhou"
        coleta.erro = "A fonte não devolveu itens. A última coleta boa foi mantida."
    return coleta


def _explodir(produto: dict, oferta: dict) -> dict:
    return {
        "fonte": oferta["fonte"],
        "mercado": oferta["mercado"],
        "nome": produto.get("nome") or "",
        "marca": produto.get("marca") or "",
        "ean": produto.get("ean"),
        "preco": oferta["preco"] / 100,
        "lista": (oferta.get("lista") or oferta["preco"]) / 100,
        "disponivel": True,
        "url": oferta.get("url") or "",
        "imagem": produto.get("imagem") or "",
        "quantidade": produto.get("quantidade"),
        "unidade": produto.get("unidade"),
        "sku": oferta.get("sku") or produto.get("id") or "",
    }


def _por_fonte(anterior: dict | None) -> dict[str, list]:
    saida: dict[str, list] = {}
    if not anterior:
        return saida
    for produto in anterior.get("produtos") or []:
        for oferta in produto.get("ofertas") or []:
            fonte = oferta.get("fonte")
            if not fonte or fonte == "assai":
                continue  # o Assaí é remontado a partir de data/assai.json
            saida.setdefault(fonte, []).append(_explodir(produto, oferta))
    return saida


def mesclar(anterior: dict | None, coletas: list[Coleta], agora: str) -> dict:
    anteriores = _por_fonte(anterior)
    status_ant = (anterior or {}).get("fontes") or {}
    novos: list = []
    fontes_out: dict[str, dict] = {}
    processadas = set()

    for coleta in coletas:
        processadas.add(coleta.fonte)
        if coleta.status in {"ok", "parcial"} and coleta.itens:
            guardados = anteriores.get(coleta.fonte, [])
            queda_brusca = len(guardados) >= 50 and len(coleta.itens) < int(len(guardados) * 0.65)
            status_final = "parcial" if (coleta.status == "parcial" or queda_brusca) else "ok"
            if status_final == "parcial" and guardados:
                vistos_sku = {str(i.get("sku") or "") for i in coleta.itens if i.get("sku")}
                vistos_ean = {str(i.get("ean") or "") for i in coleta.itens if i.get("ean")}
                complemento = [
                    g for g in guardados
                    if (g.get("sku") and str(g["sku"]) not in vistos_sku)
                    and (not g.get("ean") or str(g["ean"]) not in vistos_ean)
                ]
                novos.extend(coleta.itens)
                novos.extend(complemento)
                aviso_final = coleta.aviso or (
                    f"Coleta parcial ({len(coleta.itens)} de {len(guardados)} itens); "
                    f"{len(complemento)} itens da coleta anterior foram preservados."
                )
            else:
                novos.extend(coleta.itens)
                aviso_final = coleta.aviso
            fontes_out[coleta.fonte] = {
                "status": status_final,
                "coletado_em": agora,
                "erro": None,
                "aviso": aviso_final,
                "mantido": status_final == "parcial",
                "duracao_s": coleta.duracao_s,
            }
            continue
        guardados = anteriores.get(coleta.fonte, [])
        novos.extend(guardados)
        antigo = status_ant.get(coleta.fonte) or {}
        fontes_out[coleta.fonte] = {
            "status": "falhou",
            "coletado_em": antigo.get("coletado_em"),
            "erro": coleta.erro or "Falha na coleta.",
            "aviso": None,
            "mantido": bool(guardados),
            "duracao_s": coleta.duracao_s,
            "itens": len(guardados),
        }

    for fonte, itens in anteriores.items():
        if fonte in processadas:
            continue
        novos.extend(itens)
        antigo = dict(status_ant.get(fonte) or {})
        antigo.setdefault("status", "ok")
        antigo.setdefault("mantido", False)
        fontes_out[fonte] = antigo

    produtos = agrupar(novos)
    # Ofertas do Assaí já gravadas seguem no catálogo; integrar() troca pelas vigentes.
    for produto in (anterior or {}).get("produtos") or []:
        ofertas_assai = [o for o in produto.get("ofertas") or [] if o.get("fonte") == "assai"]
        if ofertas_assai and len(ofertas_assai) == len(produto.get("ofertas") or []):
            produtos.append(produto)
    contagem: dict[str, int] = {}
    for produto in produtos:
        for oferta in produto["ofertas"]:
            contagem[oferta["fonte"]] = contagem.get(oferta["fonte"], 0) + 1
    for fonte, meta in fontes_out.items():
        if meta.get("status") == "ok":
            meta["itens"] = contagem.get(fonte, 0)
        else:
            meta["itens"] = contagem.get(fonte, meta.get("itens") or 0)
        meta.pop("duracao_s", None) if meta.get("duracao_s") is None else None
        if not meta.get("aviso"):
            meta.pop("aviso", None)
        if not meta.get("erro"):
            meta["erro"] = None

    mercados = []
    for mercado in MERCADOS:
        copia = dict(mercado)
        copia["coleta"] = fontes_out.get(mercado["fonte"])
        mercados.append(copia)

    return {
        "versao": 1,
        "gerado_em": agora,
        "fuso": "America/Manaus",
        "aviso": AVISO,
        "fontes": fontes_out,
        "mercados": mercados,
        "sem_coleta": SEM_COLETA,
        "desligadas": FONTES_DESLIGADAS,
        "busca_preco": BUSCA_PRECO,
        "total_produtos": len(produtos),
        "produtos": produtos,
    }

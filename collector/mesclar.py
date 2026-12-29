"""Monta o catálogo e, se uma fonte falhar, preserva a última coleta boa dela.

Cada oferta leva o SKU e o dia em que foi vista. Preço preservado fica com a data
antiga até o limite de idade e nunca passa por preço do dia.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta

from .casar import agrupar, assinatura
from .mercados import AVISO, BUSCA_PRECO, FONTES_DESLIGADAS, MERCADOS, SEM_COLETA
from .normalizar import ler_medida, normalizar_ean
from .regras import IDADE_MAXIMA_DIAS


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


def _dia(iso) -> str:
    texto = str(iso or "")[:10]
    try:
        return date.fromisoformat(texto).isoformat()
    except ValueError:
        return ""


# 2: unidade de venda em kg vale 1 e o peso médio da peça fica em `peso_peca` (v3.3).
MEDIDA_VERSAO = 2
# Queda no número de preços de uma fonte entre duas coletas.
QUEDA_AVISO = 0.10
QUEDA_PARCIAL = 0.35


def _medida_guardada(produto: dict, versao: int) -> tuple:
    """Documento anterior à versão 2 é relido pelo nome, para não misturar medidas velhas e novas."""
    quantidade, unidade = produto.get("quantidade"), produto.get("unidade")
    if versao >= MEDIDA_VERSAO:
        return quantidade, unidade, produto.get("peso_peca")
    medida = ler_medida(produto.get("nome"))
    if medida is None:
        return quantidade, unidade, None
    peca = quantidade if medida.granel and unidade == "kg" and (quantidade or 0) > 1 else None
    return medida.quantidade, medida.unidade, peca


def _explodir(produto: dict, oferta: dict, dia_fonte: str, versao: int = MEDIDA_VERSAO) -> dict:
    quantidade, unidade, peca = _medida_guardada(produto, versao)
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
        "quantidade": quantidade,
        "unidade": unidade,
        "peso_peca": peca,
        "sku": oferta.get("sku") or "",
        "coletado_em": _dia(oferta.get("coletado_em")) or dia_fonte,
    }


def _por_fonte(anterior: dict | None) -> dict[str, list]:
    saida: dict[str, list] = {}
    if not anterior:
        return saida
    fontes = anterior.get("fontes") or {}
    dias = {}
    for fonte, meta in fontes.items():
        # Documento antigo, sem data por oferta: numa coleta parcial não dá para saber
        # quais preços eram do dia, então a data fica vazia em vez de inventada.
        dias[fonte] = "" if meta.get("status") == "parcial" else _dia(meta.get("coletado_em"))
    for produto in anterior.get("produtos") or []:
        for oferta in produto.get("ofertas") or []:
            fonte = oferta.get("fonte")
            if not fonte or fonte == "assai":
                continue  # o Assaí é remontado a partir de data/assai.json
            saida.setdefault(fonte, []).append(_explodir(produto, oferta, dias.get(fonte, ""), int(anterior.get("medida_versao") or 1)))
    return saida


def _dentro_do_prazo(itens: list, agora: str) -> list:
    """Preço preservado mantém a própria data e sai depois de IDADE_MAXIMA_DIAS. Sem data, sai."""
    limite = (date.fromisoformat(_dia(agora)) - timedelta(days=IDADE_MAXIMA_DIAS)).isoformat()
    return [i for i in itens if i.get("coletado_em") and i["coletado_em"] >= limite]


def _tamanho(item: dict) -> tuple:
    if not item.get("quantidade") or not item.get("unidade"):
        return (None, None)
    return (round(float(item["quantidade"]), 3), item["unidade"])


def _ausentes(guardados: list, novos: list) -> list:
    """Itens da coleta anterior que não apareceram na nova.

    O SKU decide quando existe. Documento antigo não guardava o SKU: aí valem o
    código de barras com o tamanho, a página do produto e, por último, o nome.
    """
    skus, codigos, paginas, nomes, nomes_sem_codigo = set(), set(), set(), set(), set()
    for item in novos:
        mercado = item.get("mercado")
        ean = normalizar_ean(item.get("ean"))
        skus.add((mercado, str(item.get("sku") or "")))
        paginas.add((mercado, item.get("url") or ""))
        nome = (mercado, assinatura(item))
        nomes.add(nome)
        if ean:
            codigos.add((mercado, ean, _tamanho(item)))
        else:
            nomes_sem_codigo.add(nome)
    saida = []
    for item in guardados:
        mercado = item.get("mercado")
        ean = normalizar_ean(item.get("ean"))
        if ean and (mercado, ean, _tamanho(item)) in codigos:
            continue
        if item.get("sku"):
            visto = (mercado, str(item["sku"])) in skus
        else:
            pagina = bool(item.get("url")) and (mercado, item["url"]) in paginas
            visto = pagina or (mercado, assinatura(item)) in (nomes_sem_codigo if ean else nomes)
        if not visto:
            saida.append(item)
    return saida


def mesclar(anterior: dict | None, coletas: list[Coleta], agora: str) -> dict:
    anteriores = {fonte: _dentro_do_prazo(itens, agora) for fonte, itens in _por_fonte(anterior).items()}
    status_ant = (anterior or {}).get("fontes") or {}
    hoje = _dia(agora)
    novos: list = []
    fontes_out: dict[str, dict] = {}
    processadas = set()

    for coleta in coletas:
        processadas.add(coleta.fonte)
        if coleta.status in {"ok", "parcial"} and coleta.itens:
            guardados = anteriores.get(coleta.fonte, [])
            vistos = [dict(item, coletado_em=hoje) for item in coleta.itens]
            queda = 1 - len(vistos) / len(guardados) if len(guardados) >= 50 else 0
            queda_brusca = queda > QUEDA_PARCIAL
            status_final = "parcial" if (coleta.status == "parcial" or queda_brusca) else "ok"
            complemento = _ausentes(guardados, vistos) if status_final == "parcial" else []
            novos.extend(vistos)
            novos.extend(complemento)
            avisos = [coleta.aviso] if coleta.aviso else []
            if status_final == "parcial":
                avisos.append(
                    f"Coleta parcial: {len(vistos)} preços vistos hoje; "
                    f"{len(complemento)} de coletas anteriores mantidos com a data antiga."
                )
            elif queda > QUEDA_AVISO:
                avisos.append(f"A fonte trouxe {len(vistos)} preços, {round(queda * 100)}% menos que na coleta anterior ({len(guardados)}).")
            fontes_out[coleta.fonte] = {
                "status": status_final,
                "coletado_em": agora,
                "erro": None,
                "aviso": " ".join(avisos) or None,
                "mantido": bool(complemento),
                "vistos": len(vistos),
                "preservados": len(complemento),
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
            "vistos": 0,
            "preservados": len(guardados),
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

    revisao: list = []
    produtos = agrupar(novos, revisao)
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
        "medida_versao": MEDIDA_VERSAO,
        "gerado_em": agora,
        "fuso": "America/Manaus",
        "aviso": AVISO,
        "fontes": fontes_out,
        "mercados": mercados,
        "sem_coleta": SEM_COLETA,
        "desligadas": FONTES_DESLIGADAS,
        "busca_preco": BUSCA_PRECO,
        "revisao_ean": revisao,
        "total_produtos": len(produtos),
        "produtos": produtos,
    }

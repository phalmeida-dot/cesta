"""Super Veneza (superveneza.com), API pública WooCommerce Store, sem login e sem EAN."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from collector.mesclar import Coleta
from collector.normalizar import extrair_medida, limpar_nome
from collector.sazonal import sazonal_vencido

from .base import Fonte

FUSO = timezone(timedelta(hours=-4))
HOST = "https://superveneza.com"
CAMINHO = "/wp-json/wc/store/v1/products"


def _reais(prices: dict, campo: str):
    bruto = (prices or {}).get(campo)
    if bruto in (None, ""):
        return None
    try:
        menor = int((prices or {}).get("currency_minor_unit") or 2)
        return int(bruto) / (10**menor)
    except (TypeError, ValueError):
        return None


def _html(texto: str) -> str:
    return (
        (texto or "")
        .replace("&amp;", "&")
        .replace("&quot;", '"')
        .replace("&#039;", "'")
        .replace("&apos;", "'")
    )


def item_woo(produto: dict, hoje: date | None = None) -> dict | None:
    """Converte um produto da Store API. Descarta R$ 0, sem estoque e sazonal vencido."""
    hoje = hoje or datetime.now(FUSO).date()
    if not produto.get("is_in_stock"):
        return None
    if produto.get("is_purchasable") is False:
        return None
    precos = produto.get("prices") or {}
    preco = _reais(precos, "price")
    if preco is None or preco <= 0:
        return None
    nome = limpar_nome(_html(produto.get("name")))
    if not nome:
        return None
    categorias = [c.get("name") or "" for c in produto.get("categories") or []]
    if sazonal_vencido(nome, categorias, hoje):
        return None
    regular = _reais(precos, "regular_price")
    lista = regular if regular and regular > preco else preco
    medida = extrair_medida(nome)
    imagens = produto.get("images") or []
    imagem = (imagens[0] or {}).get("src") if imagens else ""
    return {
        "fonte": "veneza",
        "mercado": "veneza",
        "nome": nome,
        "marca": "",
        "ean": None,
        "preco": preco,
        "lista": lista,
        "disponivel": True,
        "url": produto.get("permalink") or "",
        "imagem": imagem or "",
        "quantidade": medida.quantidade if medida else None,
        "unidade": medida.unidade if medida else None,
        "sku": str(produto.get("id") or ""),
    }


LIMITE_PAGINAS = 100


class Veneza(Fonte):
    id = "veneza"

    def coletar(self, cliente, *, max_itens: int = 0) -> Coleta:
        hoje = datetime.now(FUSO).date()
        pagina = 1
        itens = []
        vistos = set()
        sem_total = False
        while True:
            resposta = cliente.get(
                f"{HOST}{CAMINHO}",
                params={"per_page": 100, "page": pagina},
            )
            if resposta.status_code not in {200, 206}:
                raise RuntimeError(f"WooCommerce HTTP {resposta.status_code} na página {pagina}")
            lote = resposta.json()
            if not isinstance(lote, list):
                raise RuntimeError("resposta inesperada da Store API")
            if not lote:
                break
            for produto in lote:
                item = item_woo(produto, hoje)
                if not item or item["sku"] in vistos:
                    continue
                vistos.add(item["sku"])
                itens.append(item)
                if max_itens and len(itens) >= max_itens:
                    return Coleta(self.id, "ok", itens)
            try:
                total_paginas = int(resposta.headers.get("X-WP-TotalPages") or 0)
            except ValueError:
                total_paginas = 0
            if not total_paginas:
                # Sem o total, segue até vir uma página incompleta.
                sem_total = sem_total or len(lote) >= 100
                total_paginas = pagina + 1 if len(lote) >= 100 and pagina < LIMITE_PAGINAS else pagina
            print(f"  página {pagina}/{total_paginas}: {len(itens)} itens válidos", flush=True)
            if pagina >= total_paginas:
                break
            pagina += 1
        if sem_total:
            return Coleta(
                self.id, "parcial", itens, aviso=f"O site não informou o total de páginas; {pagina} lida(s)."
            )
        return Coleta(self.id, "ok", itens)

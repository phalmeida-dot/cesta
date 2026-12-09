"""Pátio Gourmet, bandeira premium do mesmo grupo, com API VTEX própria."""

from __future__ import annotations

from collector.mesclar import Coleta
from collector.vtex import varrer_catalogo

from .base import Fonte


class PatioGourmet(Fonte):
    id = "patio_gourmet"
    host = "www.patiogourmet.com.br"
    mercado = "patio_gourmet"

    def coletar(self, cliente, *, max_itens: int = 0) -> Coleta:
        itens = varrer_catalogo(cliente, self.host, max_itens=max_itens)
        for item in itens:
            item["fonte"] = self.id
            item["mercado"] = self.mercado
        return Coleta(self.id, "ok", itens)

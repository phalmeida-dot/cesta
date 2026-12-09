"""Contrato de uma fonte de preço. Um módulo por mercado."""

from __future__ import annotations

from collector.http import Cliente
from collector.mesclar import Coleta


class Fonte:
    id = ""

    def coletar(self, cliente: Cliente, *, max_itens: int = 0) -> Coleta:
        raise NotImplementedError

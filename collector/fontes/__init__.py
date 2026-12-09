"""Fontes com API testada.

Para incluir outro mercado, crie um módulo neste pacote, devolva uma Coleta
e registre a classe em `fontes_padrao`. Tire o mercado de `SEM_COLETA`
em `collector/mercados.py`. Não cadastre fonte que ainda não tenha preço real.
"""

from __future__ import annotations

from .atacadao import Atacadao
from .nova_era import NovaEra
from .patio_gourmet import PatioGourmet
from .veneza import Veneza


def fontes_padrao():
    # OfertasManaus fica de fora enquanto COLETAR for False.
    return [NovaEra(), PatioGourmet(), Atacadao(), Veneza()]

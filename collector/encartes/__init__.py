"""Coleta unificada de encartes públicos e ofertas de WhatsApp.

O arquivo publicado é data/ofertas_encartes.json. Preço em centavos.
"""

from .esquema import ARQUIVO, SELOS, validar_documento

__all__ = ["ARQUIVO", "SELOS", "validar_documento"]


def main():
    from .__main__ import executar

    return executar()

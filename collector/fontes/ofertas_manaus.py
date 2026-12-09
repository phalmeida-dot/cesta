"""Ofertas de encarte. Fonte desligada de propósito.

Os termos do Ofertas Manaus proíbem copiar e exibir o material em público
sem autorização. COLETAR fica False. Este módulo não abre a rede.
A oferta de encarte tem validade e não se mistura com o preço de catálogo.
"""

from __future__ import annotations

import re

COLETAR = False

_TR = re.compile(r"<tr[^>]*>(.*?)</tr>", re.IGNORECASE | re.DOTALL)
_TD = re.compile(r"<t[dh][^>]*>(.*?)</t[dh]>", re.IGNORECASE | re.DOTALL)
_TAG = re.compile(r"<[^>]+>")
_VALOR = re.compile(r"R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})", re.IGNORECASE)
_CABECALHO = {"produto", "descricao", "descrição", "item"}


class OfertasManaus:
    id = "ofertas_manaus"

    def coletar(self, cliente, *, max_itens: int = 0):
        del cliente, max_itens
        if not COLETAR:
            raise RuntimeError(
                "Fonte desligada: os termos do Ofertas Manaus proíbem a exibição pública sem autorização."
            )
        raise RuntimeError("Coleta de encarte não implementada enquanto a fonte estiver desligada.")


def oferta_encarte(
    *,
    mercado: str,
    nome: str,
    preco_centavos: int,
    valido_de: str | None = None,
    valido_ate: str | None = None,
    origem: str | None = None,
    publicado_em: str | None = None,
    preco_de_centavos: int | None = None,
) -> dict:
    """Registro de encarte, separado do preço de catálogo. Não grava no JSON de preços."""
    if not mercado or not str(nome).strip():
        raise ValueError("oferta de encarte incompleta")
    if preco_centavos is None or int(preco_centavos) <= 0:
        raise ValueError("preço de encarte inválido")
    oferta = {
        "tipo": "encarte",
        "mercado": mercado,
        "nome": str(nome).strip(),
        "preco": int(preco_centavos),
        "valido_de": valido_de,
        "valido_ate": valido_ate,
        "origem": origem,
        "publicado_em": publicado_em,
    }
    if preco_de_centavos and int(preco_de_centavos) > int(preco_centavos):
        oferta["lista"] = int(preco_de_centavos)
    return oferta


def _texto(html: str) -> str:
    return re.sub(r"\s+", " ", _TAG.sub(" ", html)).strip()


def _centavos(valor: str) -> int:
    limpo = valor.replace(".", "").replace(",", ".")
    return int(round(float(limpo) * 100))


def _precos(celula: str):
    achados = [_centavos(valor) for valor in _VALOR.findall(celula)]
    if not achados:
        return None, None
    if len(achados) == 1:
        return achados[0], None
    return achados[-1], achados[0]


def ler_tabela_html(html: str, *, mercado: str, valido_de=None, valido_ate=None, origem=None) -> list[dict]:
    """Lê uma tabela Produto/Preço já em mãos. Não busca a internet."""
    saida = []
    for linha in _TR.findall(html or ""):
        celulas = [_texto(td) for td in _TD.findall(linha)]
        celulas = [c for c in celulas if c]
        if len(celulas) < 2:
            continue
        if celulas[0].casefold() in _CABECALHO:
            continue
        preco, lista = _precos(celulas[-1])
        if preco is None:
            continue
        saida.append(
            oferta_encarte(
                mercado=mercado,
                nome=celulas[0],
                preco_centavos=preco,
                preco_de_centavos=lista,
                valido_de=valido_de,
                valido_ate=valido_ate,
                origem=origem,
            )
        )
    return saida

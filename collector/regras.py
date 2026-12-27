"""Regras comuns ao coletor e ao app. A fonte única é js/comum/regras.js (bloco JSON)."""

from __future__ import annotations

import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

_ARQUIVO = Path(__file__).resolve().parent.parent / "js" / "comum" / "regras.js"


def _ler() -> dict:
    texto = _ARQUIVO.read_text(encoding="utf-8")
    inicio = texto.index("export const REGRAS = ") + len("export const REGRAS = ")
    regras, _ = json.JSONDecoder().raw_decode(texto, inicio)
    return regras


REGRAS = _ler()
IDADE_MAXIMA_DIAS: int = REGRAS["idade_maxima_dias"]
# Só para data/sefaz_aberto.json, que sai uma vez por semana.
IDADE_MAXIMA_SEMANAL_DIAS: int = REGRAS["idade_maxima_semanal_dias"]
_EXPRESSOES = [(re.compile(padrao), f" {troca} ") for padrao, troca in REGRAS["expressoes"]]
_MUDAM = frozenset(REGRAS["mudam_produto"])
_NUMERO_UNIDADE = re.compile(
    r"(\d)\s+(kgs?|grs?|g|ml|lts?|l|litros?|unid|unidades?|und?|rolos?|latas?|saches?)(?= )"
)


def palavras_do_nome(texto: str | None) -> list[str]:
    nfkd = unicodedata.normalize("NFKD", str(texto or ""))
    t = "".join(c for c in nfkd if not unicodedata.category(c).startswith("M")).lower()
    t = re.sub(r"(\d),(\d)", r"\1.\2", t)
    t = " " + re.sub(r"[^a-z0-9.]+", " ", t) + " "
    for padrao, troca in _EXPRESSOES:
        t = padrao.sub(troca, t)
    t = _NUMERO_UNIDADE.sub(r"\1\2", t)
    sinonimos = REGRAS["sinonimos"]
    return [sinonimos.get(p, p) for p in (x.strip(".") for x in t.split(" ")) if p]


@lru_cache(maxsize=100_000)
def versoes(texto: str) -> frozenset[str]:
    """Palavras do nome que mudam o produto (integral, zero, sabor, linha)."""
    return frozenset(p for p in palavras_do_nome(texto) if p in _MUDAM)


def mesma_versao(a: str, b: str) -> bool:
    """Falso quando uma palavra que muda o produto está só em um dos nomes."""
    return versoes(a) == versoes(b)


def codigo_interno(digitos: str) -> bool:
    """Código que só vale dentro da loja (balança, cadastro próprio), não identifica o produto."""
    nucleo = digitos.lstrip("0")
    if len(nucleo) < 7 or any(nucleo.startswith(p) for p in REGRAS["ean_interno_prefixos"]):
        return True
    if len(digitos) == 8:
        return digitos[0] in "02"
    ean13 = digitos.zfill(14)[1:]
    return ean13.startswith(("02", "04", "2"))


def digito_confere(digitos: str) -> bool:
    gtin = digitos.zfill(14)
    soma = sum(int(c) * (1 if i % 2 else 3) for i, c in enumerate(gtin[:13]))
    return (10 - soma % 10) % 10 == int(gtin[13])

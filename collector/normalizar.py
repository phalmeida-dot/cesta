"""Normaliza nome, EAN, medida e preço por kg ou litro.

Os textos de exemplo nos testes não são o catálogo do app.
"""

from __future__ import annotations

import html
import re
import unicodedata
from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP

from .regras import codigo_interno, digito_confere


@dataclass(frozen=True)
class Medida:
    quantidade: float
    unidade: str  # "kg", "l" ou "un"


_NUM = r"(\d+(?:[.,]\d+)?)"
_UNIDADE = (
    r"(kgs?|quilogramas?|kilogramas?|gramas?|gr|g|mililitros?|mls?|"
    r"litros?|lts?|lt|l|unidades?|und|unid|un|rolos?|latas?|garrafas?|saches?)"
)
_PACK = re.compile(
    rf"(?<![\d]){_NUM}\s*[x×]\s*{_NUM}\s*{_UNIDADE}\b",
    re.IGNORECASE,
)
_SINGLE = re.compile(
    rf"(?<![\d]){_NUM}\s*{_UNIDADE}\b",
    re.IGNORECASE,
)


def fold(texto: str | None) -> str:
    if not texto:
        return ""
    nfkd = unicodedata.normalize("NFKD", str(texto))
    sem = "".join(c for c in nfkd if not unicodedata.combining(c))
    return sem.lower()


def _num(valor: str, unidade_raw: str = "") -> float:
    texto = valor.strip()
    if "," in texto and "." in texto:
        if texto.rfind(",") > texto.rfind("."):
            texto = texto.replace(".", "").replace(",", ".")
        else:
            texto = texto.replace(",", "")
    elif re.fullmatch(r"\d{1,2}[.,]\d{3}", texto) and fold(unidade_raw) in {"g", "gr", "grama", "gramas", "ml", "mls", "mililitro", "mililitros"}:
        # Ex.: "1,150g" ou "1.350ml" usam separador de milhar, não decimal.
        texto = texto.replace(".", "").replace(",", "")
    else:
        texto = texto.replace(",", ".")
    return float(texto)


def _classe(unidade: str) -> tuple[str, float]:
    u = fold(unidade)
    if u in {"kg", "kgs", "quilograma", "quilogramas", "kilograma", "kilogramas"}:
        return "kg", 1.0
    if u in {"g", "gr", "grama", "gramas"}:
        return "kg", 0.001
    if u in {"l", "lt", "lts", "litro", "litros"}:
        return "l", 1.0
    if u in {"ml", "mls", "mililitro", "mililitros"}:
        return "l", 0.001
    if u in {
        "un",
        "und",
        "unid",
        "unidade",
        "unidades",
        "rolo",
        "rolos",
        "lata",
        "latas",
        "garrafa",
        "garrafas",
        "sache",
        "saches",
    }:
        return "un", 1.0
    raise ValueError(unidade)


def _aceitavel(medida: Medida) -> bool:
    if medida.quantidade <= 0:
        return False
    if medida.unidade in {"kg", "l"} and medida.quantidade > 60:
        return False
    if medida.unidade == "un" and (medida.quantidade < 1 or medida.quantidade > 240):
        return False
    return True


def _fazer(quantidade: float, unidade: str) -> Medida | None:
    medida = Medida(round(quantidade, 4), unidade)
    if not _aceitavel(medida):
        return None
    return medida


def _fallback_vtex(measurement_unit, unit_multiplier) -> Medida | None:
    if measurement_unit is None or unit_multiplier in (None, ""):
        return None
    try:
        mult = float(unit_multiplier)
    except (TypeError, ValueError):
        return None
    if mult <= 0:
        return None
    u = fold(str(measurement_unit)).strip()
    if u in {"un", "und", "unid", "unidade", "unidades"}:
        if mult == 1:
            return None
        return _fazer(mult, "un")
    try:
        unidade, fator = _classe(u)
    except ValueError:
        return None
    if unidade == "un":
        return None
    # Na VTEX, pesáveis (hortifrúti, frios, carnes) têm measurementUnit="kg" e
    # unitMultiplier < 1 (ex.: 0.2 = passo de 200g), mas o Price da API é por 1 kg.
    if unidade in {"kg", "l"} and fator == 1.0 and 0 < mult < 1:
        return _fazer(1.0, unidade)
    return _fazer(mult * fator, unidade)


def extrair_medida(nome: str | None, measurement_unit=None, unit_multiplier=None) -> Medida | None:
    """Lê a gramatura do nome. A unidade da VTEX só entra se o nome não disser o tamanho."""
    texto = fold(nome)
    packs = list(_PACK.finditer(texto)) if texto else []
    if len(packs) == 1:
        n = _num(packs[0].group(1))
        tamanho = _num(packs[0].group(2), packs[0].group(3))
        unidade, fator = _classe(packs[0].group(3))
        if unidade == "un":
            return _fazer(n * tamanho * fator, "un")
        return _fazer(n * tamanho * fator, unidade)
    if len(packs) > 1:
        return None

    singles = list(_SINGLE.finditer(texto)) if texto else []
    dims: list[tuple[str, float]] = []
    counts: list[float] = []
    for achado in singles:
        unidade, fator = _classe(achado.group(2))
        valor = _num(achado.group(1), achado.group(2)) * fator
        if unidade == "un":
            counts.append(valor)
        else:
            dims.append((unidade, valor))

    if len(dims) > 1 or len(counts) > 1:
        return None
    if len(dims) == 1 and len(counts) == 1:
        unidade, valor = dims[0]
        if counts[0] >= 2:
            return _fazer(valor * counts[0], unidade)
        return _fazer(valor, unidade)
    if len(dims) == 1:
        unidade, valor = dims[0]
        return _fazer(valor, unidade)
    if len(counts) == 1:
        return _fazer(counts[0], "un")
    fallback = _fallback_vtex(measurement_unit, unit_multiplier)
    if fallback is not None:
        return fallback
    if texto and re.search(r"(?<![\d])\b(kg|quilograma|kilograma)\b", texto):
        return _fazer(1.0, "kg")
    return None


def preco_por_base(preco, medida: Medida | None) -> float | None:
    """Preço por kg ou por litro. Unidade avulsa não vira preço por kg."""
    if medida is None or medida.unidade not in {"kg", "l"}:
        return None
    if preco is None or medida.quantidade <= 0:
        return None
    try:
        valor = float(preco)
    except (TypeError, ValueError):
        return None
    if valor <= 0:
        return None
    return valor / medida.quantidade


def normalizar_ean(ean) -> str | None:
    """Só devolve código com dígito verificador correto e que não seja interno da loja."""
    if ean is None:
        return None
    digitos = re.sub(r"\D", "", str(ean).strip())
    if len(digitos) not in {8, 12, 13, 14}:
        return None
    if codigo_interno(digitos) or not digito_confere(digitos):
        return None
    return digitos


def em_promocao(preco, lista) -> bool:
    if preco is None or lista is None:
        return False
    try:
        return float(lista) > float(preco) + 0.009
    except (TypeError, ValueError):
        return False


def centavos(valor) -> int:
    quantizado = Decimal(str(valor)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return int(quantizado * 100)


def quantidade_json(valor) -> float | None:
    if valor is None:
        return None
    quantizado = Decimal(str(valor)).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
    return float(quantizado)


def limpar_nome(nome: str | None) -> str:
    # Decodifica entidades HTML que alguns sites deixam no nome ("&amp;" -> "&").
    return re.sub(r"\s+", " ", html.unescape(nome or "")).strip()

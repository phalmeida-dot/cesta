"""Promoções sazonais fora da época, como ovo de Páscoa em dezembro."""

from __future__ import annotations

from datetime import date, timedelta

from .normalizar import fold


def pascoa(ano: int) -> date:
    """Domingo de Páscoa no calendário gregoriano."""
    a = ano % 19
    b = ano // 100
    c = ano % 100
    d = b // 4
    e = b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i = c // 4
    k = c % 4
    elle = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * elle) // 451
    mes = (h + elle - 7 * m + 114) // 31
    dia = ((h + elle - 7 * m + 114) % 31) + 1
    return date(ano, mes, dia)


def _na_pascoa(hoje: date) -> bool:
    for ano in (hoje.year - 1, hoje.year, hoje.year + 1):
        domingo = pascoa(ano)
        if domingo - timedelta(days=45) <= hoje <= domingo + timedelta(days=14):
            return True
    return False


def _no_natal(hoje: date) -> bool:
    return (hoje.month == 11 and hoje.day >= 1) or hoje.month == 12 or (hoje.month == 1 and hoje.day <= 6)


def sazonal_vencido(nome: str, categorias: list[str] | None, hoje: date) -> bool:
    texto = fold(f"{nome} {' '.join(categorias or [])}")
    if "pascoa" in texto and not _na_pascoa(hoje):
        return True
    if any(termo in texto for termo in ("panetone", "chocotone", "cesta de natal")) and not _no_natal(hoje):
        return True
    return False

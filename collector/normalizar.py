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
    granel: bool = False  # vendido por kg: o preço é de 1 kg
    incerta: bool = False  # peso e contagem sem dizer se o peso é de cada um: sem preço por kg
    contagem: float | None = None  # unidades citadas ao lado do peso
    caixa: float | None = None  # N de "N x medida", com N de 10 ou mais
    peca: float | None = None  # peso médio da peça vendida por kg


# A mesma regra vive em js/comum/medida.js; as duas passam por tests/fixtures/casos_medida.json.
_NUM = r"(\d+(?:[.,]\d+)*)"
_UNIDADE = (
    r"(kgs?|quilogramas?|kilogramas?|gramas?|gr|g|mililitros?|mls?|"
    r"litros?|lts?|l|unidades?|und|unid|un|rolos?|latas?|garrafas?|saches?)"
)
_PACK = re.compile(rf"(?<![\d.,]){_NUM}\s*[x×]\s*{_NUM}\s*{_UNIDADE}\b")
_PACK_FIM = re.compile(
    rf"(?<![\d.,]){_NUM}\s*(kgs?|gr|g|mls?|litros?|lts?|l)\s*[x×]\s*(\d{{1,3}})"
    r"(?![\d.,]|\s*(?:kgs?|gr?|mls?|lts?|l|cm|mm|m)\b)"
)
_SINGLE = re.compile(rf"(?<![\d.,]){_NUM}\s*{_UNIDADE}\b")
_LINHA = re.compile(r"(?<![\d.,])\d{3,}\s*(?=(?:kgs?|quilogramas?|l|lts?|litros?)\b)")
_NUTRIENTE = re.compile(
    r"(?<![\d.,])\d+(?:[.,]\d+)?\s*(?:g|gr|mg|gramas?)\s*(?:de\s+)?"
    r"(?:proteinas?|proteica|protein|prot|whey|fibras?|colageno|creatina|carboidratos?|nutrientes?)\b"
)
_NUTRIENTE_ANTES = re.compile(r"\b(?:proteinas?|protein|whey)\s+(?:de\s+)?\d+(?:[.,]\d+)?\s*(?:g|gr)\b")
_SO_PROTEINA = re.compile(r"(?:proteinas?|proteica|protein|prot|whey|nutrientes?)$")
_RECIPIENTE = re.compile(
    r"^(?:kit |pack )?(?:copos?|sac(?:o|os|ola|olas) (?:p/ ?|para |de |plasticos? )*(?:lixo|freezer)|formas?|forminhas?|"
    r"potes? (?:prafesta|plasticos?|descartave(?:l|is))|embalage(?:m|ns) de aluminio|marmite?x|"
    r"pratos? (?:descartave|plastico)\w*)\b"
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
    try:
        return float(texto)
    except ValueError:  # "8.1.528" é código, não medida: zero nunca vira embalagem
        return 0.0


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


def _fazer(quantidade: float, unidade: str, **extra) -> Medida | None:
    medida = Medida(round(quantidade, 4), unidade, **extra)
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
    # Na VTEX, o Price de item com measurementUnit="kg" é sempre de 1 kg. O multiplicador é o
    # passo (0.2 = 200 g) ou o peso médio da peça (11 = melancia de 11 kg). Conferido em 29/12/2026
    # na simulação de compra: melancia a 5,99 com multiplicador 11 sai por 65,89.
    if unidade in {"kg", "l"} and fator == 1.0:
        return _fazer(1.0, unidade, granel=True, peca=round(mult, 3) if mult > 1 else None)
    return _fazer(mult * fator, unidade)


# "Leve 4 Pague 3": a embalagem tem 4; o 3 é só o preço. Também "Pague 3 Leve 4" e "L12 P10".
_QTD = r"(\d+(?:[.,]\d+)*)"
_UNID = (
    r"(kgs?|quilogramas?|kilogramas?|gramas?|gr|g|mililitros?|mls?|litros?|lts?|l"
    r"|unidades?|und|unid|un|rolos?|latas?|garrafas?|saches?)"
)
_SEP = r"\s*(?:e|,|/|-)?\s*"
_LEVE = re.compile(rf"\b(?:leve|l)\s*{_QTD}\s*{_UNID}?{_SEP}(?:pague|p)\s*{_QTD}(?:\s*{_UNID}\b)?")
_PAGUE_LEVE = re.compile(rf"\bpague\s*{_QTD}\s*{_UNID}?{_SEP}leve\s*{_QTD}(?:\s*{_UNID}\b)?")


def _sem_promocao(texto: str) -> str:
    m = _LEVE.search(texto)
    if m:
        leva, unidade = m.group(1), m.group(2) or m.group(4)
    else:
        m = _PAGUE_LEVE.search(texto)
        if not m:
            return texto
        leva, unidade = m.group(3), m.group(4) or m.group(2)
    pesa = bool(unidade) and _classe(unidade)[0] != "un"
    antes, depois = texto[: m.start()], texto[m.end() :]
    resto = f"{antes} {depois}"
    # Sem unidade escrita, "L2 P1,8" é litro e "Fio Dental L130p100" é metro: não viram unidades.
    if not unidade and (re.search(r"[.,]", m.group(0)) or (texto.startswith("fio ") and _num(leva) >= 25)):
        return resto
    # "Leve 10 Pague 8 Caixa com 10 Unidades": a contagem já está dita no resto do nome.
    if not pesa and any(
        _classe(x.group(2))[0] == "un" and _num(x.group(1)) == _num(leva) for x in _SINGLE.finditer(resto)
    ):
        return resto
    return f"{antes} {leva} {unidade if pesa else 'un'} {depois}"


def ler_medida(nome: str | None) -> Medida | None:
    """Medida dita pelo nome do produto. Na dúvida, marca `incerta` em vez de inventar um total."""
    texto = re.sub(r"\s+", " ", fold(nome)).strip()
    if not texto:
        return None
    # "1953 KG" é nome de linha: ninguém vende embalagem de 100 kg ou mais.
    texto = _LINHA.sub("", texto)
    texto = _sem_promocao(texto).strip()
    recipiente = bool(_RECIPIENTE.search(texto))

    def tem_peso(t: str) -> bool:
        return any(_classe(m.group(2))[0] != "un" for m in _SINGLE.finditer(t))

    sem_nutriente = _NUTRIENTE.sub(" ", texto)
    if sem_nutriente != texto:
        so_proteina = all(
            float(re.match(r"[\d.,]+", a).group(0).replace(",", ".")) <= 60 and _SO_PROTEINA.search(a)
            for a in _NUTRIENTE.findall(texto)
        )
        if tem_peso(sem_nutriente) or so_proteina:
            texto = sem_nutriente
    # "Whey 14g ... 250g": a grama logo depois da palavra só sai se houver outra medida.
    sem_antes = _NUTRIENTE_ANTES.sub(" ", texto)
    if tem_peso(sem_antes):
        texto = sem_antes

    packs = [(_num(m.group(1)), _num(m.group(2), m.group(3)), m.group(3)) for m in _PACK.finditer(texto)]
    packs += [(float(m.group(3)), _num(m.group(1), m.group(2)), m.group(2)) for m in _PACK_FIM.finditer(texto)]
    if len(packs) > 1:
        return None
    if packs:
        n, tamanho, crua = packs[0]
        unidade, fator = _classe(crua)
        if recipiente and unidade != "un":
            return _fazer(n, "un")
        return _fazer(n * tamanho * fator, unidade, caixa=n if unidade != "un" and n >= 10 else None)

    pesos: list[tuple] = []
    contagens: list[tuple] = []
    for m in _SINGLE.finditer(texto):
        unidade, fator = _classe(m.group(2))
        valor = _num(m.group(1), m.group(2)) * fator
        if unidade == "un":
            # "Óleo 88 Lata 125g", "51 Garrafa 965ml": número da marca, não contagem.
            if valor >= 2 and m.group(2) in {"lata", "garrafa", "sache", "rolo"}:
                continue
            contagens.append((valor, m.start(), m.end()))
        else:
            pesos.append((unidade, valor, m.start(), m.end()))
    if recipiente:
        if len(contagens) > 1:
            return None
        return _fazer(contagens[0][0] if contagens else 1, "un")
    if len(contagens) > 1:
        return None
    if len(pesos) > 1:
        unidade = pesos[0][0]
        if any(p[0] != unidade for p in pesos):
            return None
        valores = [p[1] for p in pesos]
        maior, menor = max(valores), min(valores)
        if menor <= 0:
            return None
        if abs(maior / menor - 1) < 0.001:
            return None if re.search(r"\+|\bkit\b", texto) else _fazer(maior, unidade)
        # "302,4g (3 Unidades de 100,8g)": o maior já é o total.
        if len(pesos) == 2 and contagens and contagens[0][0] and abs(maior / (menor * contagens[0][0]) - 1) < 0.02:
            return _fazer(maior, unidade)
        return None
    if pesos:
        unidade, valor, inicio, fim = pesos[0]
        if not contagens or contagens[0][0] < 2:
            return _fazer(valor, unidade)
        n, c_inicio, c_fim = contagens[0]
        antes = c_fim <= inicio
        entre = texto[c_fim:inicio] if antes else ""
        cada = (
            re.match(r"\s*\(?\s*cada\b", texto[fim:])
            or re.search(r"\bcada\b", entre)
            or (antes and re.match(r"\s*(?:de|c/|com)\s*$", entre))
            or re.search(r"[x×]\s*$", entre)
        )
        if cada:
            return _fazer(valor * n, unidade)
        return _fazer(valor, unidade, incerta=True, contagem=n)
    if contagens:
        return _fazer(contagens[0][0], "un")
    if re.search(r"\b(kg|quilograma|kilograma)\b", texto):
        return Medida(1.0, "kg", granel=True)
    return None


def extrair_medida(nome: str | None, measurement_unit=None, unit_multiplier=None) -> Medida | None:
    """Lê a gramatura do nome. A unidade da VTEX só entra se o nome não disser o tamanho."""
    medida = ler_medida(nome)
    if medida is not None and not medida.granel:
        return medida
    venda = _fallback_vtex(measurement_unit, unit_multiplier)
    if medida is not None:
        # "Melancia kg": o preço é de 1 kg; o multiplicador só diz o peso médio da peça.
        return venda if venda is not None and venda.granel and venda.unidade == "kg" else medida
    return venda


def preco_por_base(preco, medida: Medida | None) -> float | None:
    """Preço por kg ou por litro. Unidade avulsa não vira preço por kg."""
    if medida is None or medida.incerta or medida.unidade not in {"kg", "l"}:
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

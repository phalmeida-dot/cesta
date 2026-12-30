"""Extrai ofertas de PDF com texto confiável. Sem texto, devolve lista vazia."""

from __future__ import annotations

import re
from datetime import date

from .esquema import fold

_PRECO = re.compile(r"(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*|\d+)[.,](\d{2})\b")
_SO_PRECO = re.compile(r"^(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*|\d+)[.,](\d{2})$")
_VIGENCIA = re.compile(
    r"(?:v[aá]lid[ao]s?\s+(?:de\s+)?)?(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\s*(?:a|até|–|-)\s*(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?",
    re.I,
)
_LIXO = re.compile(
    r"^(cada|kg|un|und|10x|sem|juros|a vista|à vista|ofertas? v[aá]lidas?|"
    r"pague com|cartao db|peca ja|siga nossas|sac\b|duvidas|fotos meramente|"
    r"nao jogue|garantimos|o db supermercado|para melhor atender|"
    r"beba com modera|novidades)",
    re.I,
)
_PARCELA = re.compile(r"\b(\d+\s*x|sem juros|parcela)\b", re.I)
_DATA_LINHA = re.compile(r"^\d{1,2}/\d{1,2}(?:/\d{2,4})?(?:\s*a\s*\d{1,2}/\d{1,2}(?:/\d{2,4})?)?$", re.I)
_SO_NUM = re.compile(r"^[\d.,]+$")


def abrir_pdf(conteudo: bytes):
    try:
        import pymupdf as fitz
    except ImportError:
        import fitz  # PyMuPDF antigo
    return fitz.open(stream=conteudo, filetype="pdf")


def texto_paginas(conteudo: bytes) -> list[str]:
    doc = abrir_pdf(conteudo)
    try:
        return [(p.get_text("text") or "") for p in doc]
    finally:
        doc.close()


def texto_confiavel(texto: str) -> bool:
    limpo = re.sub(r"\s+", "", texto or "")
    if len(limpo) < 40:
        return False
    precos = len(_PRECO.findall(texto or ""))
    letras = len(re.findall(r"[A-Za-zÁ-ú]", texto or ""))
    return precos >= 2 and letras >= 30


def _ano(dia: int, mes: int, ano: str | None, hoje: date) -> date:
    if ano:
        n = int(ano)
        if n < 100:
            n += 2000
        return date(n, mes, dia)
    candidato = date(hoje.year, mes, dia)
    if candidato < hoje.replace(month=1, day=1) and mes < hoje.month:
        return date(hoje.year + 1, mes, dia)
    return candidato


def vigencia_do_texto(texto: str, hoje: date) -> tuple[str | None, str | None]:
    texto = texto or ""
    # Ex.: "DE 22 A 31/12/2026" (início e fim no mesmo mês).
    mesmo = re.search(r"\bde\s+(\d{1,2})\s+(?:a|até)\s+(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?", texto, re.I)
    m = _VIGENCIA.search(texto)
    if mesmo and (not m or mesmo.start() <= m.start() + 3):
        dia1, dia2, mes, ano = mesmo.groups()
        d1, m1, a1, d2, m2, a2 = dia1, mes, ano, dia2, mes, ano
    elif m:
        d1, m1, a1, d2, m2, a2 = m.groups()
    else:
        return None, None
    try:
        de = _ano(int(d1), int(m1), a1 or a2, hoje)
        ate = _ano(int(d2), int(m2), a2 or a1, hoje)
        if ate < de:
            if not a1 and a2:
                de = date(de.year - 1, de.month, de.day)
            else:
                ate = date(ate.year + 1, ate.month, ate.day)
        return de.isoformat(), ate.isoformat()
    except ValueError:
        return None, None


def _centavos(inteiro: str, cents: str) -> int:
    return int(inteiro.replace(".", "")) * 100 + int(cents)


def _limpa_linha(linha: str) -> str:
    return re.sub(r"\s+", " ", linha or "").strip()


def parsear_texto(texto: str) -> list[dict]:
    """Lê blocos nome + preço. Prefere o valor à vista quando há parcela."""
    linhas = [_limpa_linha(l) for l in (texto or "").splitlines()]
    linhas = [l for l in linhas if l]
    ofertas = []
    nomes: list[str] = []
    i = 0
    while i < len(linhas):
        linha = linhas[i]
        baixo = fold(linha)
        if linha.upper() in {"R$", "RS"} and not (i + 1 < len(linhas) and (_SO_PRECO.match(linhas[i + 1].replace(" ", "")) or re.fullmatch(r"\d{1,4}", linhas[i + 1]))):
            i += 1
            continue
        if _LIXO.match(baixo) or _DATA_LINHA.match(linha) or _PARCELA.search(linha):
            i += 1
            continue
        if _SO_NUM.match(linha.replace(" ", "")) and not _SO_PRECO.match(linha.replace(" ", "")):
            i += 1
            continue
        preco = None
        consumo = 1
        if linha.upper() in {"R$", "RS"} and i + 1 < len(linhas):
            m = _SO_PRECO.match(linhas[i + 1].replace(" ", ""))
            if not m and i + 2 < len(linhas) and re.fullmatch(r"\d{1,4}", linhas[i + 1]) and re.fullmatch(r",\d{2}", linhas[i + 2]):
                preco = _centavos(linhas[i + 1], linhas[i + 2][1:])
                consumo = 3
            elif m:
                preco = _centavos(m.group(1), m.group(2))
                consumo = 2
        elif re.fullmatch(r"\d{1,4}", linha) and i + 1 < len(linhas) and linhas[i + 1] in {",", ""}:
            pass
        else:
            m = _SO_PRECO.match(linha.replace(" ", ""))
            if m:
                preco = _centavos(m.group(1), m.group(2))
            elif linha.upper().startswith("R$"):
                m = _PRECO.search(linha)
                if m:
                    preco = _centavos(m.group(1), m.group(2))
        if preco is None:
            if (
                not _PRECO.search(linha)
                and 2 <= len(linha) <= 80
                and not _DATA_LINHA.match(linha)
                and "moderacao" not in baixo
                and "moderação" not in linha.lower()
            ):
                nomes.append(linha)
            i += 1
            continue
        # Olha à frente: "À VISTA" traz o preço cheio; parcela já foi pulada.
        vista = None
        janela = linhas[i + consumo : i + consumo + 6]
        for j, prox in enumerate(janela):
            if "vista" in fold(prox):
                candidatos = [prox]
                if j > 0:
                    candidatos.append(janela[j - 1])
                if j + 1 < len(janela):
                    candidatos.append(janela[j + 1])
                for cand in candidatos:
                    m = _PRECO.search(cand)
                    if m:
                        vista = _centavos(m.group(1), m.group(2))
                        break
        if vista:
            preco = vista
        nomes = [
            n
            for n in nomes
            if not _DATA_LINHA.match(n)
            and "moderacao" not in fold(n)
            and not _VIGENCIA.search(n)
            and not re.fullmatch(r"\d+[a-z]{0,3}", fold(n))
        ]
        nome = " / ".join(nomes[-3:]).strip(" /")
        nomes = []
        unidade = "cada"
        for prox in janela[:3]:
            if fold(prox) in {"kg", "quilo"}:
                unidade = "kg"
        nome = re.sub(r"^(?:R\$\s*/\s*)+", "", nome).strip(" /")
        if nome and 50 <= preco <= 500_000:
            cond = "preço por kg" if unidade == "kg" else ""
            ofertas.append({"produto": nome, "preco": preco, "condicoes": cond, "confianca": 0.86})
        i += consumo
    # Dedup local
    vistos = set()
    saida = []
    for o in ofertas:
        chave = (fold(o["produto"]), o["preco"])
        if chave in vistos:
            continue
        vistos.add(chave)
        saida.append(o)
    return saida


def extrair_pdf(conteudo: bytes, hoje: date) -> dict:
    paginas = texto_paginas(conteudo)
    ofertas = []
    vigencia = (None, None)
    paginas_texto = 0
    for n, texto in enumerate(paginas, 1):
        if not vigencia[1]:
            vigencia = vigencia_do_texto(texto, hoje)
        if not texto_confiavel(texto):
            continue
        paginas_texto += 1
        for item in parsear_texto(texto):
            ofertas.append({**item, "pagina": n})
    return {
        "ofertas": ofertas,
        "paginas": len(paginas),
        "paginas_texto": paginas_texto,
        "valido_de": vigencia[0],
        "valido_ate": vigencia[1],
        "texto_total": sum(len(t.strip()) for t in paginas),
    }

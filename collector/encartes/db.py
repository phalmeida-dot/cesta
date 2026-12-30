"""Encartes públicos do DB: PDFs nos flipbooks de /ofertas-db/."""

from __future__ import annotations

import html
import json
import re
from datetime import date

from .http import get, get_texto
from .pdf_texto import extrair_pdf

URL = "https://dbsupermercados.com.br/ofertas-db/"
UNIDADES_PADRAO = ["Empório DB", "Super DB", "Hiper DB", "Atacado e Varejo DB Manaus"]


def listar_flipbooks(pagina: str) -> list[dict]:
    saida = []
    for m in re.finditer(r'data-flipbook-options="([^"]+)"', pagina):
        try:
            doc = json.loads(html.unescape(m.group(1)))
        except ValueError:
            continue
        pdf = doc.get("pdfUrl") or doc.get("pdf")
        if not pdf:
            continue
        saida.append({"nome": doc.get("name") or pdf.rsplit("/", 1)[-1], "pdf": pdf, "id": str(doc.get("bookId") or "")})
    # únicos por URL
    vistos = set()
    unicos = []
    for item in saida:
        if item["pdf"] in vistos:
            continue
        vistos.add(item["pdf"])
        unicos.append(item)
    return unicos


def unidades_do_nome(nome: str) -> list[str]:
    n = nome.lower()
    if "hiper" in n:
        return ["Hiper DB Manaus"]
    if "atacado" in n:
        return ["Atacado e Varejo DB Manaus"]
    if "emporio" in n or "empório" in n:
        return ["Empório DB"]
    return list(UNIDADES_PADRAO)


def coletar(hoje: date, baixar=None) -> dict:
    baixar = baixar or (lambda url: get(url, timeout=90, tentativas=2)[1])
    html_pagina = get_texto(URL, timeout=45, tentativas=2)
    livros = listar_flipbooks(html_pagina)
    if not livros:
        raise RuntimeError("Nenhum flipbook com PDF encontrado na página de ofertas do DB.")
    ofertas = []
    falhas = []
    lidas = 0
    for livro in livros:
        try:
            pdf = baixar(livro["pdf"])
            extra = extrair_pdf(pdf, hoje)
        except Exception as erro:
            falhas.append({"encarte": livro["nome"], "pagina": None, "motivo": str(erro)[:160]})
            continue
        lidas += extra["paginas_texto"]
        unidades = unidades_do_nome(livro["nome"] + " " + livro["pdf"])
        de, ate = extra["valido_de"], extra["valido_ate"]
        if not ate:
            # Sem data no PDF: vale só o dia da coleta.
            de, ate = hoje.isoformat(), hoje.isoformat()
        for item in extra["ofertas"]:
            ofertas.append(
                {
                    "rede": "DB",
                    "unidades": unidades,
                    "produto": item["produto"],
                    "preco": item["preco"],
                    "condicoes": item.get("condicoes") or "",
                    "origem": livro["pdf"],
                    "validade": {"de": de, "ate": ate, "recebido_em": hoje.isoformat()},
                    "selos": ["Encarte"],
                    "fonte": "db",
                    "encarte": livro["nome"],
                    "pagina": item.get("pagina"),
                    "canal": "encarte",
                }
            )
        if extra["paginas_texto"] == 0:
            falhas.append({"encarte": livro["nome"], "pagina": None, "motivo": "PDF sem texto confiável; visão fica para o Zeroum"})
    status = "ok" if ofertas and not falhas else "parcial" if ofertas else "falhou"
    return {
        "ofertas": ofertas,
        "meta": {
            "status": status,
            "encartes": len(livros),
            "paginas_texto": lidas,
            "itens": len(ofertas),
            "paginas_falhas": falhas,
            "motivo": None if ofertas else "Nenhuma oferta com texto confiável nos PDFs do DB.",
        },
        "pendentes_visao": [f for f in falhas if "visão" in (f.get("motivo") or "")],
    }

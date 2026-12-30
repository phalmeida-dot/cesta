"""Encartes Nova Era Manaus: página eMercado e PDFs em cdn.emercadoapp.com."""

from __future__ import annotations

import re
from datetime import date
from html.parser import HTMLParser

from .http import get, get_texto
from .pdf_texto import extrair_pdf, texto_confiavel, texto_paginas, vigencia_do_texto

URL_SITE = "https://www.supernovaera.com.br/encartes"
URL_MANAUS = "https://encartes.emercadoapp.com/nova-era/manaus"
UNIDADES = ["Super Nova Era Manaus"]


class _Cartoes(HTMLParser):
    def __init__(self):
        super().__init__()
        self.itens = []
        self._atual = None
        self._campo = None

    def handle_starttag(self, tag, attrs):
        d = dict(attrs)
        if tag == "a" and "card" in (d.get("class") or "") and d.get("href", "").endswith(".pdf"):
            self._atual = {"pdf": d["href"], "titulo": "", "datas": ""}
        elif self._atual and tag == "span" and "card-title" in (d.get("class") or ""):
            self._campo = "titulo"
        elif self._atual and tag == "span" and "card-dates" in (d.get("class") or ""):
            self._campo = "datas"

    def handle_endtag(self, tag):
        if tag == "span":
            self._campo = None
        if tag == "a" and self._atual:
            self.itens.append(self._atual)
            self._atual = None

    def handle_data(self, data):
        if self._atual and self._campo:
            self._atual[self._campo] += data


def listar_encartes(html: str) -> list[dict]:
    p = _Cartoes()
    p.feed(html)
    if p.itens:
        return p.itens
    # reserva: qualquer PDF do CDN
    saida = []
    for url in re.findall(r'https://cdn\.emercadoapp\.com/[^"\']+\.pdf', html):
        saida.append({"pdf": url, "titulo": url.rsplit("/", 1)[-1], "datas": ""})
    return saida


def _datas_cartao(texto: str, hoje: date) -> tuple[str | None, str | None]:
    return vigencia_do_texto(texto.replace("–", " a ").replace("-", " a "), hoje)


def coletar(hoje: date, extrator=None) -> dict:
    html = get_texto(URL_MANAUS, timeout=45, tentativas=2)
    cartoes = listar_encartes(html)
    if not cartoes:
        raise RuntimeError("Nenhum PDF de encarte da Nova Era Manaus encontrado.")
    ofertas = []
    falhas = []
    pendentes = []
    for cartao in cartoes:
        titulo = (cartao.get("titulo") or "").strip()
        unidades = ["Super Nova Era Max Teixeira"] if "max teixeira" in titulo.lower() else list(UNIDADES)
        de, ate = _datas_cartao(f"{titulo} {cartao.get('datas') or ''}", hoje)
        try:
            pdf = get(cartao["pdf"], timeout=90, tentativas=2)[1]
            extra = extrair_pdf(pdf, hoje)
        except Exception as erro:
            falhas.append({"encarte": titulo, "pagina": None, "motivo": str(erro)[:160]})
            continue
        if extra["paginas_texto"] == 0:
            pendentes.append({"encarte": titulo, "pdf": cartao["pdf"], "bytes": pdf, "de": de, "ate": ate, "unidades": unidades})
            if extrator is None:
                falhas.append({"encarte": titulo, "pagina": None, "url": cartao["pdf"], "motivo": "PDF só com imagem; aguardando leitura por um bot."})
            continue
        de = extra["valido_de"] or de
        ate = extra["valido_ate"] or ate or hoje.isoformat()
        if extra["paginas_texto"] < extra["paginas"]:
            imagens = [n for n, t in enumerate(texto_paginas(pdf), 1) if not texto_confiavel(t)]
            pendentes.append({"encarte": titulo, "pdf": cartao["pdf"], "bytes": pdf,
                              "de": de, "ate": ate, "unidades": unidades, "paginas": imagens})
        for item in extra["ofertas"]:
            ofertas.append(
                {
                    "rede": "Nova Era",
                    "unidades": unidades,
                    "produto": item["produto"],
                    "preco": item["preco"],
                    "condicoes": item.get("condicoes") or "",
                    "origem": cartao["pdf"],
                    "validade": {"de": de, "ate": ate, "recebido_em": hoje.isoformat()},
                    "selos": ["Encarte"],
                    "fonte": "nova_era",
                    "encarte": titulo,
                    "pagina": item.get("pagina"),
                    "canal": "encarte",
                }
            )
    status = "ok" if ofertas and not falhas else "parcial" if ofertas or pendentes else "falhou"
    return {
        "ofertas": ofertas,
        "pendentes_visao": pendentes,
        "meta": {
            "status": status if ofertas else ("parcial" if pendentes else "falhou"),
            "encartes": len(cartoes),
            "itens": len(ofertas),
            "paginas_falhas": falhas,
            "motivo": None if ofertas else "Encartes da Nova Era vieram só como imagem; aguardando leitura por um bot.",
        },
    }

"""Leva as ofertas do Assaí (data/assai.json) para dentro de data/precos.json.

Cada oferta vigente vira um produto próprio com uma oferta do Assaí. Elas não são
agrupadas com os outros mercados aqui: o casamento com o catálogo acontece na
tela, com as guardas da Onda 1 (js/sefaz.js), e o que não casa aparece como item
avulso. Assim nenhum preço de encarte entra num produto errado.
"""

from __future__ import annotations

import hashlib
import json
import re
from datetime import date
from pathlib import Path

from .fontes.assai import NOTA_APP, atualizar

MERCADO_ENCARTE = "assai"
MERCADO_APP = "assai_app"


def _iso(texto):
    try:
        return date.fromisoformat(str(texto))
    except (TypeError, ValueError):
        return None


def _id(oferta: dict) -> str:
    base = "|".join(
        [
            str(oferta.get("encarte") or ""),
            str(oferta.get("canal") or ""),
            re.sub(r"\s+", " ", str(oferta.get("nome") or "")).upper(),
            str(oferta.get("preco") or ""),
        ]
    )
    return "assai:" + hashlib.sha1(base.encode()).hexdigest()[:16]


def produtos_assai(doc: dict | None, hoje: date) -> list[dict]:
    if not doc:
        return []
    saida = []
    vistos = set()
    coletado = _iso(str(doc.get("gerado_em") or "")[:10])
    for oferta in doc.get("ofertas") or []:
        try:
            preco = int(oferta.get("preco") or 0)
        except (TypeError, ValueError):
            continue
        nome = str(oferta.get("nome") or "").strip()
        if preco <= 0 or not nome:
            continue
        fim = _iso(oferta.get("valido_ate"))
        inicio = _iso(oferta.get("valido_de"))
        if fim and fim < hoje:
            continue
        if inicio and inicio > hoje:
            continue
        ident = _id(oferta)
        if ident in vistos:
            continue
        vistos.add(ident)
        canal = "app" if oferta.get("canal") == "app" else "encarte"
        item = {
            "mercado": MERCADO_APP if canal == "app" else MERCADO_ENCARTE,
            "fonte": "assai",
            "preco": preco,
            "url": oferta.get("imagem") or "",
            "assai": True,
            "canal": canal,
            "venda": oferta.get("venda") or "cada",
            "valido_de": oferta.get("valido_de"),
            "valido_ate": oferta.get("valido_ate"),
            "encarte": oferta.get("encarte"),
        }
        if coletado:
            item["coletado_em"] = coletado.isoformat()
        produto = {"id": ident, "nome": nome, "ofertas": [item], "assai": True}
        if oferta.get("quantidade") and oferta.get("unidade"):
            produto["quantidade"] = oferta["quantidade"]
            produto["unidade"] = oferta["unidade"]
        saida.append(produto)
    return saida


def _sem_assai(documento: dict) -> list[dict]:
    produtos = []
    for produto in documento.get("produtos") or []:
        ofertas = [o for o in produto.get("ofertas") or [] if o.get("fonte") != "assai"]
        if not ofertas:
            continue
        if len(ofertas) != len(produto.get("ofertas") or []):
            produto = dict(produto, ofertas=ofertas)
        produtos.append(produto)
    return produtos


def integrar(documento: dict, caminho_assai: Path | str, agora: str, coletar: bool = True) -> dict:
    """Atualiza o Assaí e grava o resultado no documento do catálogo. Nunca levanta erro."""
    caminho_assai = Path(caminho_assai)
    hoje = _iso(agora[:10]) or date.today()
    try:
        if coletar:
            doc = atualizar(caminho_assai, hoje)
        else:
            doc = json.loads(caminho_assai.read_text(encoding="utf-8")) if caminho_assai.exists() else None
    except Exception as erro:  # proteção extra: o Assaí nunca derruba a coleta
        print(f"  [assai] erro inesperado: {erro}", flush=True)
        doc = None
    produtos = _sem_assai(documento)
    # O catálogo legado continha somente OCR; ofertas conferidas ficam em ofertas_encartes.json.
    novos: list[dict] = []
    produtos.extend(novos)
    documento["produtos"] = produtos
    documento["total_produtos"] = len(produtos)
    encarte = sum(1 for p in novos if p["ofertas"][0]["canal"] == "encarte")
    app = sum(1 for p in novos if p["ofertas"][0]["canal"] == "app")
    documento["assai"] = {
        "status": (doc or {}).get("status") or "falhou",
        "gerado_em": (doc or {}).get("gerado_em"),
        "mantido": bool((doc or {}).get("mantido")),
        "erro": (doc or {}).get("erro"),
        "fonte": "Assaí Atacadista — encartes do site oficial",
        "url": "https://www.assai.com.br/ofertas",
        "lojas": (doc or {}).get("lojas") or [],
        "encartes": [
            {k: e.get(k) for k in ("id", "valido_de", "valido_ate", "lojas", "imagens", "titulo")}
            for e in (doc or {}).get("encartes") or []
        ],
        "ofertas_encarte": encarte,
        "ofertas_app": app,
        "descartes": (doc or {}).get("descartes"),
        "nota_app": (doc or {}).get("nota_app") or NOTA_APP,
    }
    fontes = documento.setdefault("fontes", {})
    fontes["assai"] = {
        "status": documento["assai"]["status"],
        "coletado_em": documento["assai"]["gerado_em"],
        "erro": documento["assai"]["erro"],
        "aviso": (doc or {}).get("aviso"),
        "mantido": documento["assai"]["mantido"],
        "itens": len(novos),
    }
    if not fontes["assai"]["erro"]:
        fontes["assai"]["erro"] = None
    print(f"\n== assai ==\n[assai] status={documento['assai']['status']} encarte={encarte} app={app}", flush=True)
    return documento

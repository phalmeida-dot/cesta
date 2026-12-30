"""Coleta encartes públicos e grava data/ofertas_encartes.json.

    python -m collector.encartes
    python -m collector.encartes --saida /tmp/ofertas_encartes.json
    python -m collector.encartes --visao   # usa Gemma se motor.json existir
"""

from __future__ import annotations

import argparse
from datetime import date
from pathlib import Path

from .assai import coletar as coletar_assai
from .atacadao import coletar as coletar_atacadao
from .db import coletar as coletar_db
from .esquema import ARQUIVO, carregar, gravar, hoje_manaus, mesclar
from .gemma import ExtratorGemma, imagem_da_pagina_pdf
from .nova_era import coletar as coletar_nova_era
from .pdf_texto import texto_paginas


def _visao_pendentes(pendentes, extrator: ExtratorGemma, hoje: date, rede: str, fonte: str) -> list[dict]:
    if not extrator.disponivel():
        return []
    ofertas = []
    for item in pendentes:
        imagens = []
        if item.get("bytes") and str(item.get("url") or item.get("pdf") or "").lower().endswith(".pdf"):
            paginas = texto_paginas(item["bytes"])
            for i in range(len(paginas)):
                imagens.append((i + 1, imagem_da_pagina_pdf(item["bytes"], i), "image/jpeg"))
        elif item.get("bytes"):
            mime = "image/jpeg"
            imagens.append((item.get("pagina") or 1, item["bytes"], mime))
        for pagina, img, mime in imagens:
            for lido in extrator.extrair_imagem(img, mime):
                ofertas.append(
                    {
                        "rede": rede,
                        "unidades": item.get("unidades") or [rede],
                        "produto": lido["produto"],
                        "preco": lido["preco"],
                        "condicoes": lido.get("condicoes") or "",
                        "origem": item.get("url") or item.get("pdf") or "",
                        "validade": {"de": item.get("de"), "ate": item.get("ate") or hoje.isoformat(), "recebido_em": hoje.isoformat()},
                        "selos": ["Encarte"],
                        "fonte": fonte,
                        "encarte": str(item.get("encarte") or ""),
                        "pagina": pagina,
                        "canal": "encarte",
                    }
                )
    return ofertas


def executar(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Coleta encartes públicos para o Cesta")
    parser.add_argument("--saida", default=str(ARQUIVO))
    parser.add_argument("--assai", default="data/assai.json")
    parser.add_argument("--visao", action="store_true", help="Completa páginas sem texto com Gemma local")
    parser.add_argument("--sem-assai-legado", action="store_true")
    parser.add_argument("--sem-atacadao", action="store_true")
    parser.add_argument("--cache", default="")
    args = parser.parse_args(argv)

    hoje = hoje_manaus()
    saida = Path(args.saida)
    anterior = carregar(saida)
    cache = Path(args.cache) if args.cache else Path.home() / ".cesta" / "encartes-cache"
    extrator = ExtratorGemma(cache) if args.visao else None

    novas = {}
    fontes = {}

    def rodar(nome, fn):
        print(f"\n== encartes {nome} ==", flush=True)
        try:
            res = fn()
        except Exception as erro:
            print(f"  falhou: {erro}", flush=True)
            fontes[nome] = {"status": "falhou", "motivo": str(erro)[:240], "itens": 0, "paginas_falhas": []}
            novas[nome] = []
            return
        ofertas = list(res.get("ofertas") or [])
        if extrator and res.get("pendentes_visao"):
            extra = _visao_pendentes(res["pendentes_visao"], extrator, hoje, {"db": "DB", "nova_era": "Nova Era", "assai": "Assaí"}.get(nome, nome), nome)
            ofertas.extend(extra)
            if extra:
                res["meta"]["status"] = "ok" if res["meta"].get("status") != "falhou" else "parcial"
                res["meta"]["itens"] = len(ofertas)
        novas[nome] = ofertas
        fontes[nome] = res.get("meta") or {}
        print(f"  status={fontes[nome].get('status')} itens={len(ofertas)} motivo={fontes[nome].get('motivo')}", flush=True)

    rodar("db", lambda: coletar_db(hoje))
    rodar("nova_era", lambda: coletar_nova_era(hoje, extrator=extrator))
    rodar("assai", lambda: coletar_assai(hoje, Path(args.assai), atualizar_legado=not args.sem_assai_legado))
    if not args.sem_atacadao:
        rodar("atacadao", lambda: coletar_atacadao(hoje))

    doc = mesclar(anterior, novas, fontes, hoje)
    gravar(doc, saida)
    por_rede = {}
    for o in doc["ofertas"]:
        por_rede[o["rede"]] = por_rede.get(o["rede"], 0) + 1
    print(f"\n{saida}: {len(doc['ofertas'])} ofertas vigentes {por_rede}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(executar())

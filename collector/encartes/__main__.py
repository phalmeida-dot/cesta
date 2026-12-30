"""Coleta encartes públicos e grava data/ofertas_encartes.json.

    python -m collector.encartes
    python -m collector.encartes --saida /tmp/ofertas_encartes.json
    python -m collector.encartes.bot_fila listar   # fila para leitura por bot
"""

from __future__ import annotations

import argparse
from datetime import date
from pathlib import Path

from .assai import coletar as coletar_assai
from .atacadao import coletar as coletar_atacadao
from .db import coletar as coletar_db
from .esquema import ARQUIVO, carregar, gravar, hoje_manaus, mesclar
from .nova_era import coletar as coletar_nova_era


def executar(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Coleta encartes públicos para o Cesta")
    parser.add_argument("--saida", default=str(ARQUIVO))
    parser.add_argument("--assai", default="data/assai.json")
    parser.add_argument("--visao", action="store_true", help="Desativado: use collector.encartes.bot_fila")
    parser.add_argument("--sem-assai-legado", action="store_true")
    parser.add_argument("--sem-atacadao", action="store_true")
    parser.add_argument("--cache", default="")
    args = parser.parse_args(argv)

    hoje = hoje_manaus()
    saida = Path(args.saida)
    anterior = carregar(saida)
    cache = Path(args.cache) if args.cache else Path.home() / ".cesta" / "encartes-cache"
    if args.visao:
        parser.error('Leitura pelo Gemma desativada. Use python -m collector.encartes.bot_fila para leitura por bot.')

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
        novas[nome] = ofertas
        fontes[nome] = res.get("meta") or {}
        print(f"  status={fontes[nome].get('status')} itens={len(ofertas)} motivo={fontes[nome].get('motivo')}", flush=True)

    rodar("db", lambda: coletar_db(hoje))
    rodar("nova_era", lambda: coletar_nova_era(hoje))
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

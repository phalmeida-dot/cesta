"""Coleta encartes públicos e grava data/ofertas_encartes.json.

    python -m collector.encartes
    python -m collector.encartes --saida /tmp/ofertas_encartes.json
    python -m collector.encartes.bot_fila listar   # fila para leitura por bot
"""

from __future__ import annotations

import argparse
import os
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
    parser.add_argument("--fila", default="", help="Fila privada para imagens (padrão no Zeroum: C:/Users/phalm/cesta-ofertas)")
    parser.add_argument("--sem-fila", action="store_true", help="Não salva imagens na fila privada")
    args = parser.parse_args(argv)

    hoje = hoje_manaus()
    saida = Path(args.saida)
    anterior = carregar(saida)
    cache = Path(args.cache) if args.cache else Path.home() / ".cesta" / "encartes-cache"
    if args.visao:
        parser.error('Leitura pelo Gemma desativada. Use python -m collector.encartes.bot_fila para leitura por bot.')

    novas = {}
    fontes = {}
    fila = args.fila or os.environ.get("CESTA_FILA_DIR") or ""
    if not fila and os.name == "nt" and Path("C:/Users/phalm/cesta-ofertas").is_dir():
        fila = "C:/Users/phalm/cesta-ofertas"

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
        if nome in {"assai", "nova_era"}:
            # Nova Era mantém apenas o texto determinístico dos PDFs; imagens seguem para a fila.
            if nome == "assai":
                ofertas = []
            meta = res.setdefault("meta", {})
            if fila and not args.sem_fila:
                try:
                    from .bot_fila import salvar_pendentes
                    criados = salvar_pendentes(Path(fila), nome, res.get("pendentes_visao") or [])
                    print(f"  fila privada: {len(criados)} novas páginas", flush=True)
                except Exception as erro:
                    print(f"  fila privada: falha ao salvar: {erro}", flush=True)
                    meta["motivo"] = str(meta.get("motivo") or "") + " Falha ao salvar imagens na fila privada."
            else:
                meta["motivo"] = str(meta.get("motivo") or "") + " As imagens são salvas na fila privada quando a coleta roda no Zeroum."
        novas[nome] = ofertas
        fontes[nome] = res.get("meta") or {}
        print(f"  status={fontes[nome].get('status')} itens={len(ofertas)} motivo={fontes[nome].get('motivo')}", flush=True)

    rodar("db", lambda: coletar_db(hoje))
    rodar("nova_era", lambda: coletar_nova_era(hoje))
    rodar("assai", lambda: coletar_assai(hoje, Path(args.assai), atualizar_legado=False))
    if not args.sem_atacadao:
        rodar("atacadao", lambda: coletar_atacadao(hoje))

    doc = mesclar(anterior, novas, fontes, hoje)
    # A coleta diária não deve voltar a marcar como pendentes as imagens já conferidas.
    from .bot_fila import _jobs
    from .estado import chave_rede, recalcular_fontes

    jobs = None
    if fila and not args.sem_fila and Path(fila).is_dir():
        jobs = _jobs(Path(fila))
    chaves = []
    for k in ("assai", "nova_era", "db", "atacadao"):
        tem_bot = any(o.get("fonte") == "bot" and chave_rede(o.get("rede")) == k for o in doc["ofertas"])
        tem_lidas = bool(((anterior.get("fontes") or {}).get(k) or {}).get("paginas_conferidas"))
        if tem_bot or tem_lidas:
            chaves.append(k)
    recalcular_fontes(doc, hoje, chaves=chaves, jobs=jobs, anterior=anterior)
    gravar(doc, saida)
    por_rede = {}
    for o in doc["ofertas"]:
        por_rede[o["rede"]] = por_rede.get(o["rede"], 0) + 1
    print(f"\n{saida}: {len(doc['ofertas'])} ofertas vigentes {por_rede}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(executar())

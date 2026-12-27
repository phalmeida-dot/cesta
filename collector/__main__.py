"""Coleta o catálogo e grava data/precos.json.

Uso, na raiz do repositório:
    python -m collector
    python -m collector --fonte nova_era --max-itens 40
"""

from __future__ import annotations

import argparse
import traceback
from datetime import datetime, timedelta, timezone
from pathlib import Path

from .fontes import fontes_padrao
from .http import Cliente
from .mesclar import classificar
from .salvar import carregar, salvar

FUSO = timezone(timedelta(hours=-4))


def agora_manaus() -> str:
    return datetime.now(FUSO).replace(microsecond=0).isoformat()


def _amostra(coleta) -> None:
    print(
        f"[{coleta.fonte}] status={coleta.status} itens={len(coleta.itens)} em {coleta.duracao_s}s",
        flush=True,
    )
    if coleta.erro:
        print(f"  erro: {coleta.erro}", flush=True)
    if coleta.aviso:
        print(f"  aviso: {coleta.aviso}", flush=True)
    for item in coleta.itens[:3]:
        print(
            f"  - {item.get('nome')} | {item.get('mercado')} | R$ {float(item.get('preco') or 0):.2f} | EAN {item.get('ean')}",
            flush=True,
        )


def executar(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Coleta preços de supermercados de Manaus")
    parser.add_argument("--saida", default="data/precos.json")
    parser.add_argument("--pausa", type=float, default=0.3)
    parser.add_argument("--tentativas", type=int, default=4)
    parser.add_argument("--fonte", action="append", default=[], help="Id da fonte. Pode repetir.")
    parser.add_argument("--max-itens", type=int, default=0, help="Limite por fonte, para teste. 0 = catálogo todo.")
    args = parser.parse_args(argv)

    caminho = Path(args.saida)
    if args.max_itens and caminho.resolve() == Path("data/precos.json").resolve():
        parser.error("--max-itens é só para teste: informe --saida com um caminho temporário")
    anterior = carregar(caminho)
    cliente = Cliente(pausa=args.pausa, tentativas=args.tentativas)
    escolhidas = set(args.fonte)
    fontes = [fonte for fonte in fontes_padrao() if not escolhidas or fonte.id in escolhidas]
    if escolhidas - {"assai"} and len(fontes) != len(escolhidas - {"assai"}):
        conhecidas = ", ".join([fonte.id for fonte in fontes_padrao()] + ["assai"])
        parser.error(f"fonte desconhecida. Use: {conhecidas}")

    coletas = []
    for fonte in fontes:
        print(f"\n== {fonte.id} ==", flush=True)
        inicio = datetime.now(FUSO)
        try:
            coleta = fonte.coletar(cliente, max_itens=args.max_itens)
        except Exception as erro:
            traceback.print_exc()
            from .mesclar import Coleta

            coleta = Coleta(fonte.id, "falhou", [], erro=str(erro)[:500])
        coleta = classificar(coleta)
        if args.max_itens and coleta.status == "ok":
            coleta.status = "parcial"
            coleta.aviso = f"Coleta de teste limitada a {args.max_itens} itens."
        coleta.duracao_s = round((datetime.now(FUSO) - inicio).total_seconds(), 1)
        _amostra(coleta)
        coletas.append(coleta)

    agora = agora_manaus()
    from .mesclar import mesclar

    documento = mesclar(anterior, coletas, agora)
    if not escolhidas or "assai" in escolhidas:
        from .assai_catalogo import integrar as integrar_assai

        integrar_assai(documento, caminho.parent / "assai.json", agora)
    tamanho = salvar(documento, caminho)
    from .historico import registrar as registrar_historico

    registrar_historico(documento, caminho.parent / "historico", agora[:10])
    try:
        from .quedas import gerar as gerar_quedas

        gerar_quedas(caminho.parent.parent, catalogo=caminho)
    except Exception as erro:  # o radar nunca derruba a coleta
        print(f"  [quedas] falhou: {erro}", flush=True)
    from .composicao import atualizar as atualizar_composicao

    atualizar_composicao(documento, caminho.parent / "composicao.json")
    print(
        f"\nCatálogo: {documento['total_produtos']} produtos, {tamanho} bytes, gerado em {agora}",
        flush=True,
    )
    for fonte, meta in documento["fontes"].items():
        print(
            f"  {fonte}: {meta.get('status')} itens={meta.get('itens')} em {meta.get('coletado_em')} mantido={meta.get('mantido')}",
            flush=True,
        )
    print(f"Requisições: {cliente.requisicoes}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(executar())

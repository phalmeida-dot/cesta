#!/usr/bin/env python3
"""Um alerta aberto por fonte com problema: cria, atualiza ou fecha a issue daquela fonte.

Uso no GitHub Actions: python3 scripts/alertas_coleta.py [--falhou "nome da etapa"]
Sem GH_TOKEN, só mostra o que faria.
"""

import argparse
import datetime as dt
import json
import os
import subprocess
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
PREFIXO = "Coleta do Cesta: "
MANAUS = dt.timezone(dt.timedelta(hours=-4))
# Dias sem atualização até virar alerta. Estes arquivos vêm de outras rotinas.
IDADE_MAXIMA = {"amazon": 3, "buscapreco": 3, "sefaz_aberto": 8}


def _ler(pasta, nome):
    try:
        return json.loads((pasta / nome).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _idade(texto, agora):
    try:
        quando = dt.datetime.fromisoformat(str(texto))
    except ValueError:
        return None
    return (agora - (quando if quando.tzinfo else quando.replace(tzinfo=MANAUS))).days


def situacao(pasta, agora):
    """{fonte: "" se está em ordem, ou o problema em uma frase}."""
    doc = _ler(pasta, "precos.json")
    if not isinstance(doc, dict):
        return {"catalogo": "data/precos.json não existe ou está quebrado"}
    saida = {"catalogo": ""}
    for fonte, meta in (doc.get("fontes") or {}).items():
        status = meta.get("status")
        saida[fonte] = "" if status == "ok" else f"{status or 'sem status'}: {meta.get('erro') or meta.get('aviso') or 'sem detalhe'}"
    for fonte, limite in IDADE_MAXIMA.items():
        dados = _ler(pasta, f"{fonte}.json")
        dias = _idade((dados or {}).get("gerado_em"), agora) if isinstance(dados, dict) else None
        if dias is None:
            saida[fonte] = "arquivo ausente, quebrado ou sem data"
        else:
            saida[fonte] = f"sem atualização há {dias} dias (limite {limite})" if dias > limite else ""
    return saida


def planejar(estado, abertas):
    """abertas: {fonte: [números das issues]}. Devolve [(ação, fonte, número, texto)]."""
    plano = []
    for fonte, problema in estado.items():
        numeros = sorted(abertas.get(fonte, []))
        if problema and not numeros:
            plano.append(("criar", fonte, None, problema))
        elif problema:
            plano.append(("atualizar", fonte, numeros[0], problema))
        fechar = numeros[1:] if problema else numeros
        plano += [("fechar", fonte, n, "Repetido." if problema else "A fonte voltou ao normal.") for n in fechar]
    return plano


def _gh(*args):
    return subprocess.run(["gh", *args], check=True, capture_output=True, text=True).stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--falhou", default="", help="Etapa que impediu a publicação, se houve.")
    args = parser.parse_args()
    agora = dt.datetime.now(MANAUS)
    estado = situacao(RAIZ / "data", agora)
    estado["publicacao"] = f"os preços de hoje não foram publicados: {args.falhou}. O site segue com a coleta anterior." if args.falhou else ""
    abertas = {}
    com_gh = bool(os.environ.get("GH_TOKEN"))
    if com_gh:
        for issue in json.loads(_gh("issue", "list", "--state", "open", "--limit", "200", "--search", f'in:title "{PREFIXO.strip()}"', "--json", "number,title")):
            if issue["title"].startswith(PREFIXO):
                abertas.setdefault(issue["title"][len(PREFIXO):], []).append(issue["number"])
    for acao, fonte, numero, texto in planejar(estado, abertas):
        print(f"{acao} {fonte} {numero or ''}: {texto}")
        if acao != "fechar":
            print(f"::warning::{fonte}: {texto}")
        if not com_gh:
            continue
        corpo = f"{texto}\n\nÚltima verificação: {agora:%d/%m/%Y %H:%M} (Manaus). Este alerta é atualizado a cada coleta e fecha sozinho."
        if acao == "criar":
            _gh("issue", "create", "--title", PREFIXO + fonte, "--body", corpo)
        elif acao == "atualizar":
            _gh("issue", "edit", str(numero), "--body", corpo)
        else:
            _gh("issue", "close", str(numero), "--comment", texto)


if __name__ == "__main__":
    main()

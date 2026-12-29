#!/usr/bin/env python3
"""Um alerta aberto por fonte com problema: cria, atualiza ou fecha a issue daquela fonte.

Uso no GitHub Actions: python3 scripts/alertas_coleta.py [--falhou "nome da etapa"] [--sefaz-aberto "problema"]
Sem GH_TOKEN, só mostra o que faria.
"""

import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
from collector.regras import IDADE_MAXIMA_DIAS, IDADE_MAXIMA_SEMANAL_DIAS  # noqa: E402

PREFIXO = "Coleta do Cesta: "
MANAUS = dt.timezone(dt.timedelta(hours=-4))
# Dias sem atualização até virar alerta. Estes arquivos vêm de outras rotinas.
IDADE_MAXIMA = {"amazon": 3, "buscapreco": 3}
# Dados abertos da SEFAZ: conta da nota mais nova, não de quando o arquivo foi gerado. O normal é ir até 8 dias;
# passar de 14 quer dizer que uma semana não chegou, e ainda faltam 7 dias para as últimas notas saírem das contas.
IDADE_ALERTA_SEMANAL = IDADE_MAXIMA_SEMANAL_DIAS - 7
# Busca Preço: também conta da nota mais nova. O arquivo pode ser de hoje e só ter notas velhas.
IDADE_ALERTA_NOTA = IDADE_MAXIMA_DIAS - 5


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
        aviso = meta.get("aviso") if "menos que na coleta anterior" in str(meta.get("aviso") or "") else ""
        saida[fonte] = aviso if status == "ok" else f"{status or 'sem status'}: {meta.get('erro') or meta.get('aviso') or 'sem detalhe'}"
    for fonte, limite in IDADE_MAXIMA.items():
        dados = _ler(pasta, f"{fonte}.json")
        dias = _idade((dados or {}).get("gerado_em"), agora) if isinstance(dados, dict) else None
        if dias is None:
            saida[fonte] = "arquivo ausente, quebrado ou sem data"
        else:
            saida[fonte] = f"sem atualização há {dias} dias (limite {limite})" if dias > limite else ""
    if not saida["buscapreco"]:
        saida["buscapreco"] = _situacao_notas(_ler(pasta, "buscapreco.json"), agora)
    saida["sefaz_aberto"] = _situacao_semanal(_ler(pasta, "sefaz_aberto.json"), agora)
    return saida


def _horas(ha):
    """"Há 5 dia(s) 3 hora(s)" em horas."""
    dias, horas = re.search(r"(\d+)\s*dia", str(ha or "")), re.search(r"(\d+)\s*hora", str(ha or ""))
    return (int(dias[1]) * 24 if dias else 0) + (int(horas[1]) if horas else 0) if dias or horas else None


def _situacao_notas(doc, agora):
    try:
        gerado = dt.datetime.fromisoformat(doc["gerado_em"])
        idades = [h for item in doc["itens"] for r in item.get("resultados") or [] if (h := _horas(r.get("ha"))) is not None]
        nova = (gerado if gerado.tzinfo else gerado.replace(tzinfo=MANAUS)).astimezone(MANAUS) - dt.timedelta(hours=min(idades))
    except (TypeError, KeyError, ValueError):
        return "nenhuma nota com data no arquivo"
    dias = (agora.date() - nova.date()).days
    if dias <= IDADE_ALERTA_NOTA:
        return ""
    return f"a nota mais nova é de {nova:%d/%m/%Y}, há {dias} dias (saem das contas com mais de {IDADE_MAXIMA_DIAS})"


def _situacao_semanal(doc, agora):
    try:
        nova = max(oferta[2] for produto in doc["p"] for oferta in produto[2])
        dias = (agora.date() - dt.date.fromisoformat(nova)).days
    except (TypeError, KeyError, IndexError, ValueError):
        return "arquivo ausente, quebrado ou sem data"
    if dias <= IDADE_ALERTA_SEMANAL:
        return ""
    return f"a nota mais nova tem {dias} dias (alerta com mais de {IDADE_ALERTA_SEMANAL}; saem das contas com mais de {IDADE_MAXIMA_SEMANAL_DIAS})"


def somar(estado, fonte, problema):
    """Junta um problema da execução de hoje ao que já se sabe da fonte."""
    if problema:
        estado[fonte] = "; ".join(p for p in (problema, estado.get(fonte)) if p)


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
    parser.add_argument("--sefaz-aberto", default="", help="Problema ao atualizar os dados abertos da SEFAZ, se houve.")
    args = parser.parse_args()
    agora = dt.datetime.now(MANAUS)
    estado = situacao(RAIZ / "data", agora)
    somar(estado, "sefaz_aberto", args.sefaz_aberto)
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

#!/usr/bin/env python3
"""Atualiza data/sefaz_aberto.json quando a SEFAZ-AM publica uma semana nova de dados abertos.

Uso: python3 scripts/atualizar_sefaz_aberto.py [--destino data/sefaz_aberto.json]

Procura o zip mais novo na página, baixa só se for mais novo que o "arquivo" gravado, gera com a regra de
scripts/gerar_sefaz_aberto.py e confere antes de trocar. O CSV (cerca de 1 GB) é lido direto do zip, sem extrair.
Em qualquer falha o arquivo anterior fica como está e a saída é 1; no GitHub Actions o motivo vai
para a saída "problema" da etapa, que vira alerta em scripts/alertas_coleta.py.
"""
import argparse
import csv
import datetime as dt
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import zipfile
import zlib
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
from scripts.gerar_sefaz_aberto import gerar, gravar  # noqa: E402

PAGINA = "https://buscapreco.sefaz.am.gov.br/dados-abertos"
AGENTE = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
MANAUS = dt.timezone(dt.timedelta(hours=-4))
NOME = re.compile(r"busca-precos-(\d{4}-\d{2}-\d{2})\.zip")
TAMANHO_MAXIMO_ZIP = 1_000_000_000
TAMANHO_MAXIMO_CSV = 5_000_000_000
# Uma semana nova com menos que isto do que a anterior tinha é tratada como incompleta.
PROPORCAO_MINIMA = 0.6
# As notas de um arquivo são dos dias logo antes da data no nome dele.
DIAS_COBERTOS = 14


class Falha(Exception):
    """Motivo, em uma frase, para manter o arquivo anterior."""


def data_do_nome(nome):
    achado = NOME.fullmatch(str(nome or ""))
    try:
        return dt.date.fromisoformat(achado[1]) if achado else None
    except ValueError:
        return None


def mais_novo(html, hoje):
    """Nome do zip mais novo da página, em qualquer ordem. Data impossível ou futura é ignorada."""
    nomes = {m[0] for m in NOME.finditer(html)}
    datados = [(d, n) for n in nomes if (d := data_do_nome(n)) and d <= hoje]
    return max(datados)[1] if datados else None


def _curl(url, *opcoes):
    r = subprocess.run(
        ["curl", "-sS", "--fail", "--location", "--proto", "=https", "--proto-redir", "=https", "--connect-timeout", "30",
         "--retry", "3", "--retry-delay", "15", "--retry-all-errors", "-A", AGENTE, *opcoes, url],
        capture_output=True, check=False,
    )
    if r.returncode:
        linhas = r.stderr.decode("utf-8", "replace").strip().splitlines()
        raise Falha(linhas[-1] if linhas else f"curl saiu com {r.returncode}")
    return r.stdout


def ler_pagina():
    return _curl(PAGINA, "--compressed", "--max-time", "60").decode("utf-8", "replace")


def baixar(nome, destino):
    _curl(f"{PAGINA}/download?arquivo={nome}", "--max-time", "400", "--max-filesize", str(TAMANHO_MAXIMO_ZIP), "-o", str(destino))


def gerar_do_zip(caminho, nome):
    """Lê o CSV de dentro do zip até o fim, o que também confere a soma de verificação do arquivo."""
    with zipfile.ZipFile(caminho) as z:
        csvs = [i for i in z.infolist() if i.filename.lower().endswith(".csv")]
        if len(csvs) != 1:
            raise Falha(f"o zip deveria ter um CSV e tem {len(csvs)}")
        if csvs[0].file_size > TAMANHO_MAXIMO_CSV:
            raise Falha("o CSV dentro do zip é grande demais")
        with z.open(csvs[0]) as bruto, io.TextIOWrapper(bruto, encoding="utf-8", newline="") as linhas:
            return gerar(linhas, nome)


def conferir(novo, anterior, hoje):
    """Recusa semana incompleta ou com datas que não combinam com o nome do arquivo."""
    for campo, rotulo in (("p", "produtos"), ("l", "lojas")):
        antes, agora = len((anterior or {}).get(campo) or []), len(novo[campo])
        if agora < antes * PROPORCAO_MINIMA:
            raise Falha(f"a semana nova tem só {agora} {rotulo}, contra {antes} da anterior")
    dias = sorted({oferta[2] for produto in novo["p"] for oferta in produto[2]})
    publicado = data_do_nome(novo["arquivo"])
    try:
        primeiro, ultimo = dt.date.fromisoformat(dias[0]), dt.date.fromisoformat(dias[-1])
        for dia in dias:
            dt.date.fromisoformat(dia)
    except (IndexError, ValueError):
        raise Falha("há nota sem data válida") from None
    if ultimo > min(publicado, hoje) or primeiro < publicado - dt.timedelta(days=DIAS_COBERTOS):
        raise Falha(f"as notas vão de {primeiro:%d/%m/%Y} a {ultimo:%d/%m/%Y}, fora do período do arquivo")
    antes = max((oferta[2] for produto in (anterior or {}).get("p") or [] for oferta in produto[2]), default="")
    if dias[-1] <= antes:
        raise Falha("a semana nova não traz notas mais novas que a anterior")


def atualizar(destino, hoje, pagina=ler_pagina, obter=baixar):
    """Devolve o que aconteceu, em uma frase. Falha ou qualquer erro deixa o destino intacto."""
    destino = Path(destino)
    try:
        anterior = json.loads(destino.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        anterior = None  # ausente ou quebrado: qualquer semana conferida serve
    if not isinstance(anterior, dict):
        anterior = None
    try:
        html = pagina()
    except Falha as erro:
        raise Falha(f"a página de dados abertos não abriu ({erro})") from None
    nome = mais_novo(html, hoje)
    if not nome:
        raise Falha("a página de dados abertos não lista nenhum arquivo semanal")
    atual = data_do_nome((anterior or {}).get("arquivo"))
    if atual and data_do_nome(nome) <= atual:
        return f"sem semana nova: o mais novo na página é {nome} e o gravado é {anterior['arquivo']}"
    with tempfile.TemporaryDirectory(prefix="sefaz-aberto-") as pasta:
        caminho = Path(pasta) / "semana.zip"
        try:
            obter(nome, caminho)
        except Falha as erro:
            raise Falha(f"o download de {nome} falhou ({erro})") from None
        try:
            novo = gerar_do_zip(caminho, nome)
            conferir(novo, anterior, hoje)
        except (Falha, ValueError, csv.Error, OSError, EOFError, RuntimeError, NotImplementedError, zipfile.BadZipFile, zlib.error) as erro:
            raise Falha(f"{nome} foi recusado: {erro}") from None
    gravar(novo, destino)
    return f"atualizado com {nome}: {len(novo['p'])} produtos, {len(novo['l'])} lojas, notas de {novo['periodo']}"


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--destino", default=str(RAIZ / "data" / "sefaz_aberto.json"))
    args = parser.parse_args()
    try:
        print("SEFAZ dados abertos:", atualizar(args.destino, dt.datetime.now(MANAUS).date()))
        return 0
    except Falha as erro:
        problema = " ".join(f"{erro}. O arquivo anterior foi mantido.".split())
    print("SEFAZ dados abertos:", problema, file=sys.stderr)
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"problema={problema}\n")
    return 1


if __name__ == "__main__":
    sys.exit(main())

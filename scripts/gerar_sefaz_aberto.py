#!/usr/bin/env python3
"""Gera data/sefaz_aberto.json a partir do CSV semanal de dados abertos do Busca Preço AM (SEFAZ-AM).

Uso: python3 scripts/gerar_sefaz_aberto.py <busca-precos-AAAA-MM-DD.csv> <saida.json> [nome-do-zip]

Critério (o mesmo do arquivo publicado em 22/12/2026): produtos vendidos em pelo menos 4 lojas
de supermercado, mercadinho, açougue, frios, hortifruti ou padaria de Manaus; até 5 preços mais
recentes por produto, um por loja. Formato compacto lido por js/comum/sefaz_aberto.js:
  l = [[razão social, endereço], ...]
  p = [[nome, gtin, [[índice da loja, preço em reais, AAAA-MM-DD], ...]], ...]
Só usa a biblioteca padrão e a regra de código de barras do coletor. Não inventa nada: cada preço é o último valor da nota naquela loja.
"""
import csv, json, os, re, sys, unicodedata, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from collector.normalizar import normalizar_ean  # noqa: E402  (mesma regra do coletor)

GROC_INC = re.compile(r"mercad|supermerc|atacad|mercearia|acougue|casa de carn|casa da carn|casas do oleo|horti|panific|padaria|frios|varej|emporio|minimerc|carrefour|sendas|assai|\bdb\b|comepi|alimentos|fribal|boutique jk|quitanda|sacolao|avicola|hipermerc|mercantil|comercial|distribuidora|mirai|ichiban|nova era|veneza|baratao")
GROC_EXC = re.compile(r"posto|farmac|droga|restaurante|lanch|subway|pizza|hambur|burger|churrascaria|sorveteria|conveniencia|pet ?shop|papelaria|magazine|calcad|moda|vestuario|celular|otica|livraria|makeup|adipet|derivados de petroleo|mercado das sacolas|acai|sushi|temakeria|pastelaria|cafeteria|self service|grill|espetinho|bomboniere|doceria|pneu|maquiagem")
MIN_LOJAS = 4
MAX_PRECOS = 5
MIN_PRODUTOS = 5000
MIN_LOJAS_NO_ARQUIVO = 100
COLUNAS = {"descricao_prod", "cod_gtin", "ultimo_valor", "ultima_data", "razao_social", "municipio", "tx_endereco"}


def norm(s):
    return "".join(c for c in unicodedata.normalize("NFD", (s or "").lower()) if unicodedata.category(c) != "Mn")


def gtin_valido(g):
    """Código com dígito verificador certo e que não seja interno da loja, sem zeros à esquerda."""
    return (normalizar_ean(g) or "").lstrip("0")


def gerar(linhas, arquivo):
    """Documento pronto a partir das linhas do CSV (arquivo aberto ou lido direto do zip). ValueError se não servir."""
    lojas_idx, lojas = {}, []
    por_produto = {}  # gtin -> {loja: (data, preco, descricao)}
    datas = set()
    ok_loja = {}
    leitor = csv.DictReader(linhas, delimiter=";")
    faltam = COLUNAS - set(leitor.fieldnames or [])
    if faltam:
        raise ValueError("o CSV mudou de formato, faltam as colunas: " + ", ".join(sorted(faltam)))
    for row in leitor:
        if (row.get("municipio") or "").strip().upper() != "MANAUS":
            continue
        razao = (row.get("razao_social") or "").strip()
        if razao not in ok_loja:
            e = norm(razao)
            ok_loja[razao] = bool(GROC_INC.search(e)) and not GROC_EXC.search(e)
        if not ok_loja[razao]:
            continue
        g = gtin_valido(row.get("cod_gtin"))
        if not g:
            continue
        try:
            preco = float(row.get("ultimo_valor") or 0)
        except ValueError:
            continue
        if not (0 < preco < 100000):
            continue
        data = (row.get("ultima_data") or "")[:10]
        if not re.match(r"\d{4}-\d{2}-\d{2}$", data):
            continue
        datas.add(data)
        end = (row.get("tx_endereco") or "").strip()
        chave = (razao, end)
        if chave not in lojas_idx:
            lojas_idx[chave] = len(lojas)
            lojas.append([razao, end])
        li = lojas_idx[chave]
        desc = (row.get("descricao_prod") or "").strip()
        atual = por_produto.setdefault(g, {})
        antes = atual.get(li)
        if antes is None or data > antes[0]:
            atual[li] = (data, preco, desc)
    p = []
    usadas = {}
    for g, porloja in por_produto.items():
        if len(porloja) < MIN_LOJAS:
            continue
        recentes = sorted(porloja.items(), key=lambda kv: kv[1][0], reverse=True)[:MAX_PRECOS]
        nome = recentes[0][1][2]
        ofertas = []
        for li, (data, preco, _) in recentes:
            if li not in usadas:
                usadas[li] = len(usadas)
            ofertas.append([usadas[li], round(preco, 2), data])
        p.append([nome, g, ofertas])
    l = [None] * len(usadas)
    for li, novo in usadas.items():
        l[novo] = lojas[li]
    p.sort(key=lambda x: x[0])
    todas = sorted(datas)
    br = lambda d: d[8:10] + "/" + d[5:7] + "/" + d[0:4]
    periodo = (br(todas[0]) + " a " + br(todas[-1])) if todas else ""
    agora = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=-4))).replace(microsecond=0)
    doc = {
        "gerado_em": agora.isoformat(),
        "fonte": "Busca Preço AM (SEFAZ-AM) — dados abertos",
        "arquivo": arquivo,
        "periodo": periodo,
        "criterio": "Produtos vendidos em pelo menos 4 lojas de supermercado, mercadinho, açougue, frios, hortifruti ou padaria de Manaus; até 5 preços mais recentes por produto, um por loja.",
        "l": l,
        "p": p,
    }
    if len(p) < MIN_PRODUTOS or len(l) < MIN_LOJAS_NO_ARQUIVO:
        raise ValueError(f"resultado pequeno demais ({len(p)} produtos, {len(l)} lojas)")
    return doc


def gravar(doc, destino):
    """Troca o arquivo de uma vez: se parar no meio, o anterior continua inteiro."""
    parcial = f"{destino}.parcial"
    try:
        with open(parcial, "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
        os.replace(parcial, destino)
    finally:
        if os.path.exists(parcial):
            os.remove(parcial)


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)
    origem, destino = sys.argv[1], sys.argv[2]
    arquivo = sys.argv[3] if len(sys.argv) > 3 else origem.rsplit("/", 1)[-1]
    try:
        with open(origem, encoding="utf-8", newline="") as f:
            doc = gerar(f, arquivo)
    except ValueError as erro:
        print(f"FALHA: {erro}; nada gravado", file=sys.stderr)
        sys.exit(1)
    gravar(doc, destino)
    print(f"sefaz_aberto: {len(doc['p'])} produtos, {len(doc['l'])} lojas, período {doc['periodo']}")


if __name__ == "__main__":
    main()

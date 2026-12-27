"""Recorta um dia real já publicado (commit f37df30, 21/12/2026) para os testes não dependerem dos preços do dia.

Uso: python3 tests/fixtures/gerar_catalogo.py
Nenhum preço é criado: só se escolhe quais produtos ficam no recorte.
"""
import json
import re
import subprocess
import unicodedata
from pathlib import Path

COMMIT = "f37df30"
SAIDA = Path(__file__).with_name("catalogo")
BUSCAS = r"arroz|feijao|quiabo|bacalhau|pirulin|oleo de soja|sardinha|leite|cafe|acucar|farinha|macarrao|espaguete|manteiga|margarina|patinho|coxao|alcatra|acem|frango|chester|batata|tomate|banana|pao |mussarela|ovo|sal |cebola|alho|biscoito|sabao|detergente|sanitaria|papel higienico|creme dental|sabonete|racao|caes|twix|cerveja|agua mineral|refrigerante|laranja|maca |cenoura|calabresa|presunto|molho de tomate|extrato|vinagre|cuscuz|flocao|shampoo|desinfetante|esponja|amaciante"


def ler(nome):
    return json.loads(subprocess.check_output(["git", "show", f"{COMMIT}:data/{nome}"]))


def fold(texto):
    return unicodedata.normalize("NFD", texto.lower()).encode("ascii", "ignore").decode() + " "


def gravar(nome, dados):
    (SAIDA / nome).parent.mkdir(parents=True, exist_ok=True)
    (SAIDA / nome).write_text(json.dumps(dados, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


precos = ler("precos.json")
series = ler("historico/series_mercados.json")
com_serie = set(series["series"])
interessa = re.compile(r"\b(?:" + BUSCAS + ")")
com_ficha = {"ean:" + ean for ean in ler("composicao.json")["itens"]}
escolhidos = []
for i, p in enumerate(precos["produtos"]):
    if p.get("assai") or p["id"] in com_serie or p["id"] in com_ficha or len(p["ofertas"]) > 3 or (interessa.search(fold(p["nome"])) and (len(p["ofertas"]) > 2 or i % 40 == 0 or re.search("quiabo|bacalhau|pirulin|caes|frango|twix|arroz|oleo de soja|feijao|cafe .*500|leite (uht|longa|integral|desnat|semi|po|em po|condens)", fold(p["nome"])))):
        escolhidos.append(p)
precos["produtos"] = escolhidos
precos["total_produtos"] = len(escolhidos)
gravar("precos.json", precos)

aberto = ler("sefaz_aberto.json")
aberto["p"] = [p for i, p in enumerate(aberto["p"]) if interessa.search(fold(p[0])) and (len(p[2]) >= 6 or i % 25 == 0)]
gravar("sefaz_aberto.json", aberto)

for nome in ("amazon.json", "buscapreco.json", "assai.json", "lojas.json", "composicao.json"):
    gravar(nome, ler(nome))

# Histórico do recorte: menor preço de cada dia, já publicado. As séries do Radar saem dele.
ids = {p["id"]: p for p in escolhidos}
dias = ["2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"]
pontos = {}
for dia in dias:
    do_dia = {k: v for k, v in ler(f"historico/{dia}.json").items() if k in ids}
    gravar(f"historico/{dia}.json", do_dia)
    for k, v in do_dia.items():
        lista = pontos.setdefault(k, {}).setdefault(v["m"], [])
        if not lista or lista[-1][1] != v["n"]:
            lista.append([dia, v["n"]])
gravar("historico/indice.json", {"dias": dias})
series["dias"] = dias
series["series"] = {
    k: caiu
    for k, mercados in pontos.items()
    if (caiu := {m: l for m, l in mercados.items() if len(l) > 1 and l[-1][1] < l[-2][1] and any(o["mercado"] == m and o["preco"] == l[-1][1] for o in ids[k]["ofertas"])})
}
gravar("historico/series_mercados.json", series)
print(len(escolhidos), "produtos,", len(aberto["p"]), "da nota aberta")

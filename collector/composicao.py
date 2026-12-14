"""Fichas do Open Food Facts, só para EAN que ainda não estão no cache.

A API é gratuita. O User-Agent identifica o Cesta e há uma pausa entre
as chamadas. Cada coleta pega no máximo um lote de códigos novos.
"""

from __future__ import annotations

import json
import re
import time
from pathlib import Path

import requests

UA = "Cesta/1.0 (comparador de precos de supermercado; Manaus-AM; +https://phalmeida-dot.github.io/cesta/)"
API = "https://world.openfoodfacts.org/api/v2/product/{ean}.json"
CAMPOS = "product_name,product_name_pt,ingredients_text,ingredients_text_pt,allergens_tags,nutriscore_grade,nova_group,nutriments"
PAUSA = 0.65
LIMITE = 200

ALERGENOS = {
    "en:gluten": "glúten",
    "en:milk": "leite",
    "en:soybeans": "soja",
    "en:nuts": "frutos de casca rija",
    "en:eggs": "ovos",
    "en:peanuts": "amendoim",
    "en:sesame-seeds": "gergelim",
    "en:fish": "peixe",
    "en:crustaceans": "crustáceos",
    "en:molluscs": "moluscos",
    "en:mustard": "mostarda",
    "en:celery": "aipo",
    "en:lupin": "tremoço",
    "en:sulphur-dioxide-and-sulphites": "sulfitos",
}

TABELA = (
    ("kcal", "energy-kcal_100g"),
    ("gordura", "fat_100g"),
    ("gordura_saturada", "saturated-fat_100g"),
    ("carboidrato", "carbohydrates_100g"),
    ("acucar", "sugars_100g"),
    ("proteina", "proteins_100g"),
    ("sal", "salt_100g"),
)


_MEDIDA = re.compile(r"\d+\s*(kg|g|ml|l|un)\b", re.I)
_INDUSTRIAL = (
    "chocolate", "leite", "biscoito", "iogurte", "nescau", "ninho", "coca",
    "guarana", "refrigerante", "macarr", "café", "cafe", "suco", "queijo",
    "manteiga", "óleo", "oleo", "achocolatado", "cereal", "molho",
)
_FRESCO = ("alface", "coentro", "hortel", "manjeric", "banana", "tomate", "maçã", "maca ")


def eans_do_catalogo(documento: dict) -> list[str]:
    vistos = []
    ja = set()
    for produto in documento.get("produtos") or []:
        ean = str(produto.get("ean") or "")
        if ean.isdigit() and len(ean) in {8, 12, 13, 14} and ean not in ja:
            ja.add(ean)
            vistos.append((ean, produto.get("nome") or ""))

    def prioridade(par):
        nome = par[1].lower()
        fresco = any(u in nome for u in _FRESCO)
        medida = bool(_MEDIDA.search(nome))
        industrial = any(u in nome for u in _INDUSTRIAL)
        if fresco:
            grupo = 2
        elif medida and industrial:
            grupo = 0
        elif medida:
            grupo = 1
        else:
            grupo = 2
        return (grupo, par[0])

    vistos.sort(key=prioridade)
    return [ean for ean, _ in vistos]


def pendentes(eans: list[str], cache: dict, limite: int) -> list[str]:
    itens = (cache or {}).get("itens") or {}
    novos = [ean for ean in eans if ean not in itens]
    return novos[: max(0, limite)]


def ficha_de_resposta(corpo: dict) -> dict | None:
    if not corpo or corpo.get("status") != 1:
        return None
    produto = corpo.get("product") or {}
    ingredientes = (produto.get("ingredients_text_pt") or produto.get("ingredients_text") or "").strip()
    alergenos = []
    for tag in produto.get("allergens_tags") or []:
        nome = ALERGENOS.get(tag) or str(tag).split(":", 1)[-1].replace("-", " ")
        if nome and nome not in alergenos:
            alergenos.append(nome)
    nota = produto.get("nutriscore_grade")
    if nota in {None, "", "unknown", "not-applicable"}:
        nota = None
    else:
        nota = str(nota).lower()
    nova = produto.get("nova_group")
    if nova not in {1, 2, 3, 4}:
        nova = None
    nutr = produto.get("nutriments") or {}
    tabela = {}
    for destino, origem in TABELA:
        valor = nutr.get(origem)
        if isinstance(valor, (int, float)):
            tabela[destino] = round(float(valor), 2)
    ficha = {
        "nome": (produto.get("product_name_pt") or produto.get("product_name") or "").strip(),
        "ingredientes": ingredientes,
        "alergenos": alergenos,
    }
    if nota:
        ficha["nutriscore"] = nota
    if nova:
        ficha["nova"] = nova
    if tabela:
        ficha["tabela"] = tabela
    if not any((ficha["nome"], ficha["ingredientes"], ficha["alergenos"], ficha.get("nutriscore"), ficha.get("nova"), ficha.get("tabela"))):
        return None
    return ficha


def carregar(caminho: Path) -> dict:
    if not caminho.exists():
        return {"fonte": "Open Food Facts", "licenca": "ODbL", "itens": {}}
    return json.loads(caminho.read_text(encoding="utf-8"))


def salvar(cache: dict, caminho: Path) -> None:
    caminho.parent.mkdir(parents=True, exist_ok=True)
    caminho.write_text(json.dumps(cache, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def buscar_lote(eans: list[str], pausa: float = PAUSA, ao_gravar=None) -> dict[str, dict | None]:
    sessao = requests.Session()
    sessao.headers["User-Agent"] = UA
    saida = {}
    falhas = 0
    for indice, ean in enumerate(eans, start=1):
        try:
            resposta = sessao.get(API.format(ean=ean), params={"fields": CAMPOS}, timeout=25)
            if resposta.status_code == 404:
                saida[ean] = None
                falhas = 0
            elif resposta.status_code == 200:
                saida[ean] = ficha_de_resposta(resposta.json())
                falhas = 0
            elif resposta.status_code == 429:
                print("  composição: limite da API atingido, o restante fica para a próxima coleta", flush=True)
                break
            else:
                falhas += 1
                print(f"  composição {ean}: HTTP {resposta.status_code}, fica para a próxima", flush=True)
        except requests.RequestException as erro:
            falhas += 1
            print(f"  composição {ean}: {erro}", flush=True)
        if ao_gravar and indice % 25 == 0:
            ao_gravar(saida)
            print(f"  composição {indice}/{len(eans)}", flush=True)
        if falhas >= 5:
            print("  composição: pausa da API, o restante fica para a próxima coleta", flush=True)
            break
        time.sleep(pausa)
    return saida


def atualizar(documento: dict, caminho: Path, limite: int = LIMITE, pausa: float = PAUSA) -> dict:
    cache = carregar(caminho)
    cache.setdefault("itens", {})
    cache["fonte"] = "Open Food Facts"
    cache["licenca"] = "ODbL"
    cache["url"] = "https://world.openfoodfacts.org"
    lote = pendentes(eans_do_catalogo(documento), cache, limite)
    if not lote:
        print("  composição: nenhum EAN novo", flush=True)
        return cache
    print(f"  composição: {len(lote)} EAN novos", flush=True)

    def gravar(parcial):
        cache["itens"].update(parcial)
        salvar(cache, caminho)

    cache["itens"].update(buscar_lote(lote, pausa=pausa, ao_gravar=gravar))
    from datetime import datetime, timedelta, timezone
    cache["atualizado_em"] = datetime.now(timezone(timedelta(hours=-4))).replace(microsecond=0).isoformat()
    salvar(cache, caminho)
    com = sum(1 for valor in cache["itens"].values() if valor)
    print(f"  composição: {com} fichas em {len(cache['itens'])} consultas", flush=True)
    return cache

"""Grava data/precos.json. Se passar de 7 MB, parte o catálogo."""

from __future__ import annotations

import json
from pathlib import Path

LIMITE_BYTES = 7_000_000
TAMANHO_PARTE = 1500


def carregar(caminho: Path) -> dict | None:
    if not caminho.exists():
        return None
    documento = json.loads(caminho.read_text(encoding="utf-8"))
    partes = documento.get("partes") or []
    if partes:
        produtos = []
        for nome in partes:
            parte = json.loads((caminho.parent / "partes" / nome).read_text(encoding="utf-8"))
            produtos.extend(parte)
        documento["produtos"] = produtos
    return documento


def salvar(documento: dict, caminho: Path) -> int:
    caminho.parent.mkdir(parents=True, exist_ok=True)
    pasta = caminho.parent / "partes"
    pasta.mkdir(parents=True, exist_ok=True)
    produtos = documento.get("produtos") or []
    bruto = json.dumps(documento, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if len(bruto) <= LIMITE_BYTES:
        for antigo in pasta.glob("*.json"):
            antigo.unlink()
        saida = dict(documento)
        saida.pop("partes", None)
        texto = json.dumps(saida, ensure_ascii=False, separators=(",", ":"))
        caminho.write_text(texto, encoding="utf-8")
        return len(texto.encode("utf-8"))

    nomes = []
    for indice in range(0, len(produtos), TAMANHO_PARTE):
        nome = f"p{indice // TAMANHO_PARTE:03d}.json"
        nomes.append(nome)
        (pasta / nome).write_text(
            json.dumps(produtos[indice : indice + TAMANHO_PARTE], ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
    for antigo in pasta.glob("*.json"):
        if antigo.name not in nomes:
            antigo.unlink()
    indice_doc = {chave: valor for chave, valor in documento.items() if chave != "produtos"}
    indice_doc["partes"] = nomes
    indice_doc["total_produtos"] = len(produtos)
    texto = json.dumps(indice_doc, ensure_ascii=False, separators=(",", ":"))
    caminho.write_text(texto, encoding="utf-8")
    return len(texto.encode("utf-8")) + sum((pasta / nome).stat().st_size for nome in nomes)

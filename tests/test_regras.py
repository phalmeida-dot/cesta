"""Mesmos casos do tests/regras.test.mjs: a regra é uma só para coletor e app."""

import json
from pathlib import Path

import pytest

from collector.casar import agrupar
from collector.normalizar import normalizar_ean
from collector.regras import IDADE_MAXIMA_DIAS, IDADE_MAXIMA_SEMANAL_DIAS, mesma_versao

CASOS = json.loads((Path(__file__).parent / "fixtures" / "casos_regras.json").read_text(encoding="utf-8"))


def _item(nome, marca, caso, mercado, preco, **extra):
    return {
        "fonte": mercado, "mercado": mercado, "nome": nome, "marca": marca, "ean": None,
        "preco": preco, "lista": preco, "disponivel": True, "url": "", "imagem": "",
        "quantidade": caso["q"], "unidade": caso["u"], "sku": mercado, **extra,
    }


@pytest.mark.parametrize("caso", CASOS["pares"], ids=lambda c: c["b"])
@pytest.mark.parametrize("invertido", [False, True])
def test_pares(caso, invertido):
    itens = [
        _item(caso["a"], caso["marca"], caso, "nova_era", 5.0),
        _item(caso["b"], caso.get("marca_b", caso["marca"]), caso, "veneza", 6.0),
    ]
    grupos = agrupar(itens[::-1] if invertido else itens)
    assert len(grupos) == (1 if caso["junta"] else 2)


@pytest.mark.parametrize("caso", CASOS["codigos"], ids=lambda c: c["ean"])
def test_codigos(caso):
    assert (normalizar_ean(caso["ean"]) is not None) is caso["vale"]


def test_limite_de_idade_e_versoes():
    assert IDADE_MAXIMA_DIAS == 10
    assert IDADE_MAXIMA_SEMANAL_DIAS == 21
    assert mesma_versao("Café Pilão Tradicional", "Café Pilão")
    assert not mesma_versao("Leite Integral", "Leite Zero Lactose")


def test_mesmo_codigo_com_nomes_sem_relacao_fica_separado_e_vai_para_revisao():
    caso = {"q": 1, "u": "kg"}
    revisao = []
    grupos = agrupar(
        [
            _item("Arroz Branco 1kg", "Meu Biju", caso, "nova_era", 5, ean="7893500024682"),
            _item("Sabão em Pó 1kg", "Omo", caso, "veneza", 12, ean="7893500024682"),
        ],
        revisao,
    )
    assert len(grupos) == 2
    assert revisao[0]["ean"] == "7893500024682"


def test_no_mesmo_mercado_vale_o_preco_mais_recente():
    caso = {"q": 1, "u": "kg"}
    grupos = agrupar(
        [
            _item("Arroz Branco 1kg", "Meu Biju", caso, "nova_era", 5, ean="7893500024682", coletado_em="2026-12-10"),
            _item("Arroz Branco 1kg", "Meu Biju", caso, "nova_era", 7, ean="7893500024682", coletado_em="2026-12-12"),
        ]
    )
    assert [(o["preco"], o["coletado_em"]) for o in grupos[0]["ofertas"]] == [(700, "2026-12-12")]

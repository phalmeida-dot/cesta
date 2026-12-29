"""Dados de exemplo, só para teste. Não são o catálogo do app."""

import json
from pathlib import Path

import pytest

from collector.normalizar import (
    centavos,
    em_promocao,
    extrair_medida,
    normalizar_ean,
    preco_por_base,
)


@pytest.mark.parametrize(
    ("nome", "quantidade", "unidade"),
    [
        ("Arroz Parboilizado Meu Biju Tipo 1 5kg", 5, "kg"),
        ("Arroz Branco MEU BIJU Tipo 1 Embalagem 1Kg", 1, "kg"),
        ("Óleo de Soja Concórdia 900ml", 0.9, "l"),
        ("Leite UHT Integral A2 Italac 1L", 1, "l"),
        ("Óleo de Soja Soya 900ml", 0.9, "l"),
        ("Arroz Bulnez Agulhinha Tipo 1 5kg", 5, "kg"),
        ("Sabão em Pó 1,6kg", 1.6, "kg"),
        ("Café Torrado 250g", 0.25, "kg"),
        ("Refrigerante Cola 2 L", 2, "l"),
        ("Suco de Uva 1,5L", 1.5, "l"),
        ("Cerveja Pilsen Pack 12x350ml", 4.2, "l"),
        ("Água Mineral 6 x 1,5 L", 9, "l"),
        ("Iogurte Natural 170 g", 0.17, "kg"),
        ("Ovos Brancos 30 un", 30, "un"),
        ("Papel Higiênico Folha Dupla 12 rolos", 12, "un"),
        ("Cerveja Lata 12 unidades de 350ml", 4.2, "l"),
        ("Leite Fermentado 6x80g", 0.48, "kg"),
    ],
)
def test_extrai_medida_do_nome(nome, quantidade, unidade):
    medida = extrair_medida(nome)
    assert medida is not None
    assert medida.unidade == unidade
    assert medida.quantidade == pytest.approx(quantidade)


def test_preco_por_kg_e_por_litro():
    arroz = extrair_medida("Arroz Parboilizado Meu Biju Tipo 1 5kg")
    assert round(preco_por_base(36.59, arroz), 2) == 7.32
    oleo = extrair_medida("Óleo de Soja Concórdia 900ml")
    assert round(preco_por_base(7.69, oleo), 2) == 8.54
    assert preco_por_base(18.0, extrair_medida("Ovos Brancos 12 un")) is None
    assert preco_por_base(0, arroz) is None
    assert preco_por_base(10, None) is None


def test_nao_confunde_tipo_com_litro_nem_kit_ambiguo():
    assert extrair_medida("Arroz Tipo 1") is None
    assert extrair_medida("Kit Arroz 1kg + Feijão 500g") is None


def test_nome_vence_a_unidade_generica_da_vtex():
    medida = extrair_medida("Arroz Branco 1kg", "un", 1)
    assert medida.unidade == "kg"
    assert medida.quantidade == pytest.approx(1)
    granel = extrair_medida("Produto a granel", "kg", 5)
    assert granel.unidade == "kg"
    assert granel.quantidade == pytest.approx(1)
    assert granel.peca == pytest.approx(5)
    assert extrair_medida("Produto sem tamanho", "un", 1) is None


def test_ean():
    assert normalizar_ean("7893500024682") == "7893500024682"
    assert normalizar_ean("789.3500.024682") == "7893500024682"
    assert normalizar_ean("123") is None
    assert normalizar_ean("0000000000000") is None
    assert normalizar_ean(None) is None
    assert normalizar_ean("") is None
    assert normalizar_ean("78935000246821") is None  # dígito verificador errado


def test_promocao():
    assert em_promocao(7.69, 8.29) is True
    assert em_promocao(7.69, 7.69) is False
    assert em_promocao(10, 9) is False
    assert em_promocao(7.69, None) is False


def test_centavos_nao_erra_o_arredondamento():
    assert centavos(7.69) == 769
    assert centavos(8.29) == 829
    assert centavos(25.90) == 2590
    assert centavos(36.59) == 3659
    assert centavos(5.89) == 589
    assert centavos(959 / 100) == 959
    assert centavos(2675 / 100) == 2675


def test_pesavel_vtex_usa_1kg():
    m = extrair_medida("Quiabo kg", measurement_unit="kg", unit_multiplier=0.2)
    assert m is not None
    assert m.unidade == "kg"
    assert m.quantidade == 1.0
    assert round(preco_por_base(28.99, m), 2) == 28.99


def test_separador_milhar_gramas_e_ml():
    m1 = extrair_medida("Iogurte Pense Zero Batavo Morango 1,150g")
    assert m1 is not None and m1.unidade == "kg" and abs(m1.quantidade - 1.15) < 1e-4
    m2 = extrair_medida("Suco Integral Campo Largo 1.350ml")
    assert m2 is not None and m2.unidade == "l" and abs(m2.quantidade - 1.35) < 1e-4


CASOS = json.loads((Path(__file__).parent / "fixtures" / "casos_medida.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("caso", CASOS, ids=lambda c: c["nome"])
def test_casos_iguais_aos_do_app(caso):
    m = extrair_medida(caso["nome"])
    if caso["qtd"] is None:
        assert m is None
        return
    assert m.unidade == caso["un"] and m.quantidade == pytest.approx(caso["qtd"], abs=1e-4)
    for campo in ("granel", "incerta", "contagem", "caixa"):
        assert (getattr(m, campo) or None) == caso.get(campo), campo


@pytest.mark.parametrize("mult", [0.2, 1, 1.5, 3.5, 11])
@pytest.mark.parametrize("nome", ["Melancia REG kg", "Ave Fiesta Temperada Seara"])
def test_multiplicador_nao_vira_peso(nome, mult):
    m = extrair_medida(nome, "kg", mult)
    assert (m.quantidade, m.unidade, m.granel) == (1.0, "kg", True)
    assert m.peca == (mult if mult > 1 else None)

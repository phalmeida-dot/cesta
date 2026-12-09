import pytest

from collector.http import assert_api


def test_bloqueia_pagina_html_de_busca():
    with pytest.raises(RuntimeError):
        assert_api("https://www.supernovaera.com.br/busca/arroz")
    with pytest.raises(RuntimeError):
        assert_api("https://www.supernovaera.com.br/Busca")


def test_permite_a_api_de_catalogo():
    assert_api("https://www.supernovaera.com.br/api/catalog_system/pub/products/search?ft=arroz")
    assert_api("https://www.atacadao.com.br/api/checkout/pub/orderForms/simulation?sc=1")

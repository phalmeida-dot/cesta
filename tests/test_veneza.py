"""Dados de exemplo, só para teste. Não são o catálogo do app."""

from datetime import date

from collector.fontes.ofertas_manaus import COLETAR, OfertasManaus, ler_tabela_html
from collector.fontes.veneza import item_woo
from collector.sazonal import pascoa, sazonal_vencido


def _produto(**kwargs):
    base = {
        "id": 1,
        "name": "Arroz Catarinão branco 1kg",
        "permalink": "https://superveneza.com/produto/arroz/",
        "is_in_stock": True,
        "is_purchasable": True,
        "prices": {
            "price": "399",
            "regular_price": "399",
            "currency_minor_unit": 2,
        },
        "categories": [{"name": "Mercearia"}],
        "images": [{"src": "https://superveneza.com/foto.webp"}],
    }
    base.update(kwargs)
    return base


def test_descarta_preco_zero_sem_estoque_e_pascoa_vencida():
    assert item_woo(_produto(prices={"price": "0", "regular_price": "0", "currency_minor_unit": 2})) is None
    assert item_woo(_produto(is_in_stock=False)) is None
    ovo = _produto(
        name="ovo de pascoa shrek 80g",
        categories=[{"name": "Pascoa cheia de ofertas"}],
        prices={"price": "2490", "regular_price": "2490", "currency_minor_unit": 2},
    )
    assert item_woo(ovo, hoje=date(2026, 12, 9)) is None


def test_mantem_preco_valido_e_promocao():
    item = item_woo(
        _produto(
            prices={"price": "845", "regular_price": "999", "currency_minor_unit": 2},
            name="Óleo de soja Concordia 900ml",
        ),
        hoje=date(2026, 12, 9),
    )
    assert item["preco"] == 8.45
    assert item["lista"] == 9.99
    assert item["ean"] is None
    assert item["mercado"] == "veneza"
    assert item["quantidade"] == 0.9
    assert item["unidade"] == "l"


def test_pascoa_so_entra_na_epoca():
    assert sazonal_vencido("Ovo de Páscoa 80g", ["Páscoa"], date(2026, 12, 9)) is True
    domingo = pascoa(2026)
    assert sazonal_vencido("Ovo de Páscoa 80g", [], domingo) is False
    assert sazonal_vencido("Arroz branco 1kg", ["Mercearia"], date(2026, 12, 9)) is False


def test_ofertas_de_encarte_estao_desligadas_e_nao_acessam_a_rede():
    assert COLETAR is False

    class ClienteBomba:
        def get(self, *args, **kwargs):
            raise AssertionError("a fonte desligada não pode acessar a rede")

    try:
        OfertasManaus().coletar(ClienteBomba())
    except RuntimeError as erro:
        assert "desligada" in str(erro)
    else:
        raise AssertionError("a coleta desligada deveria falhar")


def test_tabela_de_encarte_e_so_estrutura_de_exemplo():
    # HTML inventado. Não é encarte de loja nenhuma.
    html = """
    <table>
      <tr><th>Produto</th><th>Preço</th></tr>
      <tr><td>Produto Exemplo 1kg</td><td>R$ 1,23</td></tr>
      <tr><td>Outro Exemplo 500ml</td><td>de R$ 10,00 por R$ 7,50</td></tr>
    </table>
    """
    linhas = ler_tabela_html(
        html,
        mercado="exemplo",
        valido_de="2026-12-09",
        valido_ate="2026-12-10",
        origem="https://exemplo.test/encarte",
    )
    assert linhas[0]["tipo"] == "encarte"
    assert linhas[0]["preco"] == 123
    assert linhas[0]["valido_ate"] == "2026-12-10"
    assert "lista" not in linhas[0]
    assert linhas[1]["preco"] == 750
    assert linhas[1]["lista"] == 1000
    assert linhas[1]["tipo"] == "encarte"

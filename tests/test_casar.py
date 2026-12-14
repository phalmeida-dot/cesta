"""Dados de exemplo, só para teste. Não são o catálogo do app."""

from collector.casar import agrupar


def item(**kwargs):
    base = {
        "fonte": "nova_era",
        "mercado": "nova_era",
        "nome": "Arroz Branco Meu Biju Tipo 1 1kg",
        "marca": "Meu Biju",
        "ean": "7893500024682",
        "preco": 5.89,
        "lista": 5.89,
        "disponivel": True,
        "url": "https://www.supernovaera.com.br/arroz/p",
        "imagem": "https://exemplo.test/a.jpg",
        "quantidade": 1,
        "unidade": "kg",
        "sku": "1",
    }
    base.update(kwargs)
    return base


def test_mesmo_ean_agrupa_mercados():
    grupos = agrupar(
        [
            item(),
            item(
                fonte="patio_gourmet",
                mercado="patio_gourmet",
                preco=5.99,
                lista=5.99,
                sku="2",
                url="https://www.patiogourmet.com.br/arroz/p",
            ),
        ]
    )
    assert len(grupos) == 1
    assert grupos[0]["id"] == "ean:7893500024682"
    assert grupos[0]["ean"] == "7893500024682"
    assert {oferta["mercado"] for oferta in grupos[0]["ofertas"]} == {"nova_era", "patio_gourmet"}
    assert grupos[0]["ofertas"][0]["preco"] == 589


def test_eans_diferentes_nao_se_misturam():
    grupos = agrupar(
        [
            item(),
            item(
                ean="7890000000000",
                nome="Arroz Outra Marca Tipo 1 1kg",
                marca="Outra",
                sku="9",
                mercado="patio_gourmet",
                fonte="patio_gourmet",
            ),
        ]
    )
    assert len(grupos) == 2
    assert {grupo["ean"] for grupo in grupos} == {"7893500024682", "7890000000000"}


def test_sem_ean_nomes_iguais_agrupam():
    grupos = agrupar(
        [
            item(ean=None, sku="a", nome="Sabonete Hidratante 90g", marca="Marca X", quantidade=0.09, unidade="kg"),
            item(
                ean=None,
                sku="b",
                fonte="patio_gourmet",
                mercado="patio_gourmet",
                nome="Sabonete Hidratante 90g",
                marca="Marca X",
                quantidade=0.09,
                unidade="kg",
            ),
        ]
    )
    assert len(grupos) == 1
    assert grupos[0]["id"].startswith("sim:")
    assert len(grupos[0]["ofertas"]) == 2


def test_sem_ean_tamanhos_diferentes_nao_agrupam():
    grupos = agrupar(
        [
            item(ean=None, sku="a", nome="Sabonete Hidratante 90g", marca="Marca X", quantidade=0.09, unidade="kg"),
            item(
                ean=None,
                sku="b",
                fonte="patio_gourmet",
                mercado="patio_gourmet",
                nome="Sabonete Hidratante 180g",
                marca="Marca X",
                quantidade=0.18,
                unidade="kg",
            ),
        ]
    )
    assert len(grupos) == 2


def test_sem_ean_marcas_diferentes_nao_agrupam():
    grupos = agrupar(
        [
            item(ean=None, sku="a", nome="Açúcar Refinado 1kg", marca="União", quantidade=1, unidade="kg"),
            item(
                ean=None,
                sku="b",
                fonte="patio_gourmet",
                mercado="patio_gourmet",
                nome="Açúcar Refinado 1kg",
                marca="Dolce",
                quantidade=1,
                unidade="kg",
            ),
        ]
    )
    assert len(grupos) == 2


def test_mesmo_ean_com_embalagens_diferentes_nao_se_mistura():
    grupos = agrupar(
        [
            item(nome="Twix 15g", ean="7890000000031", preco=1.99, quantidade=0.015, unidade="kg", sku="un"),
            item(
                nome="Twix caixa 30x15g",
                ean="7890000000031",
                preco=46.99,
                quantidade=0.45,
                unidade="kg",
                sku="cx",
                mercado="patio_gourmet",
                fonte="patio_gourmet",
            ),
        ]
    )
    assert len(grupos) == 2
    precos = sorted(oferta["preco"] for grupo in grupos for oferta in grupo["ofertas"])
    assert precos == [199, 4699]


def test_veneza_sem_ean_casa_por_nome_e_gramatura():
    grupos = agrupar(
        [
            item(
                nome="Arroz Branco 1kg",
                marca="Catarinão",
                ean="7890000000017",
                quantidade=1,
                unidade="kg",
                sku="cat",
            ),
            item(
                fonte="veneza",
                mercado="veneza",
                nome="Arroz Catarinão Branco 1kg",
                marca="",
                ean=None,
                preco=3.99,
                lista=3.99,
                sku="vz",
                quantidade=1,
                unidade="kg",
            ),
            item(
                nome="Arroz Integral Tio João 1kg",
                marca="Tio João",
                ean="7890000000024",
                sku="tj",
            ),
        ]
    )
    catarinao = next(grupo for grupo in grupos if grupo.get("ean") == "7890000000017")
    assert {oferta["mercado"] for oferta in catarinao["ofertas"]} == {"nova_era", "veneza"}
    assert all(grupo.get("ean") != "7890000000017" or "veneza" in {o["mercado"] for o in grupo["ofertas"]} for grupo in grupos)
    integral = next(grupo for grupo in grupos if grupo.get("ean") == "7890000000024")
    assert all(oferta["mercado"] != "veneza" for oferta in integral["ofertas"])


def test_sem_ean_encaixa_no_grupo_do_mesmo_produto():
    grupos = agrupar(
        [
            item(),
            item(
                ean=None,
                sku="x",
                fonte="patio_gourmet",
                mercado="patio_gourmet",
                preco=5.99,
                nome="Arroz Branco Meu Biju Tipo 1 Pacote 1kg",
            ),
        ]
    )
    assert len(grupos) == 1
    assert grupos[0]["ean"] == "7893500024682"
    assert len(grupos[0]["ofertas"]) == 2


def test_promocao_guarda_preco_de_lista_em_centavos():
    grupos = agrupar([item(preco=7.69, lista=8.29, nome="Óleo de Soja Concórdia 900ml", quantidade=0.9, unidade="l")])
    oferta = grupos[0]["ofertas"][0]
    assert oferta["preco"] == 769
    assert oferta["lista"] == 829


def test_sem_promocao_nao_repete_a_lista():
    oferta = agrupar([item()])[0]["ofertas"][0]
    assert "lista" not in oferta


def test_indisponivel_fica_de_fora_e_duplicata_fica_com_o_menor_preco():
    grupos = agrupar(
        [
            item(preco=5.89, sku="1"),
            item(preco=5.10, sku="2"),
            item(disponivel=False, fonte="patio_gourmet", mercado="patio_gourmet", sku="3"),
        ]
    )
    assert len(grupos) == 1
    assert len(grupos[0]["ofertas"]) == 1
    assert grupos[0]["ofertas"][0]["preco"] == 510

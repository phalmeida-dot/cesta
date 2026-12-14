"""A resposta de exemplo abaixo imita o formato da API. Não é o cache publicado."""

from collector.composicao import ficha_de_resposta, pendentes


def test_ficha_traduz_alergenos_nota_e_tabela():
    ficha = ficha_de_resposta(
        {
            "status": 1,
            "product": {
                "product_name": "Chocolate EXEMPLO",
                "ingredients_text_pt": "açúcar, leite, cacau",
                "allergens_tags": ["en:milk", "en:gluten"],
                "nutriscore_grade": "e",
                "nova_group": 4,
                "nutriments": {"energy-kcal_100g": 530, "sugars_100g": 50.2, "fat_100g": "x"},
            },
        }
    )
    assert ficha["ingredientes"] == "açúcar, leite, cacau"
    assert ficha["alergenos"] == ["leite", "glúten"]
    assert ficha["nutriscore"] == "e"
    assert ficha["nova"] == 4
    assert ficha["tabela"]["kcal"] == 530
    assert ficha["tabela"]["acucar"] == 50.2
    assert "gordura" not in ficha["tabela"]


def test_produto_ausente_nao_vira_ficha():
    assert ficha_de_resposta({"status": 0, "product": {}}) is None
    assert ficha_de_resposta({"status": 1, "product": {"nutriscore_grade": "unknown"}}) is None


def test_so_busca_ean_que_ainda_nao_esta_no_cache():
    cache = {"itens": {"11111111": None, "22222222": {"nome": "Já tenho"}}}
    assert pendentes(["11111111", "22222222", "33333333", "44444444"], cache, 1) == ["33333333"]

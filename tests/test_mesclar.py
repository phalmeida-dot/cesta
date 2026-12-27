"""Dados de exemplo, só para teste. Não são o catálogo do app."""

from collector.mesclar import Coleta, classificar, mesclar


def _ean(i):
    corpo = f"789000000{i:03d}"
    soma = sum(int(c) * (3 if p % 2 else 1) for p, c in enumerate(corpo))
    return corpo + str(-soma % 10)


def _anterior():
    return {
        "versao": 1,
        "gerado_em": "2026-12-08T06:00:00-04:00",
        "fontes": {
            "atacadao": {
                "status": "ok",
                "itens": 1,
                "coletado_em": "2026-12-08T06:00:00-04:00",
                "erro": None,
                "mantido": False,
            }
        },
        "produtos": [
            {
                "id": "ean:7896401184080",
                "nome": "Arroz Bulnez Agulhinha Tipo 1 5kg",
                "marca": "Bulnez",
                "ean": "7896401184080",
                "quantidade": 5,
                "unidade": "kg",
                "ofertas": [
                    {
                        "mercado": "atacadao_japiim",
                        "fonte": "atacadao",
                        "preco": 2590,
                        "url": "https://www.atacadao.com.br/arroz/p",
                    }
                ],
            }
        ],
    }


def test_falha_mantem_a_coleta_anterior_sem_zerar():
    documento = mesclar(
        _anterior(),
        [
            Coleta(
                "nova_era",
                "ok",
                [
                    {
                        "fonte": "nova_era",
                        "mercado": "nova_era",
                        "nome": "Arroz Branco Meu Biju Tipo 1 1kg",
                        "marca": "Meu Biju",
                        "ean": "7893500024682",
                        "preco": 5.89,
                        "lista": 5.89,
                        "disponivel": True,
                        "url": "https://www.supernovaera.com.br/arroz/p",
                        "imagem": "",
                        "quantidade": 1,
                        "unidade": "kg",
                        "sku": "10",
                    }
                ],
            ),
            Coleta("atacadao", "falhou", [], erro="timeout"),
        ],
        "2026-12-09T06:00:00-04:00",
    )
    assert documento["fontes"]["atacadao"]["status"] == "falhou"
    assert documento["fontes"]["atacadao"]["mantido"] is True
    assert documento["fontes"]["atacadao"]["coletado_em"] == "2026-12-08T06:00:00-04:00"
    assert documento["fontes"]["atacadao"]["itens"] == 1
    arroz = next(p for p in documento["produtos"] if p["ean"] == "7896401184080")
    assert arroz["ofertas"][0]["preco"] == 2590
    assert any(p["ean"] == "7893500024682" for p in documento["produtos"])


def test_sucesso_substitui_o_preco_antigo():
    documento = mesclar(
        _anterior(),
        [
            Coleta(
                "atacadao",
                "ok",
                [
                    {
                        "fonte": "atacadao",
                        "mercado": "atacadao_japiim",
                        "nome": "Arroz Bulnez Agulhinha Tipo 1 5kg",
                        "marca": "Bulnez",
                        "ean": "7896401184080",
                        "preco": 24.50,
                        "lista": 24.50,
                        "disponivel": True,
                        "url": "https://www.atacadao.com.br/arroz/p",
                        "imagem": "",
                        "quantidade": 5,
                        "unidade": "kg",
                        "sku": "63415",
                    }
                ],
            )
        ],
        "2026-12-09T06:00:00-04:00",
    )
    assert documento["fontes"]["atacadao"]["status"] == "ok"
    assert documento["fontes"]["atacadao"]["mantido"] is False
    assert documento["fontes"]["atacadao"]["coletado_em"] == "2026-12-09T06:00:00-04:00"
    arroz = next(p for p in documento["produtos"] if p["ean"] == "7896401184080")
    assert arroz["ofertas"][0]["preco"] == 2450


def test_coleta_vazia_nao_zera():
    coleta = classificar(Coleta("nova_era", "ok", []))
    assert coleta.status == "falhou"
    documento = mesclar(_anterior(), [coleta], "2026-12-09T06:00:00-04:00")
    assert documento["fontes"]["atacadao"]["status"] == "ok"
    assert documento["fontes"]["atacadao"]["coletado_em"] == "2026-12-08T06:00:00-04:00"
    assert any(p["ean"] == "7896401184080" for p in documento["produtos"])


def test_documento_nao_inventa_mercado_sem_fonte():
    documento = mesclar(None, [], "2026-12-09T06:00:00-04:00")
    ids = {m["id"] for m in documento["sem_coleta"]}
    assert {"carrefour", "db", "coema", "baratao"} <= ids
    assert "assai" not in ids  # o Assaí agora entra pelos encartes do site
    assert documento["produtos"] == []


def test_coleta_parcial_preserva_itens_ausentes():
    antigos = [
        {
            "id": f"ean:{_ean(i)}",
            "nome": f"Produto {i} 1kg",
            "marca": "Teste",
            "ean": _ean(i),
            "quantidade": 1.0,
            "unidade": "kg",
            "ofertas": [{"fonte": "nova_era", "mercado": "nova_era", "preco": 1000 + i, "url": "https://ex", "sku": f"s{i}"}],
        }
        for i in range(60)
    ]
    anterior = {"produtos": antigos, "fontes": {"nova_era": {"status": "ok", "coletado_em": "2026-12-19T05:00:00-04:00"}}}
    parcial = [
        {
            "fonte": "nova_era",
            "mercado": "nova_era",
            "nome": f"Produto {i} 1kg",
            "marca": "Teste",
            "ean": _ean(i),
            "preco": 10.50,
            "lista": 10.50,
            "disponivel": True,
            "url": "https://ex",
            "imagem": "",
            "quantidade": 1.0,
            "unidade": "kg",
            "sku": f"s{i}",
        }
        for i in range(10)
    ]
    doc = mesclar(anterior, [Coleta("nova_era", "ok", parcial)], "2026-12-20T05:00:00-04:00")
    assert doc["fontes"]["nova_era"]["status"] == "parcial"
    assert doc["fontes"]["nova_era"]["mantido"] is True
    assert doc["total_produtos"] == 60

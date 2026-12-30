import json
from pathlib import Path

import pytest

from collector.encartes.bot_fila import ingerir, listar, salvar
from collector.encartes.esquema import carregar, hoje_manaus, mesclar


def preparar(tmp_path):
    hoje = hoje_manaus().isoformat()
    salvar(tmp_path / "fila" / "abc.json", {
        "id": "abc", "data": hoje, "rede": "Atacadão", "unidades": ["Atacadão Japiim"],
        "origem": "whatsapp", "texto": "legenda privada", "selos": ["WhatsApp", "Próx. vencimento"],
        "midia": ["C:/privado/foto.jpg"], "status": "pendente",
    })
    return hoje


def test_bot_ingesta_somente_dados_conferidos_e_preserva_na_coleta(tmp_path):
    hoje = preparar(tmp_path)
    saida = tmp_path / "saida.json"
    leitura = {"conferido": False, "de": hoje, "ate": hoje, "ofertas": [{"produto": "Leite em pó 400g", "preco": 1100}]}
    with pytest.raises(ValueError):
        ingerir(tmp_path, "abc", leitura, saida)
    assert len(listar(tmp_path)) == 1
    leitura["conferido"] = True
    assert ingerir(tmp_path, "abc", leitura, saida) == (1, 0)
    assert listar(tmp_path) == []
    doc = carregar(saida)
    texto = json.dumps(doc, ensure_ascii=False)
    assert "legenda privada" not in texto and "privado" not in texto
    novo = mesclar(doc, {"assai": [], "nova_era": [], "db": []}, {
        "assai": {"status": "ok"}, "nova_era": {"status": "ok"}, "db": {"status": "ok"},
    }, hoje_manaus())
    assert [(o["rede"], o["preco"]) for o in novo["ofertas"]] == [("Atacadão", 1100)]
    with pytest.raises(ValueError):
        ingerir(tmp_path, "abc", leitura, saida)


def test_bot_recusa_telefone_e_preco_ambiguo(tmp_path):
    preparar(tmp_path)
    for oferta in [
        {"produto": "Leite", "preco": 11.0},
        {"produto": "Leite contato 92985875287", "preco": 1100},
    ]:
        with pytest.raises(ValueError):
            ingerir(tmp_path, "abc", {"conferido": True, "ofertas": [oferta]}, tmp_path / "saida.json")
    assert len(listar(tmp_path)) == 1


def test_gemma_desativado():
    from collector.encartes.__main__ import executar

    with pytest.raises(SystemExit) as e:
        executar(["--visao"])
    assert e.value.code == 2

"""Assaí: filtro de lojas de Manaus, leitura de preços do encarte e fallback em erro."""

import json
from datetime import date
from pathlib import Path

import pytest

from collector.assai_catalogo import integrar, produtos_assai
from collector.fontes.assai import Assai, atualizar, encartes_vigentes, limpar_nome, medida_do_nome

FIXTURES = Path(__file__).parent / "fixtures"

DOC = {
    "lojas": [
        {"loja_id": 210, "name": "Assaí Manaus Torquato", "city_id": 130},
        {"loja_id": 146, "name": "Assaí Manaus II", "city_id": 130},
        {"loja_id": 122, "name": "Assaí Manaus Grande Circular", "city_id": 130},
        {"loja_id": 220, "name": "Assaí Manaus Bola da Suframa", "city_id": 130},
        {"loja_id": 1, "name": "Assaí Ponta Negra", "city_id": 154},
    ],
    "ofertas": [
        {
            "id_oferta": "1-602",
            "start_date": "18/12/2026",
            "end_date": "20/12/2026",
            "lojas": [{"loja_id": 210}, {"loja_id": 146}, {"loja_id": 122}, {"loja_id": 220}],
            "images": [{"url": "https://exemplo/1.jpeg"}],
        },
        {
            "id_oferta": "2-100",
            "start_date": "18/12/2026",
            "end_date": "20/12/2026",
            "lojas": [{"loja_id": 1}],
            "images": [{"url": "https://exemplo/2.jpeg"}],
        },
        {
            "id_oferta": "3-602",
            "start_date": "10/12/2026",
            "end_date": "17/12/2026",
            "lojas": [{"loja_id": 210}],
            "images": [{"url": "https://exemplo/3.jpeg"}],
        },
        {
            "nid": "9",
            "title": "PREÇOS VÁLIDOS PARA AS LOJAS DE MANAUS DE 14/12/2026 A 23/12/2026",
            "start_date": "14/12/2026",
            "end_date": "23/12/2026",
            "images": [{"url": "/sites/default/files/ype.jpeg"}],
            "origem": "site",
        },
        {
            "nid": "10",
            "title": "PREÇOS VÁLIDOS PARA AS LOJAS DE BELÉM",
            "start_date": "14/12/2026",
            "end_date": "23/12/2026",
            "images": [{"url": "/sites/default/files/belem.jpeg"}],
        },
    ],
}


def test_so_encartes_vigentes_das_lojas_de_manaus():
    vigentes = encartes_vigentes(DOC, date(2026, 12, 20))
    assert [e["id"] for e in vigentes] == ["1-602", "9"]
    assert vigentes[0]["lojas"] == [
        "Assaí Manaus Grande Circular",
        "Assaí Manaus II",
        "Assaí Manaus Torquato",
        "Assaí Manaus Bola da Suframa",
    ]
    assert vigentes[1]["imagens"] == ["https://www.assai.com.br/sites/default/files/ype.jpeg"]
    assert encartes_vigentes(DOC, date(2026, 12, 24)) == []


def test_nomes_e_medidas():
    assert limpar_nome("VERSE VERSE ESPUMANTE VERSEBRANCOOU ROSEMOSCATEL") == "VERSE ESPUMANTE VERSEBRANCOOU ROSEMOSCATEL"
    assert limpar_nome("PERNIL PERNILSUINO CONGELADOAURORA") == "PERNILSUINO CONGELADOAURORA"
    assert medida_do_nome("ALHOAGRANEL", "kg") == (1.0, "kg")
    assert medida_do_nome("MACARRAO SPAGHETTIBONSABOR PACOYE400G", "cada") == (0.4, "kg")
    assert medida_do_nome("OVOS BRANCOS BANDEJA COM 30 UNIDADES", "cada")[1] in ("un", None)


def _assai_doc(canal="encarte", ate="2026-12-20"):
    return {
        "status": "ok",
        "gerado_em": "2026-12-20T10:00:00-04:00",
        "ofertas": [
            {"nome": "ARROZBRANCO TIPO1BRILHANTE PACOTE 1KG", "preco": 459, "canal": canal, "venda": "cada",
             "quantidade": 1.0, "unidade": "kg", "encarte": "1-602", "valido_de": "2026-12-18", "valido_ate": ate,
             "imagem": "https://exemplo/1.jpeg"},
            {"nome": "PAPEL-ALUMINIO PRATSY", "preco": 299, "canal": "app", "venda": "cada", "encarte": "1-602",
             "valido_de": "2026-12-18", "valido_ate": ate, "imagem": "https://exemplo/1.jpeg"},
        ],
    }


def test_produtos_assai_separa_encarte_e_app_e_descarta_vencido():
    produtos = produtos_assai(_assai_doc(), date(2026, 12, 20))
    assert [p["ofertas"][0]["mercado"] for p in produtos] == ["assai", "assai_app"]
    assert produtos[1]["ofertas"][0]["canal"] == "app"
    assert all(p["id"].startswith("assai:") for p in produtos)
    assert produtos_assai(_assai_doc(), date(2026, 12, 21)) == []


def test_integrar_remove_ocr_antigo_sem_duplicar(tmp_path):
    caminho = tmp_path / "assai.json"
    caminho.write_text(json.dumps(_assai_doc()), encoding="utf-8")
    produto_outro = {"id": "x", "nome": "Arroz", "ofertas": [{"mercado": "veneza", "fonte": "veneza", "preco": 500}]}
    antigos = produtos_assai(_assai_doc(), date(2026, 12, 20))
    documento = {"produtos": [produto_outro, *antigos], "fontes": {}}
    integrar(documento, caminho, "2026-12-20T12:00:00-04:00", coletar=False)
    integrar(documento, caminho, "2026-12-20T12:00:00-04:00", coletar=False)
    assert [p["id"] for p in documento["produtos"]] == ["x"]
    assert documento["assai"]["ofertas_encarte"] == 0
    assert documento["assai"]["ofertas_app"] == 0
    assert documento["fontes"]["assai"]["itens"] == 0


class _Falha(Assai):
    def coletar(self):
        raise RuntimeError("HTTP 403 em ofertas_assai.json")


def test_falha_nao_mantem_ocr_antigo(tmp_path):
    caminho = tmp_path / "assai.json"
    caminho.write_text(json.dumps(_assai_doc()), encoding="utf-8")
    resultado = atualizar(caminho, date(2026, 12, 20), coletor=_Falha())
    assert resultado["status"] == "falhou" and resultado["mantido"] is False
    assert resultado["ofertas"] == []
    assert "403" in resultado["erro"]


def test_fallback_sem_coleta_anterior_nao_inventa_preco(tmp_path):
    caminho = tmp_path / "assai.json"
    resultado = atualizar(caminho, date(2026, 12, 20), coletor=_Falha())
    assert resultado["status"] == "falhou"
    assert resultado["ofertas"] == []
    documento = {"produtos": [], "fontes": {}}
    integrar(documento, caminho, "2026-12-20T12:00:00-04:00", coletar=False)
    assert documento["produtos"] == []
    assert documento["assai"]["status"] == "falhou"


def test_fallback_descarta_coleta_vencida(tmp_path):
    caminho = tmp_path / "assai.json"
    caminho.write_text(json.dumps(_assai_doc(ate="2026-12-19")), encoding="utf-8")
    resultado = atualizar(caminho, date(2026, 12, 20), coletor=_Falha())
    assert resultado["ofertas"] == []


def test_coleta_legada_so_registra_encartes_sem_ocr(tmp_path):
    class Resposta:
        status_code = 200
        content = b""

        def json(self):
            return DOC

    class Sessao:
        def __init__(self):
            self.urls = []

        def get(self, url, **_):
            self.urls.append(url)
            assert "ofertas_assai.json" in url
            return Resposta()

    sessao = Sessao()
    caminho = tmp_path / "assai.json"
    caminho.write_text(json.dumps(_assai_doc()), encoding="utf-8")
    doc = atualizar(caminho, date(2026, 12, 20), coletor=Assai(caminho, date(2026, 12, 20), sessao))
    assert len(sessao.urls) == 1
    assert doc["ofertas"] == []
    assert len(doc["encartes"]) == 2
    assert doc["paginas_lidas"] == 0


def test_mesclagem_remove_ocr_e_preserva_bot():
    from collector.encartes.esquema import mesclar, oferta_publica

    hoje = date(2026, 12, 20)
    base = {"rede": "Assaí", "unidades": ["Assaí Manaus Torquato"], "produto": "Arroz branco 1kg",
            "preco": 459, "validade": {"de": "2026-12-20", "ate": "2026-12-21"}, "canal": "encarte"}
    antigo = oferta_publica(dict(base, fonte="assai"), hoje)
    bot = oferta_publica(dict(base, produto="Feijão carioca 1kg", preco=799, fonte="bot"), hoje)
    doc = mesclar({"ofertas": [antigo, bot]}, {"assai": []}, {"assai": {"status": "falhou"}}, hoje)
    assert [o["fonte"] for o in doc["ofertas"]] == ["bot"]


def test_imagens_vao_para_fila_privada_sem_duplicar(tmp_path):
    from collector.encartes.bot_fila import listar, salvar_pendentes

    imagem = b"imagem de teste"
    item = {"pagina": 1, "url": "https://exemplo/1.jpeg", "bytes": imagem,
            "unidades": ["Assaí Manaus Torquato"], "de": "2026-12-20", "ate": "2026-12-21"}
    assert len(salvar_pendentes(tmp_path, "assai", [item])) == 1
    assert salvar_pendentes(tmp_path, "assai", [item]) == []
    assert len(salvar_pendentes(tmp_path, "nova_era", [item])) == 1
    fila = listar(tmp_path)
    assert {j["rede"] for j in fila} == {"Assaí", "Nova Era"}
    assert all(Path(j["midia"][0]).read_bytes() == imagem for j in fila)

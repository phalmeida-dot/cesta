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


def test_integrar_no_catalogo_sem_duplicar(tmp_path):
    caminho = tmp_path / "assai.json"
    caminho.write_text(json.dumps(_assai_doc()), encoding="utf-8")
    documento = {"produtos": [{"id": "x", "nome": "Arroz", "ofertas": [{"mercado": "veneza", "fonte": "veneza", "preco": 500}]}], "fontes": {}}
    integrar(documento, caminho, "2026-12-20T12:00:00-04:00", coletar=False)
    integrar(documento, caminho, "2026-12-20T12:00:00-04:00", coletar=False)
    assai = [p for p in documento["produtos"] if p.get("assai")]
    assert len(assai) == 2
    assert documento["assai"]["ofertas_encarte"] == 1
    assert documento["assai"]["ofertas_app"] == 1
    assert documento["fontes"]["assai"]["itens"] == 2
    assert any(p["id"] == "x" for p in documento["produtos"])


class _Falha(Assai):
    def coletar(self):
        raise RuntimeError("HTTP 403 em ofertas_assai.json")


def test_fallback_mantem_coleta_vigente(tmp_path):
    caminho = tmp_path / "assai.json"
    caminho.write_text(json.dumps(_assai_doc()), encoding="utf-8")
    resultado = atualizar(caminho, date(2026, 12, 20), coletor=_Falha())
    assert resultado["status"] == "falhou" and resultado["mantido"] is True
    assert len(resultado["ofertas"]) == 2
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


def _imagem():
    pytest.importorskip("cv2")
    pytest.importorskip("numpy")
    caminho = FIXTURES / "assai_encarte_exemplo.jpeg"
    if not caminho.exists():
        pytest.skip("fixture do encarte ausente")
    from collector import assai_encarte

    return assai_encarte, assai_encarte.abrir_imagem(caminho.read_bytes())


def test_leitura_de_precos_do_encarte_real():
    leitor, im = _imagem()
    precos = leitor.achar_precos(im)
    digitos = leitor.LeitorDigitos()
    lidos = [digitos.ler_preco(p) for p in precos]
    # Página 2 do encarte 178637-602 (Manaus, 18 a 20/12/2026), conferida visualmente.
    esperados = {5990, 1990, 1299, 589, 2690, 1689, 759, 1279, 429, 369, 3590, 3290, 1595, 749, 4250,
                 149, 1690, 899, 185, 329, 459, 33990}
    aceitos = {v for v in lidos if v is not None}
    assert esperados <= aceitos
    # 449,90 do micro-ondas tem dois dígitos grudados: é descartado, nunca vira 49,90 ou 9,90.
    assert None in lidos
    assert 4990 not in aceitos or 44990 in aceitos
    assert len(aceitos - esperados - {44990}) == 0


def test_digito_desconhecido_nao_e_aceito():
    leitor, _ = _imagem()
    import numpy as np

    digitos = leitor.LeitorDigitos()
    d, _, _ = digitos.ler(np.ones((40, 32), dtype=np.float32))
    assert d is None


def test_erro_por_pagina_guarda_so_o_tipo(tmp_path, monkeypatch):
    from collector.fontes import assai as modulo

    class Resposta:
        def __init__(self, codigo, doc=None):
            self.status_code, self._doc, self.content = codigo, doc, b""

        def json(self):
            return self._doc

    class Sessao:
        def get(self, url, **_):
            return Resposta(200, {"ofertas": []}) if "ofertas_assai.json" in url else Resposta(403)

    encarte = {"id": "1-602", "imagens": ["https://img.exemplo/segredo-1.jpeg", "https://img.exemplo/segredo-2.jpeg"], "valido_de": "2026-12-26", "valido_ate": "2026-12-29", "lojas": []}
    monkeypatch.setattr(modulo, "encartes_vigentes", lambda doc, hoje: [encarte])
    monkeypatch.setattr(modulo, "lojas_manaus", lambda doc: {})
    monkeypatch.setattr(modulo, "PAUSA_ROBOTS", 0)
    pytest.importorskip("cv2")
    doc = atualizar(tmp_path / "assai.json", date(2026, 12, 27), coletor=Assai(tmp_path / "assai.json", date(2026, 12, 27), Sessao()))
    assert doc["status"] == "parcial" and doc["aviso"] == "0 de 2 páginas do encarte lidas. Motivo: HTTP 403."
    assert doc["erros"] == [{"encarte": "1-602", "pagina": 1, "tipo": "HTTP 403"}, {"encarte": "1-602", "pagina": 2, "tipo": "HTTP 403"}]
    assert "segredo" not in json.dumps(doc["erros"]) + str(doc["aviso"])

import datetime as dt
import json

from scripts.alertas_coleta import planejar, situacao, somar

AGORA = dt.datetime(2026, 12, 27, 6, 0, tzinfo=dt.timezone(dt.timedelta(hours=-4)))


def test_um_alerta_por_fonte_atualizado_e_fechado():
    estado = {"nova_era": "falhou: x", "veneza": "", "assai": "parcial: 3 de 5 páginas", "amazon": ""}
    abertas = {"nova_era": [9, 4], "veneza": [7]}
    assert [(a, f, n) for a, f, n, _ in planejar(estado, abertas)] == [
        ("atualizar", "nova_era", 4), ("fechar", "nova_era", 9), ("fechar", "veneza", 7), ("criar", "assai", None),
    ]


def test_situacao_aponta_parcial_e_arquivo_parado(tmp_path):
    def gravar(nome, dados):
        (tmp_path / nome).write_text(json.dumps(dados), encoding="utf-8")

    gravar("precos.json", {"fontes": {"nova_era": {"status": "ok"}, "veneza": {"status": "parcial", "aviso": "2 páginas falharam"}}})
    gravar("amazon.json", {"gerado_em": "2026-12-26T07:00:00-04:00"})
    gravar("buscapreco.json", {"gerado_em": "2026-12-20T07:00:00-04:00"})
    estado = situacao(tmp_path, AGORA)
    assert estado["nova_era"] == "" and estado["amazon"] == "" and estado["catalogo"] == ""
    assert "2 páginas" in estado["veneza"]
    assert "há 6 dias" in estado["buscapreco"]
    assert "ausente" in estado["sefaz_aberto"]


def test_dados_abertos_avisam_quando_uma_semana_nao_chega(tmp_path):
    (tmp_path / "precos.json").write_text('{"fontes": {}}', encoding="utf-8")

    def com_nota(dia):
        # gerado_em de hoje não esconde nota velha
        doc = {"gerado_em": AGORA.isoformat(), "p": [["ARROZ", "1", [[0, 5.0, "2026-12-01"], [1, 5.0, dia]]]]}
        (tmp_path / "sefaz_aberto.json").write_text(json.dumps(doc), encoding="utf-8")
        return situacao(tmp_path, AGORA)["sefaz_aberto"]

    assert com_nota("2026-12-13") == ""
    assert "15 dias" in com_nota("2026-12-12")
    (tmp_path / "sefaz_aberto.json").write_text('{"p": []}', encoding="utf-8")
    assert "sem data" in situacao(tmp_path, AGORA)["sefaz_aberto"]


def test_falha_do_dia_entra_no_alerta_da_propria_fonte():
    estado = {"sefaz_aberto": "", "amazon": ""}
    somar(estado, "sefaz_aberto", "")
    assert estado["sefaz_aberto"] == ""
    somar(estado, "sefaz_aberto", "o download falhou")
    assert estado == {"sefaz_aberto": "o download falhou", "amazon": ""}
    somar(estado, "sefaz_aberto", "a página não abriu")
    assert estado["sefaz_aberto"] == "a página não abriu; o download falhou"

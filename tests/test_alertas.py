import datetime as dt
import json
from pathlib import Path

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


def test_busca_preco_conta_da_nota_mais_nova_e_nao_do_arquivo(tmp_path):
    (tmp_path / "precos.json").write_text('{"fontes": {"nova_era": {"status": "ok", "aviso": "A fonte trouxe 80 preços, 20% menos que na coleta anterior (100)."}}}', encoding="utf-8")

    def com(ha):
        doc = {"gerado_em": "2026-12-27T05:00:00-04:00", "itens": [{"busca": "arroz", "resultados": [{"ha": "Há 11 dia(s)"}, {"ha": ha}]}]}
        (tmp_path / "buscapreco.json").write_text(json.dumps(doc), encoding="utf-8")
        return situacao(tmp_path, AGORA)

    estado = com("Há 6 dia(s) 9 hora(s)")
    assert "20/12/2026" in estado["buscapreco"] and "há 7 dias" in estado["buscapreco"]
    assert com("Há 1 dia(s) 2 hora(s)")["buscapreco"] == ""
    assert "20% menos" in estado["nova_era"]


def test_alerta_fora_do_ar_nao_impede_a_publicacao():
    fluxo = (Path(__file__).resolve().parent.parent / ".github/workflows/coleta.yml").read_text(encoding="utf-8")
    etapa = fluxo.split("- name: Alertas por fonte", 1)[1].split("publicar:", 1)[0]
    assert "continue-on-error: true" in etapa

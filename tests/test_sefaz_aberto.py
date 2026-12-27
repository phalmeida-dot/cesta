"""Atualização semanal dos dados abertos da SEFAZ: escolha do arquivo e arquivo anterior mantido em falha."""
import datetime as dt
import io
import json
import zipfile

import pytest

from scripts import atualizar_sefaz_aberto as at
from scripts import gerar_sefaz_aberto as gera

HOJE = dt.date(2026, 12, 29)
NOVO = "busca-precos-2026-12-28.zip"
PAGINA = "".join(f'<strong>busca-precos-{d}.zip</strong><a href="/dados-abertos/download;jsessionid=X?arquivo=busca-precos-{d}.zip">' for d in ("2026-12-14", "2026-12-28", "2026-12-21"))
CABECALHO = "descricao_prod;cod_prod;cod_gtin;ultimo_valor;ultima_data;qt_ocorrencias;razao_social;ind_servico;municipio;nm_bairro;tx_endereco;ponto_y;ponto_x\n"
EANS = ("7893500024682", "7896423421118")


def linhas(dias=("2026-12-21", "2026-12-24", "2026-12-26", "2026-12-27"), eans=EANS):
    return "".join(
        f"ARROZ {i};1;{ean};{10 + n}.5;{dia}T10:00:00-04:00;1;MERCADO {n};0;MANAUS;CENTRO;RUA {n}, NRO {n}, CENTRO, MANAUS-AM;0;0\n"
        for i, ean in enumerate(eans) for n, dia in enumerate(dias)
    )


def zipar(caminho, texto, nome="busca-precos.csv"):
    with zipfile.ZipFile(caminho, "w", zipfile.ZIP_STORED) as z:
        z.writestr(nome, texto)


def anterior(arquivo="busca-precos-2026-12-21.zip", dia="2026-12-20", produtos=2, lojas=4):
    return {"arquivo": arquivo, "l": [[f"MERCADO {i}", ""] for i in range(lojas)], "p": [["ARROZ", "1", [[0, 9.0, dia]]]] * produtos}


@pytest.fixture
def destino(tmp_path, monkeypatch):
    monkeypatch.setattr(gera, "MIN_PRODUTOS", 1)
    monkeypatch.setattr(gera, "MIN_LOJAS_NO_ARQUIVO", 1)
    caminho = tmp_path / "sefaz_aberto.json"
    caminho.write_text(json.dumps(anterior()), encoding="utf-8")
    return caminho


def rodar(destino, texto=None, pagina=PAGINA, obter=None):
    return at.atualizar(destino, HOJE, lambda: pagina, obter or (lambda nome, caminho: zipar(caminho, CABECALHO + (linhas() if texto is None else texto))))


def test_escolhe_o_mais_novo_em_qualquer_ordem():
    assert at.mais_novo(PAGINA, HOJE) == NOVO
    assert at.mais_novo("busca-precos-2026-12-28.zip busca-precos-2027-01-04.zip", dt.date(2027, 1, 5)) == "busca-precos-2027-01-04.zip"


def test_ignora_nome_estranho_data_impossivel_e_data_futura():
    pagina = "busca-precos-2026-13-45.zip busca-precos-2062-12-21.zip busca-precos-2026-12-21.zip.exe x-busca-precos-2026.zip"
    assert at.mais_novo(pagina, HOJE) == "busca-precos-2026-12-21.zip"
    assert at.mais_novo("<html>em manutenção</html>", HOJE) is None


def test_semana_nova_troca_o_arquivo_com_as_datas_das_notas(destino):
    assert "atualizado" in rodar(destino)
    doc = json.loads(destino.read_text(encoding="utf-8"))
    assert doc["arquivo"] == NOVO and doc["periodo"] == "21/12/2026 a 27/12/2026"
    assert len(doc["p"]) == 2 and len(doc["l"]) == 4
    assert [o[1:] for o in doc["p"][0][2]] == [[13.5, "2026-12-27"], [12.5, "2026-12-26"], [11.5, "2026-12-24"], [10.5, "2026-12-21"]]
    assert [f.name for f in destino.parent.iterdir()] == ["sefaz_aberto.json"]


@pytest.mark.parametrize("gravado", ["busca-precos-2026-12-28.zip", "busca-precos-2027-01-04.zip"])
def test_sem_semana_nova_nao_baixa_nem_altera(destino, gravado):
    destino.write_text(json.dumps(anterior(gravado)), encoding="utf-8")
    antes = destino.read_bytes()

    def nao_baixe(*_):
        raise AssertionError("não devia baixar")

    assert "sem semana nova" in rodar(destino, obter=nao_baixe)
    assert destino.read_bytes() == antes


def _download_falha(nome, caminho):
    raise at.Falha("curl: (28) tempo esgotado")


def _pela_metade(nome, caminho):
    zipar(caminho, CABECALHO + linhas())
    caminho.write_bytes(caminho.read_bytes()[:-60])


def _corrompido(nome, caminho):
    zipar(caminho, CABECALHO + linhas())
    caminho.write_bytes(caminho.read_bytes().replace(b"ARROZ 1", b"ARROZ 9", 1))


@pytest.mark.parametrize("caso, motivo", [
    ({"pagina": "<html></html>"}, "não lista"),
    ({"obter": _download_falha}, "tempo esgotado"),
    ({"obter": lambda nome, caminho: caminho.write_text("<html>erro</html>")}, "recusado"),
    ({"obter": _pela_metade}, "recusado"),
    ({"obter": _corrompido}, "recusado"),
    ({"obter": lambda nome, caminho: zipar(caminho, "nada", "leia-me.txt")}, "um CSV"),
    ({"texto": ""}, "pequeno demais"),
    ({"texto": linhas(eans=EANS[:1])}, "só 1 produtos"),
    ({"texto": linhas(dias=("2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"))}, "mais novas"),
    ({"texto": linhas(dias=("2026-12-25", "2026-12-26", "2026-12-27", "2027-01-09"))}, "fora do período"),
    ({"texto": linhas(dias=("2026-11-02", "2026-12-25", "2026-12-26", "2026-12-27"))}, "fora do período"),
])
def test_falha_mantem_o_arquivo_anterior(destino, caso, motivo):
    antes = destino.read_bytes()
    with pytest.raises(at.Falha, match=motivo):
        rodar(destino, **caso)
    assert destino.read_bytes() == antes
    assert [f.name for f in destino.parent.iterdir()] == ["sefaz_aberto.json"]


def test_csv_com_outras_colunas_e_recusado():
    with pytest.raises(ValueError, match="cod_gtin"):
        gera.gerar(io.StringIO("descricao_prod;preco\nARROZ;1\n"), NOVO)


def test_gravacao_interrompida_nao_estraga_o_anterior(destino):
    antes = destino.read_bytes()
    with pytest.raises(TypeError):
        gera.gravar({"p": [object()]}, destino)
    assert destino.read_bytes() == antes
    assert [f.name for f in destino.parent.iterdir()] == ["sefaz_aberto.json"]


def test_motivo_da_falha_vai_para_o_github(destino, tmp_path, monkeypatch):
    saida = tmp_path / "saida.txt"
    monkeypatch.setenv("GITHUB_OUTPUT", str(saida))
    monkeypatch.setattr("sys.argv", ["x", "--destino", str(destino)])

    def fora_do_ar(*_):
        raise at.Falha("curl: (22)\nerro 503")

    monkeypatch.setattr(at, "atualizar", fora_do_ar)
    assert at.main() == 1
    assert saida.read_text(encoding="utf-8") == "problema=curl: (22) erro 503. O arquivo anterior foi mantido.\n"

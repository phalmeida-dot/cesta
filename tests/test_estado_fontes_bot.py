from datetime import timedelta

from collector.encartes import __main__ as coleta
from collector.encartes.bot_fila import ingerir, salvar
from collector.encartes.esquema import carregar, documento_vazio, gravar, hoje_manaus, oferta_publica


def preparar(tmp_path):
    hoje = hoje_manaus()
    d = hoje.isoformat()
    amanha = (hoje + timedelta(days=1)).isoformat()
    ontem = (hoje - timedelta(days=1)).isoformat()

    def oferta(rede, produto, ate=d):
        return oferta_publica({
            "rede": rede, "unidades": [rede], "produto": produto, "preco": 500,
            "origem": "https://example.com/anterior.pdf", "fonte": "db" if rede == "DB" else "bot",
            "validade": {"de": ontem, "ate": ate, "recebido_em": d},
        }, hoje)

    doc = documento_vazio()
    antigo = oferta("Assaí", "Arroz antigo 1kg")
    antigo["validade"]["ate"] = ontem
    doc["ofertas"] = [oferta("DB", "Feijão 1kg"), antigo]
    doc["fontes"] = {
        "db": {"status": "ok", "itens": 1, "motivo": None, "paginas_falhas": []},
        "assai": {"status": "parcial", "itens": 0,
                  "motivo": "OCR antigo desativado. Imagens do Assaí aguardam leitura conferida por um bot no Zeroum.",
                  "paginas_falhas": [], "paginas_lidas": 0, "paginas_total": 1},
        "nova_era": {
            "status": "parcial", "itens": 0,
            "motivo": "Encartes da Nova Era vieram só como imagem; aguardando leitura por um bot.",
            "paginas_falhas": [
                {"encarte": "Nova Era A", "pagina": None, "url": "https://example.com/a.pdf",
                 "motivo": "PDF só com imagem; aguardando leitura por um bot."},
                {"encarte": "Nova Era B", "pagina": None, "url": "https://example.com/b.pdf",
                 "motivo": "PDF só com imagem; aguardando leitura por um bot."},
            ],
        },
    }
    saida = tmp_path / "ofertas.json"
    gravar(doc, saida)
    for ident, rede, url in [
        ("assai1", "Assaí", "https://example.com/assai.jpg"),
        ("nea", "Nova Era", "https://example.com/a.pdf"),
        ("neb", "Nova Era", "https://example.com/b.pdf"),
    ]:
        salvar(tmp_path / "fila" / (ident + ".json"), {
            "id": ident, "data": d, "rede": rede, "unidades": [rede], "origem": url,
            "de": d, "ate": amanha, "pagina": 1, "status": "pendente", "midia": [],
        })
    return saida, d, amanha


def ler(tmp_path, saida, ident, d, ate, produtos):
    return ingerir(tmp_path, ident, {
        "conferido": True, "de": d, "ate": ate,
        "ofertas": [{"produto": p, "preco": 149990} for p in produtos],
    }, saida)


def test_ingestao_atualiza_fontes_com_ofertas_vigentes(tmp_path):
    saida, d, ate = preparar(tmp_path)
    ler(tmp_path, saida, "assai1", d, ate, ["Ar-condicionado 12000 BTUs", "Ventilador de mesa"])
    f = carregar(saida)["fontes"]
    assert f["assai"]["itens"] == 2
    assert f["assai"]["status"] == "ok"
    assert f["assai"]["motivo"] is None
    assert f["assai"]["paginas_falhas"] == []
    assert f["assai"]["paginas_lidas"] == 1
    assert f["db"]["itens"] == 1

    ler(tmp_path, saida, "nea", d, ate, ["Café 250g"])
    f = carregar(saida)["fontes"]["nova_era"]
    assert f["itens"] == 1
    assert [p["encarte"] for p in f["paginas_falhas"]] == ["Nova Era B"]
    assert "aguardando leitura" in f["motivo"]

    ler(tmp_path, saida, "neb", d, ate, ["Leite 1L"])
    f = carregar(saida)["fontes"]["nova_era"]
    assert (f["itens"], f["status"], f["motivo"], f["paginas_falhas"]) == (2, "ok", None, [])


def test_coleta_diaria_mantem_status_das_paginas_conferidas(tmp_path, monkeypatch):
    saida, d, ate = preparar(tmp_path)
    ler(tmp_path, saida, "assai1", d, ate, ["Ventilador de mesa"])
    ler(tmp_path, saida, "nea", d, ate, ["Café 250g"])
    ler(tmp_path, saida, "neb", d, ate, ["Leite 1L"])

    falha = {"encarte": "assai", "pagina": 1, "url": "https://example.com/assai.jpg", "motivo": "HTTP 403 CloudFront"}
    monkeypatch.setattr(coleta, "coletar_assai", lambda *a, **k: {
        "ofertas": [], "pendentes_visao": [],
        "meta": {"status": "falhou", "itens": 0, "paginas_falhas": [],
                 "motivo": "HTTP 403 CloudFront. OCR antigo desativado. Imagens aguardam leitura conferida por um bot.",
                 "paginas_lidas": 0, "paginas_total": 1, "download_falhas": [dict(falha)],
                 "paginas_aguardando": [{"encarte": "assai", "pagina": 1, "url": falha["url"], "ate": ate}]},
    })
    monkeypatch.setattr(coleta, "coletar_nova_era", lambda *a, **k: {
        "ofertas": [], "pendentes_visao": [],
        "meta": {"status": "parcial", "itens": 0,
                 "motivo": "Encartes da Nova Era vieram só como imagem; aguardando leitura por um bot.",
                 "paginas_falhas": [
                     {"encarte": "Nova Era A", "pagina": None, "url": "https://example.com/a.pdf",
                      "motivo": "PDF só com imagem; aguardando leitura por um bot."},
                     {"encarte": "Nova Era nova", "pagina": None, "url": "https://example.com/nova.pdf",
                      "motivo": "PDF só com imagem; aguardando leitura por um bot."},
                 ]},
    })
    anterior = carregar(saida)
    monkeypatch.setattr(coleta, "coletar_db", lambda *a, **k: {
        "ofertas": [o for o in anterior["ofertas"] if o["rede"] == "DB"],
        "meta": {"status": "ok", "itens": 1, "motivo": None, "paginas_falhas": []},
    })
    assert coleta.executar(["--saida", str(saida), "--sem-fila", "--sem-atacadao"]) == 0
    f = carregar(saida)["fontes"]
    assert (f["assai"]["itens"], f["assai"]["status"], f["assai"]["motivo"]) == (1, "ok", None)
    assert f["assai"]["download_falhas"] == []
    assert f["nova_era"]["itens"] == 2
    assert [p["encarte"] for p in f["nova_era"]["paginas_falhas"]] == ["Nova Era nova"]
    assert "aguardando leitura" in f["nova_era"]["motivo"]

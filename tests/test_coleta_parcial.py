"""Data de cada preço, coleta parcial, histórico e Radar. Dados de exemplo."""

import json

from collector.fontes.nova_era import NovaEra
from collector.fontes.veneza import Veneza
from collector.historico import registrar
from collector.mesclar import Coleta, mesclar
from collector.quedas import gerar


def _novo(nome, preco, sku, ean=None, url=""):
    return {
        "fonte": "nova_era", "mercado": "nova_era", "nome": nome, "marca": "Teste", "ean": ean,
        "preco": preco, "lista": preco, "disponivel": True, "url": url, "imagem": "",
        "quantidade": 1.0, "unidade": "kg", "sku": sku,
    }


def _antigo(nome, preco, url="", ean=None):
    """Como o catálogo real antes da v3.2: oferta sem SKU e sem data."""
    return {
        "id": "sim:" + nome, "nome": nome, "marca": "Teste", "ean": ean, "quantidade": 1.0, "unidade": "kg",
        "ofertas": [{"fonte": "nova_era", "mercado": "nova_era", "preco": preco, "url": url}],
    }


def _doc(produtos, status="ok", dia="2026-12-19"):
    return {
        "gerado_em": f"{dia}T05:00:00-04:00",
        "produtos": produtos,
        "fontes": {"nova_era": {"status": status, "coletado_em": f"{dia}T05:00:00-04:00"}},
    }


def _ofertas(doc):
    return {p["nome"]: [(o["preco"], o["coletado_em"]) for o in p["ofertas"]] for p in doc["produtos"]}


ANTES = _doc([_antigo("Feijão Verde 1kg", 1000, "https://ex/feijao"), _antigo("Farinha Fina 1kg", 500, "https://ex/farinha")])


def test_produto_que_subiu_mostra_so_o_preco_novo_e_o_ausente_mantem_a_data():
    novo = [_novo("Feijão Verde 1kg", 12.5, "1", url="https://ex/feijao")]
    doc = mesclar(ANTES, [Coleta("nova_era", "parcial", novo)], "2026-12-20T05:00:00-04:00")
    assert _ofertas(doc) == {
        "Feijão Verde 1kg": [(1250, "2026-12-20")],
        "Farinha Fina 1kg": [(500, "2026-12-19")],
    }
    assert doc["fontes"]["nova_era"]["preservados"] == 1


def test_nome_mudou_mas_a_pagina_e_a_mesma():
    novo = [_novo("Feijão Verde Novo Lote 1kg", 12.5, "1", url="https://ex/feijao")]
    doc = mesclar(ANTES, [Coleta("nova_era", "parcial", novo)], "2026-12-20T05:00:00-04:00")
    assert "Feijão Verde 1kg" not in _ofertas(doc)


def test_preservado_sai_depois_do_limite_e_no_ultimo_dia_ainda_fica():
    falha = Coleta("nova_era", "falhou", [], erro="timeout")
    fica = mesclar(ANTES, [falha], "2026-12-29T05:00:00-04:00")
    assert _ofertas(fica)["Farinha Fina 1kg"] == [(500, "2026-12-19")]
    assert mesclar(ANTES, [falha], "2026-12-30T05:00:00-04:00")["produtos"] == []


def test_data_antiga_nao_e_renovada_em_coletas_seguidas():
    falha = Coleta("nova_era", "falhou", [], erro="timeout")
    doc = ANTES
    for dia in range(20, 25):
        doc = mesclar(doc, [falha], f"2026-12-{dia}T05:00:00-04:00")
    assert _ofertas(doc)["Farinha Fina 1kg"] == [(500, "2026-12-19")]


def test_sem_data_conhecida_nao_e_preservado():
    antes = _doc(ANTES["produtos"], status="parcial")
    doc = mesclar(antes, [Coleta("nova_era", "falhou", [], erro="x")], "2026-12-20T05:00:00-04:00")
    assert doc["produtos"] == []


def test_coleta_completa_retira_o_que_saiu_do_site():
    novo = [_novo("Feijão Verde 1kg", 12.5, "1")]
    doc = mesclar(ANTES, [Coleta("nova_era", "ok", novo)], "2026-12-20T05:00:00-04:00")
    assert list(_ofertas(doc)) == ["Feijão Verde 1kg"]


def test_historico_sem_ponto_para_item_preservado(tmp_path):
    novo = [_novo("Feijão Verde 1kg", 12.5, "1", url="https://ex/feijao")]
    doc = mesclar(ANTES, [Coleta("nova_era", "parcial", novo)], "2026-12-20T05:00:00-04:00")
    registrar(doc, tmp_path, "2026-12-20")
    registrado = json.loads((tmp_path / "2026-12-20.json").read_text())
    ids = {p["nome"]: p["id"] for p in doc["produtos"]}
    assert ids["Feijão Verde 1kg"] in registrado
    assert ids["Farinha Fina 1kg"] not in registrado


def test_dia_sem_nada_visto_nao_entra_no_historico(tmp_path):
    doc = mesclar(ANTES, [Coleta("nova_era", "falhou", [], erro="x")], "2026-12-20T05:00:00-04:00")
    registrar(doc, tmp_path, "2026-12-20")
    assert list(tmp_path.iterdir()) == []


def _rodar_radar(raiz, dia, preco, status="ok"):
    catalogo = raiz / "data" / "precos.json"
    catalogo.parent.mkdir(exist_ok=True)
    produto = {"id": "sim:x", "nome": "X", "ofertas": [{"fonte": "f", "mercado": "m", "preco": preco, "coletado_em": dia}]}
    catalogo.write_text(json.dumps({"gerado_em": f"{dia}T05:00:00-04:00", "fontes": {}, "produtos": [produto]}))
    return gerar(raiz, usar_git=False)


def test_radar_ve_queda_depois_de_dois_dias_estaveis(tmp_path):
    assert _rodar_radar(tmp_path, "2026-12-18", 1000)["series"] == {}
    assert _rodar_radar(tmp_path, "2026-12-19", 1000)["series"] == {}
    saida = _rodar_radar(tmp_path, "2026-12-20", 800)
    assert saida["series"]["sim:x"]["m"][-2:] == [["2026-12-19", 1000], ["2026-12-20", 800]]
    assert saida["dias"] == ["2026-12-18", "2026-12-19", "2026-12-20"]


class _Resposta:
    def __init__(self, dados, cabecalhos=None, status=200):
        self._dados, self.headers, self.status_code = dados, cabecalhos or {}, status

    def json(self):
        return self._dados


def _vtex(i):
    oferta = {"Price": 5, "ListPrice": 5, "IsAvailable": True}
    item = {"itemId": str(i), "name": f"Item {i} 1kg", "sellers": [{"commertialOffer": oferta}]}
    nome = f"Item{chr(97 + i // 26)}{chr(97 + i % 26)}zz 1kg"
    item["name"] = nome
    return {"productName": nome, "brand": "T", "link": "", "items": [item]}


class _Loja:
    """Loja de exemplo com 120 produtos em três páginas."""

    def __init__(self, com_total=True, pagina_ruim=None, pagina_vazia=None):
        self.com_total, self.pagina_ruim, self.pagina_vazia = com_total, pagina_ruim, pagina_vazia

    def get(self, url, params=None):
        if "category/tree" in url:
            return _Resposta([{"id": 1, "name": "Alimentos", "children": []}])
        inicio = params["_from"]
        if inicio == self.pagina_ruim:
            return _Resposta([], status=500)
        if inicio == self.pagina_vazia:
            return _Resposta([], {"resources": f"{inicio}-{inicio + 49}/120"})
        dados = [_vtex(i) for i in range(inicio, min(inicio + 50, 120))]
        return _Resposta(dados, {"resources": f"{inicio}-{inicio + 49}/120"} if self.com_total else {})


def test_pagina_perdida_deixa_a_fonte_parcial_com_numero():
    assert NovaEra().coletar(_Loja()).status == "ok"
    coleta = NovaEra().coletar(_Loja(pagina_ruim=50))
    assert coleta.status == "parcial" and len(coleta.itens) == 70
    assert "1 página" in coleta.aviso


def test_sem_cabecalho_de_total_le_tudo_e_avisa():
    coleta = NovaEra().coletar(_Loja(com_total=False))
    assert len(coleta.itens) == 120
    assert coleta.status == "parcial" and "sem o total" in coleta.aviso


def test_veneza_sem_total_de_paginas_continua():
    class Woo:
        def get(self, url, params=None):
            n = 100 if params["page"] == 1 else 5
            base = (params["page"] - 1) * 100
            precos = {"price": "399", "regular_price": "399", "currency_minor_unit": 2}
            return _Resposta(
                [
                    {"id": base + i, "name": f"Arroz {base + i} 1kg", "is_in_stock": True, "is_purchasable": True, "prices": precos}
                    for i in range(1, n + 1)
                ]
            )

    coleta = Veneza().coletar(Woo())
    assert len(coleta.itens) == 105 and coleta.status == "parcial"


def test_pagina_vazia_antes_do_total_e_parcial_e_preserva_os_anteriores():
    completa = NovaEra().coletar(_Loja())
    assert completa.status == "ok" and len(completa.itens) == 120
    antes = mesclar(None, [completa], "2026-12-19T05:00:00-04:00")
    assert antes["produtos"]
    cortada = NovaEra().coletar(_Loja(pagina_vazia=50))
    assert cortada.status == "parcial" and len(cortada.itens) == 50 and "2 página" in cortada.aviso
    doc = mesclar(antes, [cortada], "2026-12-20T05:00:00-04:00")
    datas = [o["coletado_em"] for p in doc["produtos"] for o in p["ofertas"]]
    assert datas.count("2026-12-20") == 50 and datas.count("2026-12-19") == 70


def test_queda_de_dez_por_cento_avisa_e_de_trinta_e_cinco_vira_parcial():
    def item(i):
        return _novo(f"Item{chr(97 + i // 10)}{chr(97 + i % 10)}zz 1kg", 5, str(i))

    def doc(n):
        antes = mesclar(None, [Coleta("nova_era", "ok", [item(i) for i in range(100)])], "2026-12-19T05:00:00-04:00")
        novos = [item(i) for i in range(n)]
        return mesclar(antes, [Coleta("nova_era", "ok", novos)], "2026-12-20T05:00:00-04:00")["fontes"]["nova_era"]

    assert "aviso" not in doc(95)
    assert doc(80)["status"] == "ok" and "20% menos" in doc(80)["aviso"]
    assert doc(60)["status"] == "parcial"


def test_catalogo_antigo_e_relido_pelo_nome():
    antigo = _doc([dict(_antigo("Melancia REG kg", 599), quantidade=11.0), dict(_antigo("Salsicha Perdigão 12 unidades 500g", 1209), quantidade=6.0)])
    doc = mesclar(antigo, [Coleta("nova_era", "falhou", [], erro="x")], "2026-12-20T05:00:00-04:00")
    por = {p["nome"]: p for p in doc["produtos"]}
    assert doc["medida_versao"] == 2
    assert (por["Melancia REG kg"]["quantidade"], por["Melancia REG kg"]["peso_peca"]) == (1.0, 11.0)
    assert por["Salsicha Perdigão 12 unidades 500g"]["quantidade"] == 0.5

"""Esquema, validade, merge e parser de encarte. Sem rede."""

from datetime import date
from pathlib import Path

from collector.encartes.esquema import mesclar, oferta_publica, unificar, validar_documento
from collector.encartes.gemma import filtrar_resposta
from collector.encartes.pdf_texto import parsear_texto, vigencia_do_texto
from collector.fontes.assai import ErroHTTP, tipo_do_erro


def test_preco_em_centavos_e_expira_no_dia_de_recebimento():
    hoje = date(2026, 12, 30)
    viva = oferta_publica({"rede": "DB", "produto": "Arroz 5kg", "preco": 1999, "unidades": ["Hiper DB"], "selos": ["Encarte"], "validade": {"recebido_em": "2026-12-30"}}, hoje)
    assert viva["preco"] == 1999
    assert viva["validade"]["ate"] == "2026-12-30"
    morta = oferta_publica({"rede": "DB", "produto": "Arroz 5kg", "preco": 1999, "validade": {"recebido_em": "2026-12-29"}}, hoje)
    assert morta is None


def test_unifica_unidades_e_whatsapp():
    hoje = date(2026, 12, 30)
    a = {"rede": "DB", "produto": "Leite 1L", "preco": 499, "unidades": ["Hiper DB"], "selos": ["Encarte"], "validade": {"ate": "2026-12-31"}}
    b = {"rede": "DB", "produto": "Leite 1L", "preco": 499, "unidades": ["Super DB"], "selos": ["WhatsApp"], "validade": {"ate": "2026-12-31"}, "canal": "whatsapp"}
    u = unificar([a, b], hoje)
    assert len(u) == 1
    assert set(u[0]["unidades"]) == {"Hiper DB", "Super DB"}
    assert "Encarte" in u[0]["selos"] and "WhatsApp" in u[0]["selos"]


def test_falha_preserva_whatsapp_e_fonte_anterior():
    hoje = date(2026, 12, 30)
    anterior = {
        "ofertas": [
            {"rede": "DB", "produto": "Café 500g", "preco": 1599, "unidades": ["DB"], "selos": ["Encarte"], "fonte": "db", "validade": {"ate": "2026-12-31"}, "canal": "encarte"},
            {"rede": "Assaí", "produto": "Óleo", "preco": 699, "unidades": ["Assaí"], "selos": ["WhatsApp"], "fonte": "whatsapp", "validade": {"ate": "2026-12-30"}, "canal": "whatsapp"},
        ]
    }
    doc = mesclar(anterior, {"db": []}, {"db": {"status": "falhou", "motivo": "HTTP 403"}}, hoje)
    nomes = {o["produto"] for o in doc["ofertas"]}
    assert nomes == {"Café 500g", "Óleo"}
    assert validar_documento(doc) == []


def test_parser_prefere_preco_a_vista():
    texto = "FERRO MONDIAL\nR$\n14\n,99\nCADA\n10X\nSEM\nJUROS\nR$149,95\nÀ VISTA CADA\n"
    itens = parsear_texto(texto)
    assert itens and itens[0]["preco"] == 14995
    assert vigencia_do_texto("Ofertas válidas de 26/12 a 31/12/2026", date(2026, 12, 30)) == ("2026-12-26", "2026-12-31")


def test_gemma_descarta_baixa_confianca():
    texto = '{"ofertas":[{"produto":"Arroz","preco_reais":10.5,"confianca":0.9},{"produto":"X","preco_reais":1,"confianca":0.2}]}'
    itens = filtrar_resposta(texto)
    assert len(itens) == 1 and itens[0]["preco"] == 1050


def test_erro_403_geografico():
    assert tipo_do_erro(ErroHTTP(403, "HTTP 403 CloudFront (bloqueio geográfico)")) == "HTTP 403 CloudFront (bloqueio geográfico)"

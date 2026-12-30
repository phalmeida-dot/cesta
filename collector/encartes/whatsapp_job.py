"""Processa um item da fila do plugin. Sem WhatsApp, sem telefone no arquivo público."""

from __future__ import annotations

import argparse
import json
from datetime import date
from pathlib import Path

from .esquema import carregar, gravar, hoje_manaus, mesclar, oferta_publica
from .gemma import ExtratorGemma, imagem_da_pagina_pdf
from .pdf_texto import extrair_pdf, parsear_texto, texto_confiavel


def processar(job_path: Path, saida: Path, cache: Path) -> dict:
    job = json.loads(job_path.read_text(encoding="utf-8"))
    hoje = hoje_manaus()
    ofertas = []
    texto = str(job.get("texto") or "")
    if texto and texto_confiavel(texto + "\nR$ 0,00"):
        pass
    if texto:
        for item in parsear_texto(texto):
            ofertas.append(_oferta(item, job, hoje, None))
    extrator = ExtratorGemma(cache)
    for caminho in job.get("midia") or []:
        p = Path(caminho)
        if not p.exists():
            continue
        bruto = p.read_bytes()
        if p.suffix.lower() == ".pdf":
            extra = extrair_pdf(bruto, hoje)
            if extra["ofertas"]:
                for item in extra["ofertas"]:
                    ofertas.append(_oferta(item, job, hoje, item.get("pagina"), extra.get("valido_de"), extra.get("valido_ate")))
            elif extrator.disponivel():
                img = imagem_da_pagina_pdf(bruto, 0)
                for item in extrator.extrair_imagem(img):
                    ofertas.append(_oferta(item, job, hoje, 1))
        elif extrator.disponivel():
            mime = "image/png" if p.suffix.lower() == ".png" else "image/jpeg"
            for item in extrator.extrair_imagem(bruto, mime):
                ofertas.append(_oferta(item, job, hoje, 1))
    anterior = carregar(saida)
    meta = {"whatsapp": {"status": "ok" if ofertas else "parcial", "itens": len(ofertas), "motivo": None if ofertas else "Nada extraído com confiança"}}
    doc = mesclar(anterior, {"whatsapp": ofertas}, meta, hoje, preservar_canais=("whatsapp", "encarte", "encarte+whatsapp"))
    # mesclar preserva whatsapp antigo e acrescenta os novos
    gravar(doc, saida)
    return doc


def _oferta(item, job, hoje: date, pagina, de=None, ate=None):
    return {
        "rede": job.get("rede") or "WhatsApp",
        "unidades": job.get("unidades") or ["WhatsApp"],
        "produto": item["produto"],
        "preco": item["preco"],
        "condicoes": item.get("condicoes") or "",
        "origem": "whatsapp",
        "validade": {"de": de, "ate": ate or hoje.isoformat(), "recebido_em": hoje.isoformat()},
        "selos": ["WhatsApp"],
        "fonte": "whatsapp",
        "encarte": str(job.get("id") or ""),
        "pagina": pagina,
        "canal": "whatsapp",
    }


def main(argv=None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--job", required=True)
    p.add_argument("--saida", default="")
    p.add_argument("--cache", default="")
    args = p.parse_args(argv)
    job = Path(args.job)
    fila = job.parent.parent
    saida = Path(args.saida) if args.saida else fila / "ofertas_encartes.json"
    cache = Path(args.cache) if args.cache else fila / "cache"
    processar(job, saida, cache)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

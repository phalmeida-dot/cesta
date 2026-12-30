"""Esquema de data/ofertas_encartes.json.

unidade_preco: centavos de real, inteiro. 499 = R$ 4,99.
validade.ate: último dia inclusive, fuso America/Manaus.
Oferta sem data de validade expira no fim do dia de recebimento.
"""

from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

FUSO = timezone(timedelta(hours=-4))
ARQUIVO = Path("data/ofertas_encartes.json")
SELOS = ("Encarte", "WhatsApp", "Próx. vencimento")
CAMPOS_OFERTA = (
    "id",
    "rede",
    "unidades",
    "produto",
    "preco",
    "condicoes",
    "origem",
    "validade",
    "selos",
    "fonte",
    "encarte",
    "pagina",
    "canal",
)
CAMPOS_VALIDADE = ("de", "ate", "recebido_em")
CAMPOS_DOC = ("versao", "gerado_em", "fuso", "unidade_preco", "ofertas", "fontes")
UNIDADE_PRECO = "centavos de real (inteiro). 499 = R$ 4,99. Fuso America/Manaus."


def agora_manaus() -> datetime:
    return datetime.now(FUSO).replace(microsecond=0)


def hoje_manaus(agora: datetime | None = None) -> date:
    return (agora or agora_manaus()).date()


def fold(texto: str) -> str:
    n = unicodedata.normalize("NFKD", texto or "")
    return "".join(c for c in n if not unicodedata.combining(c)).lower()


def id_oferta(oferta: dict) -> str:
    base = "|".join(
        [
            fold(str(oferta.get("rede") or "")),
            fold(str(oferta.get("produto") or "")),
            str(int(oferta.get("preco") or 0)),
            str((oferta.get("validade") or {}).get("ate") or ""),
            fold(",".join(oferta.get("unidades") or [])),
            fold(str(oferta.get("fonte") or "")),
        ]
    )
    return hashlib.sha1(base.encode("utf-8")).hexdigest()[:16]


def _data(texto) -> date | None:
    if not texto:
        return None
    try:
        return date.fromisoformat(str(texto)[:10])
    except ValueError:
        return None


def validade_de(oferta: dict, hoje: date | None = None) -> dict:
    hoje = hoje or hoje_manaus()
    bruta = oferta.get("validade")
    if isinstance(bruta, str):
        bruta = {"ate": bruta}
    bruta = dict(bruta or {})
    recebido = _data(bruta.get("recebido_em")) or hoje
    de = _data(bruta.get("de"))
    ate = _data(bruta.get("ate"))
    if ate is None:
        ate = recebido
    return {
        "de": de.isoformat() if de else None,
        "ate": ate.isoformat(),
        "recebido_em": recebido.isoformat(),
    }


def vigente(oferta: dict, hoje: date | None = None) -> bool:
    hoje = hoje or hoje_manaus()
    val = validade_de(oferta, hoje)
    de, ate = _data(val.get("de")), _data(val.get("ate"))
    if de and de > hoje:
        return False
    return bool(ate and ate >= hoje)


def selos_limpos(selos) -> list[str]:
    saida = []
    for s in selos or []:
        if s in SELOS and s not in saida:
            saida.append(s)
    return saida or ["Encarte"]


def oferta_publica(bruta: dict, hoje: date | None = None) -> dict | None:
    hoje = hoje or hoje_manaus()
    try:
        preco = int(bruta.get("preco") or 0)
    except (TypeError, ValueError):
        return None
    produto = re.sub(r"\s+", " ", str(bruta.get("produto") or "")).strip()
    rede = str(bruta.get("rede") or "").strip()
    if preco <= 0 or preco > 5_000_000 or len(produto) < 3 or not rede:
        return None
    unidades = [re.sub(r"\s+", " ", str(u)).strip() for u in (bruta.get("unidades") or []) if str(u).strip()]
    if not unidades:
        unidades = [rede]
    oferta = {
        "rede": rede,
        "unidades": unidades,
        "produto": produto[:180],
        "preco": preco,
        "condicoes": re.sub(r"\s+", " ", str(bruta.get("condicoes") or "")).strip()[:240],
        "origem": str(bruta.get("origem") or "").strip()[:400],
        "validade": validade_de(bruta, hoje),
        "selos": selos_limpos(bruta.get("selos")),
        "fonte": str(bruta.get("fonte") or "").strip() or "encarte",
        "encarte": str(bruta.get("encarte") or "").strip(),
        "pagina": bruta.get("pagina"),
        "canal": str(bruta.get("canal") or "encarte"),
    }
    if isinstance(oferta["pagina"], str) and oferta["pagina"].isdigit():
        oferta["pagina"] = int(oferta["pagina"])
    if not isinstance(oferta["pagina"], int):
        oferta["pagina"] = None
    oferta["id"] = str(bruta.get("id") or id_oferta(oferta))
    if not vigente(oferta, hoje):
        return None
    return oferta


def chave_dedup(oferta: dict) -> str:
    return "|".join(
        [
            fold(oferta.get("rede") or ""),
            fold(oferta.get("produto") or ""),
            str(oferta.get("preco") or 0),
            str((oferta.get("validade") or {}).get("ate") or ""),
        ]
    )


def unificar(ofertas: list[dict], hoje: date | None = None) -> list[dict]:
    """Junta encartes idênticos entre unidades e deduplica site com WhatsApp."""
    hoje = hoje or hoje_manaus()
    por = {}
    for bruta in ofertas:
        oferta = oferta_publica(bruta, hoje)
        if not oferta:
            continue
        chave = chave_dedup(oferta)
        atual = por.get(chave)
        if not atual:
            por[chave] = oferta
            continue
        unidades = list(atual["unidades"])
        for u in oferta["unidades"]:
            if u not in unidades:
                unidades.append(u)
        selos = list(atual["selos"])
        for s in oferta["selos"]:
            if s not in selos:
                selos.append(s)
        # WhatsApp e encarte do mesmo item: uma oferta, os dois selos.
        atual["unidades"] = unidades
        atual["selos"] = selos_limpos(selos)
        if atual.get("canal") != oferta.get("canal"):
            atual["canal"] = "encarte+whatsapp"
        if not atual.get("condicoes") and oferta.get("condicoes"):
            atual["condicoes"] = oferta["condicoes"]
        atual["id"] = id_oferta(atual)
    return sorted(por.values(), key=lambda o: (o["rede"], o["produto"], o["preco"]))


def documento_vazio() -> dict:
    return {
        "versao": 1,
        "gerado_em": None,
        "fuso": "America/Manaus",
        "unidade_preco": UNIDADE_PRECO,
        "ofertas": [],
        "fontes": {},
    }


def carregar(caminho: Path | str = ARQUIVO) -> dict:
    caminho = Path(caminho)
    if not caminho.exists():
        return documento_vazio()
    try:
        doc = json.loads(caminho.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return documento_vazio()
    if not isinstance(doc, dict):
        return documento_vazio()
    doc.setdefault("ofertas", [])
    doc.setdefault("fontes", {})
    return doc


def validar_documento(doc: dict) -> list[str]:
    erros = []
    if not isinstance(doc, dict):
        return ["documento não é objeto"]
    extras = set(doc) - set(CAMPOS_DOC)
    if extras:
        erros.append("campos extras no documento: " + ", ".join(sorted(extras)))
    if doc.get("versao") != 1:
        erros.append("versao deve ser 1")
    if "centavos" not in str(doc.get("unidade_preco") or ""):
        erros.append("unidade_preco deve declarar centavos")
    if not isinstance(doc.get("ofertas"), list):
        erros.append("ofertas deve ser lista")
        return erros
    for i, oferta in enumerate(doc["ofertas"]):
        if not isinstance(oferta, dict):
            erros.append(f"oferta {i} inválida")
            continue
        extra = set(oferta) - set(CAMPOS_OFERTA)
        if extra:
            erros.append(f"oferta {i} campos extras: {', '.join(sorted(extra))}")
        for campo in ("rede", "unidades", "produto", "preco", "condicoes", "origem", "validade", "selos"):
            if campo not in oferta:
                erros.append(f"oferta {i} sem {campo}")
        if not isinstance(oferta.get("preco"), int):
            erros.append(f"oferta {i} preco deve ser inteiro em centavos")
        if not isinstance(oferta.get("unidades"), list) or not oferta.get("unidades"):
            erros.append(f"oferta {i} unidades deve ser lista não vazia")
        selos = oferta.get("selos") or []
        if not isinstance(selos, list) or any(s not in SELOS for s in selos):
            erros.append(f"oferta {i} selo não permitido")
        val = oferta.get("validade")
        if not isinstance(val, dict) or set(val) - set(CAMPOS_VALIDADE):
            erros.append(f"oferta {i} validade inválida")
    return erros


def gravar(doc: dict, caminho: Path | str = ARQUIVO) -> None:
    caminho = Path(caminho)
    caminho.parent.mkdir(parents=True, exist_ok=True)
    erros = validar_documento(doc)
    if erros:
        raise ValueError("esquema inválido: " + "; ".join(erros[:8]))
    texto = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    tmp = caminho.with_suffix(caminho.suffix + ".tmp")
    tmp.write_text(texto, encoding="utf-8")
    tmp.replace(caminho)


def mesclar(
    anterior: dict | None,
    novas_por_fonte: dict[str, list[dict]],
    fontes_meta: dict[str, dict],
    hoje: date | None = None,
    preservar_canais: tuple[str, ...] = ("whatsapp",),
) -> dict:
    """Atualiza fontes públicas sem apagar WhatsApp nem ofertas válidas de fonte que falhou."""
    hoje = hoje or hoje_manaus()
    anterior = anterior or documento_vazio()
    mantidas = []
    fontes_ok = {f for f, meta in fontes_meta.items() if meta.get("status") in {"ok", "parcial"}}
    paginas_falhas = {
        (f, str(p.get("encarte") or ""), p.get("pagina"))
        for f, meta in fontes_meta.items()
        for p in meta.get("paginas_falhas") or []
    }
    for oferta in anterior.get("ofertas") or []:
        if not vigente(oferta, hoje):
            continue
        # O OCR antigo do Assaí foi desativado; não republica ofertas anteriores.
        if oferta.get("fonte") == "assai":
            continue
        canal = str(oferta.get("canal") or "")
        fonte = str(oferta.get("fonte") or "")
        selos = oferta.get("selos") or []
        if canal in preservar_canais or "WhatsApp" in selos:
            mantidas.append(oferta)
            continue
        if fonte not in novas_por_fonte:
            mantidas.append(oferta)
            continue
        if fonte not in fontes_ok:
            mantidas.append(oferta)
            continue
        chave_pag = (fonte, str(oferta.get("encarte") or ""), oferta.get("pagina"))
        if chave_pag in paginas_falhas:
            mantidas.append(oferta)
    novas = []
    for lista in novas_por_fonte.values():
        novas.extend(lista)
    ofertas = unificar([*mantidas, *novas], hoje)
    fontes_finais = {**(anterior.get("fontes") or {}), **fontes_meta}
    from .estado import chave_rede

    recebeu_atacadao = (
        bool(((anterior.get("fontes") or {}).get("atacadao") or {}).get("ja_recebeu_ofertas"))
        or any(chave_rede(o.get("rede")) == "atacadao" for o in [*(anterior.get("ofertas") or []), *ofertas])
    )
    if recebeu_atacadao:
        fontes_finais["atacadao"] = {**(fontes_finais.get("atacadao") or {}), "ja_recebeu_ofertas": True}
    return {
        "versao": 1,
        "gerado_em": agora_manaus().isoformat(),
        "fuso": "America/Manaus",
        "unidade_preco": UNIDADE_PRECO,
        "ofertas": ofertas,
        "fontes": fontes_finais,
    }

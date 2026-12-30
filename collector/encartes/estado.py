"""Estado das fontes de encartes, incluindo as páginas conferidas por um bot."""
from __future__ import annotations

import re
from datetime import date

from .esquema import fold, vigente

REDES = {"db": "DB", "nova_era": "Nova Era", "assai": "Assaí", "atacadao": "Atacadão"}
AGUARDA = re.compile(r"aguard\w*\s+(?:a\s+)?leitura", re.I)
PENDENTE = "Imagens aguardando leitura conferida por um bot."


def chave_rede(rede) -> str:
    n = fold(str(rede or "")).strip()
    if "assai" in n:
        return "assai"
    if "nova era" in n:
        return "nova_era"
    if n == "db" or n.startswith("db "):
        return "db"
    if "atacadao" in n:
        return "atacadao"
    return re.sub(r"[^a-z0-9]+", "_", n).strip("_") or "outra"


def _pagina(o: dict) -> dict:
    v = o.get("validade") or {}
    return {
        "url": str(o.get("origem") or ""),
        "pagina": o.get("pagina"),
        "de": v.get("de"),
        "ate": v.get("ate"),
        "encarte": str(o.get("encarte") or ""),
    }


def _corresponde(f: dict, p: dict, hoje: date) -> bool:
    if f.get("pagina") is not None and str(f.get("pagina")) != str(p.get("pagina")):
        return False
    if f.get("url"):
        return str(f["url"]) == str(p.get("url") or "")
    titulo = str(f.get("encarte") or "")
    if titulo and titulo in {str(p.get("encarte") or ""), str(p.get("url") or "")}:
        return True
    from .pdf_texto import vigencia_do_texto

    de, ate = vigencia_do_texto(titulo, hoje)
    if de or ate:
        if "max teixeira" in fold(titulo) and p.get("unidades"):
            if not any("max teixeira" in fold(str(u)) for u in p["unidades"]):
                return False
        return (not de or de == p.get("de")) and (not ate or ate == p.get("ate"))
    return False


def recalcular_fontes(doc: dict, hoje: date, chaves=None, jobs=None, anterior=None) -> dict:
    """Atualiza contagens e retira avisos das páginas que já foram conferidas."""
    fontes = doc.setdefault("fontes", {})
    ofertas = [o for o in doc.get("ofertas") or [] if vigente(o, hoje) and o.get("fonte") != "assai"]
    if chaves is None:
        escolhidas = [k for k in fontes if k != "bot"]
        for o in ofertas:
            k = chave_rede(o.get("rede"))
            if k not in escolhidas:
                escolhidas.append(k)
    else:
        escolhidas = list(dict.fromkeys(chaves))

    for k in escolhidas:
        antes = dict(((anterior or {}).get("fontes") or {}).get(k) or {})
        meta = dict(fontes.get(k) or {})
        atuais = [o for o in ofertas if chave_rede(o.get("rede")) == k]
        bots = [o for o in atuais if o.get("fonte") == "bot" or o.get("canal") in {"whatsapp", "encarte+whatsapp"}]

        lidas = []
        pendentes = []

        def registrar(lista, p):
            chave = (p.get("url"), str(p.get("pagina")))
            if not any((q.get("url"), str(q.get("pagina"))) == chave for q in lista):
                lista.append(p)

        for p in [*(antes.get("paginas_conferidas") or []), *(meta.get("paginas_conferidas") or [])]:
            if not p.get("ate") or str(p["ate"]) >= hoje.isoformat():
                registrar(lidas, dict(p))
        for o in bots:
            origem = str(o.get("origem") or "")
            if origem.startswith("https://"):
                p = _pagina(o)
                p["unidades"] = list(o.get("unidades") or [])
                registrar(lidas, p)

        for j in jobs or []:
            rede = j.get("rede_conferida") or j.get("rede")
            if chave_rede(rede) != k:
                continue
            ate = j.get("ate") or j.get("data")
            if ate and str(ate) < hoje.isoformat():
                continue
            origem = str(j.get("origem") or "")
            p = {"url": origem if origem.startswith("https://") else "", "pagina": j.get("pagina"),
                 "de": j.get("de"), "ate": ate, "unidades": list(j.get("unidades") or [])}
            status = j.get("status", "pendente")
            if status in {"processado", "descartado"}:
                if p["url"]:
                    registrar(lidas, p)
            elif status == "pendente":
                pendentes.append(p)

        # Uma página pendente de um PDF impede que o PDF inteiro seja dado como lido.
        def resolvida(f):
            if any(_corresponde(f, p, hoje) for p in pendentes):
                return False
            return any(_corresponde(f, p, hoje) for p in lidas)

        falhas = []
        for f in meta.get("paginas_falhas") or []:
            if isinstance(f, dict) and AGUARDA.search(str(f.get("motivo") or "")) and resolvida(f):
                continue
            falhas.append(f)

        aguardando_assai = []
        if "paginas_aguardando" in meta:
            aguardando_assai = [f for f in meta.get("paginas_aguardando") or [] if not resolvida(f)]
            meta["paginas_aguardando"] = aguardando_assai

        if "download_falhas" in meta:
            restantes = []
            for f in meta.get("download_falhas") or []:
                if not (isinstance(f, dict) and resolvida(f)):
                    restantes.append(f)
            meta["download_falhas"] = restantes

        motivo = meta.get("motivo")
        falhas_espera = [f for f in falhas if isinstance(f, dict) and AGUARDA.search(str(f.get("motivo") or ""))]
        outras = [f for f in falhas if not (isinstance(f, dict) and AGUARDA.search(str(f.get("motivo") or "")))]
        conferido = bool(lidas or bots or any(
            chave_rede(j.get("rede_conferida") or j.get("rede")) == k and j.get("status") == "processado"
            for j in jobs or []
        ))

        if conferido and (AGUARDA.search(str(motivo or "")) or bots or atuais):
            motivos = []
            # Falhas reais continuam visíveis; avisos antigos de download resolvido saem.
            if outras:
                motivos.extend(dict.fromkeys(str(f.get("motivo") or "") for f in outras if f.get("motivo")))
            downloads = meta.get("download_falhas") or []
            if downloads:
                motivos.extend(dict.fromkeys(str(f.get("motivo") or "") for f in downloads if isinstance(f, dict) and f.get("motivo")))
            if falhas_espera or aguardando_assai or pendentes:
                motivos.append(PENDENTE)
            if motivo and not AGUARDA.search(str(motivo)) and not outras and not downloads and meta.get("status") == "falhou":
                motivos.append(str(motivo))
            # Preserva uma falha real de salvamento da fila, se registrada junto ao aviso.
            if "Falha ao salvar imagens na fila privada." in str(motivo or ""):
                motivos.append("Falha ao salvar imagens na fila privada.")
            meta["motivo"] = " ".join(dict.fromkeys(m for m in motivos if m)) or None

        meta["itens"] = len(atuais)
        meta["paginas_falhas"] = falhas
        if atuais:
            meta["status"] = "ok"
        elif meta.get("status") == "ok" or not meta.get("status"):
            meta["status"] = "parcial" if (falhas or pendentes or aguardando_assai) else "ok"

        if lidas:
            # Guarda somente dados públicos, para a próxima coleta reconhecer páginas já lidas.
            meta["paginas_conferidas"] = [
                {c: p.get(c) for c in ("url", "pagina", "de", "ate", "unidades") if p.get(c) is not None}
                for p in lidas
            ]
            if k == "assai" and "paginas_lidas" in meta:
                total = meta.get("paginas_total")
                if "paginas_aguardando" in meta and isinstance(total, int):
                    meta["paginas_lidas"] = max(0, total - len(aguardando_assai))
                else:
                    meta["paginas_lidas"] = min(total, len(lidas)) if isinstance(total, int) and total else len(lidas)
        if k == "atacadao" and (atuais or antes.get("ja_recebeu_ofertas") or meta.get("ja_recebeu_ofertas")):
            meta["ja_recebeu_ofertas"] = True
        fontes[k] = meta

    if "bot" in fontes:
        bot = dict(fontes["bot"] or {})
        bot["itens"] = sum(1 for o in ofertas if o.get("fonte") == "bot")
        fontes["bot"] = bot
    return doc

"""Fila privada de encartes para leitura por um bot. Não chama modelo nem envia mensagens.

  python -m collector.encartes.bot_fila listar
  python -m collector.encartes.bot_fila coletar-publicos
  python -m collector.encartes.bot_fila texto --id ID
  python -m collector.encartes.bot_fila ingerir --id ID --arquivo leitura.json
  python -m collector.encartes.bot_fila descartar --id ID

leitura.json:
{"conferido": true, "de": "2026-12-30", "ate": "2026-12-31",
 "ofertas": [{"produto": "...", "preco": 199, "condicoes": "", "pagina": 1}]}
preco é inteiro em centavos. Só dados conferidos entram no arquivo público.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
from datetime import date
from pathlib import Path

from .esquema import ARQUIVO, SELOS, agora_manaus, carregar, gravar, hoje_manaus, oferta_publica, unificar, validar_documento

RAIZ = Path(__file__).resolve().parents[2]
FILA_PADRAO = Path("C:/Users/phalm/cesta-ofertas") if Path("C:/Users/phalm/cesta-ofertas").exists() else Path.home() / ".cesta"
PESSOAL = re.compile(r"(?:\+?55\s*)?\(?\b\d{2}\)?\s*9?\d{4}[- ]?\d{4}\b|[\w.+-]+@[\w-]+\.[\w.]+")


def ler(p: Path) -> dict:
    return json.loads(p.read_text(encoding="utf-8-sig"))


def salvar(p: Path, d: dict) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    t = p.with_name(p.name + ".tmp")
    t.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
    t.replace(p)


def caminho_job(base: Path, ident: str) -> Path:
    if not re.fullmatch(r"[A-Za-z0-9_-]+", ident or ""):
        raise ValueError("id inválido")
    p = base / "fila" / (ident + ".json")
    if not p.is_file():
        raise ValueError("item não encontrado na fila")
    return p


def listar(base: Path) -> list[dict]:
    itens = []
    for p in sorted((base / "fila").glob("*.json")):
        d = ler(p)
        if d.get("status", "pendente") == "pendente":
            itens.append(d)
    return itens


def renderizar_pdf(bruto: bytes) -> list[tuple[int, bytes]]:
    from .pdf_texto import abrir_pdf

    doc = abrir_pdf(bruto)
    try:
        import pymupdf as fitz
    except ImportError:
        import fitz
    try:
        return [(i + 1, pag.get_pixmap(matrix=fitz.Matrix(2.5, 2.5), alpha=False).tobytes("jpeg")) for i, pag in enumerate(doc)]
    finally:
        doc.close()


def coletar_publicos(base: Path) -> list[str]:
    """Baixa para a fila privada os encartes públicos que são somente imagem."""
    from . import assai, nova_era

    hoje = hoje_manaus()
    criados = []
    for nome, rede, modulo in (("assai", "Assaí", assai), ("nova_era", "Nova Era", nova_era)):
        res = modulo.coletar(hoje, RAIZ / "data" / "assai.json", atualizar_legado=False) if nome == "assai" else modulo.coletar(hoje)
        for item in res.get("pendentes_visao") or []:
            bruto = item.get("bytes")
            if not bruto:
                continue
            url = str(item.get("url") or item.get("pdf") or "")
            if url.lower().endswith(".pdf"):
                paginas = renderizar_pdf(bruto)
            else:
                paginas = [(item.get("pagina") or 1, bruto)]
            for pagina, img in paginas:
                h = hashlib.sha256(img + url.encode() + str(item.get("ate") or "").encode()).hexdigest()[:20]
                ident = f"publico-{nome}-{h}"
                p = base / "fila" / (ident + ".json")
                if p.exists():
                    continue
                midia = base / "midia" / (ident + ".jpg")
                midia.parent.mkdir(parents=True, exist_ok=True)
                midia.write_bytes(img)
                salvar(p, {
                    "id": ident, "data": hoje.isoformat(), "quando": agora_manaus().isoformat(),
                    "rede": rede, "unidades": item.get("unidades") or [rede],
                    "origem": url, "texto": "", "legenda": "", "selos": ["Encarte"],
                    "midia": [str(midia)], "de": item.get("de"), "ate": item.get("ate"),
                    "pagina": pagina, "status": "pendente",
                })
                criados.append(ident)
    return criados


def texto_deterministico(base: Path, ident: str) -> dict:
    from .pdf_texto import extrair_pdf, parsear_texto, vigencia_do_texto

    job = ler(caminho_job(base, ident))
    hoje = hoje_manaus()
    ofertas = list(parsear_texto(str(job.get("texto") or "")))
    de, ate = vigencia_do_texto(str(job.get("texto") or ""), hoje)
    pendentes = []
    for arq in job.get("midia") or []:
        p = Path(arq)
        if p.suffix.lower() == ".pdf" and p.is_file():
            extra = extrair_pdf(p.read_bytes(), hoje)
            ofertas.extend(extra["ofertas"])
            if extra["valido_ate"]:
                de, ate = extra["valido_de"], extra["valido_ate"]
            if extra["paginas_texto"] < extra["paginas"]:
                pendentes.append(str(p))
        else:
            pendentes.append(str(p))
    return {
        "conferido": False, "de": de, "ate": ate,
        "ofertas": [{k: o[k] for k in ("produto", "preco", "condicoes", "pagina") if k in o} for o in ofertas],
        "arquivos_para_bot": pendentes,
    }


def _data(v, campo: str) -> str | None:
    if v in (None, ""):
        return None
    try:
        return date.fromisoformat(str(v)).isoformat()
    except ValueError:
        raise ValueError(f"{campo}: use AAAA-MM-DD") from None


def montar(job: dict, leitura: dict, hoje: date) -> list[dict]:
    if leitura.get("conferido") is not True:
        raise ValueError("o bot precisa conferir a leitura com a imagem e marcar conferido: true")
    rede = str(leitura.get("rede") or job.get("rede") or "").strip()
    if not rede or rede == "WhatsApp":
        raise ValueError("rede não identificada; informe rede e unidades na leitura")
    unidades = leitura.get("unidades") or (job.get("unidades") if rede == job.get("rede") else None)
    if not isinstance(unidades, list) or not unidades or not all(isinstance(u, str) and u.strip() for u in unidades):
        raise ValueError("unidades precisa ser uma lista de lojas")
    recebido = _data(job.get("data"), "data") or hoje.isoformat()
    de = _data(leitura.get("de") or job.get("de"), "de")
    ate = _data(leitura.get("ate") or job.get("ate"), "ate") or recebido
    if de and de > ate:
        raise ValueError("período de validade invertido")
    if not isinstance(leitura.get("ofertas"), list):
        raise ValueError("ofertas precisa ser uma lista")
    publico = str(job.get("origem") or "").startswith("https://")
    ident = hashlib.sha256(str(job["id"]).encode()).hexdigest()[:16]
    selos_base = list(job.get("selos") or (["Encarte"] if publico else ["WhatsApp"]))
    saida = []
    for i, o in enumerate(leitura["ofertas"]):
        if not isinstance(o, dict):
            raise ValueError(f"oferta {i}: objeto esperado")
        preco = o.get("preco")
        if type(preco) is not int or not 0 < preco <= 5_000_000:
            raise ValueError(f"oferta {i}: preco deve ser inteiro em centavos (199 = R$ 1,99)")
        produto = str(o.get("produto") or "").strip()
        condicoes = str(o.get("condicoes") or "").strip()
        if len(produto) < 3:
            raise ValueError(f"oferta {i}: produto ausente")
        for valor in [rede, produto, condicoes, *unidades]:
            if PESSOAL.search(valor):
                raise ValueError(f"oferta {i}: possível dado pessoal; remova antes de publicar")
        o_ate = _data(o.get("ate"), "ate") or ate
        o_de = _data(o.get("de"), "de") or de
        if o_de and o_de > o_ate:
            raise ValueError(f"oferta {i}: período de validade invertido")
        extras = o.get("selos") or []
        if any(s not in SELOS for s in extras):
            raise ValueError(f"oferta {i}: selo não permitido")
        selos = list(dict.fromkeys([*selos_base, *extras]))
        pub = oferta_publica({
            "rede": rede, "unidades": unidades, "produto": produto, "preco": preco,
            "condicoes": condicoes,
            "origem": job["origem"] if publico else "whatsapp",
            "validade": {"de": o_de, "ate": o_ate, "recebido_em": recebido},
            "selos": selos,
            # Fonte separada: a coleta determinística diária não apaga o que o bot conferiu.
            "fonte": "bot",
            "encarte": ident,
            "pagina": o.get("pagina") or job.get("pagina"),
            "canal": "encarte" if publico else "whatsapp",
        }, hoje)
        if o_de and o_de > hoje.isoformat() and o_ate >= hoje.isoformat():
            raise ValueError(f"oferta {i}: começa em data futura; mantenha o item na fila até essa data")
        if pub:
            saida.append(pub)
    return saida


def ingerir(base: Path, ident: str, leitura: dict, saida: Path) -> tuple[int, int]:
    p = caminho_job(base, ident)
    job = ler(p)
    if job.get("status", "pendente") != "pendente":
        raise ValueError("item já processado")
    hoje = hoje_manaus()
    novas = montar(job, leitura, hoje)
    if saida.exists():
        doc = ler(saida)  # não substitui arquivo corrompido por um documento vazio
    else:
        doc = carregar(saida)
    doc["ofertas"] = unificar([*(doc.get("ofertas") or []), *novas], hoje)
    doc["gerado_em"] = agora_manaus().isoformat()
    doc.setdefault("fontes", {})["bot"] = {
        "status": "ok",
        "itens": sum(1 for o in doc["ofertas"] if o.get("fonte") == "bot"),
        "motivo": None,
        "paginas_falhas": [],
    }
    erros = validar_documento(doc)
    if erros:
        raise ValueError("; ".join(erros[:8]))
    gravar(doc, saida)
    job.update({"status": "processado", "processado_em": agora_manaus().isoformat(), "ofertas_gravadas": len(novas)})
    salvar(p, job)
    return len(novas), len(leitura["ofertas"]) - len(novas)


def publicar(saida: Path) -> None:
    if saida.resolve() != (RAIZ / "data" / "ofertas_encartes.json").resolve():
        raise ValueError("--publicar exige --saida igual a data/ofertas_encartes.json do repositório")

    def git(*args):
        return subprocess.run(["git", *args], cwd=RAIZ, check=True, text=True, capture_output=True)

    if git("branch", "--show-current").stdout.strip() != "main" and git("rev-parse", "--abbrev-ref", "HEAD").stdout.strip() != "deploy-cesta-v340":
        raise ValueError("publique a partir de uma cópia atualizada da main")
    remotos = git("remote").stdout.split()
    remoto = "github" if "github" in remotos else "origin"
    git("fetch", remoto, "main")
    if git("merge-base", "--is-ancestor", f"{remoto}/main", "HEAD") is None:
        raise ValueError("falha ao verificar repositório")
    if git("diff", "--cached", "--name-only").stdout.strip():
        raise ValueError("há outros arquivos preparados para commit")
    if not git("status", "--porcelain", "--", "data/ofertas_encartes.json").stdout.strip():
        print("nada novo para publicar")
        return
    git("add", "--", "data/ofertas_encartes.json")
    git("commit", "-m", "encartes: ofertas conferidas por bot", "--", "data/ofertas_encartes.json")
    git("push", remoto, "HEAD:main")


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--fila", default=str(FILA_PADRAO), help="pasta que contém fila/ e midia/")
    sub = p.add_subparsers(dest="acao", required=True)
    sub.add_parser("listar")
    sub.add_parser("coletar-publicos")
    for nome in ("texto", "descartar"):
        sub.add_parser(nome).add_argument("--id", required=True)
    ing = sub.add_parser("ingerir")
    ing.add_argument("--id", required=True)
    ing.add_argument("--arquivo", required=True)
    ing.add_argument("--saida", default=str(ARQUIVO))
    ing.add_argument("--publicar", action="store_true")
    a = p.parse_args(argv)
    base = Path(a.fila)
    try:
        if a.acao == "listar":
            print(json.dumps(listar(base), ensure_ascii=False, indent=2))
        elif a.acao == "coletar-publicos":
            print(json.dumps({"criados": coletar_publicos(base)}, ensure_ascii=False))
        elif a.acao == "texto":
            print(json.dumps(texto_deterministico(base, a.id), ensure_ascii=False, indent=2))
        elif a.acao == "descartar":
            caminho = caminho_job(base, a.id)
            d = ler(caminho)
            if d.get("status", "pendente") != "pendente":
                raise ValueError("item já processado")
            d.update({"status": "descartado", "processado_em": agora_manaus().isoformat()})
            salvar(caminho, d)
            print("descartado")
        elif a.acao == "ingerir":
            saida = Path(a.saida)
            if a.publicar and saida.resolve() != (RAIZ / "data" / "ofertas_encartes.json").resolve():
                raise ValueError("--publicar exige --saida igual a data/ofertas_encartes.json do repositório")
            n, ignoradas = ingerir(base, a.id, ler(Path(a.arquivo)), saida)
            print(f"{n} ofertas gravadas; {ignoradas} fora da validade")
            if a.publicar:
                publicar(saida)
    except subprocess.CalledProcessError as e:
        print("falha no git:", (e.stderr or str(e)).strip(), file=__import__("sys").stderr)
        return 1
    except (ValueError, OSError, KeyError) as e:
        print("erro:", e, file=__import__("sys").stderr)
        return 1
    return 0


if __name__ == "__main__":
    import sys

    sys.stdout.reconfigure(encoding="utf-8")
    raise SystemExit(main())

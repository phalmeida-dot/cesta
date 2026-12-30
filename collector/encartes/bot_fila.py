"""Fila privada de encartes para leitura por um bot. Não chama modelo nem envia mensagens.

  python -m collector.encartes.bot_fila listar
  python -m collector.encartes.bot_fila coletar-publicos
  python -m collector.encartes.bot_fila texto --id ID
  python -m collector.encartes.bot_fila ingerir --id ID --arquivo leitura.json
  python -m collector.encartes.bot_fila descartar --id ID
  python -m collector.encartes.bot_fila recalcular --saida data/ofertas_encartes.json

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


def salvar_pendentes(base: Path, nome: str, pendentes: list[dict]) -> list[str]:
    """Salva imagens baixadas na fila privada, sem duplicar e sem ler preços."""
    rede = {"assai": "Assaí", "nova_era": "Nova Era", "db": "DB"}[nome]
    hoje = hoje_manaus()
    criados = []
    for item in pendentes:
        bruto = item.get("bytes")
        if not bruto:
            continue
        url = str(item.get("url") or item.get("pdf") or "")
        if bruto[:4] == b"%PDF" or url.lower().endswith(".pdf"):
            paginas = renderizar_pdf(bruto)
            if item.get("paginas"):
                paginas = [(n, img) for n, img in paginas if n in item["paginas"]]
        else:
            paginas = [(item.get("pagina") or 1, bruto)]
        for pagina, img in paginas:
            h = hashlib.sha256(img + url.encode() + str(item.get("ate") or "").encode()).hexdigest()[:20]
            ident = f"publico-{nome}-{h}"
            p = base / "fila" / (ident + ".json")
            if p.exists():
                continue
            ext = ".png" if img[:8] == b"\x89PNG\r\n\x1a\n" else ".jpg"
            midia = base / "midia" / (ident + ext)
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


def coletar_publicos(base: Path) -> list[str]:
    """Baixa para a fila privada os encartes públicos do Assaí e da Nova Era."""
    from . import assai, nova_era

    hoje = hoje_manaus()
    criados = []
    for nome, modulo in (("assai", assai), ("nova_era", nova_era)):
        try:
            res = modulo.coletar(hoje, RAIZ / "data" / "assai.json", atualizar_legado=False) if nome == "assai" else modulo.coletar(hoje)
            criados.extend(salvar_pendentes(base, nome, res.get("pendentes_visao") or []))
        except Exception as erro:
            import sys
            print(f"erro ao baixar {nome}: {erro}", file=sys.stderr)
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


def _jobs(base: Path, atual: dict | None = None) -> list[dict]:
    jobs = []
    for p in sorted((base / "fila").glob("*.json")):
        j = ler(p)
        if atual is not None and j.get("id") == atual.get("id"):
            j = atual
        jobs.append(j)
    return jobs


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
    from .estado import chave_rede, recalcular_fontes

    rede = str(leitura.get("rede") or job.get("rede") or "").strip()
    processado = {**job, "status": "processado", "rede_conferida": rede}
    chaves = [chave_rede(rede)]
    # Recalcula também as outras redes lidas, preservando fontes sem relação com a leitura.
    for o in doc["ofertas"]:
        if o.get("fonte") == "bot" and chave_rede(o.get("rede")) not in chaves:
            chaves.append(chave_rede(o.get("rede")))
    recalcular_fontes(doc, hoje, chaves=chaves, jobs=_jobs(base, processado))
    erros = validar_documento(doc)
    if erros:
        raise ValueError("; ".join(erros[:8]))
    gravar(doc, saida)
    job.update({"status": "processado", "processado_em": agora_manaus().isoformat(), "ofertas_gravadas": len(novas), "rede_conferida": rede})
    salvar(p, job)
    return len(novas), len(leitura["ofertas"]) - len(novas)


def publicar(saida: Path) -> None:
    if saida.resolve() != (RAIZ / "data" / "ofertas_encartes.json").resolve():
        raise ValueError("--publicar exige --saida igual a data/ofertas_encartes.json do repositório")

    def rodar(*args):
        return subprocess.run(["git", *args], cwd=RAIZ, text=True, encoding="utf-8", errors="replace", capture_output=True)

    def git(*args):
        r = rodar(*args)
        if r.returncode:
            raise subprocess.CalledProcessError(r.returncode, r.args, r.stdout, r.stderr)
        return r

    arquivo = "data/ofertas_encartes.json"
    if git("branch", "--show-current").stdout.strip() not in {"main", "deploy-cesta-v340"}:
        raise ValueError("publique a partir de uma cópia atualizada da main")
    remotos = git("remote").stdout.split()
    remoto = "origin" if "origin" in remotos else "github" if "github" in remotos else ""
    if not remoto:
        raise ValueError("repositório sem remoto origin")
    if git("diff", "--cached", "--name-only").stdout.strip():
        raise ValueError("há outros arquivos preparados para commit")
    if git("status", "--porcelain", "--untracked-files=no", "--", ".", ":(exclude)" + arquivo).stdout.strip():
        raise ValueError("há outras alterações locais; nada foi publicado")

    def conferir(doc):
        erros = validar_documento(doc)
        if erros:
            raise ValueError("; ".join(erros[:8]))
        if any(o.get("fonte") == "assai" for o in doc.get("ofertas") or []):
            raise ValueError("documento contém ofertas do OCR antigo do Assaí")

    conferir(ler(saida))
    if git("status", "--porcelain", "--", arquivo).stdout.strip():
        git("add", "--", arquivo)
        git("commit", "-m", "encartes: ofertas conferidas por bot", "--", arquivo)

    ultimo = ""
    for _ in range(4):
        r = rodar("pull", "--rebase", "--no-autostash", remoto, "main")
        while r.returncode:
            conflitos = git("diff", "--name-only", "--diff-filter=U").stdout.split()
            if conflitos != [arquivo]:
                if (RAIZ / git("rev-parse", "--git-path", "rebase-merge").stdout.strip()).exists() or (
                    RAIZ / git("rev-parse", "--git-path", "rebase-apply").stdout.strip()
                ).exists():
                    rodar("rebase", "--abort")
                raise ValueError("falha ao atualizar com pull --rebase: " + (r.stderr or r.stdout).strip())
            try:
                def etapa(n):
                    v = rodar("show", f":{n}:{arquivo}")
                    return json.loads(v.stdout) if v.returncode == 0 else {"ofertas": [], "fontes": {}}

                base, atual, local = etapa(1), etapa(2), etapa(3)
                anteriores = {json.dumps(o, sort_keys=True, ensure_ascii=False) for o in base.get("ofertas") or []}
                adicionadas = [
                    o for o in local.get("ofertas") or []
                    if o.get("fonte") == "bot" and json.dumps(o, sort_keys=True, ensure_ascii=False) not in anteriores
                ]
                junto = dict(atual)
                junto["ofertas"] = unificar([*(atual.get("ofertas") or []), *adicionadas], hoje_manaus())
                junto["gerado_em"] = agora_manaus().isoformat()
                junto["fontes"] = dict(atual.get("fontes") or {})
                junto["fontes"]["bot"] = {
                    "status": "ok",
                    "itens": sum(1 for o in junto["ofertas"] if o.get("fonte") == "bot"),
                    "motivo": None,
                    "paginas_falhas": [],
                }
                from .estado import chave_rede, recalcular_fontes

                chaves = list(dict.fromkeys(
                    chave_rede(o.get("rede")) for o in junto["ofertas"] if o.get("fonte") == "bot"
                ))
                for k, meta in (local.get("fontes") or {}).items():
                    if k != "bot" and meta.get("paginas_conferidas"):
                        if k not in chaves:
                            chaves.append(k)
                        destino = dict(junto["fontes"].get(k) or {})
                        destino["paginas_conferidas"] = [
                            *(destino.get("paginas_conferidas") or []),
                            *meta["paginas_conferidas"],
                        ]
                        junto["fontes"][k] = destino
                recalcular_fontes(junto, hoje_manaus(), chaves=chaves)
                conferir(junto)
            except Exception:
                rodar("rebase", "--abort")
                raise
            gravar(junto, saida)
            git("add", "--", arquivo)
            if rodar("diff", "--cached", "--quiet").returncode == 0:
                r = rodar("-c", "core.editor=true", "rebase", "--skip")
            else:
                r = rodar("-c", "core.editor=true", "rebase", "--continue")
            if r.returncode and not git("diff", "--name-only", "--diff-filter=U").stdout.strip():
                rodar("rebase", "--abort")
                raise ValueError("falha ao concluir rebase: " + (r.stderr or r.stdout).strip())
        if git("rev-list", "--count", f"{remoto}/main..HEAD").stdout.strip() == "0":
            print("nada novo para publicar")
            return
        # Só publica commits desta rotina ou alterações anteriores da branch.
        p = rodar("push", remoto, "HEAD:main")
        if p.returncode == 0:
            print("publicado: " + git("rev-parse", "--short", "HEAD").stdout.strip())
            return
        ultimo = (p.stderr or p.stdout).strip()
    raise ValueError("não publicou; os dados continuam salvos no commit local: " + ultimo)


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--fila", default=str(FILA_PADRAO), help="pasta que contém fila/ e midia/")
    sub = p.add_subparsers(dest="acao", required=True)
    sub.add_parser("listar")
    sub.add_parser("coletar-publicos")
    sub.add_parser("publicar")
    for nome in ("texto", "descartar"):
        sub.add_parser(nome).add_argument("--id", required=True)
    rec = sub.add_parser("recalcular", help="Recalcula a situação das fontes sem alterar as ofertas")
    rec.add_argument("--saida", default=str(ARQUIVO))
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
        elif a.acao == "recalcular":
            from .estado import chave_rede, recalcular_fontes

            saida = Path(a.saida)
            doc = ler(saida)
            chaves = [k for k in (doc.get("fontes") or {}) if k != "bot"]
            for o in doc.get("ofertas") or []:
                chaves.append(chave_rede(o.get("rede")))
            # Fontes sem leitura por bot mantêm seus avisos, mas recebem a contagem real.
            recalcular_fontes(doc, hoje_manaus(), chaves=chaves, jobs=_jobs(base))
            gravar(doc, saida)
            print(json.dumps({k: {"status": v.get("status"), "itens": v.get("itens")} for k, v in doc["fontes"].items()}, ensure_ascii=False))
        elif a.acao == "publicar":
            publicar(RAIZ / "data" / "ofertas_encartes.json")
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

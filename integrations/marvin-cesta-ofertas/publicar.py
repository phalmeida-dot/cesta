"""Sincroniza ofertas do Zeroum com data/ofertas_encartes.json.

Sem gh. Usa git se o remoto estiver disponível; senão grava o arquivo para cópia manual.
Não lê nem imprime credenciais.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ))

from collector.encartes.esquema import (  # noqa: E402
    CAMPOS_OFERTA,
    UNIDADE_PRECO,
    agora_manaus,
    carregar,
    gravar,
    hoje_manaus,
    unificar,
    validar_documento,
)


def git(args, cwd):
    return subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True)


def remoto(repo: Path) -> dict:
    git(["fetch", "origin", "main"], repo)
    show = git(["show", "origin/main:data/ofertas_encartes.json"], repo)
    if show.returncode != 0:
        return carregar(repo / "data" / "ofertas_encartes.json")
    try:
        return json.loads(show.stdout)
    except ValueError:
        return carregar(repo / "data" / "ofertas_encartes.json")


def so_permitidos(doc: dict) -> dict:
    ofertas = []
    for o in doc.get("ofertas") or []:
        if o.get("fonte") == "assai":
            continue
        ofertas.append({k: o.get(k) for k in CAMPOS_OFERTA if k in o})
    limpo = {
        "versao": 1,
        "gerado_em": doc.get("gerado_em"),
        "fuso": "America/Manaus",
        "unidade_preco": doc.get("unidade_preco") or UNIDADE_PRECO,
        "ofertas": ofertas,
        "fontes": doc.get("fontes") or {},
    }
    erros = validar_documento(limpo)
    if erros:
        raise SystemExit("esquema recusado: " + "; ".join(erros[:6]))
    return limpo


def main(argv=None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--repo", default=str(RAIZ))
    p.add_argument("--local", required=True, help="JSON privado do Zeroum")
    p.add_argument("--saida-manual", default="")
    p.add_argument("--publicar", action="store_true", help="commit e push só de data/ofertas_encartes.json")
    args = p.parse_args(argv)
    repo = Path(args.repo)
    local = carregar(args.local)
    base = remoto(repo) if (repo / ".git").exists() else carregar(repo / "data" / "ofertas_encartes.json")
    hoje = hoje_manaus()
    juntos = {
        "versao": 1,
        "gerado_em": agora_manaus().isoformat(),
        "fuso": "America/Manaus",
        "unidade_preco": UNIDADE_PRECO,
        "ofertas": unificar([*(base.get("ofertas") or []), *(local.get("ofertas") or [])], hoje),
        "fontes": {**(base.get("fontes") or {}), **(local.get("fontes") or {})},
    }
    juntos = so_permitidos(juntos)
    destino = Path(args.saida_manual) if args.saida_manual else repo / "data" / "ofertas_encartes.json"
    gravar(juntos, destino)
    print(f"gravado {destino} com {len(juntos['ofertas'])} ofertas")
    if not args.publicar:
        return 0
    git(["add", "--", "data/ofertas_encartes.json"], repo)
    st = git(["diff", "--cached", "--quiet"], repo)
    if st.returncode == 0:
        print("nada a publicar")
        return 0
    commit = git(["commit", "-m", "encartes: atualiza ofertas_encartes.json"], repo)
    if commit.returncode != 0:
        print((commit.stderr or "")[-400:])
        return 1
    for _ in range(4):
        git(["fetch", "origin", "main"], repo)
        reb = git(["rebase", "origin/main"], repo)
        if reb.returncode != 0:
            git(["checkout", "--ours", "--", "data/ofertas_encartes.json"], repo)
            git(["add", "--", "data/ofertas_encartes.json"], repo)
            git(["rebase", "--continue"], repo)
        push = git(["push", "origin", "HEAD:main"], repo)
        if push.returncode == 0:
            print("publicado")
            return 0
    print("não publicou: use --saida-manual e copie o JSON")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())

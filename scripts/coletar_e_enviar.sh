#!/usr/bin/env bash
# Fallback: rode na máquina local (de preferência com saída no Brasil) se o
# GitHub Actions for bloqueado por IP. Coleta, commita só o catálogo e envia.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -x .venv/bin/python ]]; then
  PY=.venv/bin/python
else
  PY=python3
fi

"$PY" -m collector "$@"

paths=(data/precos.json)
git add data/precos.json
if [[ -d data/partes ]]; then
  git add -A data/partes
  paths+=(data/partes)
fi

if git diff --cached --quiet; then
  echo "Nada mudou no catálogo."
  exit 0
fi

git commit -m "coleta: atualiza preços" -- "${paths[@]}"
git push origin HEAD

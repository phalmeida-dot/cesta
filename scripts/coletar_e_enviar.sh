#!/usr/bin/env bash
# Reserva: rode na máquina local (de preferência com saída no Brasil) se o
# GitHub Actions for bloqueado por IP. Coleta, confere, grava só o catálogo e envia.
set -euo pipefail
cd "$(dirname "$0")/.."

# Uma execução por vez.
exec 9> "${TMPDIR:-/tmp}/cesta-coleta.lock"
if ! flock -n 9; then
  echo "Já existe uma coleta em andamento." >&2
  exit 1
fi

if ! git diff --cached --quiet; then
  echo "Há arquivos preparados para outro commit. Grave ou retire antes de coletar." >&2
  exit 1
fi

if [[ -x .venv/bin/python ]]; then
  PY=.venv/bin/python
else
  PY=python3
fi

"$PY" -m collector "$@"
# Catálogo recusado pela montagem ou pelos testes não é enviado.
bash scripts/montar_site.sh
"$PY" -m pytest -q
node --no-warnings --test tests/*.test.mjs

# ofertas_encartes.json não entra: é da rotina de encartes/WhatsApp e esta coleta não pode apagá-lo.
git checkout -- data/ofertas_encartes.json 2>/dev/null || true

# Os mesmos arquivos que o GitHub Actions grava.
caminhos=(data/precos.json data/assai.json data/composicao.json data/historico data/partes)
git add -A -- "${caminhos[@]}"

if git diff --cached --quiet; then
  echo "Nada mudou no catálogo."
  exit 0
fi

git commit -m "coleta: atualiza preços" -- "${caminhos[@]}"
git push origin HEAD

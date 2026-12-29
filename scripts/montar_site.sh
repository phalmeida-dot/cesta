#!/usr/bin/env bash
# Monta _site para o GitHub Pages (usado por pages.yml e coleta.yml).
# Falha alto se o build do índice v3 falhar: o deploy não acontece e o site anterior continua no ar.
# Uso: bash scripts/montar_site.sh [pasta de saída]. CESTA_DADOS troca a pasta de dados (só nos testes).
set -euo pipefail
cd "$(dirname "$0")/.."
SAIDA="${1:-_site}"
DADOS="${CESTA_DADOS:-data}"
case "$SAIDA" in
  _site | _site_*) ;;
  *) echo "pasta de saída inválida: $SAIDA (use _site ou _site_algo)" >&2; exit 2 ;;
esac
rm -rf "$SAIDA"
mkdir -p "$SAIDA/data"
cp index.html classico.html sw.js manifest.webmanifest "$SAIDA/"
cp -r css js icons "$SAIDA/"
cp -r "$DADOS"/. "$SAIDA/data/"
# classico.html só redireciona quem guardou o endereço antigo.
# Arquivos de trabalho do coletor: não são lidos pelo app.
rm -f "$SAIDA/data/historico/ultimos_precos.json" "$SAIDA/data/partes/.gitkeep"
node --no-warnings scripts/build_app.mjs "$SAIDA"

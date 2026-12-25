#!/usr/bin/env bash
# Monta _site para o GitHub Pages (usado por pages.yml e coleta.yml).
# Falha alto se o build do índice v3 falhar: o deploy não acontece e o site anterior continua no ar.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf _site
mkdir -p _site
cp index.html classico.html sw.js manifest.webmanifest _site/
cp -r css js vendor icons data _site/
node --no-warnings scripts/build_app.mjs _site

// Build do Cesta v3: funde todas as fontes UMA vez (no GitHub Actions) e grava
// arquivos compactos prontos para o app abrir na hora.
//   node scripts/build_app.mjs <pasta-de-saída>
// Lê data/*.json (contrato das rotinas de coleta inalterado) e grava
// <saída>/data/v3/indice.json e <saída>/data/v3/inicio.json, além de embutir o
// início em <saída>/index.html quando o arquivo existir lá.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { fundir } from "./fundir.mjs";
import { montarDados } from "../js/v3/dados.js";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const saida = process.argv[2] || join(raiz, "_site");
const t0 = Date.now();
const fusao = fundir(join(raiz, "data"), Date.now(), { estrito: true });
const { indice, inicio } = montarDados(fusao);
// Trava: catálogo vazio ou quebrado nunca vai ao ar.
if (indice.p.length < 5000 || indice.l.length < 20 || !inicio.itens.length) {
  console.error(`build v3 abortado: catálogo suspeito (${indice.p.length} produtos, ${indice.l.length} lojas, ${inicio.itens.length} itens no início)`);
  process.exit(1);
}
mkdirSync(join(saida, "data", "v3"), { recursive: true });
const txtIndice = JSON.stringify(indice);
const txtInicio = JSON.stringify(inicio);
writeFileSync(join(saida, "data", "v3", "indice.json"), txtIndice);
writeFileSync(join(saida, "data", "v3", "inicio.json"), txtInicio);
const html = join(saida, "index.html");
if (existsSync(html)) {
  const doc = readFileSync(html, "utf8");
  const marca = '<script id="inicio-dados" type="application/json">null</script>';
  if (doc.includes(marca)) {
    const seguro = txtInicio.replace(/</g, "\\u003c");
    writeFileSync(html, doc.replace(marca, '<script id="inicio-dados" type="application/json">' + seguro + "</script>"));
  }
}
console.log(`build v3: ${indice.p.length} produtos, ${indice.l.length} lojas, índice ${(txtIndice.length / 1048576).toFixed(2)} MB, início ${(txtInicio.length / 1024).toFixed(1)} KB, ${Date.now() - t0} ms`);

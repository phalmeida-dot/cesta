// Build do Cesta v3: funde todas as fontes UMA vez (no GitHub Actions) e grava
// arquivos compactos prontos para o app abrir na hora.
//   node scripts/build_app.mjs <pasta-de-saída>
// Lê data/*.json (contrato das rotinas de coleta inalterado) e grava
// <saída>/data/v3/indice.json e <saída>/data/v3/inicio.json, além de embutir o
// início em <saída>/index.html quando o arquivo existir lá.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { fundir, lerJson } from "./fundir.mjs";
import { marcarRotulos, montarDetalhes, montarOfertas } from "./extras.mjs";
import { montarDados } from "../js/v3/dados.js";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const saida = process.argv[2] || join(raiz, "_site");
const dados = process.env.CESTA_DADOS || join(raiz, "data"); // outra pasta só nos testes
const t0 = Date.now();
const agora = process.env.CESTA_DADOS && process.env.CESTA_AGORA ? Date.parse(process.env.CESTA_AGORA) : Date.now();
const fusao = fundir(dados, agora, { estrito: true });
const montado = montarDados(fusao, agora);
const { indice, inicio } = montado;
const composicao = lerJson(dados, "composicao.json");
marcarRotulos(indice, composicao);
// Trava: catálogo vazio ou quebrado nunca vai ao ar. O mínimo só muda no recorte usado pelos testes.
const minimo = (process.env.CESTA_DADOS && Number(process.env.CESTA_MINIMO)) || 5000;
if (indice.p.length < minimo || indice.l.length < 20 || !inicio.itens.length) {
  console.error(`build v3 abortado: catálogo suspeito (${indice.p.length} produtos, ${indice.l.length} lojas, ${inicio.itens.length} itens no início)`);
  process.exit(1);
}
mkdirSync(join(saida, "data", "v3"), { recursive: true });
const txtIndice = JSON.stringify(indice);
const txtInicio = JSON.stringify(inicio);
writeFileSync(join(saida, "data", "v3", "indice.json"), txtIndice);
writeFileSync(join(saida, "data", "v3", "inicio.json"), txtInicio);
const hoje = new Date(agora - 4 * 3600000).toISOString().slice(0, 10);
writeFileSync(join(saida, "data", "v3", "ofertas.json"), JSON.stringify(montarOfertas({ ...montado, fusao, series: lerJson(join(dados, "historico"), "series_mercados.json"), hoje })));
mkdirSync(join(saida, "data", "v3", "detalhes"), { recursive: true });
montarDetalhes({ ...montado, composicao, pasta: dados }).forEach((f, i) => writeFileSync(join(saida, "data", "v3", "detalhes", i + ".json"), JSON.stringify(f)));
// A versão e a data vivem só em versao.json. O app lê o texto do rodapé.
const versao = JSON.parse(readFileSync(join(raiz, "versao.json"), "utf8"));
if (!/^\d+\.\d+\.\d+$/.test(versao.numero) || !/^\d{4}-\d{2}-\d{2}$/.test(versao.data)) throw new Error("versao.json inválido");
const textoVersao = "v" + versao.numero + " · " + versao.data.split("-").reverse().join("/");
// Resumo do código do app: muda o nome do cache a cada versão publicada, sem depender de alguém lembrar.
// Os dados do dia não entram, para uma coleta não reinstalar o app.
const codigo = createHash("sha256");
for (const pasta of ["js/v3", "js/comum", "css", "."]) {
  for (const f of readdirSync(join(raiz, pasta)).sort()) if (/\.(js|css|html|webmanifest)$/.test(f) && f !== "playwright.config.js") codigo.update(f).update(readFileSync(join(raiz, pasta, f)));
}
codigo.update(readFileSync(join(raiz, "versao.json")));
const build = codigo.digest("hex").slice(0, 10);
const sw = join(saida, "sw.js");
if (existsSync(sw)) writeFileSync(sw, readFileSync(sw, "utf8").replace('const BUILD = "__BUILD__"', 'const BUILD = "' + build + '"').replace('"cesta-v__VERSAO__-"', JSON.stringify("cesta-v" + versao.numero + "-" + versao.data + "-")));
const html = join(saida, "index.html");
if (existsSync(html)) {
  const doc = readFileSync(html, "utf8").replace('content="__BUILD__"', 'content="' + build + '"').replace("__VERSAO__", textoVersao);
  const marca = '<script id="inicio-dados" type="application/json">null</script>';
  if (!doc.includes(marca)) throw new Error("index.html sem o lugar dos dados do início");
  const seguro = txtInicio.replace(/</g, "\\u003c");
  writeFileSync(html, doc.replace(marca, () => '<script id="inicio-dados" type="application/json">' + seguro + "</script>"));
}
console.log(`build v3: ${indice.p.length} produtos, ${indice.l.length} lojas, índice ${(txtIndice.length / 1048576).toFixed(2)} MB, início ${(txtInicio.length / 1024).toFixed(1)} KB, ${Date.now() - t0} ms`);

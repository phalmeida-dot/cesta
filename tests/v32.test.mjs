// Aceites da v3.2 que não precisam de navegador.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  chaveDaLinha, criarBusca, equivalentes, mapasDeChave, ondeComprar, precosDaLista, rankingLojaUnica, catalogoLojas, redeDaLoja, resolverItem, soPrecosValidos,
} from "../js/v3/nucleo.js";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => readFileSync(join(raiz, f), "utf8");

function ranking(lojas, produtos, tipo = "rede") {
  const chave = lojas.map((l) => redeDaLoja(l[0]).chave);
  const itens = produtos.map((_, i) => ({ idx: i, idxs: [i], qtd: 1 }));
  const precos = precosDaLista(produtos, lojas, itens, (li) => chave[li]);
  return rankingLojaUnica(precos, itens, lojas, new Map(catalogoLojas(lojas).redes.map((r) => [r.chave, r])), { tipo });
}

test("selo: loja com mais itens e 25% acima da mediana não é a mais barata", () => {
  const lojas = [["Carrefour", "", "site"], ["Assaí", "", "site"], ["Nobre Supermercado", "", "site"]];
  // Carrefour tem os 5 itens a 1250; Assaí tem 4 a 900; Nobre tem 5 a 1000 em 4 e fica sem o último.
  const produtos = Array.from({ length: 5 }, (_, i) => ["Item " + i, "", 1, "kg", "", i < 4 ? [0, 1250, 0, 1, 900, 0, 2, 1000, 0] : [0, 1000, 0]]);
  const rk = ranking(lojas, produtos);
  const de = (nome) => rk.find((l) => l.nome.startsWith(nome));
  assert.equal(rk[0].nome, "Carrefour");
  assert.equal(rk[0].cobertos, 5);
  assert.ok(rk[0].economiaMedianaPct < -15);
  assert.equal(rk[0].seloCobertura, true);
  assert.ok(!rk[0].seloMedia);
  assert.equal(de("Assaí").seloMedia, true);
  assert.equal(rk.filter((l) => l.seloMedia).length, 1);
});

test("selo: loja com um item só, muito barato, não recebe selo de preço", () => {
  const lojas = [["Carrefour", "", "site"], ["Assaí", "", "site"], ["Vitoria", "", "site"]];
  const produtos = Array.from({ length: 5 }, (_, i) => ["Item " + i, "", 1, "kg", "", i ? [0, 1200, 0, 1, 1000, 0] : [0, 1200, 0, 1, 1000, 0, 2, 100, 0]]);
  assert.ok(!ranking(lojas, produtos).find((l) => l.nome === "Vitória").seloMedia);
});

test("selo: diferença pequena nos itens em comum vira \"preços parecidos\", sem selo", () => {
  const lojas = [["Super Nova Era", "", "site"], ["Atacadão", "", "site"], ["Carrefour", "", "site"]];
  // Nova Era ganha do Atacadão por 44 centavos em 15 itens; o Carrefour é o caro que puxa a mediana.
  const produtos = Array.from({ length: 15 }, (_, i) => ["Item " + i, "", 1, "kg", "", [0, i ? 1000 : 956, 0, 1, 1000, 0, 2, 1300, 0]]);
  const rk = ranking(lojas, produtos);
  assert.ok(!rk.some((l) => l.seloMedia));
  assert.equal(rk[0].parecidos, true);
});

test("selo: sem concorrente de outra rede não há disputa", () => {
  const lojas = [["Super Nova Era", "", "site"], ["Super Nova Era", "Da Paz", "nota"], ["Atacadão", "", "site"]];
  const produtos = Array.from({ length: 10 }, (_, i) => ["Item " + i, "", 1, "kg", "", i ? [0, 800, 0, 1, 1200, 0] : [0, 800, 0, 1, 1200, 0, 2, 1500, 0]]);
  assert.ok(!ranking(lojas, produtos).some((l) => l.seloMedia));
  assert.ok(!ranking(lojas, produtos, "loja").some((l) => l.seloMedia), "duas unidades da mesma rede não disputam entre si");
});

test("selo: preço em dúvida não decide quem é mais barato", () => {
  const lojas = [["Assaí", "", "site"], ["Atacadão", "", "site"]];
  const produtos = Array.from({ length: 5 }, (_, i) => ["Item " + i, "", 1, "kg", "", i ? [0, 1000, 0, 1, 1000, 0] : [0, 100, 0, 1, 2000, 0], ...(i ? [] : ["", { d: 1 }])]);
  assert.ok(!ranking(lojas, produtos).some((l) => l.seloMedia));
});

test("caixa e unidade com o mesmo código são dois itens, cada um com o próprio preço", () => {
  const ean = "7896423421118";
  const produtos = [
    ["Chocolate Twix Caramelo 40g", "Twix", 0.04, "kg", ean, [0, 399, 0]],
    ["Chocolate Twix Caramelo 40g Caixa 18 Unidades", "Twix", 0.72, "kg", ean, [0, 5990, 0], "ean:" + ean + ":0.72kg"],
  ];
  const mapas = mapasDeChave(produtos);
  const chaves = produtos.map(chaveDaLinha);
  assert.notEqual(chaves[0], chaves[1]);
  assert.deepEqual(chaves.map((k) => resolverItem({ k }, produtos, mapas).idx), [0, 1]);
  const conta = ondeComprar(produtos, [["Atacadão", "", "site"]], chaves.map((_, i) => ({ idx: i, idxs: [i], qtd: 1 })));
  assert.deepEqual(conta.linhas.map((l) => l.preco), [399, 5990]);
  assert.equal(conta.separado, 6389);
});

test("preço um dia além do limite sai da conta; no limite, fica; sem data, sai", () => {
  const dias = ["2026-12-10", "2026-12-11", "2026-12-21"];
  const p = [["Arroz", "", 1, "kg", "", [0, 100, 0, 1, 200, 1, 2, 300, 2, 3, 50, -1]]];
  assert.deepEqual(soPrecosValidos(p, { dias, hoje: "2026-12-21" })[0][5], [1, 200, 1, 2, 300, 2]);
  assert.deepEqual(soPrecosValidos(p, { dias, hoje: "2026-12-21", x: { "0:2": ["", "2026-12-20"] } })[0][5], [1, 200, 1], "encarte vencido também sai");
});

test("produto parecido exige a mesma linha e o mesmo tamanho", () => {
  const p = (nome, q = 0.5) => [nome, "", q, "kg", "", [0, 100, 0]];
  const produtos = [p("Café Torrado Pilão 500g"), p("Café Descafeinado Pilão 500g"), p("Café Torrado Melitta 250g", 0.25), p("Macarrão Integral 500g")];
  assert.deepEqual(equivalentes(produtos, criarBusca(produtos), 0).filter((i) => i !== 0), []);
});

test("item da lista antiga: código que virou duas embalagens pede escolha, nome igual é achado", () => {
  const produtos = [["Quiabo 1kg", "", 1, "kg", "", []], ["Arroz A", "", 1, "kg", "7893500024682", [], "ean:7893500024682:1kg"], ["Arroz A", "", 5, "kg", "7893500024682", [], "ean:7893500024682:5kg"]];
  const mapas = mapasDeChave(produtos);
  assert.deepEqual(resolverItem({ k: "ean:7893500024682", nome: "Arroz A" }, produtos, mapas), { opcoes: [1, 2] });
  assert.deepEqual(resolverItem({ k: "id-antigo", nome: "quiabo 1KG" }, produtos, mapas), { idx: 0 });
  assert.equal(resolverItem({ k: "id-antigo", nome: "Outra coisa" }, produtos, mapas), null);
});

// ---------- montagem do site ----------
const recorte = join(raiz, "tests/fixtures/catalogo");
function montar(mudar, env = {}) {
  const pasta = mkdtempSync(join(tmpdir(), "cesta-"));
  try {
    const dados = join(pasta, "data");
    cpSync(recorte, dados, { recursive: true });
    mudar(dados);
    const r = spawnSync(process.execPath, ["--no-warnings", join(raiz, "scripts/build_app.mjs"), join(pasta, "site")], {
      encoding: "utf8", env: { ...process.env, CESTA_DADOS: dados, CESTA_AGORA: "2026-12-21T20:00:00Z", CESTA_MINIMO: "", ...env },
    });
    let indice = null;
    try { indice = readFileSync(join(pasta, "site/data/v3/indice.json"), "utf8"); } catch {}
    return { codigo: r.status, saida: r.stdout + r.stderr, indice };
  } finally { rmSync(pasta, { recursive: true, force: true }); }
}
const editar = (dados, f) => {
  const arq = join(dados, "precos.json");
  const doc = JSON.parse(readFileSync(arq, "utf8"));
  f(doc);
  writeFileSync(arq, JSON.stringify(doc));
};

test("catálogo de 100 produtos derruba a montagem", () => {
  const r = montar((d) => { editar(d, (doc) => { doc.produtos.length = 100; }); rmSync(join(d, "sefaz_aberto.json")); });
  assert.notEqual(r.codigo, 0);
  assert.match(r.saida, /catálogo suspeito/);
  assert.equal(r.indice, null);
});

test("catálogo em partes dá o mesmo índice; parte ausente derruba a montagem", () => {
  const dividir = (d, faltar) => {
    let partes;
    editar(d, (doc) => { partes = [doc.produtos.slice(0, 700), doc.produtos.slice(700)]; doc.produtos = []; doc.partes = ["p1.json", "p2.json"]; });
    cpSync(join(d, "historico/indice.json"), join(d, "partes/x"));
    partes.forEach((p, i) => { if (i !== faltar) writeFileSync(join(d, "partes", `p${i + 1}.json`), JSON.stringify(p)); });
  };
  const env = { CESTA_MINIMO: "500" };
  const inteiro = montar(() => {}, env);
  assert.equal(inteiro.codigo, 0, inteiro.saida);
  const partido = montar((d) => dividir(d), env);
  assert.equal(partido.codigo, 0, partido.saida);
  assert.equal(partido.indice, inteiro.indice);
  assert.notEqual(montar((d) => dividir(d, 1), env).codigo, 0);
});

// ---------- arquivos do app ----------
test("a versão vive só em versao.json e a montagem a escreve no app", () => {
  const v = JSON.parse(ler("versao.json"));
  assert.match(v.numero, /^\d+\.\d+\.\d+$/);
  assert.match(v.data, /^\d{4}-\d{2}-\d{2}$/);
  for (const f of ["index.html", "js/v3/app.js", "sw.js", "package.json", "README.md"]) assert.ok(!ler(f).includes(v.numero), f + " traz a versão escrita à mão");
  const pasta = mkdtempSync(join(tmpdir(), "cesta-"));
  try {
    for (const f of ["index.html", "sw.js"]) cpSync(join(raiz, f), join(pasta, f));
    const r = spawnSync(process.execPath, ["--no-warnings", join(raiz, "scripts/build_app.mjs"), pasta], { encoding: "utf8", env: { ...process.env, CESTA_DADOS: recorte, CESTA_AGORA: "2026-12-21T20:00:00Z", CESTA_MINIMO: "500" } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const html = readFileSync(join(pasta, "index.html"), "utf8"), sw = readFileSync(join(pasta, "sw.js"), "utf8");
    assert.ok(html.includes(">v" + v.numero + " · " + v.data.split("-").reverse().join("/") + "<"));
    assert.ok(sw.includes('"cesta-v' + v.numero + "-" + v.data + '-"'));
    assert.doesNotMatch(html, /__(VERSAO|BUILD)__/);
    assert.match(sw, /const BUILD = "[0-9a-f]{10}"/);
  } finally { rmSync(pasta, { recursive: true, force: true }); }
});

test("uma interface só: classico.html apenas redireciona e nada aponta para ele", () => {
  assert.match(ler("classico.html"), /http-equiv="refresh" content="0; url=\.\/index\.html"/);
  assert.doesNotMatch(ler("classico.html"), /stylesheet|type="module"/);
  for (const f of ["index.html", "js/v3/app.js", "sw.js"]) assert.doesNotMatch(ler(f), /classico\.html|versão clássica/, f);
});

test("sem rede: o service worker guarda todo o código que o app importa", () => {
  const sw = ler("sw.js");
  const vistos = new Set(), fila = ["js/v3/app.js", "js/v3/worker.js"];
  while (fila.length) {
    const f = fila.pop();
    if (vistos.has(f)) continue;
    vistos.add(f);
    for (const m of ler(f).matchAll(/from "(\.[^"]+)"/g)) fila.push(join(dirname(f), m[1]));
  }
  for (const f of vistos) assert.ok(sw.includes('"./' + f + '"'), f + " fora de ESSENCIAIS");
});

test("nenhuma letra menor que 14 px", () => {
  for (const f of ["css/v3.css"]) {
    const css = ler(f).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [regra, n, un] of css.matchAll(/font(?:-size)?:[^;}]*?([\d.]+)(px|rem|em)\b/g)) assert.ok(Number(n) * (un === "px" ? 1 : 16) >= 14, f + ": " + regra);
  }
});

test("nenhuma tela garante produto sem glúten ou sem lactose", () => {
  const arquivos = ["index.html", ...["js/v3", "js/comum"].flatMap((d) => readdirSync(join(raiz, d)).filter((f) => f.endsWith(".js") && f !== "regras.js").map((f) => d + "/" + f))];
  for (const f of arquivos) assert.doesNotMatch(ler(f).replace(/^\s*(\/\/|\*).*$/gm, ""), /(["'`>])\s*sem (gl[uú]ten|lactose)|seguro para (cel|al[eé]rg|dieta)|livre de (gl[uú]ten|leite|lactose)/i, f);
});

test("contraste: texto com 4,5:1 e borda de controle com 3:1 nos dois temas", () => {
  const seis = (h) => (h.length === 4 ? "#" + [...h.slice(1)].map((c) => c + c).join("") : h);
  const blocos = [...ler("css/v3.css").matchAll(/:root(?:\{|:not\(\[data-tema=claro\]\)\{|\[data-tema=escuro\]\{)([^}]*--[^}]*)\}/g)].map((m) => Object.fromEntries([...m[1].matchAll(/--([\w-]+):(#[0-9a-f]{3,6})\b/gi)].map((x) => [x[1], seis(x[2])])));
  assert.equal(blocos.length, 3, "claro, escuro do aparelho e escuro escolhido");
  assert.deepEqual(blocos[2], blocos[1], "o tema escuro é o mesmo nos dois casos");
  const lum = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, k) => t + v * [0.2126, 0.7152, 0.0722][k], 0);
  const razao = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const pares = [["txt", "fundo"], ["txt", "card"], ["sub", "fundo"], ["sub", "card"], ["txt", "realce"], ["sobre-acao", "acao"], ["acao", "card"], ["nota", "card"], ["antigo", "card"],
    ["oferta", "fundo-oferta"], ["nota", "fundo-nota"], ["antigo", "fundo-antigo"], ["online", "fundo-online"], ["alimentos", "fundo-alimentos"], ["sobre-contador", "contador"], ["borda", "card", 3], ["borda", "fundo", 3], ["foco", "fundo", 3]];
  for (const cores of [blocos[0], { ...blocos[0], ...blocos[1] }]) {
    for (const [a, b, min = 4.5] of pares) assert.ok(razao(cores[a], cores[b]) >= min, `${a} sobre ${b}: ${razao(cores[a], cores[b]).toFixed(2)}`);
  }
});

test("o que vai para o site não leva o cupom guardado nem arquivo de trabalho do coletor", () => {
  const script = ler("scripts/montar_site.sh");
  assert.doesNotMatch(script.match(/^cp .*$/gm).join("\n"), /arquivo/);
  assert.match(script, /rm -f .*ultimos_precos\.json/);
  assert.equal(execFileSync("git", ["ls-files", "vendor"], { cwd: raiz, encoding: "utf8" }).includes("qrcode"), false);
});

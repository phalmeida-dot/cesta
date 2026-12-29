import test from "node:test";
import assert from "node:assert/strict";
import { equivalentes, tokens, criarBusca, buscar, ondeComprar, precoPorBase, normalizarMedida, rotuloMedida, textoQuando, formatarPreco } from "../js/v3/nucleo.js";
import { bairroOficial, bairroDoEndereco, nomeLoja, enderecoLegivel, precoComparavel, montarDados, nomeDaRede, medidaConfiavel } from "../js/v3/dados.js";

test("tokens normalizam acento e medida", () => {
  assert.deepEqual(tokens("Arroz 5 KG"), ["arroz", "5kg"]);
  assert.deepEqual(tokens("Óleo de soja 900 ml"), ["oleo", "soja", "900ml"]);
  assert.deepEqual(tokens("leite 1 litro"), ["leite", "1l"]);
});

test("busca: relevância e depois menor preço por kg", () => {
  const p = [
    ["Arroz Japonês Premium 5kg", "", 5, "kg", "", [0, 7999, 0]],
    ["Arroz Tipo 1 Fazenda 5kg", "", 5, "kg", "", [0, 2299, 0, 1, 2399, 0, 2, 2499, 0]],
    ["Biscoito de arroz 5kg", "", 5, "kg", "", [0, 999, 0]],
    ["Feijão Carioca 1kg", "", 1, "kg", "", [0, 699, 0]],
  ];
  const r = buscar(p, criarBusca(p), "arroz 5kg", { dias: ["2026-12-24"], hoje: "2026-12-25" });
  assert.equal(p[r[0]][0], "Arroz Tipo 1 Fazenda 5kg");
  assert.equal(r.length, 3);
  assert.ok(!r.includes(3));
  assert.equal(p[r[2]][0], "Biscoito de arroz 5kg", "palavra no meio do nome fica atrás");
});

test("medidas e preço por base", () => {
  assert.deepEqual(normalizarMedida(500, "g"), { qtd: 0.5, un: "kg" });
  assert.deepEqual(normalizarMedida(900, "ml"), { qtd: 0.9, un: "l" });
  assert.equal(precoPorBase(1000, 0.5, "kg"), "R$ 20,00/kg");
  assert.equal(precoPorBase(1000, 1, "kg"), "", "embalagem de 1 kg não repete o preço");
  assert.equal(precoPorBase(1500, 30, "un"), "R$ 0,50/un");
  assert.equal(rotuloMedida(0.9, "l"), "900 ml");
  assert.equal(formatarPreco(123456), "R$ 1.234,56");
  assert.equal(textoQuando("2026-12-25", "2026-12-25"), "hoje");
  assert.equal(textoQuando("2026-12-20", "2026-12-25"), "20/12");
});

test("bairros e nomes de loja legíveis", () => {
  assert.equal(bairroOficial("ADRIANOPOLIS"), "Adrianópolis");
  assert.equal(bairroOficial("COLONIA STO ANTONIO"), "Colônia Santo Antônio");
  assert.equal(bairroOficial("N S DAS GRACAS"), "Nossa Senhora das Graças");
  assert.equal(bairroOficial("CIDADE NOVA II"), "Cidade Nova");
  assert.equal(bairroOficial("ANDAR 1"), "", "complemento não vira bairro");
  assert.equal(bairroDoEndereco("BRIGADEIRO HILARIO GURJAO, NRO 189, TANCREDO NEVES, MANAUS-AM, CEP 69088-000"), "Tancredo Neves");
  assert.equal(bairroDoEndereco("LAGUNA, NRO 1000, PLANALTO, LOJA DE CONVENIENCIA, MANAUS-AM, CEP 69044-800"), "Planalto");
  assert.equal(nomeLoja("F. DE A. SILVA COMERCIO VAREJISTA DE MERCADORIAS LTDA"), "F. DE A. SILVA");
  assert.equal(enderecoLegivel("DJALMA BATISTA, NRO 276, FLORES, MANAUS-AM, CEP 69058-807"), "Djalma Batista, 276 · CEP 69058-807");
});

test("essenciais não misturam kit da Amazon nem manteiga de palma", () => {
  const acucar = { nome: "Açúcar 1kg", inclui: [/^acucar/, /\b1 ?kg\b/] };
  assert.equal(precoComparavel(acucar, ["Açúcar Cristal União 1kg, Kit 3 Unidades", "", 1, "kg"], [0, 2101, 0], "online"), null);
  assert.deepEqual(precoComparavel(acucar, ["Açúcar Cristal União 1kg", "", 1, "kg"], [0, 499, 0], "nota"), { valor: 499, base: "embalagem" });
  const manteiga = { nome: "Manteiga 200g", inclui: [/^manteiga/] };
  assert.equal(precoComparavel(manteiga, ["Manteiga de Palma Tayna 200g", "", 0.2, "kg"], [0, 869, 0], "nota"), null);
  const ovos = { nome: "Ovos (bandeja)", inclui: [/^ovos?/] };
  assert.deepEqual(precoComparavel(ovos, ["Ovos Brancos 30un", "", 30, "un"], [0, 1500, 0], "nota"), { valor: 50, base: "un" });
  const pao = { nome: "Pão francês", inclui: [/^pao/] };
  assert.equal(precoComparavel(pao, ["Pao Frances 80g", "", 0.08, "kg"], [0, 1099, 0], "nota"), null, "pão de 80 g não é preço por kg");
});

test("lista: melhor mercado único e divisão em 2 por rede", () => {
  const lojas = [["DB", "Flores", "nota"], ["DB", "Japiim", "nota"], ["Assaí", "Aleixo", "nota"], ["Amazon", "", "online"]];
  const p = [
    ["Arroz 5kg", "", 5, "kg", "1", [0, 2500, 0, 2, 2300, 0, 3, 1000, 0]],
    ["Feijão 1kg", "", 1, "kg", "2", [1, 700, 0, 2, 800, 0]],
    ["Café 500g", "", 0.5, "kg", "3", [2, 1900, 0]],
  ];
  const itens = [{ idx: 0, qtd: 2 }, { idx: 1, qtd: 1 }, { idx: 2, qtd: 1 }];
  const r = ondeComprar(p, lojas, itens, { grupo: (li) => lojas[li][0] });
  assert.equal(r.separado, 2300 * 2 + 700 + 1900, "online fica fora do total físico");
  assert.equal(lojas[r.unica[0].loja][0], "Assaí");
  assert.equal(r.unica[0].cobertos, 3);
  assert.equal(r.unica[0].total, 2300 * 2 + 800 + 1900);
  assert.equal(r.par.total, 2300 * 2 + 700 + 1900);
  const visitadas = new Set(r.par.divisao.map((d) => d.loja).filter((l) => l != null));
  assert.deepEqual([...visitadas].sort(), [r.par.a, r.par.b].sort(), "só duas lojas, uma de cada rede");
  const feijao = r.par.divisao.find((d) => d.idx === 1);
  assert.equal(feijao.loja, 1, "mostra a filial onde o preço foi visto");
});

test("montarDados: datas reais, outlier fora e loja com bairro", () => {
  const fusao = {
    doc: { gerado_em: "2026-12-24T10:00:00-04:00", mercados: [{ id: "atacadao_japiim", nome: "Atacadão Japiim", loja: "Manaus Japiim", coleta: { coletado_em: "2026-12-24T13:00:00-04:00" } }] },
    produtos: [{ id: "ean:789", nome: "Café Pilão 500g", ean: "789", quantidade: 500, unidade: "g", ofertas: [
      { mercado: "atacadao_japiim", preco: 2580 },
      { mercado: "sefazx-0", preco: 2600, sefaz: true, data_nota: "2026-12-20" },
      { mercado: "sefazx-1", preco: 2700, sefaz: true, data_nota: "2026-12-19" },
      { mercado: "sefazx-2", preco: 999, sefaz: true, data_nota: "2026-12-17" },
    ] }],
    mercadosNota: [],
    lojasAbertas: [
      { id: "sefazx-0", nome: "DB", grupo: "DB", endereco: "EPHIGENIO SALLES, NRO 200, ADRIANOPOLIS, MANAUS-AM, CEP 69057-050" },
      { id: "sefazx-1", nome: "Carrefour", grupo: "Carrefour", endereco: "DJALMA BATISTA, NRO 276, FLORES, MANAUS-AM, CEP 69058-807" },
      { id: "sefazx-2", nome: "Casas do Óleo", grupo: "Casas do Óleo", endereco: "X, NRO 1, RAIZ, MANAUS-AM, CEP 69000-000" },
    ],
    lojasFisicas: [],
  };
  const { indice, stats } = montarDados(fusao, Date.parse("2026-12-25T05:00:00Z"));
  assert.equal(indice.p.length, 1);
  const f = indice.p[0][5];
  assert.equal(f.length / 3, 3, "R$ 9,99 contra mediana de R$ 25,90 é descartado");
  assert.equal(stats.outliers, 1);
  const lojaAtac = indice.l[f[0]];
  assert.deepEqual(lojaAtac.slice(0, 3), ["Atacadão", "Japiim", "site"]);
  assert.equal(indice.dias[f[2]], "2026-12-24");
  assert.equal(indice.l[f[3]][1], "Adrianópolis");
  assert.equal(indice.dias[f[5]], "2026-12-20");
});

test("rede só pela razão social exata", () => {
  assert.equal(nomeDaRede({ grupo: "Atacadão", razao: "ATACADAO S.A." }), "Atacadão");
  assert.equal(nomeDaRede({ grupo: "Atacadão", razao: "ATACADAO DOS PNEUS LTDA" }), "Atacadao dos Pneus");
  assert.equal(nomeDaRede({ grupo: "DB", razao: "SUPERMERCADOS DB" }), "DB");
  assert.equal(nomeDaRede({ grupo: "DB", razao: "LOOK STORE DB" }), "Look Store Db");
});

test("medida: número do nome não multiplica a embalagem", () => {
  assert.deepEqual(medidaConfiavel({ nome: "Cachaça Tradicional 51 Garrafa 965ml", quantidade: 49215, unidade: "ml" }), { qtd: 0.965, un: "l" });
  assert.deepEqual(medidaConfiavel({ nome: "Sabonete Lux 8 x 85g", quantidade: 680, unidade: "g" }), { qtd: 0.68, un: "kg" });
});

test("caixa na nota não derruba o preço unitário do site", () => {
  const fusao = {
    doc: { mercados: [{ id: "nova_era", nome: "Super Nova Era", coleta: { coletado_em: "2026-12-24T10:00:00-04:00" } }] },
    produtos: [{ id: "ean:1", nome: "Cerveja Skol Lata 269ml", ean: "1", quantidade: 269, unidade: "ml", ofertas: [
      { mercado: "nova_era", preco: 289 },
      { mercado: "n1", preco: 4485, sefaz: true, data_nota: "2026-12-20" },
      { mercado: "n2", preco: 5399, sefaz: true, data_nota: "2026-12-20" },
      { mercado: "n3", preco: 329, sefaz: true, data_nota: "2026-12-20" },
    ] }],
    lojasAbertas: ["n1", "n2", "n3"].map((id, i) => ({ id, nome: "Loja " + i, grupo: "Loja " + i, endereco: "R, NRO 1, CENTRO, MANAUS-AM" })),
  };
  const { indice } = montarDados(fusao);
  const precos = [];
  for (let k = 1; k < indice.p[0][5].length; k += 3) precos.push(indice.p[0][5][k]);
  assert.deepEqual(precos, [289, 329]);
});

test("equivalentes: mesma marca e tamanho, não outra marca", () => {
  const p = [
    ["Cafe Pilao 500g", "", 0.5, "kg", "", []],
    ["Café Pilão Tradicional 500g", "", 0.5, "kg", "", []],
    ["Café Melitta 500g", "", 0.5, "kg", "", []],
    ["Café Pilão 250g", "", 0.25, "kg", "", []],
    ["Café Pilão Descafeinado 500g", "", 0.5, "kg", "", []],
  ];
  assert.deepEqual(equivalentes(p, criarBusca(p), 0), [0, 1]);
  const l = [["Leite Elegê Integral 1L", "", 1, "l", "", []], ["Leite Elegê Integral Tampa 1L", "", 1, "l", "", []], ["Leite Elegê Desnatado 1L", "", 1, "l", "", []]];
  assert.deepEqual(equivalentes(l, criarBusca(l), 0), [0, 1]);
});

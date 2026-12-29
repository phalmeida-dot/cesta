// Cesta básica completa (v2.4): os 13 itens oficiais da cesta básica do DIEESE
// mais os essenciais do carrinho de supermercado, cada um com regras próprias
// para casar com o produto certo (nada de "batata chips" no lugar da batata).
import { fold } from "./busca.js";

/** Ração, infantil e brinquedo. "PET" sozinho é a garrafa e não exclui. */
export const GENERICO = /\bracao|cachorro|\bcaes\b|\bgatos?\b|\bpet ?(shop|food)\b|infantil|brinquedo/;

export const ITENS_CESTA_BASICA = [
  // 13 itens oficiais do DIEESE
  { grupo: "Cesta básica (DIEESE)", nome: "Carne bovina", inclui: [/\b(patinho|coxao mole|coxao duro|alcatra|acem)\b/], exclui: [/wagyu|kobeef|moid|suin|porc|linguica|salsich|isca|\bc\/? ?osso|com osso|short rib|hamburguer|linguica|espetinho|charque|seca\b|sol\b|defumad|conserva/] },
  { grupo: "Cesta básica (DIEESE)", nome: "Leite integral 1L", inclui: [/^leite\b/, /integral/, /\b1 ?l(itro)?\b/], exclui: [/condensado|\bpo\b|fermentad|zero lactose|sem lactose|desnatado|creme de leite|bebida|ninho|a2|coco|chocolate|achocolatado|composto/] },
  { grupo: "Cesta básica (DIEESE)", nome: "Feijão carioca 1kg", inclui: [/^feijao/, /carioca/, /\b1 ?kg\b/], exclui: [/lata|conserva|pronto|cozido|tempero|caldo de|sopa|tropeiro|feijoada|fardo/] },
  { grupo: "Cesta básica (DIEESE)", nome: "Arroz 5kg", inclui: [/^arroz\b/, /\b5 ?kg\b/], exclui: [/biscoito|leite de arroz|farinha|integral|arboreo|japones|sushi|risoto|racao/] },
  { grupo: "Cesta básica (DIEESE)", nome: "Farinha de mandioca 1kg", inclui: [/farinha/, /mandioca/, /\b1 ?kg\b/], exclui: [/temperad|farofa|tapioca|goma/] },
  { grupo: "Cesta básica (DIEESE)", nome: "Batata", inclui: [/^batata (inglesa|branca|lavada|escovada|portuguesa|asterix|monalisa)\b/], exclui: [/doce|palha|frita|chips|pre.?frita|congelad|\bpao\b|nhoque|pure|salsa/] },
  { grupo: "Cesta básica (DIEESE)", nome: "Tomate", inclui: [/^tomate\b/, /\bkg\b/], exclui: [/molho|extrato|pelad|seco|cereja|grape|uva|sweet|passata|catchup|ketchup|desidrat|polpa|triturado|organico/] },
  { grupo: "Cesta básica (DIEESE)", nome: "Pão francês", inclui: [/^pao\b/, /frances/], exclui: [/revenda|cru\b|mini|c\/ ?mant|c\/ ?ovo|com manteiga|com ovo|hamburguer|forma|torrada|sanduiche/] },
  { grupo: "Cesta básica (DIEESE)", nome: "Café 500g", inclui: [/^cafe\b/, /\b500 ?g\b/], exclui: [/grao|graos|capsula|soluvel|espresso|expresso|gourmet|filtro|3 em 1|cappuccino|descafeinado|kit|leite/] },
  { grupo: "Cesta básica (DIEESE)", nome: "Banana", inclui: [/^banana\b/, /\bkg\b/], exclui: [/chips|doce|passa|bananada|farinha|barra|picole|sorvete|bolo|mingau|papinha|bdj/] },
  { grupo: "Cesta básica (DIEESE)", nome: "Açúcar 1kg", inclui: [/^(acucar|açúcar)\b/, /\b1 ?kg\b/], exclui: [/demerara|mascavo|confeiteiro|cristal light|adocante|baunilha|glace|organico|coco|light|diet|refinado|garconete|sach/], preferir: /cristal/ },
  { grupo: "Cesta básica (DIEESE)", nome: "Óleo de soja 900ml", inclui: [/^oleo\b/, /soja/, /900 ?ml/], exclui: [/misto|oliva|composto|kit|girassol|milho|canola|spray/] },
  { grupo: "Cesta básica (DIEESE)", nome: "Manteiga 200g", inclui: [/^manteiga\b/, /200 ?g/], exclui: [/margarina|ghee|garrafa|liquida|cacau|amendoim|croissant|biscoito|pipoca|com ervas|ervas/] },
  // Essenciais do carrinho
  { grupo: "Alimentos do dia a dia", nome: "Frango inteiro", inclui: [/frango inteiro/], exclui: [/temperad|fiesta|chester|defumad|desossad/] },
  { grupo: "Alimentos do dia a dia", nome: "Ovos (bandeja)", inclui: [/^ovos?\b/, /\b(12|18|20|30) ?un/], exclui: [/codorna|chocolate|pascoa|macarrao|talharim|massa|liquido|clara|gema|albumina/] },
  { grupo: "Alimentos do dia a dia", nome: "Macarrão 500g", inclui: [/^macarrao\b/, /\b500 ?g\b/], exclui: [/instantaneo|lamen|miojo|nissin|yakisoba|integral|sem gluten|massa para|lasanha/] },
  { grupo: "Alimentos do dia a dia", nome: "Farinha de trigo 1kg", inclui: [/farinha/, /trigo/, /\b1 ?kg\b/], exclui: [/integral|pizza|pastel|mistura|mix|bolo|rosca/] },
  { grupo: "Alimentos do dia a dia", nome: "Sal 1kg", inclui: [/^sal\b/, /\b1 ?kg\b/], exclui: [/grosso|rosa|himalaia|churrasco|parrilla|ervas|alho|light|marinho|amaciante|salsicha/], preferir: /refinado|iodado|moido/ },
  { grupo: "Alimentos do dia a dia", nome: "Margarina 500g", inclui: [/^margarina\b/, /500 ?g/], exclui: [/zero lactose|sem lactose|light/] },
  { grupo: "Alimentos do dia a dia", nome: "Queijo mussarela", inclui: [/^queijo/, /mussarela|mucarela|mozarela/], exclui: [/ralado|palito|requeijao|vegano|lanche|bufala|light|zero|pizza|sanduich|polenghi|[2-9] ?kg|kg/] },
  { grupo: "Limpeza e higiene", nome: "Sabão em pó", inclui: [/sabao em po|lava.?roupas em po/], exclui: [/liquido|tira.?manchas/] },
  { grupo: "Limpeza e higiene", nome: "Detergente 500ml", inclui: [/^detergente\b/, /500 ?ml/], exclui: [/lava.?loucas|maquina|po\b|desengordurante/] },
  { grupo: "Limpeza e higiene", nome: "Água sanitária 1L", inclui: [/agua sanitaria/, /\b1 ?(l|litro)\b/], exclui: [/alvejante sem cloro/] },
  { grupo: "Limpeza e higiene", nome: "Papel higiênico", inclui: [/^papel higienico/], exclui: [/umedecido/] },
  { grupo: "Limpeza e higiene", nome: "Sabonete", inclui: [/^sabonete\b/, /barra|\b\d+ ?g\b/], exclui: [/liquido|intimo|refil|infantil|glicerinado bebe|bebe/] },
  { grupo: "Limpeza e higiene", nome: "Creme dental", inclui: [/creme dental|pasta de dente/], exclui: [/infantil|kids|tandy|bebe|junior/] },
];

function mercadosDoCatalogo(produto) {
  return new Set((produto.ofertas || []).filter((o) => !o.sefaz && !o.amazon && !o.assai && o.mercado !== "amazon").map((o) => o.mercado)).size;
}

function menorPreco(produto) {
  const precos = (produto.ofertas || []).map((o) => o.preco).filter((p) => p > 0);
  return precos.length ? Math.min(...precos) : Infinity;
}

/** Escolhe o produto que representa o item: prioriza o catálogo com mais mercados. */
export function escolherItemCesta(produtos, item) {
  let melhor = null;
  let melhorNota = -Infinity;
  for (const produto of produtos || []) {
    const nome = fold(produto.nome || "");
    if (GENERICO.test(nome)) continue;
    if (!item.inclui.every((r) => r.test(nome))) continue;
    if ((item.exclui || []).some((r) => r.test(nome))) continue;
    if (!(produto.ofertas || []).length) continue;
    const cat = mercadosDoCatalogo(produto);
    const lojas = new Set((produto.ofertas || []).map((o) => o.mercado)).size;
    const nota = (cat > 0 ? 1000 : 0) + Math.min(cat, 9) * 10 + Math.min(lojas, 30) + (item.preferir && item.preferir.test(nome) ? 5 : 0);
    if (nota > melhorNota || (nota === melhorNota && melhor && menorPreco(produto) < menorPreco(melhor))) {
      melhor = produto;
      melhorNota = nota;
    }
  }
  return melhor;
}

export function montarCestaBasicaCompleta(produtos) {
  return ITENS_CESTA_BASICA.map((item) => ({ item, produto: escolherItemCesta(produtos, item) })).filter((x) => x.produto);
}

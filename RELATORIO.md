# Relatório — Cesta

## Ficha legível

O texto de OCR do Open Food Facts deixa de aparecer quando traz tabela nutricional, endereço, caractere quebrado ou palavras sem sentido. No lugar fica “Ingredientes indisponíveis em boa qualidade”. Glúten, trigo e soja citados no rótulo continuam em destaque, com a ressalva de que vieram do texto. A tabela usa vírgula, kcal inteiro e a ordem da ANVISA, com porção quando existe, Nutri-Score, NOVA e o selo ALTO EM da RDC 429/2020. Favoritar e Composição são botões de 44 px. O service worker é `cesta-v10`.

## Composição (Open Food Facts)

O card tem o botão Composição. Com ficha, os alérgenos aparecem em destaque, junto da tabela por 100 g, do Nutri-Score e do grupo NOVA quando o Open Food Facts informa. Sem código, sem ficha ou item de nota fiscal, a tela mostra um aviso discreto. Os filtros Sem glúten e Sem lactose só entram quando já há ficha suficiente e só consideram o que está no cache.

A consulta usa a API pública por EAN, com User-Agent do Cesta e pausa entre chamadas. O cache fica em `data/composicao.json`. Cada coleta pede no máximo 200 códigos novos e para no HTTP 429. No navegador, o que não está no cache é buscado na hora e guardado no aparelho. A fonte está citada no painel: Open Food Facts, licença ODbL.

## Rodada de 14/12/2026

O card em 390 px não estoura mais: os botões da busca quebram linha, os filtros rolam dentro da coluna e o preço cabe inteiro (`R$ 25,90`). O mesmo vale de 360 a 1440 px, conferido no Playwright.

O mesmo EAN em caixa e em unidade deixa de ser um produto só. Na tela, se a razão de preço passa de 6, o selo “menor preço” some e aparece o aviso de embalagem. Notas da SEFAZ com mais de um dia, ração quando a busca não pede pet e preços longe da mediana ficam de fora; o que resta mostra a idade e a mediana. Na Amazon só entra anúncio com peso ou volume parecido com a busca, com R$/kg ou R$/L.

A coleta diária passa a 05:00 de Manaus (09:00 UTC), para terminar antes do push das 06:50, e o envio faz rebase e tenta de novo se a `main` andar. O histórico do dia 13/12 está em `data/historico/`. Favoritos, código de barras e o plano de dividir a lista entre dois mercados ficam no aparelho.

Ficou de fora: reagrupar agora os 11 mil produtos já gravados (o casamento novo vale na próxima coleta) e publicar o worker da NFC-e.



App PWA em pt-BR para comparar preços de supermercados de Manaus. Sem login. Os preços do arquivo `data/precos.json` foram coletados de verdade nesta máquina; não há preço inventado no app. Exemplos usados só nos testes estão marcados no topo de cada arquivo em `tests/`.

Não publiquei o site em lugar nenhum. O workflow de GitHub Pages está no repositório para o dono ligar quando quiser.

## O que foi feito

- Coletor Python com uma fonte por mercado (`collector/fontes/`). Nova Era, Pátio Gourmet e Atacadão estão ligados. Carrefour, Assaí, DB, Coema, Baratão, Veneza e iFood ficam em `SEM_COLETA`, sem número.
- A coleta usa só as APIs VTEX (`/api/catalog_system/...`, `/api/sessions`, `/api/checkout/...`). A página HTML `/busca/` é recusada no código, porque o robots.txt a proíbe.
- Paginação `_from`/`_to` de no máximo 50 itens, pausa de 0,28 s, até 4 tentativas, timeout de 45 s e user-agent `CestaManaus/1.0 (comparador pessoal de precos de supermercado; Manaus-AM)`.
- Departamento com mais de 2.500 produtos é dividido em subcategorias, porque a VTEX não entrega além disso numa busca só.
- Normalização de nome, marca, EAN, preço, preço de lista, unidade (kg, g, L, ml, un, pacote `NxM`) e preço por kg ou litro. Produto sem EAN válido só agrupa com outro de mesma marca, mesmo tamanho e nome parecido.
- Se uma fonte falhar ou voltar vazia, a coleta anterior dela permanece, com a data antiga. O app avisa.
- PWA estático (manifesto, ícones, service worker) com busca no celular via Fuse.js, tolerante a acento e erro de digitação. Filtro por mercado e por promoção, ordenação por menor preço e por menor preço por kg/L. Lista de compras no `localStorage`, com total por mercado e o mais barato para a lista inteira.
- Workflow `.github/workflows/coleta.yml`: todo dia às 10:00 UTC (06:00 em Manaus) e `workflow_dispatch`. Ele coleta, commita o JSON e publica no GitHub Pages. O fallback local é `./scripts/coletar_e_enviar.sh`.

## Fontes a partir desta VM

A máquina sai por IP dos EUA, no mesmo tipo de região em que roda o GitHub Actions.

- IP `3.41.214.69`, Ashburn, Virginia, AWS (`us-east-1`), em 09/12/2026.
- As três fontes responderam. Isso é um bom indício de que o Actions nos EUA também consegue coletar. Não é garantia: a Cloudflare pode mudar a regra.

| Fonte | Status | Itens no JSON | Tempo | Observação |
|---|---|---:|---:|---|
| Super Nova Era | ok | 4.016 ofertas | 182 s | Catálogo de Manaus, sem CEP. |
| Pátio Gourmet | ok | 4.623 ofertas | 338 s | Catálogo próprio, preços diferentes da Nova Era. |
| Atacadão | ok | 9.578 ofertas | 1.455 s | Sessão no CEP 69090-002. 6.030 SKUs simulados nas duas lojas, 0 lotes com falha. |
| Super Veneza | ok | 54 ofertas | 3 s | WooCommerce, sem EAN. Segunda passagem, 09:42. |

O Atacadão virou duas lojas: Japiim (`atacadaobr286`, 4.999 ofertas) e Cidade Nova (`atacadaobr149`, 4.579 ofertas). A API de região devolveu os nomes “Manaus Japim” e “Manaus Cidade Nova”.

No total, as três VTEX usaram 2.132 requisições. O Veneza entrou depois, com mais 2 requisições à Store API, e o arquivo foi regravado sem zerar as outras fontes. Catálogo atual: **11.276 produtos**, `data/precos.json` com **5.941.544 bytes** (cerca de 5,7 MB), gerado em **09/12/2026 09:42** no horário de Manaus (`2026-12-09T09:42:49-04:00`). Não precisou fragmentar (o limite interno é 7 MB).

Conferência com o estudo do mesmo dia, sem ajustar número nenhum:

| Produto | EAN | Coletado |
|---|---|---|
| Arroz Branco Meu Biju 1 kg | 7893500024682 | Nova Era R$ 5,89 · Pátio R$ 5,99 |
| Arroz Parboilizado Meu Biju 5 kg | 7893500027096 | Nova Era R$ 36,59 |
| Óleo Concórdia 900 ml | 7898247780075 | Nova Era R$ 7,69 (lista R$ 8,29) · Pátio R$ 11,99 |
| Arroz Bulnez 5 kg | 7896401184080 | Japiim R$ 25,90 · Cidade Nova R$ 26,75 |
| Óleo Coamo 900 ml | 7896279600538 | R$ 9,59 nas duas lojas do Atacadão |
| Leite UHT Integral A2 Italac 1 L | 7898080643148 | Nova Era R$ 8,99 · Pátio R$ 10,99 |

Os valores batem com a prova do estudo (incluindo 25,90 contra 26,75 no Bulnez).

## Super Veneza

A loja virtual tem 144 produtos na Store API. Entraram 55 com preço acima de zero e fora de promoção sazonal vencida; um se agrupou com outro e ficaram **54 ofertas**. Foram descartados 76 itens a R$ 0,00 e 13 ovos de Páscoa (categoria “Pascoa cheia de ofertas”), em 09/12/2026, fora da época. Não havia item sem estoque. O arroz Catarinão branco saiu a **R$ 3,99**, como no teste do anexo, e não recebeu EAN inventado. O nome no site não traz gramatura, então ele não foi colado num arroz de 1 kg ou 5 kg de outra loja.

## Cupom NFC-e e encarte

- Botão **Escanear cupom**: câmera (html5-qrcode) ou link colado. Só a URL `consultarNFCe.jsp` da SEFAZ-AM. O preço fica no aparelho, na busca, como “preço pago em &lt;mercado&gt; em &lt;data&gt;”, e não entra no total da lista como se fosse preço de catálogo.
- Ainda não há cupom real. O parser foi testado com HTML de exemplo em `tests/fixtures/` (preços inventados, marcados no arquivo). A página sem nota devolve erro e não cria item.
- Se o CORS bloquear, o app pede o proxy. O worker mínimo está em `workers/nfce-proxy.js`, só para esse domínio e esse caminho. **Não foi implantado.**
- Ofertas de encarte: `collector/fontes/ofertas_manaus.py` com `COLETAR = False`. O teste garante que a coleta levanta erro e não chama a rede. A tabela de exemplo no teste é inventada. Nada do Ofertas Manaus foi coletado nem publicado. A tela Mercados mostra a fonte como desligada.
- A mesma tela tem o link **Conferir no Busca Preço AM (SEFAZ)** (`https://buscapreco.sefaz.am.gov.br/`). A busca de lá continua com captcha e fora da coleta.

## Testes

- `pytest`: **44 testes passaram** (medida, preço por kg/L, EAN, agrupamento por nome e gramatura, Veneza, encarte desligado, preservação da coleta anterior, bloqueio de `/busca/`).
- `node --test tests/nfce.test.mjs`: **4 testes passaram** (dois formatos de exemplo, nota não encontrada, URL só da SEFAZ-AM).
- Playwright, Chrome, viewports 390, 768 e 1440: **11 passaram**, 4 ignorados de propósito (cupom de exemplo e offline só rodam em 390 px, e nesses dois passaram). A busca cobriu “arroz 5kg”, “oleo de soja” e “leite integral”, a lista, os mercados (incluindo Super Veneza, o link da SEFAZ e a fonte desligada) e o cupom de exemplo.

Capturas em `capturas/`: `busca-390.png`, `busca-1440.png`, `lista-390.png`, `mercados-1440.png`, `mercados-768.png`.

## Limitações

- Carrefour, Assaí, DB, Coema, Baratão da Carne e iFood continuam sem preço. O motivo está na tela Mercados. Não estimei valor.
- O encarte do Ofertas Manaus continua desligado, à espera de autorização. DB, Assaí, Coema, Baratão e Carrefour não ganharam preço por esse caminho.
- No Atacadão, a simulação só rodou para SKU que já tinha preço positivo na sessão de Manaus. Um item sem preço na sessão e com estoque só na outra loja pode ficar de fora.
- Categoria acima de 2.500 itens é varrida pelos filhos. Algum produto que exista só no pai, e não no filho, pode ficar de fora.
- Item com preço 0 ou indisponível no site não entra. Por isso o arroz 5 kg online, nesta coleta, tem só três produtos: o resto estava sem preço na loja virtual.
- O preço é o do site. Pode divergir da gôndola, e a loja física pode estar sem o item.
- O JSON tem 5,7 MB. A primeira abertura numa rede lenta demora um pouco; depois o service worker guarda a coleta.
- O workflow de Pages não foi executado daqui. Para publicar: no repositório do dono, Settings → Pages → Source: GitHub Actions. Se o Actions for bloqueado, usar `./scripts/coletar_e_enviar.sh` numa máquina no Brasil.

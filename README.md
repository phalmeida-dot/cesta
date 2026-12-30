# Cesta

Comparador de preços de supermercados de Manaus, feito para o celular. Não tem login. Todo preço vem de uma fonte real, com loja, origem e data. Mercado sem fonte não ganha número.

A versão e a data ficam só em `versao.json`; a montagem as escreve no rodapé, em "Fontes e datas" e no service worker.

## O que o app faz

| Recurso | Captura |
|---|---|
| Início: menor preço de cada item básico, com loja, bairro e data | [390](capturas/inicio-390.png) · [1440](capturas/inicio-1440.png) |
| Busca por nome ou por código de barras digitado | [390](capturas/busca-390.png) · [1440](capturas/busca-1440.png) |
| Filtro por rede ou por unidade | [390](capturas/filtro-390.png) · [1440](capturas/filtro-1440.png) |
| Ficha do produto: todos os preços, histórico, link do site, alérgenos e tabela nutricional | [390](capturas/ficha-390.png) · [1440](capturas/ficha-1440.png) |
| Filtros e ordem: promoção, favoritos, rótulo, menor preço, preço por kg e mais perto | [390](capturas/filtros-390.png) · [1440](capturas/filtros-1440.png) |
| Ofertas: quedas reais, promoções dos sites, maiores diferenças e favoritos | [390](capturas/ofertas-390.png) · [1440](capturas/ofertas-1440.png) |
| Mercados: endereço, distância, como chegar e encartes do Assaí | [390](capturas/mercados-390.png) · [1440](capturas/mercados-1440.png) |
| Lista: cada item onde é mais barato, com a soma, a data de cada preço, cópia e envio pelo WhatsApp | [390](capturas/lista-390.png) · [1440](capturas/lista-1440.png) · vazia: [390](capturas/lista-vazia-390.png) · [1440](capturas/lista-vazia-1440.png) |
| Modo compra: marcar os itens no mercado | [390](capturas/compra-390.png) · [1440](capturas/compra-1440.png) |
| Ranking: quem tem mais itens da lista e quem é mais barato na média | [390](capturas/ranking-390.png) · [1440](capturas/ranking-1440.png) |
| Comparativo entre dois supermercados e a cesta mista | [390](capturas/comparativo-390.png) · [1440](capturas/comparativo-1440.png) |
| Fontes e datas | [390](capturas/fontes-390.png) · [1440](capturas/fontes-1440.png) |
| Aviso claro quando os preços não abrem | [390](capturas/erro-390.png) · [1440](capturas/erro-1440.png) |
| Tema automático, claro ou escuro | [390](capturas/escuro-390.png) · [1440](capturas/escuro-1440.png) |

É um PWA: o celular oferece instalar. Depois da primeira visita completa com internet, a última coleta continua disponível sem rede.

Há uma interface só. O endereço antigo `classico.html` redireciona para ela, e a lista e os favoritos da versão antiga são trazidos na primeira abertura.

Os filtros "Rótulo não cita glúten" e "Rótulo não cita leite" só dizem que a palavra não aparece no rótulo cadastrado no Open Food Facts. **Não são garantia**: confira sempre a embalagem.

## Regras dos preços

- **Idade máxima de 10 dias.** Preço mais velho, sem data ou de encarte vencido não entra em total, ranking nem comparativo. Na Lista ele aparece como "preço antigo". O limite fica num lugar só: `js/comum/regras.js`, lido também pelo coletor.
- **Dados abertos da SEFAZ: até 21 dias.** Esse arquivo sai uma vez por semana e já chega com notas de até 7 dias. Por isso as notas dele valem até 21 dias depois da data da nota, que é sempre a data mostrada. Todas as outras fontes seguem com 10 dias.
- **Item que sumiu da coleta** fica com a data em que foi visto até o limite, e não entra no histórico como observação do dia.
- **Cada total é de uma loja só.** Na visão por rede vale a loja da rede com mais itens da lista (ou o site dela), e a tela diz em quantas lojas da rede há preço.
- **Selo "Mais barato na média"** exige pelo menos 80% dos itens que a loja mais completa tem, preço abaixo da mediana, uma concorrente de outra rede e 2% de diferença nos itens em comum. Sem isso a tela diz "Preços parecidos" ou explica por que não há selo.
- **Vendido por peso:** o preço é o de 1 kg. O peso médio da peça aparece só como informação. Medida que não dá para confirmar fica sem preço por kg.
- **Mesmo produto** exige a mesma medida e nenhuma palavra que mude o produto (integral, zero, sabor, linha) em só um dos nomes. Caixa e unidade são itens separados.
- **Preço estranho** (abaixo da metade ou acima de 2,5 vezes a mediana das redes) só sai quando há três redes ou mais. Com menos, todos ficam, com o aviso "confira a embalagem". "Fontes e datas" mostra quantos saíram e por quê.

## De onde vêm

| Fonte | Como o preço entra |
|---|---|
| Super Nova Era e Pátio Gourmet | API de catálogo dos sites |
| Atacadão Japiim e Cidade Nova | Sessão com CEP de Manaus e simulação de compra em cada loja |
| Super Veneza | API pública da loja virtual |
| Assaí | Encartes do site oficial, com validade |
| DB, Nova Era e ofertas de WhatsApp | `data/ofertas_encartes.json`, preço em centavos, com selo, lojas e validade |
| Notas fiscais (SEFAZ-AM) | Busca Preço AM e dados abertos semanais, com a data da nota |
| Amazon Brasil | Só referência online, fora da soma das lojas físicas |

Carrefour e outras redes aparecem quando há nota fiscal na SEFAZ. O DB entra pelos encartes públicos em PDF. O motivo de não haver coleta de catálogo está em `collector/mercados.py`.

`python -m collector.encartes` atualiza `data/ofertas_encartes.json` sem apagar ofertas de WhatsApp. As páginas de campanha do Assaí ficam no CloudFront e, fora do Brasil, respondem HTTP 403 por bloqueio geográfico: a coleta registra o motivo e o Zeroum baixa as imagens para a fila privada. O OCR antigo do Assaí foi removido. As imagens do Assaí e da Nova Era aguardam leitura conferida por um bot; veja integrations/marvin-cesta-ofertas/README.md.

O módulo `collector/fontes/ofertas_manaus.py` está desligado: os termos do site não permitem exibir o material sem autorização.

## Abrir no computador

```bash
bash scripts/montar_site.sh
python3 -m http.server 4173 --bind 127.0.0.1 -d _site
```

Abra `http://127.0.0.1:4173`.

## Coleta

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m collector
```

O resultado fica em `data/precos.json` (ou em `data/partes/`, se passar de 7 MB). Se uma fonte falhar ou vier incompleta, ela é marcada e os preços anteriores mantêm a própria data. Uma coleta vazia não zera o catálogo.

Para testar uma fonte sem tocar no catálogo, informe uma saída temporária (o comando recusa o arquivo real):

```bash
.venv/bin/python -m collector --fonte nova_era --max-itens 40 --saida /tmp/teste/precos.json
```

### Todo dia, no GitHub Actions

`.github/workflows/coleta.yml` roda às 09:17 UTC (05:17 em Manaus) ou por disparo manual. A ordem é coletar, montar, testar, gravar e publicar. Se a montagem ou um teste falhar, nada é gravado nem publicado, o site anterior continua no ar e o catálogo recusado fica anexado à execução. Cada fonte com problema tem um alerta só (issue), atualizado a cada dia e fechado quando ela volta.

Antes da coleta, `scripts/atualizar_sefaz_aberto.py` procura uma semana nova na [página de dados abertos da SEFAZ-AM](https://buscapreco.sefaz.am.gov.br/dados-abertos). Só baixa se houver arquivo mais novo que o gravado, confere o zip, a quantidade de produtos e lojas e as datas, e então troca `data/sefaz_aberto.json`. Se algo falhar, o arquivo anterior continua e o motivo vai para o alerta `sefaz_aberto`. O mesmo alerta abre quando a nota mais nova passa de 14 dias.

`.github/workflows/pages.yml` testa e publica a cada envio para a `main`.

Se alguma loja recusar o endereço dos servidores do GitHub, rode `./scripts/coletar_e_enviar.sh` numa máquina no Brasil: ele coleta, confere, grava o catálogo e faz `git push`.

## Testes

```bash
npm ci
npm run test:unit
npm run test:e2e
```

O `test:unit` precisa de `pytest` no Python em uso. Os testes de navegador montam o site com um recorte fixo de um dia real (`tests/fixtures/catalogo`), então não mudam com os preços do dia. Só `e2e/dados-atuais.spec.js` usa os dados atuais. Com o Chrome da máquina: `PW_CHANNEL=chrome npm run test:e2e`.

## Onde está cada coisa

- `index.html`, `js/v3/`, `css/v3.css`: o app. `classico.html` só redireciona.
- `js/comum/`: regras usadas pelo app e pela montagem.
- `versao.json`: número e data da versão.
- `scripts/medir_qualidade.mjs`: conta erros de medida e preços descartados no catálogo.
- `scripts/`: montagem do site, alertas, ícones e capturas.
- `collector/`: coletor. Para incluir um mercado, crie o módulo em `collector/fontes/`, registre em `fontes_padrao()` e descreva a loja em `collector/mercados.py`.
- `arquivo/`: material guardado, sem uso e fora do site.

## Aviso

Os preços podem ser diferentes dos da gôndola, e um item pode estar sem estoque. Confirme na loja antes de comprar.

# Cesta

Comparador de preços de supermercados de Manaus, feito para o celular. Não tem login: é para o dono, a família e os amigos. Os preços vêm só das APIs que responderam de verdade. Mercado sem fonte aparece na tela Mercados, sem número inventado.

## O que está coberto

| Mercado | Como o preço entra |
|---|---|
| Super Nova Era | API VTEX de [supernovaera.com.br](https://www.supernovaera.com.br). O grupo comprou o Atack e a bandeira foi incorporada, então o Atack entra por aqui. |
| Pátio Gourmet | Mesmo grupo, bandeira premium, API própria em [patiogourmet.com.br](https://www.patiogourmet.com.br). |
| Atacadão Japiim e Atacadão Cidade Nova | Sessão com o CEP 69090-002 e simulação de checkout nos sellers `atacadaobr286` e `atacadaobr149`. |
| Super Veneza | API pública WooCommerce em [superveneza.com](https://superveneza.com), sem login e sem EAN. Itens a R$ 0, sem estoque e promoções sazonais vencidas (ovo de Páscoa fora da época) ficam de fora. O casamento com os outros mercados é pelo nome e pela gramatura. |

Ainda sem fonte coletável: Carrefour, Assaí, DB Supermercados, Coema, Baratão da Carne e iFood. O motivo de cada um está no app.

Ofertas de encarte (Ofertas Manaus) têm módulo em `collector/fontes/ofertas_manaus.py`, com validade separada do preço de catálogo. A flag `COLETAR` está `False`: os termos do site proíbem exibir o material sem autorização, então o coletor não chama essa fonte e nada dela entra no JSON.

## Cupom (NFC-e)

O botão **Escanear cupom** lê o QR com a câmera (html5-qrcode) ou aceita o link colado. Só vale a consulta `https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp?p=…`. A consulta manual com captcha não é usada. Os itens ficam no aparelho, na busca, com o texto “preço pago em &lt;mercado&gt; em &lt;data&gt;”.

Se o navegador bloquear a página da SEFAZ por CORS, publique o worker gratuito que está em `workers/nfce-proxy.js` (ele não foi implantado) e grave a URL no campo de proxy:

```bash
npx wrangler deploy workers/nfce-proxy.js --name cesta-nfce
```

O worker só encaminha esse domínio e esse caminho. Ainda não há cupom real de teste: o parser usa fixtures marcadas como exemplo em `tests/fixtures/`.

Na tela Mercados, **Conferir no Busca Preço AM (SEFAZ)** abre o site da SEFAZ. A busca de lá tem captcha e não entra na coleta.

## Abrir no computador

```bash
python3 -m http.server 4173 --bind 127.0.0.1
```

Abra `http://127.0.0.1:4173`. No celular, o Chrome e o Safari oferecem instalar (é um PWA). Depois da primeira abertura online, a última coleta fica disponível sem rede.

## Coleta

O coletor varre departamentos de alimento, bebida, limpeza, higiene e afins pela API de catálogo da VTEX. Não abre a página HTML `/busca/`, que o robots.txt proíbe. Entre uma chamada e outra há uma pausa, com retentativa, timeout e o user-agent `CestaManaus/1.0`.

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m collector
```

O resultado fica em `data/precos.json` (ou em `data/partes/`, se o arquivo passar de 7 MB). Se uma fonte falhar, o arquivo anterior dela é mantido e marcado com a data antiga. Uma coleta vazia não zera o catálogo.

Para testar uma fonte sem varrer tudo:

```bash
.venv/bin/python -m collector --fonte nova_era --max-itens 40
```

### Todo dia, no GitHub Actions

O workflow `.github/workflows/coleta.yml` roda às 10:00 UTC (06:00 em Manaus), e também quando alguém dispara `workflow_dispatch`. Ele coleta, commita o JSON e publica o site no GitHub Pages.

Antes da primeira publicação, no repositório do dono: Settings → Pages → Build and deployment → Source: GitHub Actions.

Este repositório foi entregue sem publicar em lugar nenhum.

### Se o Actions for bloqueado por IP de fora

Os runners da GitHub ficam nos Estados Unidos. Se alguma loja passar a recusar esse IP, rode a coleta numa máquina com saída no Brasil e envie o JSON:

```bash
./scripts/coletar_e_enviar.sh
```

O script só commita `data/precos.json` e `data/partes/`, e faz push do branch atual.

## Acrescentar um mercado

Cada fonte é um módulo em `collector/fontes/`. Para incluir outra loja quando houver API testada:

1. Crie o módulo devolvendo uma `Coleta` com itens reais (nome, marca, EAN, preço, lista, link, imagem, medida).
2. Registre a classe em `fontes_padrao()`.
3. Tire o mercado de `SEM_COLETA` em `collector/mercados.py` e descreva a loja em `MERCADOS`.

Enquanto a fonte não existir, o mercado continua na lista “Ainda sem fonte”.

## Testes

```bash
.venv/bin/python -m pytest -q
node --test tests/nfce.test.mjs
npm install
npx playwright test
```

Os testes de unidade usam exemplos marcados no próprio arquivo. Esses exemplos não entram no app. O Playwright exercita a busca em 390, 768 e 1440 px.

## Aviso

Os preços são os do site de cada mercado, na data da coleta. Podem ser diferentes do que está na gôndola, e um item pode estar sem estoque na loja física.

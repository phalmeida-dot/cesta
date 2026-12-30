# Plugin Marvin: ofertas do Cesta

Pasta de instalação no Windows: `C:/Users/phalm/.openclaw/plugins-local/cesta-ofertas`.

O plugin somente salva imagens/PDFs e metadados na fila privada `C:/Users/phalm/cesta-ofertas/fila/`. Não executa Gemma nem qualquer outro modelo, não responde às lojas e não grava na memória do Marvin.

1. Copie esta pasta para o caminho acima.
2. Copie `cadastro.exemplo.json` para `cadastro.local.json` e preencha os números. Telefones não entram no repositório.
3. Copie `config.exemplo.json` para `config.local.json`.
4. Em `openclaw.json`:
   - inclua a pasta do plugin em `plugins.load.paths`;
   - defina `plugins.entries.cesta-ofertas = { "enabled": true, "hooks": { "allowConversationAccess": true }, "config": { "configPath": ".../config.local.json" } }`;
   - defina `channels.whatsapp.pluginHooks.messageReceived = true`.
5. Aplique o patch de `anexo-garantido.patch.md` para as ofertas não entrarem na memória do Marvin.

Regras:
- Loja cadastrada: nunca responde e nunca segue ao agente.
- Raphael: envia a imagem ou PDF com a legenda `#cesta assaí`, `#cesta atacadão japiim` etc. Fotos comuns continuam seguindo para o Marvin.
- O cadastro local da loja não a libera no WhatsApp. A loja só entra em `channels.whatsapp.allowFrom` depois da aprovação do Raphael.

## Leitura por bot

No Zeroum, use o repositório git `C:/Users/phalm/cesta`, branch `main`. Rode `git pull --rebase origin main` antes de começar e use `C:/Users/phalm/cesta-ofertas/venv/Scripts/python.exe`.

```bash
python -m collector.encartes.bot_fila --fila C:/Users/phalm/cesta-ofertas listar
python -m collector.encartes.bot_fila --fila C:/Users/phalm/cesta-ofertas coletar-publicos
python -m collector.encartes.bot_fila --fila C:/Users/phalm/cesta-ofertas texto --id ID
python -m collector.encartes.bot_fila --fila C:/Users/phalm/cesta-ofertas ingerir --id ID --arquivo leitura.json --saida data/ofertas_encartes.json
```

`coletar-publicos` apenas baixa Assaí e Nova Era para a fila. `texto` extrai PDFs com texto real sem modelo. O bot (Gemini ou Claude) abre cada imagem, transcreve e confere nome, preço, unidade e validade antes de criar `leitura.json`:

```json
{"conferido": true, "de": "2026-12-30", "ate": "2026-12-30",
 "ofertas": [{"produto": "PEDIGREE SABORES 100G", "preco": 199, "condicoes": "", "pagina": 1}]}
```

`preco` é em centavos. Itens ilegíveis ou duvidosos devem ser omitidos. Sem data de validade, a oferta vale somente no dia do recebimento. Para incluir `próx. vencimento`, use o selo `Próx. vencimento` em `selos` da oferta.
A ingestão é local e marca o item como processado. Para publicar, use um repositório git atualizado e acrescente `--publicar`, ou faça commit somente de `data/ofertas_encartes.json`. Nunca publique fotos, legendas ou telefones.
Para descartar um item sem ofertas: `python -m collector.encartes.bot_fila descartar --id ID`.

No Windows, o coletor `python -m collector.encartes` também salva automaticamente as imagens do Assaí e da Nova Era nessa fila privada. A Nova Era ainda publica o texto determinístico quando o PDF contém texto real.

Para tentar publicar novamente dados já ingeridos, rode `python -m collector.encartes.bot_fila --fila C:/Users/phalm/cesta-ofertas publicar`. Antes de cada push, a publicação faz `git pull --rebase origin main`.

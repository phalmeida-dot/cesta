# Plugin Marvin: ofertas do Cesta

Pasta de instalação no Windows: `C:/Users/phalm/.openclaw/plugins-local/cesta-ofertas`.

1. Copie esta pasta para o caminho acima.
2. Copie `cadastro.exemplo.json` para `cadastro.local.json` e preencha os números. O repositório não leva telefone.
3. Copie `config.exemplo.json` para `config.local.json` e ajuste `filaDir` (`C:/Users/phalm/cesta-ofertas`).
4. Em `openclaw.json`:
   - `plugins.load.paths` inclui a pasta do plugin
   - `plugins.entries.cesta-ofertas = { "enabled": true, "hooks": { "allowConversationAccess": true }, "config": { "configPath": ".../config.local.json" } }`
   - `channels.whatsapp.pluginHooks.messageReceived = true`
5. Aplique o patch de `anexo-garantido.patch.md` para o outro plugin não gravar ofertas na memória.
6. Teste sem WhatsApp: `node cli-simular.mjs --de NUMERO --texto "#cesta assai" --arquivo encarte.jpg --cadastro cadastro.local.json --fila C:/Users/phalm/cesta-ofertas`

Regras:
- Loja cadastrada: nunca responde, nunca segue ao agente, mesmo com erro.
- Raphael: só entra com `#cesta`, `#oferta` ou `cesta`/`oferta` seguido da rede. Foto encaminhada sem legenda segue normal.
- O hook só copia a mídia, grava a fila e dispara o Python.

Publicar: `python publicar.py --local C:/Users/phalm/cesta-ofertas/ofertas_encartes.json --saida-manual ofertas_encartes.json`  
Com git: acrescente `--publicar`. Sem remoto, copie o JSON à mão.

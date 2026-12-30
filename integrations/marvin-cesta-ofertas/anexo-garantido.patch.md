# Patch mínimo e reversível: anexo-garantido

Arquivo atual: `C:/Users/phalm/.openclaw/plugins-local/anexo-garantido`.

No hook `message_received`, **antes** de baixar ou gravar em `escritorio/memoria`:

```ts
import { existsSync, readFileSync } from "node:fs";
import { classificar } from "../cesta-ofertas/logica.mjs";

function cadastroCesta() {
  const p = "C:/Users/phalm/.openclaw/plugins-local/cesta-ofertas/cadastro.local.json";
  try { return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : { proprietarios: [], lojas: [] }; }
  catch { return { proprietarios: [], lojas: [] }; }
}

// no início de message_received:
const d = classificar(event, ctx, cadastroCesta(), {});
if (d.acao === "loja" || d.acao === "dono-oferta") return;
```

Para reverter, apague esse bloco. Sem o cadastro local o patch não trata ninguém como loja.

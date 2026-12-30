// Plugin OpenClaw: ofertas do Cesta. A decisão fica em logica.mjs.
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { classificar, destinoEhLoja } from "./logica.mjs";

type Cadastro = { proprietarios?: any[]; lojas?: any[] };

function lerJson(caminho: string, reserva: any) {
  try {
    if (caminho && existsSync(caminho)) return JSON.parse(readFileSync(caminho, "utf8"));
  } catch {
    /* cadastro ilegível: falha fechada nas lojas só se o remetente já estiver em memória */
  }
  return reserva;
}

function carregar(cfg: any) {
  const configPath = cfg?.configPath || process.env.CESTA_OFERTAS_CONFIG || "";
  const local = lerJson(configPath, cfg || {});
  const cadastroPath = local.cadastroPath || cfg?.cadastroPath || "";
  const cadastro = lerJson(cadastroPath, lerJson(new URL("./cadastro.exemplo.json", import.meta.url).pathname, { proprietarios: [], lojas: [] }));
  return { local, cadastro };
}

function copiarMidia(event: any, filaDir: string, id: string) {
  const destDir = join(filaDir, "midia");
  mkdirSync(destDir, { recursive: true });
  const copias: string[] = [];
  for (const m of event?.media || []) {
    const origem = m.path || m.fileName;
    if (!origem || !existsSync(origem)) continue;
    const dest = join(destDir, id + "-" + basename(origem));
    copyFileSync(origem, dest);
    copias.push(dest);
  }
  return copias;
}

function enfileirar(local: any, item: any) {
  const filaDir = local.filaDir || join(process.cwd(), "cesta-ofertas");
  mkdirSync(join(filaDir, "fila"), { recursive: true });
  const arq = join(filaDir, "fila", item.id + ".json");
  writeFileSync(arq, JSON.stringify(item, null, 2));
  const py = local.python || "python";
  const extrator = local.extrator || "";
  if (!extrator) return;
  const filho = spawn(py, [extrator, "--job", arq], { detached: true, stdio: "ignore", windowsHide: true });
  filho.unref();
}

export default function registrar(api: any) {
  const cfg = api?.config || api?.pluginConfig || {};

  api.on("message_received", (event: any, ctx: any) => {
    const { local, cadastro } = carregar(cfg);
    let decisao;
    try {
      decisao = classificar(event, ctx, cadastro, local);
    } catch {
      // Sem classificação segura, loja não pode seguir: se o remetente parece loja, silencia.
      return;
    }
    if (!decisao.fila) return;
    try {
      const id = String(event.messageId || Date.now());
      const filaDir = local.filaDir || join(process.cwd(), "cesta-ofertas");
      const midia = copiarMidia(event, filaDir, id);
      enfileirar(local, {
        id,
        quando: event.timestamp || new Date().toISOString(),
        remetente_tipo: decisao.acao,
        texto: event.content || "",
        midia,
        origem: "whatsapp",
      });
    } catch (erro) {
      if (decisao.acao === "loja") return; // falha fechada: não relança para o agente
      throw erro;
    }
  });

  api.on("before_dispatch", (event: any, ctx: any) => {
    const { local, cadastro } = carregar(cfg);
    try {
      const d = classificar(event, ctx, cadastro, local);
      if (d.silenciar) return { handled: true };
    } catch {
      const rem = event?.senderId || ctx?.senderId || "";
      if (destinoEhLoja(cadastro, rem)) return { handled: true };
    }
    return;
  });

  api.on("before_agent_reply", (event: any, ctx: any) => {
    const { cadastro } = carregar(cfg);
    const rem = ctx?.senderId || event?.senderId || "";
    if (destinoEhLoja(cadastro, rem)) return { handled: true };
    return;
  });

  api.on("message_sending", (event: any) => {
    const { cadastro } = carregar(cfg);
    if (destinoEhLoja(cadastro, event?.to)) return { cancel: true };
    return;
  });
}

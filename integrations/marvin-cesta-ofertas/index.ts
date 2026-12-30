// Plugin OpenClaw: ofertas do Cesta. A decisão fica em logica.mjs.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { classificar, destinoEhLoja, identificarOrigem } from "./logica.mjs";

const PASTA = dirname(fileURLToPath(import.meta.url));

function lerJson(caminho: string, reserva: any) {
  try {
    if (caminho && existsSync(caminho)) return JSON.parse(readFileSync(caminho, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    /* arquivo ilegível */
  }
  return reserva;
}

function carregar(cfg: any) {
  const vizinho = join(PASTA, "config.local.json");
  const configPath = cfg?.configPath || process.env.CESTA_OFERTAS_CONFIG || (existsSync(vizinho) ? vizinho : "");
  const local = lerJson(configPath, cfg || {});
  const cadastroPath = local.cadastroPath || cfg?.cadastroPath || join(PASTA, "cadastro.local.json");
  const cadastro = lerJson(cadastroPath, { proprietarios: [], lojas: [] });
  return { local, cadastro };
}

function ehArquivo(p: string) {
  try { return Boolean(p) && existsSync(p) && statSync(p).isFile(); } catch { return false; }
}

function caminhoLocal(v: any): string {
  if (typeof v !== "string" || !v) return "";
  if (v.startsWith("file://")) {
    try { return fileURLToPath(v); } catch { return ""; }
  }
  return v;
}

function copiarMidia(event: any, filaDir: string, id: string) {
  const destDir = join(filaDir, "midia");
  mkdirSync(destDir, { recursive: true });
  const meta = event?.metadata || {};
  let lista: any[] = Array.isArray(event?.media) ? event.media : [];
  if (!lista.length && !event?.mediaStagingPending) {
    const caminhos = meta.mediaPaths?.length ? meta.mediaPaths : meta.mediaPath ? [meta.mediaPath] : [];
    lista = caminhos.map((p: string) => ({ path: p }));
  }
  const copias: string[] = [];
  let n = 0;
  for (const m of lista) {
    if (m?.source === "quote") continue;
    const origem = [m?.path, m?.url, m?.fileName].map(caminhoLocal).find(ehArquivo);
    if (!origem) continue;
    let ext = extname(origem).toLowerCase();
    if (![".jpg", ".jpeg", ".png", ".pdf"].includes(ext)) {
      const tipo = String(m?.contentType || "").toLowerCase();
      ext = tipo === "image/jpeg" ? ".jpg" : tipo === "image/png" ? ".png" : tipo === "application/pdf" ? ".pdf" : "";
    }
    if (!ext) continue; // somente imagens e PDFs de encartes
    const dest = join(destDir, `${id}-${++n}-${basename(origem, extname(origem)).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80)}${ext}`);
    copyFileSync(origem, dest);
    copias.push(dest);
  }
  return copias;
}

function enfileirar(local: any, item: any) {
  const filaDir = local.filaDir || join(process.cwd(), "cesta-ofertas");
  mkdirSync(join(filaDir, "fila"), { recursive: true });
  const arq = join(filaDir, "fila", item.id + ".json");
  const tmp = arq + ".tmp";
  writeFileSync(tmp, JSON.stringify(item, null, 2));
  renameSync(tmp, arq);
}

function canal(event: any, ctx: any): string {
  return String(ctx?.channelId || ctx?.channel || event?.channel || event?.channelId || "");
}

export default function registrar(api: any) {
  const cfg = api?.pluginConfig || {};

  api.on("message_received", (event: any, ctx: any) => {
    const c = canal(event, ctx);
    if (c && c !== "whatsapp") return;
    const { local, cadastro } = carregar(cfg);
    let decisao: any;
    try {
      decisao = classificar(event, ctx, cadastro, local);
    } catch {
      return;
    }
    if (!decisao.fila) return;
    try {
      const id = String(event.messageId || ctx?.messageId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, "_");
      const filaDir = local.filaDir || join(process.cwd(), "cesta-ofertas");
      if (existsSync(join(filaDir, "fila", id + ".json"))) return;
      const texto = String(event.content || "");
      const origem = identificarOrigem(decisao, cadastro, texto);
      const midia = copiarMidia(event, filaDir, id);
      const agora = new Date();
      const data = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
      const selos = ["WhatsApp"];
      if (/pr[oó]x(?:im[oa])?\.?\s*(?:do|ao|de)?\s*venc|vencimento\s+pr[oó]x|vence\s+(hoje|amanh[aã])/i.test(texto)) selos.push("Próx. vencimento");
      if (decisao.acao === "dono-oferta" && /#encarte\b/i.test(texto)) selos.push("Encarte");
      enfileirar(local, {
        id,
        data,
        quando: agora.toISOString(),
        remetente_tipo: decisao.acao,
        rede: origem.rede,
        unidades: origem.unidades,
        loja: origem.loja,
        origem: "whatsapp",
        texto,
        legenda: texto,
        selos,
        midia,
        status: "pendente",
      });
    } catch (erro: any) {
      api?.logger?.warn?.(`cesta-ofertas: falha ao enfileirar: ${String(erro?.message || erro)}`);
    }
  });

  api.on("before_dispatch", (event: any, ctx: any) => {
    const c = canal(event, ctx);
    if (c && c !== "whatsapp") return;
    const { local, cadastro } = carregar(cfg);
    try {
      const d = classificar(event, ctx, cadastro, local);
      if (d.silenciar) return { handled: true };
    } catch {
      const rem = event?.senderId || ctx?.senderId || "";
      if (destinoEhLoja(cadastro, rem)) return { handled: true };
    }
    return;
  }, { priority: 100 });

  api.on("before_agent_reply", (event: any, ctx: any) => {
    const { local, cadastro } = carregar(cfg);
    const rem = ctx?.senderId || event?.senderId || "";
    if (destinoEhLoja(cadastro, rem)) return { handled: true };
    const sk = String(ctx?.sessionKey || event?.sessionKey || "");
    const mm = sk.match(/:whatsapp:direct:(.+)$/);
    if (mm && destinoEhLoja(cadastro, mm[1])) return { handled: true };
    if (mm) {
      const texto = String(event?.cleanedBody || event?.content || "").trim();
      // A legenda pode vir acompanhada da descrição da mídia.
      const linha = texto.split(/\r?\n/).map((l) => l.trim()).find((l) => /^(#cesta|#oferta)\b/i.test(l));
      if (classificar({ senderId: rem || mm[1], content: linha || texto }, ctx, cadastro, local).silenciar) return { handled: true };
    }
    return;
  });

  api.on("message_sending", (event: any, ctx: any) => {
    const { cadastro } = carregar(cfg);
    if (destinoEhLoja(cadastro, event?.to)) return { cancel: true };
    const sk = String(ctx?.sessionKey || event?.sessionKey || "");
    const mm = sk.match(/:whatsapp:direct:(.+)$/);
    if (mm && !event?.to && destinoEhLoja(cadastro, mm[1])) return { cancel: true };
    return;
  });
}

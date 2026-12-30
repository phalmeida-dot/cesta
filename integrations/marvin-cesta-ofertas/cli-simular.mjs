#!/usr/bin/env node
// Simula recebimento sem WhatsApp: node cli-simular.mjs --de 5592... --texto "#cesta assai" --arquivo foto.jpg
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { classificar } from "./logica.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith("--") ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
const cadastro = JSON.parse(readFileSync(args.cadastro || new URL("./cadastro.exemplo.json", import.meta.url), "utf8"));
const event = {
  senderId: args.de || "",
  content: args.texto || "",
  messageId: "sim-" + Date.now(),
  media: args.arquivo ? [{ path: args.arquivo, fileName: basename(args.arquivo) }] : [],
  metadata: args.encaminhada ? { forwarded: true } : {},
};
const d = classificar(event, { senderId: event.senderId }, cadastro, {});
console.log(JSON.stringify(d, null, 2));
if (d.fila && args.fila) {
  mkdirSync(join(args.fila, "fila"), { recursive: true });
  mkdirSync(join(args.fila, "midia"), { recursive: true });
  const midia = [];
  if (args.arquivo) {
    const dest = join(args.fila, "midia", event.messageId + "-" + basename(args.arquivo));
    copyFileSync(args.arquivo, dest);
    midia.push(dest);
  }
  const job = join(args.fila, "fila", event.messageId + ".json");
  writeFileSync(job, JSON.stringify({ id: event.messageId, texto: event.content, midia, rede: args.rede || "" }, null, 2));
  console.log("job", job);
}

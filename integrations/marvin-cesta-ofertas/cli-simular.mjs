#!/usr/bin/env node
// Simula os hooks do plugin sem WhatsApp.
// node --experimental-strip-types cli-simular.mjs --config config.local.json --fila PASTA_DE_TESTE --de NUMERO --texto "#cesta assai" --arquivo encarte.jpg
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import registrar from "./index.ts";

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, "")] = process.argv[i + 1];
if (!args.config || !args.fila) {
  console.error("Informe --config e --fila (use uma pasta exclusiva para simulação).");
  process.exit(2);
}
const ler = (p) => JSON.parse(readFileSync(p, "utf8").replace(/^\uFEFF/, ""));
const local = ler(args.config);
const teste = resolve(args.fila);
if (resolve(local.filaDir) === teste) {
  console.error("A simulação precisa usar uma fila diferente da fila real.");
  process.exit(2);
}
mkdirSync(teste, { recursive: true });
const config = join(teste, "config.json");
writeFileSync(config, JSON.stringify({ ...local, filaDir: teste }));
const hooks = {};
registrar({ config: {}, pluginConfig: { configPath: config }, on: (n, f) => { hooks[n] = f; } });
const event = {
  senderId: args.de || "",
  content: args.texto || "",
  messageId: "sim-" + Date.now(),
  media: args.arquivo ? [{ path: resolve(args.arquivo), fileName: basename(args.arquivo) }] : [],
};
const ctx = { channelId: "whatsapp", senderId: event.senderId };
hooks.message_received(event, ctx);
console.log(JSON.stringify({
  before_dispatch: hooks.before_dispatch(event, ctx) || null,
  message_sending: hooks.message_sending({ to: event.senderId }, {}) || null,
}));

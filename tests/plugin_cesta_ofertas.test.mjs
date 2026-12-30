import test from "node:test";
import assert from "node:assert/strict";
import { classificar, variantesBr } from "../integrations/marvin-cesta-ofertas/logica.mjs";

const cadastro = {
  proprietarios: [{ id: "raphael", whatsapp: "5592999990001", lids: ["lid-raphael"] }],
  lojas: [{ id: "piloto", whatsapp: "5592985875287", lids: [] }],
};

test("loja: silêncio e não segue ao agente", () => {
  const d = classificar({ senderId: "559285875287", content: "oferta", media: [{ path: "a.jpg" }] }, {}, cadastro);
  assert.equal(d.acao, "loja");
  assert.equal(d.silenciar, true);
});

test("nono dígito e LID da loja", () => {
  assert.ok(variantesBr("5592985875287").includes("559285875287"));
  const d = classificar({ senderId: "5592985875287", content: "foto", media: [{ path: "a.jpg" }] }, {}, cadastro);
  assert.equal(d.acao, "loja");
});

test("mensagem normal do Raphael segue", () => {
  const d = classificar({ senderId: "5592999990001", content: "bom dia", media: [{ path: "familia.jpg" }] }, {}, cadastro);
  assert.equal(d.acao, "seguir");
  assert.equal(d.silenciar, false);
});

test("Raphael com #cesta entra na fila", () => {
  const d = classificar({ senderId: "5592999990001", content: "#cesta assai", media: [{ path: "e.jpg" }] }, {}, cadastro);
  assert.equal(d.acao, "dono-oferta");
  assert.equal(d.fila, true);
});

test("encaminhamento sem legenda não sequestra foto", () => {
  const d = classificar({ senderId: "5592999990001", content: "", media: [{ path: "e.jpg" }], metadata: { forwarded: true } }, {}, cadastro);
  assert.equal(d.acao, "seguir");
});

test("plugin enxuto grava fila com rede e unidade sem executar extrator", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { default: registrar } = await import("../integrations/marvin-cesta-ofertas/index.ts");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cesta-plugin-"));
  try {
    const cad = path.join(dir, "cadastro.json");
    const cfg = path.join(dir, "config.json");
    const img = path.join(dir, "encarte.jpg");
    fs.writeFileSync(img, "imagem");
    fs.writeFileSync(cad, JSON.stringify({ ...cadastro, lojas: [{ ...cadastro.lojas[0], rede: "Atacadão", unidade: "Atacadão Japiim" }] }));
    fs.writeFileSync(cfg, JSON.stringify({ filaDir: dir, cadastroPath: cad }));
    const hooks = {};
    registrar({ config: {}, pluginConfig: { configPath: cfg }, on: (n, f) => { hooks[n] = f; } });
    const ctx = { channelId: "whatsapp", senderId: "5592985875287" };
    const ev = { senderId: ctx.senderId, messageId: "m1", content: "próximo do vencimento", media: [{ path: img }] };
    hooks.message_received(ev, ctx);
    const job = JSON.parse(fs.readFileSync(path.join(dir, "fila", "m1.json"), "utf8"));
    assert.equal(job.rede, "Atacadão");
    assert.deepEqual(job.unidades, ["Atacadão Japiim"]);
    assert.deepEqual(job.selos, ["WhatsApp", "Próx. vencimento"]);
    assert.equal(job.status, "pendente");
    assert.equal(job.midia.length, 1);
    assert.deepEqual(hooks.before_dispatch(ev, ctx), { handled: true });
    assert.deepEqual(hooks.message_sending({ to: ctx.senderId }, {}), { cancel: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

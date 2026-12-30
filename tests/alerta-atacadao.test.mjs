import test from "node:test";
import assert from "node:assert/strict";
import { fonteParaAlerta } from "../js/v3/nucleo.js";
import { fontesEncartes, montarDados } from "../js/v3/dados.js";
import { anexarEncartes } from "../js/comum/encartes.js";

const agora = Date.parse("2026-12-30T14:00:00Z");
const velho = (dia) => dia < "2026-12-20";
const encarte = (ofertas = [], meta = {}) => ({
  gerado_em: "2026-12-30T10:00:00-04:00",
  ofertas,
  fontes: { atacadao: { status: "falhou", itens: 0, motivo: "Encarte do Atacadão não lido", ...meta } },
});
const oferta = {
  id: "a1", rede: "Atacadão", unidades: ["Atacadão Japiim"], produto: "Leite em pó 400g", preco: 1100,
  fonte: "bot", canal: "whatsapp", origem: "whatsapp",
  validade: { de: "2026-12-30", ate: "2026-12-31", recebido_em: "2026-12-30" },
};

test("topo não alerta sobre Atacadão enquanto aguarda o primeiro encarte pelo WhatsApp", () => {
  const docEncartes = encarte();
  const { inicio } = montarDados({ doc: { produtos: [], mercados: [] }, produtos: [], encartesDoc: docEncartes }, agora);
  assert.equal(fonteParaAlerta(inicio.fontes, velho), undefined);
  const painel = inicio.fontes.find((f) => f.nome === "Atacadão (encartes)");
  assert.equal(painel.vazia, true);
  assert.equal(painel.aviso, "Encarte do Atacadão não lido");
});

test("falhas e atrasos de fontes ativas continuam aparecendo no topo", () => {
  const inicial = fontesEncartes(encarte(), agora);
  for (const nome of ["DB (encartes)", "Nova Era (encartes)", "Assaí (encartes)", "Assaí (pipeline unificado)", "Atacadão Japiim"]) {
    const falha = { nome, tipo: "encarte", dia: null, itens: 0, vazia: true, status: "falhou" };
    assert.equal(fonteParaAlerta([...inicial, falha], velho), falha);
  }
  const atrasada = { nome: "DB (encartes)", tipo: "encarte", dia: "2026-12-01", itens: 3, vazia: false };
  assert.equal(fonteParaAlerta([...inicial, atrasada], velho), atrasada);
});

test("primeiro encarte do Atacadão entra normalmente e a fonte passa a ser acompanhada", () => {
  const encartesDoc = encarte([oferta]);
  const [f] = fontesEncartes(encartesDoc, agora);
  assert.equal(f.itens, 1);
  assert.equal(f.status, "ok");
  assert.equal(f.vazia, false);
  assert.equal(f.aviso, "");
  assert.equal(f.aguardandoPrimeiroEncarte, undefined);
  const anexado = anexarEncartes([], encartesDoc, "2026-12-30");
  assert.equal(anexado.usadas, 1);
  assert.equal(anexado.avulsos[0].ofertas[0].preco, 1100);
  assert.equal(fonteParaAlerta([f], velho), undefined);

  const depois = fontesEncartes(encarte([], { ja_recebeu_ofertas: true }), agora);
  assert.equal(fonteParaAlerta(depois, velho), depois[0]);
  const vencido = fontesEncartes(encarte([oferta]), Date.parse("2027-01-02T14:00:00Z"));
  assert.equal(fonteParaAlerta(vencido, velho), vencido[0]);
});

import test from "node:test";
import assert from "node:assert/strict";
import { montarDados, montarFontes, fontesEncartes } from "../js/v3/dados.js";
import { anexarEncartes } from "../js/comum/encartes.js";

const agora = Date.parse("2026-12-30T14:00:00Z");
const oferta = (rede, produto, ate = "2026-12-31", extra = {}) => ({
  id: rede + produto, rede, unidades: [rede], produto, preco: 149990,
  origem: "https://example.com/" + encodeURIComponent(rede), encarte: "bot", pagina: 1,
  fonte: "bot", canal: "encarte", validade: { de: "2026-12-28", ate, recebido_em: "2026-12-30" }, ...extra,
});
const docLegado = () => ({
  produtos: [], mercados: [],
  assai: { ofertas_encarte: 0, ofertas_app: 0, status: "parcial", gerado_em: "2026-12-30T08:09:14-04:00" },
  fontes: { assai: { aviso: "OCR antigo desativado. Imagens do Assaí aguardam leitura conferida por um bot no Zeroum." } },
});
const encartes = () => ({
  gerado_em: "2026-12-30T09:40:00-04:00",
  ofertas: [
    oferta("Assaí", "Ar-condicionado"),
    oferta("Assaí", "Oferta vencida", "2026-12-29"),
    oferta("Assaí", "Oferta futura", "2027-01-02", { validade: { de: "2027-01-01", ate: "2027-01-02", recebido_em: "2026-12-30" } }),
    oferta("Nova Era", "Café"),
    oferta("DB", "Feijão", "2026-12-31", { fonte: "db" }),
  ],
  fontes: {
    db: { status: "ok", itens: 1 },
    nova_era: { status: "parcial", itens: 0, motivo: "Encartes da Nova Era vieram só como imagem; aguardando leitura por um bot.",
      paginas_falhas: [{ encarte: "Ofertas de 28/12 a 31/12/2026", pagina: null, motivo: "PDF só com imagem; aguardando leitura por um bot." }] },
    assai: { status: "parcial", itens: 0, motivo: "OCR antigo desativado. Imagens do Assaí aguardam leitura conferida por um bot no Zeroum.", paginas_falhas: [] },
    atacadao: { status: "falhou", itens: 0, motivo: "API indisponível", paginas_falhas: [] },
  },
});

test("Assaí com ofertas vigentes no arquivo unificado não aparece sem preços, mesmo com OCR antigo zerado", () => {
  const doc = docLegado();
  const encartesDoc = encartes();
  const a = montarFontes({ doc, encartesDoc, agora }).find((f) => f.nome === "Assaí (encartes)");
  assert.deepEqual(
    { itens: a.itens, status: a.status, vazia: a.vazia, aviso: a.aviso, dia: a.dia },
    { itens: 1, status: "ok", vazia: false, aviso: "", dia: "2026-12-30" },
  );
  const unidas = encartesDoc;
  const { inicio } = montarDados({ doc, produtos: [], encartes: anexarEncartes([], unidas, "2026-12-30"), encartesDoc: unidas }, agora);
  const inicioAssai = inicio.fontes.filter((f) => f.nome.startsWith("Assaí"));
  assert.equal(inicioAssai.length, 2);
  for (const f of inicioAssai) {
    assert.equal(f.itens, 1);
    assert.equal(f.vazia, false);
    assert.equal(f.aviso, "");
  }
  const painel = Object.fromEntries(fontesEncartes(encartesDoc, agora).map((f) => [f.nome, f]));
  assert.equal(painel["DB (encartes)"].itens, 1);
  assert.equal(painel["Nova Era (encartes)"].itens, 1);
  assert.equal(painel["Nova Era (encartes)"].status, "ok");
  assert.equal(painel["Nova Era (encartes)"].aviso, "");
  assert.equal(painel["Atacadão (encartes)"].itens, 0);
  assert.equal(painel["Atacadão (encartes)"].aviso, "API indisponível");
});

test("Assaí sem ofertas vigentes continua sinalizado como sem preços", () => {
  const encartesDoc = encartes();
  const depois = Date.parse("2027-01-03T14:00:00Z");
  const a = montarFontes({ doc: docLegado(), encartesDoc, agora: depois }).find((f) => f.nome === "Assaí (encartes)");
  assert.equal(a.itens, 0);
  assert.equal(a.vazia, true);
  const legado = montarFontes({ doc: docLegado(), agora }).find((f) => f.nome === "Assaí (encartes)");
  assert.equal(legado.vazia, true);
});

test("painel preserva aviso de páginas ainda não lidas e falhas reais", () => {
  const encartesDoc = encartes();
  encartesDoc.fontes.nova_era.paginas_falhas.push(
    { encarte: "Nova", pagina: null, url: "https://example.com/nova.pdf", motivo: "PDF só com imagem; aguardando leitura por um bot." },
    { encarte: "Erro", pagina: null, motivo: "Falha no download." },
  );
  const f = fontesEncartes(encartesDoc, agora).find((x) => x.nome === "Nova Era (encartes)");
  assert.equal(f.itens, 1);
  assert.match(f.aviso, /aguardando leitura/);
  assert.match(f.aviso, /Falha no download/);
});

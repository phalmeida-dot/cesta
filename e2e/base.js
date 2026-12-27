const base = require("@playwright/test");

/** Relógio parado no dia do recorte: a idade dos preços não muda com o dia em que o teste roda. */
const AGORA = "2026-12-21T20:00:00Z";
exports.AGORA = AGORA;
exports.expect = base.expect;
exports.test = base.test.extend({
  page: async ({ page }, usar) => {
    await page.clock.setFixedTime(new Date(AGORA));
    await usar(page);
  },
});

/** Abre uma das versões, espera o catálogo e devolve a lista de erros (de console e de página). */
exports.abrir = async (page, caminho = "/") => {
  const erros = [];
  page.on("pageerror", (e) => erros.push("página: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") erros.push("console: " + m.text()); });
  await page.goto(caminho, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__cestaPronto === true, null, { timeout: 30000 });
  return erros;
};
exports.semEstouro = async (page) => {
  base.expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
};

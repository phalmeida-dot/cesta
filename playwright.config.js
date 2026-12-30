const { defineConfig } = require("@playwright/test");

// O site testado é montado a partir de um recorte fixo de um dia real (tests/fixtures/catalogo),
// para o resultado não mudar com os preços do dia. A porta seguinte serve o site com os dados atuais.
// PW_PRONTO=1 usa os sites já montados e PW_PORTA muda as portas, para rodar partes (--shard) ao mesmo tempo.
// PW_CHANNEL=chrome usa o navegador instalado na máquina em vez do Chromium do Playwright.
const recorte = "CESTA_DADOS=tests/fixtures/catalogo CESTA_MINIMO=500 CESTA_AGORA=2026-12-21T20:00:00Z bash scripts/montar_site.sh _site_teste";

const porta = Number(process.env.PW_PORTA) || 4183;
process.env.PW_ATUAL = "http://127.0.0.1:" + (porta + 1);
const servir = (montar, pasta, p) => ({
  command: (process.env.PW_PRONTO ? "" : montar + " && ") + `python3 -m http.server ${p} --bind 127.0.0.1 -d ${pasta} 2>/dev/null`,
  port: p, reuseExistingServer: false, cwd: __dirname, timeout: 180000,
});

module.exports = defineConfig({
  testDir: "e2e",
  workers: Number(process.env.PW_WORKERS) || 2,
  // No GitHub, uma nova tentativa evita perder a coleta do dia por um engasgo; passar só na segunda vira aviso na execução.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  timeout: 60000,
  expect: { timeout: 15000 },
  use: {
    baseURL: "http://127.0.0.1:" + porta,
    actionTimeout: 15000,
    channel: process.env.PW_CHANNEL || undefined,
    serviceWorkers: "block",
    launchOptions: {
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    },
  },
  webServer: [servir(recorte, "_site_teste", porta), servir("bash scripts/montar_site.sh", "_site", porta + 1)],
  projects: [
    { name: "estreito", use: { viewport: { width: 360, height: 740 } } },
    { name: "mobile", use: { viewport: { width: 390, height: 844 } } },
    { name: "tablet", use: { viewport: { width: 768, height: 1024 } } },
    { name: "tablet-s12", use: { viewport: { width: 1280, height: 800 } } },
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
  ],
});

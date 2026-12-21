const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "e2e",
  workers: 2,
  timeout: 60000,
  expect: { timeout: 15000 },
  use: {
    baseURL: "http://127.0.0.1:4183",
    serviceWorkers: "block",
    launchOptions: {
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    },
  },
  webServer: {
    command: "python3 -m http.server 4183 --bind 127.0.0.1",
    port: 4183,
    reuseExistingServer: false,
    cwd: __dirname,
  },
  projects: [
    { name: "estreito", use: { viewport: { width: 360, height: 740 } } },
    { name: "mobile", use: { viewport: { width: 390, height: 844 } } },
    { name: "tablet", use: { viewport: { width: 768, height: 1024 } } },
    { name: "tablet-s12", use: { viewport: { width: 1280, height: 800 } } },
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
  ],
});

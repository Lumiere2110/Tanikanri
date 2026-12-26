import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  outputDir: "e2e-results",
  use: { baseURL: "http://localhost:8799", locale: "ja-JP", actionTimeout: 5000, screenshot: "only-on-failure" },
  webServer: [{
    command: "python3 server/app.py --port 8799 --db e2e-results-db/test.db",
    url: "http://localhost:8799",
    reuseExistingServer: false,
  }, {
    command: "python3 server/app.py --db e2e-results-db/sample.db --import samples/curriculum.example.json"
      + " && python3 server/app.py --port 8800 --db e2e-results-db/sample.db",
    url: "http://localhost:8800",
    reuseExistingServer: false,
  }],
});

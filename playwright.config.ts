import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e/tests",
  fullyParallel:false,
  workers:1,
  retries:process.env.CI?1:0,
  timeout:90_000,
  expect:{timeout:12_000},
  reporter:process.env.CI?[["line"],["html",{open:"never"}]]:"list",
  outputDir:"test-results",
  use:{...devices["Desktop Chrome"],baseURL:"http://127.0.0.1:5173",trace:"retain-on-failure",screenshot:"only-on-failure",launchOptions:process.env.E2E_BROWSER_PATH?{executablePath:process.env.E2E_BROWSER_PATH}:undefined},
  webServer:[
    {command:"npm run dev -w server",url:"http://127.0.0.1:4000/api/health",reuseExistingServer:false,timeout:90_000,env:{...process.env}},
    {command:"npm run dev -w client -- --host 127.0.0.1",url:"http://127.0.0.1:5173",reuseExistingServer:false,timeout:90_000,env:{...process.env}},
  ],
});

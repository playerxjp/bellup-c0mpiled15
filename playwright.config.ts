import { defineConfig, devices } from "@playwright/test";

const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const captureEvidence = process.env.E2E_CAPTURE_EVIDENCE === "1";

export default defineConfig({
  testDir: "tests/e2e",
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    // 起動済みのアプリを明示して検証する（bootstrap 1.7）
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    // トレースはリクエストヘッダーを記録するため、bypass シークレットを使うときは残さない（bootstrap 3.5）
    trace: bypassSecret ? "off" : "retain-on-failure",
    // preview-checks では、画面を使うテストのスクリーンショットと動画を毎回残し、PR から見られるようにする（テストデータの画面だけ）
    screenshot: captureEvidence ? "on" : "only-on-failure",
    video: captureEvidence ? "on" : "off",
    // Vercel Preview の保護を通過し、以後は Cookie で通過する（bootstrap 3.5）
    extraHTTPHeaders: bypassSecret
      ? {
          "x-vercel-protection-bypass": bypassSecret,
          "x-vercel-set-bypass-cookie": "true",
        }
      : {},
  },
  projects: [
    // シードのユーザーで 1 回だけログインし、セッションを保存する。ログインが要る spec はそれを使い回す
    // （tests/e2e/seed-session.ts。ログインの試行は IP ごとに 1 分 5 回まで）
    { name: "setup", testMatch: /auth\.setup\.ts$/ },
    {
      name: "chromium",
      grepInvert: /@rate-limit/,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"] },
    },
    { name: "mobile", grepInvert: /@rate-limit/, dependencies: ["setup"], use: { ...devices["Pixel 7"] } },
    // ログインの試行回数は IP 単位で数えるため、ほかのテストが終わってから 1 回だけ実行する（bootstrap 3.6）
    {
      name: "rate-limit",
      grep: /@rate-limit/,
      dependencies: ["chromium", "mobile"],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});

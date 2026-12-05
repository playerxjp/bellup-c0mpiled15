import { expect, test } from "@playwright/test";

// 入口の守り（bootstrap 3.6）。Preview で初回に確かめる。

test("セキュリティヘッダーが付いている", async ({ request }) => {
  const response = await request.get("/");
  const headers = response.headers();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["content-security-policy-report-only"]).toContain("frame-ancestors 'none'");
});

// 同じ IP からの試行を数えるため、ほかのログインテストとは別に実行する
// 制限は IP 単位で数えるため、1 つのプロジェクトでだけ実行する
test("ログインの試行を上限まで繰り返すと拒否される", { tag: "@rate-limit" }, async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "IP 単位の制限を共有するため chromium だけで実行する");
  const attempt = () =>
    request.post("/api/auth/sign-in/email", {
      data: { email: "rate-limit@example.com", password: "wrong-password" },
    });

  const statuses: number[] = [];
  for (let i = 0; i < 6; i++) {
    statuses.push((await attempt()).status());
  }
  // 上限は 1 分あたり 5 回（apps/web/src/server/auth/index.ts）
  expect(statuses.slice(0, 5)).not.toContain(429);
  expect(statuses.at(-1)).toBe(429);
});

import { expect, test } from "@playwright/test";

// 入口の守り（bootstrap 3.6）。Preview で確かめる。

test("セキュリティヘッダーが付いている", async ({ request }) => {
  const response = await request.get("/");
  const headers = response.headers();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["content-security-policy-report-only"]).toContain("frame-ancestors 'none'");
});

// playwright.config.ts の rate-limit プロジェクトで、ほかのテストのあとに 1 回だけ実行する
test("ログインの試行を上限まで繰り返すと拒否される", { tag: "@rate-limit" }, async ({ request, baseURL }) => {
  // 上限は 1 分あたり 5 回（apps/web/src/server/auth/index.ts）。直前のログインテストの分も数えられるため、
  // 「6 回目までに拒否され、拒否された後も拒否が続く」ことを確かめる。
  const statuses: number[] = [];
  for (let i = 0; i < 7; i++) {
    const response = await request.post("/api/auth/sign-in/email", {
      headers: { origin: baseURL ?? "" },
      data: { email: "rate-limit@example.com", password: "wrong-password" },
    });
    statuses.push(response.status());
  }
  const firstRejected = statuses.indexOf(429);
  expect(firstRejected, `statuses: ${statuses.join(",")}`).toBeGreaterThanOrEqual(0);
  expect(firstRejected).toBeLessThan(6);
  expect(statuses.slice(firstRejected)).toEqual(statuses.slice(firstRejected).map(() => 429));
});

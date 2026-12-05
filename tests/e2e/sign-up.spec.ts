import { expect, test } from "@playwright/test";

// 招待のないアカウント作成を止める（docs/designdoc/admin-console.md、issue #76）。
// アカウント作成の試行は IP ごとに 1 分 5 回まで（apps/web/src/server/auth/index.ts）で、拒否された試行も数える。
// ほかの spec（招待から作る）の分を残すため、試行はこの 1 回だけにし、chromium だけで実行する。

test("招待のないメールアドレスではアカウントを作れない（403、ユーザーもセッションも作られない）", async ({
  request,
  baseURL,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "chromium",
    "アカウント作成の試行回数を上限内に収めるため chromium だけで実行する",
  );

  // 実行ごとに違う、招待していないメールアドレス（架空のもの）
  const email = `no-invitation-${Date.now()}-${testInfo.retry}@example.com`;
  const signUp = await request.post("/api/auth/sign-up/email", {
    headers: { origin: baseURL ?? "" },
    data: { email, password: "no-invitation-password", name: "招待のない人" },
  });

  expect(signUp.status()).toBe(403);
  const body = await signUp.json();
  expect(body).toMatchObject({ code: "INVITATION_REQUIRED" });
  // ユーザーを作っていれば返す user と token が無い
  expect(body).not.toHaveProperty("user");
  expect(body).not.toHaveProperty("token");
  expect(signUp.headers()["set-cookie"] ?? "").not.toContain("session_token");

  // ログインした状態にもならない
  const session = await request.get("/api/auth/get-session");
  expect(session.ok()).toBe(true);
  expect(await session.json()).toBeNull();
});

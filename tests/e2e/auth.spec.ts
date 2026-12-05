import { expect, test } from "@playwright/test";

// seed したテストユーザーでログインできる（bootstrap 1.6・6.1）。
// パスワードは環境変数 SEED_USER_PASSWORD から受け取り、リポジトリに書かない。
const email = process.env.SEED_USER_EMAIL ?? "owner@example.com";
const password = process.env.SEED_USER_PASSWORD;

test("テストユーザーでログインし、セッションを取得できる", { tag: "@seed" }, async ({ request, baseURL }) => {
  test.skip(!password, "SEED_USER_PASSWORD が未設定");

  const signIn = await request.post("/api/auth/sign-in/email", {
    headers: { origin: baseURL ?? "" },
    data: { email, password },
  });
  expect(signIn.status()).toBe(200);

  const session = await request.get("/api/auth/get-session");
  expect(session.ok()).toBe(true);
  expect((await session.json())?.user?.email).toBe(email);
});

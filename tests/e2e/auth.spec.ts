import { expect, test } from "@playwright/test";
import { SEED_MEMBER_EMAIL, SEED_MEMBER_SESSION_FILE, SEED_SESSION_FILE } from "./seed-session";

// seed したテストユーザーでログインできる（bootstrap 1.6・6.1）。
// ログインそのものは setup プロジェクト（auth.setup.ts）が owner と member で 1 回ずつ行い、200 を確かめている。
// ここでは保存したセッションでいまのユーザーを確かめ、自分ではログインしない（ログインの試行は IP ごとに 1 分 5 回まで）。
// パスワードは環境変数 SEED_USER_PASSWORD から受け取り、リポジトリに書かない。
const ownerEmail = process.env.SEED_USER_EMAIL ?? "owner@example.com";
const password = process.env.SEED_USER_PASSWORD;

const users = [
  { role: "owner", email: ownerEmail, storageState: SEED_SESSION_FILE },
  { role: "member", email: SEED_MEMBER_EMAIL, storageState: SEED_MEMBER_SESSION_FILE },
];

for (const { role, email, storageState } of users) {
  test.describe(`シードの ${role}`, () => {
    test.use({ storageState });

    test(`ログインしたセッションで、いまのユーザーが ${role} になる`, { tag: "@seed" }, async ({ request }) => {
      test.skip(!password, "SEED_USER_PASSWORD が未設定");

      const session = await request.get("/api/auth/get-session");
      expect(session.ok()).toBe(true);
      expect((await session.json())?.user?.email).toBe(email);
    });
  });
}

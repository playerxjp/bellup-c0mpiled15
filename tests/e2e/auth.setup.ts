import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, request as playwrightRequest, test as setup } from "@playwright/test";
import { SEED_MEMBER_EMAIL, SEED_MEMBER_SESSION_FILE, SEED_SESSION_FILE } from "./seed-session";

// E2E の最初に 1 回だけ、シードの owner と member でそれぞれ 1 回ずつログインし、セッションを保存する
// （playwright.config.ts の setup プロジェクト）。E2E 全体のログインの試行は 1 分 5 回の上限に収める
// （setup 2 回、login.spec.ts 2 回。auth.spec.ts はここで保存したセッションを使い、自分ではログインしない）。
// パスワードは環境変数 SEED_USER_PASSWORD から受け取り、リポジトリに書かない。
const ownerEmail = process.env.SEED_USER_EMAIL ?? "owner@example.com";
const password = process.env.SEED_USER_PASSWORD;

const users = [
  { email: ownerEmail, file: SEED_SESSION_FILE },
  { email: SEED_MEMBER_EMAIL, file: SEED_MEMBER_SESSION_FILE },
];

setup("シードの owner と member でログインし、セッションを保存する", async ({ baseURL, extraHTTPHeaders }) => {
  for (const { email, file } of users) {
    await mkdir(path.dirname(file), { recursive: true });
    if (!password) {
      // ログインが要るテストは SEED_USER_PASSWORD がなければ skip する。storageState のファイルだけは用意しておく
      await writeFile(file, JSON.stringify({ cookies: [], origins: [] }));
      continue;
    }

    // ユーザーごとに Cookie を分けるため、別のコンテキストでログインする（Preview の bypass ヘッダーも引き継ぐ）
    const context = await playwrightRequest.newContext({ baseURL, extraHTTPHeaders });
    try {
      const response = await context.post("/api/auth/sign-in/email", {
        headers: { origin: baseURL ?? "" },
        data: { email, password },
      });
      expect(response.status(), `${email} でログインできる`).toBe(200);
      await context.storageState({ path: file });
    } finally {
      await context.dispose();
    }
  }
});

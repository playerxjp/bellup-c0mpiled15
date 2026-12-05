import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test as setup } from "@playwright/test";
import { SEED_SESSION_FILE } from "./seed-session";

// E2E の最初に 1 回だけシードのユーザーでログインし、セッションを保存する（playwright.config.ts の setup プロジェクト）。
// パスワードは環境変数 SEED_USER_PASSWORD から受け取り、リポジトリに書かない。
const email = process.env.SEED_USER_EMAIL ?? "owner@example.com";
const password = process.env.SEED_USER_PASSWORD;

setup("シードのユーザーでログインし、セッションを保存する", async ({ request, baseURL }) => {
  await mkdir(path.dirname(SEED_SESSION_FILE), { recursive: true });
  if (!password) {
    // ログインが要るテストは SEED_USER_PASSWORD がなければ skip する。storageState のファイルだけは用意しておく
    await writeFile(SEED_SESSION_FILE, JSON.stringify({ cookies: [], origins: [] }));
    return;
  }

  const response = await request.post("/api/auth/sign-in/email", {
    headers: { origin: baseURL ?? "" },
    data: { email, password },
  });
  expect(response.status()).toBe(200);
  await request.storageState({ path: SEED_SESSION_FILE });
});

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test as setup } from "@playwright/test";
import { type SeedUser, seedPassword, seedUsers, storageStatePath } from "./seed-users";

for (const user of Object.keys(seedUsers) as SeedUser[]) {
  setup(`${user} でログインしたセッションを保存する`, { tag: "@seed" }, async ({ request, baseURL }) => {
    const file = storageStatePath(user);
    mkdirSync(path.dirname(file), { recursive: true });
    if (!seedPassword) {
      // ログインを使うテストは自分でスキップする。読み込むファイルだけは用意しておく
      writeFileSync(file, JSON.stringify({ cookies: [], origins: [] }));
      setup.skip(true, "SEED_USER_PASSWORD が未設定");
    }

    const signIn = await request.post("/api/auth/sign-in/email", {
      headers: { origin: baseURL ?? "" },
      data: { email: seedUsers[user], password: seedPassword },
    });
    expect(signIn.status()).toBe(200);
    await request.storageState({ path: file });
  });
}

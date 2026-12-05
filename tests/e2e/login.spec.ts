import { expect, test } from "@playwright/test";

// ログイン画面（docs/designdoc/reply-draft.md「ログイン」、issue #35）。
// パスワードは環境変数 SEED_USER_PASSWORD から受け取り、リポジトリに書かない。
// 429 の表示は rate-limit プロジェクトと衝突しないよう Vitest（features/login/messages.test.ts）で確かめる。
const email = process.env.SEED_USER_EMAIL ?? "owner@example.com";
const password = process.env.SEED_USER_PASSWORD;

test(
  "誤ったパスワードで理由を表示し、正しいパスワードで /reply に移り、ログアウトできる",
  { tag: "@seed" },
  async ({ page }, testInfo) => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");
    // ログインの試行は IP ごとに 1 分 5 回まで（apps/web/src/server/auth/index.ts）。
    // chromium と mobile の両方で試すと auth.spec.ts の分と合わせて上限を超えるため、chromium だけで実行する。
    test.skip(testInfo.project.name !== "chromium", "ログインの試行回数を上限内に収めるため chromium だけで実行する");

    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "ログイン" })).toBeVisible();

    // 誤ったパスワード
    await page.getByLabel("メールアドレス").fill(email);
    await page.getByLabel("パスワード").fill("wrong-password");
    await page.getByRole("button", { name: "ログイン" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "メールアドレスかパスワードが違います" })).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);

    // 正しいパスワード。next がないので /reply に移る
    await page.getByLabel("パスワード").fill(password ?? "");
    await page.getByRole("button", { name: "ログイン" }).click();
    await expect(page).toHaveURL(/\/reply$/);

    // ログイン中に /login を開くと、メールアドレスと「ログアウト」を表示する
    await page.goto("/login");
    await expect(page.getByText(email)).toBeVisible();
    const logout = page.getByRole("button", { name: "ログアウト" });
    await expect(logout).toBeVisible();

    // ログアウトするとフォームに戻り、セッションがなくなる
    await logout.click();
    await expect(page.getByRole("heading", { name: "ログイン", exact: true })).toBeVisible();
    await expect(page.getByLabel("パスワード")).toBeVisible();
    const session = await page.request.get("/api/auth/get-session");
    expect(await session.json()).toBeNull();
  },
);

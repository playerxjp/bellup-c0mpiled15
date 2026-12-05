import { expect, type Page, test } from "@playwright/test";
import { SEED_SESSION_FILE } from "./seed-session";

// 隠し導線 ?lang=en・?lang=ja と英語のログイン画面（docs/designdoc/demo-english.md、issue #100）。
// 言語は Cookie bellup_lang で決まり、テストごとにブラウザーのコンテキストが分かれるので、ほかの spec は日本語のまま。
// ログインは auth.setup.ts の 1 回だけを使い回す（ログインの試行は IP ごとに 1 分 5 回まで）。
const password = process.env.SEED_USER_PASSWORD;

async function langCookie(page: Page) {
  return (await page.context().cookies()).find((cookie) => cookie.name === "bellup_lang");
}

/** 言語の切り替えのリンク・ボタンが画面にない */
async function expectNoLanguageSwitch(page: Page) {
  await expect(page.locator('a[href*="lang="]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: /english|日本語|language|言語/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /english|日本語|language|言語/i })).toHaveCount(0);
}

test("?lang=en で ?lang を除いた URL に移って英語になり、ページを移っても英語のまま", async ({ page }) => {
  await page.goto("/login?lang=en");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page).toHaveTitle("Sign in | bellup");
  await expectNoLanguageSwitch(page);

  const cookie = await langCookie(page);
  expect(cookie?.value).toBe("en");
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe("Lax");
  expect(cookie?.path).toBe("/");

  // 別のページへ移っても Cookie が残り、英語のまま
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expectNoLanguageSwitch(page);

  // 未ログインで /clients を開くと /login?next=/clients に移り、ログイン画面も英語のまま（URL に lang は残らない）
  await page.goto("/clients");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)clients$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();

  // 404 の画面も英語
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to top" })).toHaveAttribute("href", "/");
  expect((await langCookie(page))?.value).toBe("en");
});

test("?lang=ja で Cookie を消し、いまと同じ日本語に戻る", async ({ page }) => {
  await page.goto("/login?lang=en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await page.goto("/login?lang=ja&next=%2Fclients");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)clients$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  await expect(page.getByRole("heading", { name: "ログイン", exact: true })).toBeVisible();
  expect(await langCookie(page)).toBeUndefined();
});

test("Cookie がなければいまと同じ日本語", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  await expect(page.getByRole("heading", { name: "ログイン", exact: true })).toBeVisible();
  await expect(page.getByLabel("メールアドレス")).toBeVisible();
  await expect(page).toHaveTitle("ログイン | bellup");
  await expectNoLanguageSwitch(page);

  // ja・en 以外の値は何もしない（Cookie を書かず、そのまま表示する）
  await page.goto("/login?lang=fr");
  await expect(page).toHaveURL(/\/login\?lang=fr$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  expect(await langCookie(page)).toBeUndefined();
});

test("英語で誤ったパスワードを送ると英語の理由を表示する", async ({ page }) => {
  // ログインの試行は IP ごとに 1 分 5 回までで、auth.setup.ts・auth.spec.ts・login.spec.ts で 5 回を使い切る。
  // 試行を増やさないよう、ログインの API の 401（誤ったパスワード）は Better Auth と同じ形の応答で差し替える。
  // 401 の実際の応答は login.spec.ts が日本語で確かめている。
  const sent: unknown[] = [];
  await page.route("**/api/auth/sign-in/email", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }),
    });
  });

  await page.goto("/login?lang=en");
  await page.getByLabel("Email").fill("owner@example.com");
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Incorrect email or password" })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  expect(sent).toEqual([{ email: "owner@example.com", password: "wrong-password" }]);
});

test.describe("ログイン後", () => {
  // ログインは auth.setup.ts で 1 回だけ行い、保存したセッションを使い回す（ログインの試行は 1 分 5 回まで）
  test.use({ storageState: SEED_SESSION_FILE });

  test("ログイン中も ?lang=en で英語になり、ページを移っても英語のまま。切り替えの UI は出ない", async ({ page }) => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");

    await page.goto("/login?lang=en");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Signed in", exact: true })).toBeVisible();
    await expect(page.getByText("Signed in as:")).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

    for (const path of ["/", "/reply", "/clients"]) {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`${path === "/" ? "/" : path}$`));
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expectNoLanguageSwitch(page);
    }
    expect((await langCookie(page))?.value).toBe("en");

    // 共通のヘッダーのログイン中の表示も英語（狭い画面では読み上げだけ）
    await expect(page.locator("header").getByText("Signed in as:")).toHaveCount(1);
  });
});

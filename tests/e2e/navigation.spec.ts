import { expect, type Page, test } from "@playwright/test";
import { SEED_SESSION_FILE } from "./seed-session";

// 共通のナビゲーションとダッシュボード（docs/designdoc/admin-console.md の「ナビゲーション」「画面」、issue #85）。
// owner はシードのユーザーのセッション（auth.setup.ts が保存）を使う。member（member@example.com、シード）はこの spec で 1 回だけログインする。
// データは作らない。シードのデータ（すべて架空）は読むだけ。
// パスワードは環境変数 SEED_USER_PASSWORD から受け取り、リポジトリに書かない（member も owner と同じパスワード）。

const password = process.env.SEED_USER_PASSWORD;
/** シードの member（apps/web/prisma/seed.ts） */
const MEMBER_EMAIL = "member@example.com";

/** 共通のヘッダーのナビゲーション（「登録」は登録の画面の E2E と同じ名前） */
const headerNav = (page: Page) => page.getByRole("navigation", { name: "登録" });
/** ダッシュボードの入口のカード */
const entries = (page: Page) => page.getByRole("list", { name: "入口" });

/** 返信画面へのリンクが 1 つも無いこと（返信案はデスクトップアプリだけで作る。設計メモの「決めたこと」の 17） */
async function expectNoReplyLink(page: Page) {
  await expect(page.locator('a[href^="/reply"]')).toHaveCount(0);
}

test("未ログインのトップに「ログイン」がある", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "bellup" })).toBeVisible();
  await expect(page.getByRole("link", { name: "ログイン" })).toHaveAttribute("href", "/login?next=/");
  await expect(headerNav(page)).toHaveCount(0);
});

test.describe("owner", () => {
  // ログインは auth.setup.ts で 1 回だけ行い、保存したセッションを使い回す（ログインの試行は 1 分 5 回まで）
  test.use({ storageState: SEED_SESSION_FILE });

  test.beforeEach(() => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");
  });

  test("ダッシュボードとヘッダーに「管理」があり、/clients にも同じナビゲーションがある", {
    tag: "@seed",
  }, async ({ page }) => {
    await page.goto("/");

    const nav = headerNav(page);
    await expect(nav.getByRole("link", { name: "bellup" })).toHaveAttribute("href", "/");
    await expect(nav.getByRole("link", { name: "クライアント" })).toHaveAttribute("href", "/clients");
    await expect(nav.getByRole("link", { name: "ダウンロード" })).toHaveAttribute("href", "/download");
    await expect(nav.getByRole("link", { name: "管理" })).toHaveAttribute("href", "/admin");
    await expect(page.getByRole("button", { name: "ログアウト" })).toBeVisible();

    // ダッシュボード: デスクトップアプリ・クライアント・管理のカード。返信画面へのリンクは無い
    await expect(entries(page).getByRole("heading")).toHaveText(["デスクトップアプリ", "クライアント", "管理"]);
    await expect(page.getByText("返信案はデスクトップアプリで作ります。⌘⇧B で開きます。")).toBeVisible();
    await expect(entries(page).getByRole("link", { name: "デスクトップアプリをダウンロード" })).toHaveAttribute(
      "href",
      "/download",
    );
    await expect(entries(page).getByRole("link", { name: "管理を開く" })).toHaveAttribute("href", "/admin");
    await expectNoReplyLink(page);

    // ヘッダーから /clients へ。同じナビゲーションがあり、「クライアント」がいまの画面になる
    await nav.getByRole("link", { name: "クライアント" }).click();
    await expect(page).toHaveURL(/\/clients$/);
    await expect(nav.getByRole("link")).toHaveText(["bellup", "クライアント", "ダウンロード", "管理"]);
    await expect(nav.getByRole("link", { name: "クライアント" })).toHaveAttribute("aria-current", "page");
    await expectNoReplyLink(page);
  });

  test("/admin を開くと /admin/members に移る", { tag: "@seed" }, async ({ page }) => {
    await page.goto("/admin");
    // 移った先のページは別の issue（#78）で作るので、URL だけを確かめる
    await expect(page).toHaveURL(/\/admin\/members$/);
  });

  test("/reply には共通のナビゲーションが無い", { tag: "@seed" }, async ({ page }) => {
    await page.goto("/reply");
    await expect(page).toHaveURL(/\/reply$/);
    await expect(page.getByRole("button", { name: "ログアウト" })).toBeVisible();
    await expect(headerNav(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "管理" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "ダウンロード" })).toHaveCount(0);
  });
});

test.describe("member", () => {
  test("「管理」が無く、/admin を直接開くと 404", { tag: "@seed" }, async ({ page, baseURL }, testInfo) => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");
    // ログインの試行は IP ごとに 1 分 5 回まで（apps/web/src/server/auth/index.ts）で、setup・auth.spec.ts・login.spec.ts が
    // すでに 5 回使う。mobile は chromium のあとに順に始まるので、chromium の試行から離れた mobile の 1 回だけでログインする。
    // それでも上限に当たったら、ほかの spec の試行を奪わないよう拒否が解けるまで待ってから 1 回だけやり直す。
    test.skip(
      testInfo.project.name !== "mobile",
      "ログインの試行回数を上限内に収めるため mobile の 1 回だけで確かめる",
    );
    // 拒否が解けるまで最長 60 秒待つので、既定の 30 秒より長くする
    test.setTimeout(120_000);

    // 未ログインのトップを先に確かめ、同じ mobile の auth.spec.ts のログインより後にログインする
    await page.goto("/");
    await expect(page.getByRole("link", { name: "ログイン" })).toBeVisible();

    const signIn = () =>
      page.request.post("/api/auth/sign-in/email", {
        headers: { origin: baseURL ?? "" },
        data: { email: MEMBER_EMAIL, password },
      });
    let response = await signIn();
    if (response.status() === 429) {
      const retryAfter = Number(response.headers()["x-retry-after"] ?? "60");
      await page.waitForTimeout((Math.min(retryAfter, 60) + 1) * 1000);
      response = await signIn();
    }
    expect(response.status()).toBe(200);

    await page.goto("/");
    const nav = headerNav(page);
    await expect(nav.getByRole("link")).toHaveText(["bellup", "クライアント", "ダウンロード"]);
    await expect(page.getByRole("link", { name: "管理" })).toHaveCount(0);
    await expect(entries(page).getByRole("heading")).toHaveText(["デスクトップアプリ", "クライアント"]);
    await expect(entries(page).getByRole("link", { name: "デスクトップアプリをダウンロード" })).toHaveAttribute(
      "href",
      "/download",
    );
    await expectNoReplyLink(page);

    // 管理画面は見せない（ページがサーバーで役割を確かめて 404）。タブも出さない
    const admin = await page.goto("/admin");
    expect(admin?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "ページが見つかりません" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "管理" })).toHaveCount(0);
    await expect(page).toHaveURL(/\/admin$/);
  });
});

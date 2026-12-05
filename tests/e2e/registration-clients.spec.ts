import { type BrowserContext, expect, type Page, test } from "@playwright/test";

// クライアントと相手の画面（docs/designdoc/registration.md の「画面」「検証と公開」、issue #50）。
// シードのユーザーで API からログインし、作るデータの名前には E2E-clients-<時刻> の接頭辞を付けて最後に消す。
// シードのデータ（B社・佐藤さんなど、すべて架空）は読むだけで、変えたり消したりしない。
// パスワードは環境変数 SEED_USER_PASSWORD から受け取り、リポジトリに書かない。

const email = process.env.SEED_USER_EMAIL ?? "owner@example.com";
const password = process.env.SEED_USER_PASSWORD;
/** シードのユーザーの名前（apps/web/prisma/seed.ts） */
const SEED_USER_NAME = "サンプル オーナー";

const PREFIX = `E2E-clients-${Date.now()}`;

// ログインの試行は IP ごとに 1 分 5 回まで（apps/web/src/server/auth/index.ts）。ほかの spec の分と合わせて
// 上限を超えないよう、ログインは chromium のワーカーで 1 回だけ行い、Cookie を使い回す（reply-draft.spec.ts と同じ）。
let sessionCookies: Awaited<ReturnType<BrowserContext["cookies"]>> | null = null;

async function signIn(context: BrowserContext, baseURL: string | undefined) {
  if (!sessionCookies) {
    const response = await context.request.post("/api/auth/sign-in/email", {
      headers: { origin: baseURL ?? "" },
      data: { email, password },
    });
    expect(response.status()).toBe(200);
    sessionCookies = await context.cookies();
  } else {
    await context.addCookies(sessionCookies);
  }
}

const nameField = (page: Page) => page.getByLabel("名前", { exact: true });
const saveButton = (page: Page) => page.getByRole("button", { name: "保存", exact: true });
const deleteButton = (page: Page) => page.getByRole("button", { name: "削除", exact: true });
const dialog = (page: Page) => page.getByRole("dialog");
/** 理由の表示。Next.js のルートの読み上げ（role="alert"）と区別するため文で絞る */
const alertWith = (page: Page, text: string) => page.getByRole("alert").filter({ hasText: text });

/** 詳細の「削除」からダイアログの「削除する」まで押す */
async function confirmDelete(page: Page) {
  await deleteButton(page).click();
  await dialog(page).getByRole("button", { name: "削除する" }).click();
}

/** 接頭辞の付いたクライアントを、相手から順に画面で消す（途中で失敗したテストの後始末） */
async function cleanUp(page: Page) {
  await page.goto("/clients");
  const clientLinks = page.getByRole("list", { name: "クライアントの一覧" }).getByRole("link", { name: PREFIX });
  while ((await clientLinks.count()) > 0) {
    await clientLinks.first().click();
    await expect(page).toHaveURL(/\/clients\/[^/]+$/);
    const clientUrl = page.url();
    const contactLinks = page.getByRole("list", { name: "相手の一覧" }).getByRole("link");
    while ((await contactLinks.count()) > 0) {
      await contactLinks.first().click();
      await expect(page).toHaveURL(/\/contacts\/[^/]+$/);
      await confirmDelete(page);
      await expect(page).toHaveURL(clientUrl);
    }
    await confirmDelete(page);
    await expect(page).toHaveURL(/\/clients$/);
  }
}

test("未ログインで /clients を開くと /login?next=/clients に移る", async ({ page }) => {
  await page.goto("/clients");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)clients$/);
});

test.describe("ログイン後", () => {
  test.beforeEach(async ({ context, baseURL }, testInfo) => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");
    test.skip(testInfo.project.name !== "chromium", "ログインの試行回数を上限内に収めるため chromium だけで実行する");
    await signIn(context, baseURL);
  });

  test.afterAll(async ({ browser, baseURL }, testInfo) => {
    if (!password || testInfo.project.name !== "chromium" || !sessionCookies) return;
    const context = await browser.newContext({ baseURL });
    await context.addCookies(sessionCookies);
    await cleanUp(await context.newPage());
    await context.close();
  });

  test("クライアントを登録・編集し、相手を登録・編集・削除して、クライアントを削除できる", {
    tag: "@seed",
  }, async ({ page }) => {
    const clientName = `${PREFIX} 株式会社`;
    const renamedClient = `${PREFIX} 株式会社（改称）`;
    const contactName = `${PREFIX} 山田 太郎`;
    const contactEmail = `${PREFIX.toLowerCase()}@example.test`;

    // トップから一覧へ
    await page.goto("/");
    await page.getByRole("navigation", { name: "登録" }).getByRole("link", { name: "クライアント" }).click();
    await expect(page).toHaveURL(/\/clients$/);
    await expect(page.getByRole("heading", { name: "クライアント", level: 1 })).toBeVisible();

    // クライアントを登録すると詳細に移り、作成者が出る
    await page.getByRole("link", { name: "クライアントを登録" }).click();
    await nameField(page).fill(clientName);
    await saveButton(page).click();
    await expect(page).toHaveURL(/\/clients\/[^/]+$/);
    await expect(page.getByRole("heading", { name: clientName, level: 1 })).toBeVisible();
    await expect(page.getByText(SEED_USER_NAME)).toBeVisible();
    await expect(page.getByText("相手が登録されていません")).toBeVisible();
    const clientUrl = page.url();
    const clientId = clientUrl.split("/").pop() ?? "";

    // 名前を編集する
    await page.getByRole("link", { name: "編集" }).click();
    await expect(nameField(page)).toHaveValue(clientName);
    await nameField(page).fill(renamedClient);
    await saveButton(page).click();
    await expect(page).toHaveURL(clientUrl);
    await expect(page.getByRole("heading", { name: renamedClient, level: 1 })).toBeVisible();

    // 相手を登録する。clientId のクライアントを選んだ状態で開く
    await page.getByRole("link", { name: "相手を登録" }).click();
    await expect(page).toHaveURL(new RegExp(`/contacts/new\\?clientId=${clientId}$`));
    await expect(page.getByLabel("クライアント", { exact: true })).toHaveValue(clientId);
    await nameField(page).fill(contactName);
    await page.getByLabel("立場（任意）").fill("情報システム部");
    await page.getByLabel("メールアドレス（任意）").fill(contactEmail.toUpperCase());
    await saveButton(page).click();
    await expect(page).toHaveURL(/\/contacts\/[^/]+$/);
    await expect(page.getByRole("heading", { name: contactName, level: 1 })).toBeVisible();
    // メールアドレスは小文字にそろえて保存する
    await expect(page.getByText(contactEmail, { exact: true })).toBeVisible();
    await expect(page.getByText(SEED_USER_NAME)).toBeVisible();
    const contactUrl = page.url();

    // 相手を編集する
    await page.getByRole("link", { name: "編集" }).click();
    await expect(page.getByLabel("立場（任意）")).toHaveValue("情報システム部");
    await page.getByLabel("立場（任意）").fill("経営企画部");
    await saveButton(page).click();
    await expect(page).toHaveURL(contactUrl);
    await expect(page.getByText("経営企画部", { exact: true })).toBeVisible();

    // 相手が残っているクライアントは削除できず、理由が出る
    await page.goto(clientUrl);
    await expect(page.getByRole("list", { name: "相手の一覧" })).toContainText(contactName);
    await confirmDelete(page);
    await expect(alertWith(page, "先に相手と案件を削除してください（相手 1 人、案件 0 件）")).toBeVisible();
    await expect(page).toHaveURL(clientUrl);

    // 相手の削除は、ダイアログの「キャンセル」なら残る
    await page.getByRole("list", { name: "相手の一覧" }).getByRole("link", { name: contactName }).click();
    await expect(page).toHaveURL(contactUrl);
    await deleteButton(page).click();
    await expect(dialog(page)).toContainText(`${contactName} を削除しますか。`);
    await dialog(page).getByRole("button", { name: "キャンセル" }).click();
    await expect(dialog(page)).toBeHidden();
    await page.reload();
    await expect(page.getByRole("heading", { name: contactName, level: 1 })).toBeVisible();

    // 「削除する」で消え、クライアントの詳細に移る
    await confirmDelete(page);
    await expect(page).toHaveURL(clientUrl);
    await expect(page.getByText("相手が登録されていません")).toBeVisible();

    // クライアントを削除すると一覧に移り、一覧から消える
    await confirmDelete(page);
    await expect(page).toHaveURL(/\/clients$/);
    await expect(page.getByRole("link", { name: renamedClient })).toHaveCount(0);
  });

  test("101 文字のクライアント名は理由が出て保存されず、入力が残る", { tag: "@seed" }, async ({ page }) => {
    const tooLong = PREFIX.padEnd(101, "あ");
    expect(tooLong).toHaveLength(101);

    await page.goto("/clients/new");
    await nameField(page).fill(tooLong);
    await saveButton(page).click();
    await expect(alertWith(page, "クライアントの名前は 100 文字までです")).toBeVisible();
    await expect(nameField(page)).toHaveAttribute("aria-invalid", "true");
    await expect(nameField(page)).toHaveValue(tooLong);
    await expect(page).toHaveURL(/\/clients\/new$/);

    await page.goto("/clients");
    await expect(page.getByRole("link", { name: `${PREFIX}あ` })).toHaveCount(0);
  });

  test("シードの佐藤さんのメールアドレスを大文字にして相手を登録すると、重複の理由が出て保存されない", {
    tag: "@seed",
  }, async ({ page }) => {
    const contactName = `${PREFIX} 重複`;

    await page.goto("/contacts/new");
    await page.getByLabel("クライアント", { exact: true }).selectOption({ label: "B社" });
    await nameField(page).fill(contactName);
    await page.getByLabel("メールアドレス（任意）").fill("SATO@B-SHA.EXAMPLE");
    await saveButton(page).click();
    await expect(alertWith(page, "このメールアドレスの相手は登録済みです")).toBeVisible();
    await expect(page).toHaveURL(/\/contacts\/new$/);
    await expect(nameField(page)).toHaveValue(contactName);
    await expect(page.getByLabel("メールアドレス（任意）")).toHaveValue("SATO@B-SHA.EXAMPLE");

    await page.goto("/clients");
    await page.getByRole("list", { name: "クライアントの一覧" }).getByRole("link", { name: /^B社/ }).click();
    await expect(page.getByRole("list", { name: "相手の一覧" })).not.toContainText(contactName);
  });

  test("別のチームのものは出ない。存在しない ID は 404", { tag: "@seed" }, async ({ page }) => {
    await page.goto("/clients");
    const clients = page.getByRole("list", { name: "クライアントの一覧" });
    // 別のチームにも「B社」があるが、自分のチームの 1 つだけが出る
    await expect(clients.getByRole("link", { name: /^B社/ })).toHaveCount(1);

    await clients.getByRole("link", { name: /^B社/ }).click();
    await expect(page.getByRole("list", { name: "案件の一覧" })).toContainText("B社・パイロット導入");
    await expect(page.getByText("別チームの案件")).toHaveCount(0);

    const response = await page.goto("/clients/no-such-client");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "ページが見つかりません" })).toBeVisible();
  });
});

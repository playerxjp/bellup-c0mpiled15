import { type BrowserContext, expect, type Page, test } from "@playwright/test";

// 案件と資料の画面（docs/designdoc/registration.md の「画面」の `/projects`・`/sources`、issue #51）。
// シードの B社・佐藤さん（すべて架空のデータ）を使い、作るものの名前には `E2E-projects-<時刻>` を付けて、最後に消す。
// パスワードは環境変数 SEED_USER_PASSWORD から受け取り、リポジトリに書かない。

const email = process.env.SEED_USER_EMAIL ?? "owner@example.com";
const password = process.env.SEED_USER_PASSWORD;

const PREFIX = `E2E-projects-${Date.now()}`;
/** シードにない ID（cuid の形） */
const MISSING_ID = "e2enotseeded0000000000000";

// ログインの試行は IP ごとに 1 分 5 回まで（apps/web/src/server/auth/index.ts）。ほかの spec の分と合わせて上限を
// 超えないよう、ログインは chromium のワーカーで 1 回だけ行い、Cookie を使い回す。それでも上限に当たったら、
// 応答が示す秒数だけ待ってからもう一度だけ試す。
let sessionCookies: Awaited<ReturnType<BrowserContext["cookies"]>> | null = null;

async function signIn(context: BrowserContext, baseURL: string | undefined) {
  if (sessionCookies) {
    await context.addCookies(sessionCookies);
    return;
  }
  const post = () =>
    context.request.post("/api/auth/sign-in/email", { headers: { origin: baseURL ?? "" }, data: { email, password } });
  let response = await post();
  if (response.status() === 429) {
    const retryAfter = Number(response.headers()["x-retry-after"] ?? response.headers()["retry-after"] ?? 60);
    await new Promise((resolve) => setTimeout(resolve, (Math.min(retryAfter, 60) + 1) * 1000));
    response = await post();
  }
  expect(response.status()).toBe(200);
  sessionCookies = await context.cookies();
}

/** 作ったものの詳細の URL。テストの最後に資料 → 案件の順に消す */
const created: { sources: string[]; projects: string[] } = { sources: [], projects: [] };

const projectIdOf = (page: Page) => new URL(page.url()).pathname.split("/")[2] ?? "";

/** 案件の登録の画面で、B社を選んで開く（B社の詳細の「案件を登録」と同じ URL） */
async function openNewProjectForB(page: Page): Promise<string> {
  await page.goto("/projects/new");
  const clientId = await page.getByLabel("クライアント").locator("option", { hasText: /^B社$/ }).getAttribute("value");
  expect(clientId).toBeTruthy();
  await page.goto(`/projects/new?clientId=${clientId}`);
  await expect(page.getByLabel("クライアント")).toHaveValue(clientId ?? "");
  return clientId ?? "";
}

/** B社の案件を、佐藤さんを相手にして登録し、詳細に移る */
async function createProjectForB(page: Page, name: string) {
  const clientId = await openNewProjectForB(page);
  await page.getByLabel("名前").fill(name);
  await page.getByLabel("佐藤 一郎").check();
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page).toHaveURL(/\/projects\/(?!new)[^/?]+$/);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  created.projects.push(page.url());
  return { clientId, projectId: projectIdOf(page) };
}

/** 詳細の「削除」→ ダイアログの「削除する」 */
async function confirmDelete(page: Page) {
  await page.getByRole("button", { name: "削除", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "削除する" }).click();
}

test("未ログインで /projects/<シードでない ID> を開くと /login?next=... に移る", async ({ page }) => {
  await page.goto(`/projects/${MISSING_ID}`);
  await expect(page).toHaveURL(new RegExp(`/login\\?next=(%2F|/)projects(%2F|/)${MISSING_ID}$`));
  await expect(page.getByRole("heading", { name: "ログイン", exact: true })).toBeVisible();
});

test.describe("ログイン後", () => {
  test.beforeEach(async ({ context, baseURL }, testInfo) => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");
    test.skip(testInfo.project.name !== "chromium", "ログインの試行回数を上限内に収めるため chromium だけで実行する");
    // 上限に当たったときの待ち時間を含める
    test.setTimeout(120_000);
    await signIn(context, baseURL);
  });

  // 作ったものを消す（途中で失敗しても残さない）。消したものや見つからないものは飛ばす
  test.afterEach(async ({ page }) => {
    for (const url of [...created.sources.splice(0), ...created.projects.splice(0)]) {
      const response = await page.goto(url);
      if (response?.status() === 404) continue;
      const before = page.url();
      await confirmDelete(page);
      await expect(page).not.toHaveURL(before);
    }
  });

  test("B社の案件を登録し、資料の登録・編集・削除、案件の削除まで通る", { tag: "@seed" }, async ({ page }) => {
    const projectName = `${PREFIX} パイロット延長`;

    // クライアントを選ぶと、相手の選択肢がそのクライアントの相手だけになる
    await openNewProjectForB(page);
    await expect(page.getByText("Fictional demo data")).toBeVisible();
    const contacts = page.getByRole("group", { name: "相手" }).getByRole("checkbox");
    await expect(page.getByLabel("佐藤 一郎")).toBeVisible();
    await expect(page.getByLabel("田中 花子")).toBeVisible();
    await expect(page.getByLabel("戸上")).toHaveCount(0);
    const contactCount = await contacts.count();

    const { clientId, projectId } = await createProjectForB(page, projectName);
    expect(contactCount).toBeGreaterThanOrEqual(2);

    // 案件の詳細: 相手・資料の一覧、件数と本文の合計、作成者
    await expect(page.getByRole("link", { name: "B社", exact: true })).toHaveAttribute("href", `/clients/${clientId}`);
    await expect(page.getByRole("list", { name: "案件の相手" }).getByRole("listitem")).toHaveText([/佐藤 一郎/]);
    await expect(page.getByTestId("project-source-usage")).toHaveText("資料 0 / 20 件、本文 0 / 100,000 文字");
    await expect(page.getByText("作成者")).toBeVisible();
    await expect(page.getByText("サンプル オーナー")).toBeVisible();

    // 資料を登録する（種類「契約書」）。案件は変えられず、本文のいまの文字数を出す
    await page.getByRole("link", { name: "資料を登録" }).click();
    await expect(page).toHaveURL(`/sources/new?projectId=${projectId}`);
    await expect(page.getByTestId("source-project")).toHaveText(projectName);
    await page.getByLabel("種類").selectOption({ label: "契約書" });
    await page.getByLabel("名前").fill(`${PREFIX} 延長の覚書`);
    const body = "第1条 パイロットの期間を1か月延長する。\n第2条 研修は2回とする。";
    await page.getByLabel("本文").fill(body);
    await expect(page.getByText(`いま ${body.length} / 20,000 文字`)).toBeVisible();
    await page.getByRole("button", { name: "保存" }).click();

    // 資料の詳細: 本文の改行を保って表示する
    await expect(page).toHaveURL(/\/sources\/(?!new)[^/?]+$/);
    created.sources.push(page.url());
    await expect(page.getByRole("heading", { level: 1, name: `${PREFIX} 延長の覚書` })).toBeVisible();
    await expect(page.getByTestId("source-kind")).toHaveText("契約書");
    // 改行を保って表示する（CSS の white-space で改行を折り返しとして描く）
    await expect(page.getByTestId("source-body")).toHaveCSS("white-space", "pre-wrap");
    expect(await page.getByTestId("source-body").textContent()).toBe(body);
    await expect(page.getByText("サンプル オーナー")).toBeVisible();

    // 資料を編集する
    await page.getByRole("link", { name: "編集" }).click();
    await expect(page.getByLabel("種類")).toHaveValue("contract");
    await page.getByLabel("名前").fill(`${PREFIX} 延長の覚書（改訂）`);
    await page.getByLabel("本文").fill(`${body}\n第3条 費用は変えない。`);
    await page.getByRole("button", { name: "保存" }).click();
    await expect(page.getByRole("heading", { level: 1, name: `${PREFIX} 延長の覚書（改訂）` })).toBeVisible();
    await expect(page.getByTestId("source-body")).toContainText("第3条 費用は変えない。");

    // 資料が残っている案件は削除できない
    await page.getByRole("link", { name: projectName }).click();
    await expect(page.getByTestId("project-source-usage")).toHaveText(
      `資料 1 / 20 件、本文 ${body.length + "\n第3条 費用は変えない。".length} / 100,000 文字`,
    );
    await expect(page.getByRole("list", { name: "案件の資料" })).toContainText("契約書");
    await confirmDelete(page);
    await expect(page.getByRole("alert").filter({ hasText: "先に資料を削除してください" })).toBeVisible();
    await expect(page).toHaveURL(`/projects/${projectId}`);

    // 資料を削除する。キャンセルなら残る
    await page.getByRole("link", { name: `${PREFIX} 延長の覚書（改訂）` }).click();
    await page.getByRole("button", { name: "削除", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "キャンセル" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page.getByRole("heading", { level: 1, name: `${PREFIX} 延長の覚書（改訂）` })).toBeVisible();
    await confirmDelete(page);
    await expect(page).toHaveURL(`/projects/${projectId}`);
    await expect(page.getByTestId("project-source-usage")).toHaveText("資料 0 / 20 件、本文 0 / 100,000 文字");

    // 案件を削除すると、クライアント（B社）の詳細に移る
    await confirmDelete(page);
    await expect(page).toHaveURL(`/clients/${clientId}`);
    const response = await page.goto(`/projects/${projectId}`);
    expect(response?.status()).toBe(404);
  });

  test("相手を 1 人も選ばずに保存すると理由が出て、入力は残る", { tag: "@seed" }, async ({ page }) => {
    await openNewProjectForB(page);
    const name = `${PREFIX} 相手なし`;
    await page.getByLabel("名前").fill(name);
    await page.getByRole("button", { name: "保存" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "相手を 1 人以上選んでください" })).toBeVisible();
    await expect(page).toHaveURL(/\/projects\/new\?clientId=/);
    await expect(page.getByLabel("名前")).toHaveValue(name);
  });

  test("20,001 文字の本文で理由が出て、入力は残る", { tag: "@seed" }, async ({ page }) => {
    const { projectId } = await createProjectForB(page, `${PREFIX} 本文の上限`);
    await page.goto(`/sources/new?projectId=${projectId}`);
    await page.getByLabel("種類").selectOption({ label: "社内チャット" });
    await page.getByLabel("名前").fill(`${PREFIX} 長いチャット`);
    await page.getByLabel("本文").fill("あ".repeat(20_001));
    await expect(page.getByText("いま 20,001 / 20,000 文字")).toBeVisible();
    await page.getByRole("button", { name: "保存" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "本文は 20,000 文字までです" })).toBeVisible();
    await expect(page).toHaveURL(`/sources/new?projectId=${projectId}`);
    await expect(page.getByLabel("名前")).toHaveValue(`${PREFIX} 長いチャット`);
  });

  test("存在しない ID の /projects/<id>・/sources/<id> は 404", async ({ page }) => {
    for (const path of [`/projects/${MISSING_ID}`, `/sources/${MISSING_ID}`]) {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { name: "ページが見つかりません" })).toBeVisible();
    }
  });
});

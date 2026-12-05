import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { SEED_SESSION_FILE } from "./seed-session";

// 登録から返信まで（docs/designdoc/registration.md の「削除」「検証と公開」、issue #52）。
// 画面で登録したクライアント・相手・案件・資料が /reply の照合と根拠に使われ、編集はそのまま次の生成に効き、
// 削除すると使われなくなる（登録済みの案件がないので仮の案件になる）ことを確かめる。AI の代わりにスタブ（Cookie bellup_ai_stub=1）を使う。
// シードのユーザーのセッション（auth.setup.ts が保存）を使い、作るデータの名前には E2E-reply-<時刻> の接頭辞を付けて最後に消す。
// シードのデータは読むだけで、変えたり消したりしない。パスワードは環境変数 SEED_USER_PASSWORD から受け取り、リポジトリに書かない。

const password = process.env.SEED_USER_PASSWORD;

const PREFIX = `E2E-reply-${Date.now()}`;
const CLIENT_NAME = `${PREFIX} 株式会社`;
const CONTACT_NAME = `${PREFIX} 山本 次郎`;
const RENAMED_CONTACT = `${PREFIX} 山本 二郎`;
const CONTACT_TITLE = "購買担当";
const CONTACT_EMAIL = `${PREFIX.toLowerCase()}@example.test`;
const PROJECT_NAME = `${PREFIX} 試験導入`;
const PROJECT_SUMMARY = "E2E のための架空の案件";
const SOURCE_NAME = `${PREFIX} 社内チャット`;
// スタブは「<月>/<日>に…提供」と「…トレーニング<回数>回…」を本文から引用する（src/features/reply-draft/stub.ts）
const SOURCE_BODY = "1/20に先方へ提供する予定。\n費用には初回トレーニング2回を含む。";

const REPLY_TARGET = [
  `From: ${PREFIX} <${CONTACT_EMAIL}>`,
  "件名: 試験導入の開始日について",
  "",
  "お世話になっております。試験導入の開始日と、研修の条件を教えてください。",
].join("\n");
const INSTRUCTION = "開始日と研修の条件を短く伝えて";

const nameField = (page: Page) => page.getByLabel("名前", { exact: true });
const saveButton = (page: Page) => page.getByRole("button", { name: "保存", exact: true });
const dialog = (page: Page) => page.getByRole("dialog");
/** 理由の表示。Next.js のルートの読み上げ（role="alert"）と区別するため文で絞る */
const alertWith = (page: Page, text: string) => page.getByRole("alert").filter({ hasText: text });

const targetField = (page: Page) => page.getByLabel("返信対象", { exact: true });
const instructionField = (page: Page) => page.getByLabel("返信の指示（任意）");
const generateButton = (page: Page) => page.getByRole("button", { name: /返信案を生成/ });
const sources = (page: Page) => page.getByRole("list", { name: "この返信で参照したソース" }).getByRole("listitem");

/** 偽の window.bellup。クリップボードへの書き込みを window.__bellupWrites に残す */
async function installFakeBellup(page: Page) {
  await page.addInitScript(() => {
    const state = window as unknown as { __bellupWrites: string[] };
    state.__bellupWrites = [];
    window.bellup = {
      readClipboardText: async () => "",
      writeClipboardText: async (text) => {
        state.__bellupWrites.push(text);
      },
      onOpened: () => () => {},
      hide: async () => {},
    };
  });
}

async function clipboardWrites(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __bellupWrites: string[] }).__bellupWrites);
}

/** AI の代わりにスタブを使う（本番では Cookie があっても使わない） */
async function useAiStub(context: BrowserContext, baseURL: string | undefined) {
  await context.addCookies([{ name: "bellup_ai_stub", value: "1", url: baseURL ?? "http://localhost:3000" }]);
}

/** 詳細の「削除」からダイアログの「削除する」まで押す */
async function confirmDelete(page: Page) {
  await page.getByRole("button", { name: "削除", exact: true }).click();
  await dialog(page).getByRole("button", { name: "削除する" }).click();
}

/** /reply で返信対象と指示を入れて生成する */
async function generate(page: Page) {
  await targetField(page).fill(REPLY_TARGET);
  await instructionField(page).fill(INSTRUCTION);
  await generateButton(page).click();
}

/** 接頭辞の付いたクライアントを、資料 → 案件 → 相手 → クライアントの順に画面で消す（途中で失敗したテストの後始末） */
async function cleanUp(page: Page) {
  await page.goto("/clients");
  const clientLinks = page.getByRole("list", { name: "クライアントの一覧" }).getByRole("link", { name: PREFIX });
  while ((await clientLinks.count()) > 0) {
    await clientLinks.first().click();
    await expect(page).toHaveURL(/\/clients\/[^/]+$/);
    const clientUrl = page.url();

    const projectLinks = page.getByRole("list", { name: "案件の一覧" }).getByRole("link");
    while ((await projectLinks.count()) > 0) {
      await projectLinks.first().click();
      await expect(page).toHaveURL(/\/projects\/[^/]+$/);
      const projectUrl = page.url();
      const sourceLinks = page.getByRole("list", { name: "案件の資料" }).getByRole("link");
      while ((await sourceLinks.count()) > 0) {
        await sourceLinks.first().click();
        await expect(page).toHaveURL(/\/sources\/[^/]+$/);
        await confirmDelete(page);
        await expect(page).toHaveURL(projectUrl);
      }
      await confirmDelete(page);
      await expect(page).toHaveURL(clientUrl);
    }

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

test.describe("ログイン後", () => {
  // ログインは auth.setup.ts で 1 回だけ行い、保存したセッションを使い回す（ログインの試行は 1 分 5 回まで）
  test.use({ storageState: SEED_SESSION_FILE });

  test.beforeEach(async ({ context, baseURL }) => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");
    test.skip(test.info().project.name !== "chromium", "データを作って消すので、chromium の 1 回だけで確かめる");
    await useAiStub(context, baseURL);
  });

  // 途中で失敗したテストが残したデータを消す
  test.afterAll(async ({ browser, baseURL }, testInfo) => {
    if (!password || testInfo.project.name !== "chromium") return;
    const context = await browser.newContext({ baseURL, storageState: SEED_SESSION_FILE });
    await cleanUp(await context.newPage());
    await context.close();
  });

  test("画面で登録したものが返信案の照合と根拠に使われ、編集は次の生成に効き、削除すると使われなくなる", {
    tag: "@seed",
  }, async ({ page, context }) => {
    // 登録・編集・削除と 3 回の生成を 1 つの流れで通すので、既定の 30 秒では足りない
    test.setTimeout(120_000);
    // --- クライアント・相手・案件・資料を画面で登録する ---
    await page.goto("/clients/new");
    await nameField(page).fill(CLIENT_NAME);
    await saveButton(page).click();
    await expect(page).toHaveURL(/\/clients\/(?!new)[^/]+$/);
    await expect(page.getByRole("heading", { name: CLIENT_NAME, level: 1 })).toBeVisible();
    const clientUrl = page.url();
    const clientId = new URL(clientUrl).pathname.split("/")[2] ?? "";

    await page.getByRole("link", { name: "相手を登録" }).click();
    await expect(page.getByLabel("クライアント", { exact: true })).toHaveValue(clientId);
    await nameField(page).fill(CONTACT_NAME);
    await page.getByLabel("立場（任意）").fill(CONTACT_TITLE);
    await page.getByLabel("メールアドレス（任意）").fill(CONTACT_EMAIL);
    await saveButton(page).click();
    await expect(page).toHaveURL(/\/contacts\/(?!new)[^/]+$/);
    await expect(page.getByRole("heading", { name: CONTACT_NAME, level: 1 })).toBeVisible();
    const contactUrl = page.url();

    await page.goto(clientUrl);
    await page.getByRole("link", { name: "案件を登録" }).click();
    await expect(page.getByLabel("クライアント")).toHaveValue(clientId);
    await nameField(page).fill(PROJECT_NAME);
    await page.getByLabel("概要（任意）").fill(PROJECT_SUMMARY);
    await page.getByLabel(CONTACT_NAME).check();
    await saveButton(page).click();
    await expect(page).toHaveURL(/\/projects\/(?!new)[^/]+$/);
    await expect(page.getByRole("heading", { name: PROJECT_NAME, level: 1 })).toBeVisible();
    const projectUrl = page.url();

    await page.getByRole("link", { name: "資料を登録" }).click();
    await page.getByLabel("種類").selectOption({ label: "社内チャット" });
    await nameField(page).fill(SOURCE_NAME);
    await page.getByLabel("本文").fill(SOURCE_BODY);
    await saveButton(page).click();
    await expect(page).toHaveURL(/\/sources\/(?!new)[^/]+$/);
    await expect(page.getByRole("heading", { name: SOURCE_NAME, level: 1 })).toBeVisible();
    const sourceUrl = page.url();

    // --- 相手のメールアドレスを含む返信対象で生成すると、登録したものが出る ---
    await installFakeBellup(page);
    await page.goto("/reply");
    await generate(page);
    await expect(page.getByTestId("reply-client")).toHaveText(CLIENT_NAME);
    await expect(page.getByTestId("reply-contact")).toHaveText(`${CONTACT_NAME}（${CONTACT_TITLE}）`);
    await expect(page.getByTestId("reply-project")).toContainText(PROJECT_NAME);
    await expect(page.getByTestId("reply-project")).toContainText(PROJECT_SUMMARY);
    await expect(sources(page)).toHaveCount(2);
    await expect(sources(page).nth(0)).toContainText(`① 社内チャット・${SOURCE_NAME}`);
    await expect(sources(page).nth(0)).toContainText("1/20に先方へ提供");
    await expect(sources(page).nth(1)).toContainText(`② 社内チャット・${SOURCE_NAME}`);
    await expect(sources(page).nth(1)).toContainText("初回トレーニング2回を含む");
    await expect(page.getByTestId("reply-segments")).toContainText("1月20日");
    await expect(page.getByTestId("reply-segments")).toContainText("初回トレーニング2回");

    // --- 相手の名前を編集してから生成し直すと、編集後の名前が出る ---
    await page.goto(`${contactUrl}/edit`);
    await expect(nameField(page)).toHaveValue(CONTACT_NAME);
    await nameField(page).fill(RENAMED_CONTACT);
    await saveButton(page).click();
    await expect(page).toHaveURL(contactUrl);
    await expect(page.getByRole("heading", { name: RENAMED_CONTACT, level: 1 })).toBeVisible();

    await page.goto("/reply");
    await generate(page);
    await expect(page.getByTestId("reply-contact")).toHaveText(`${RENAMED_CONTACT}（${CONTACT_TITLE}）`);
    await expect(page.getByTestId("reply-project")).toContainText(PROJECT_NAME);
    await expect(sources(page)).toHaveCount(2);
    await expect(page.getByRole("status")).toHaveText("返信案をクリップボードにコピーしました");
    const generated = await page.getByLabel("コピーする文").inputValue();
    expect(generated).toContain("1月20日");
    await expect.poll(() => clipboardWrites(page)).toEqual([generated]);

    // この返信案は開いたままにして、削除は別のタブで行う
    const registry = await context.newPage();

    // --- この相手しかいない案件があるので、相手は削除できない（#50 から移した確認） ---
    await registry.goto(contactUrl);
    await confirmDelete(registry);
    await expect(
      alertWith(
        registry,
        `この相手しかいない案件があります（${PROJECT_NAME}）。先に案件の相手を変えるか、案件を削除してください`,
      ),
    ).toBeVisible();
    await expect(registry).toHaveURL(contactUrl);
    await registry.reload();
    await expect(registry.getByRole("heading", { name: RENAMED_CONTACT, level: 1 })).toBeVisible();

    // --- 資料 → 案件 → 相手の順に削除する ---
    await registry.goto(sourceUrl);
    await confirmDelete(registry);
    await expect(registry).toHaveURL(projectUrl);
    await confirmDelete(registry);
    await expect(registry).toHaveURL(clientUrl);
    await registry.goto(contactUrl);
    await confirmDelete(registry);
    await expect(registry).toHaveURL(clientUrl);
    await expect(registry.getByText("相手が登録されていません")).toBeVisible();

    // --- 削除の前に生成した返信案は、削除の後もコピーでき、エラーにならない ---
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    const edited = `${generated}\n\nご不明な点があればお知らせください。`;
    await page.getByLabel("コピーする文").fill(edited);
    // コピーの記録（Server Action の POST）の応答を待ち、成功したこととエラーがないことを確かめる
    const recordCopy = page.waitForResponse(
      (response) => response.request().method() === "POST" && response.request().headers()["next-action"] !== undefined,
    );
    await page.getByRole("button", { name: "コピー", exact: true }).click();
    expect((await recordCopy).status()).toBe(200);
    await expect(page.getByRole("status")).toHaveText("返信案をクリップボードにコピーしました");
    await expect.poll(() => clipboardWrites(page)).toEqual([generated, edited]);
    expect(consoleErrors).toEqual([]);

    // --- 削除してから同じ返信対象で生成すると、登録したものは照合にも根拠にも使われない ---
    // 登録済みの案件が見つからないときは、理由を出さずに仮の案件で作る（#56、docs/designdoc/provisional-reply.md）。
    // 相手は返信対象の差出人の行から推測した名前になり、削除した相手・クライアント・案件・資料は出ない
    await page.goto("/reply");
    await generate(page);
    await expect(page.getByTestId("reply-provisional-notice")).toHaveText("登録済みの案件はありません（仮の案件）");
    await expect(page.getByText("登録済みの案件が見つかりません")).toHaveCount(0);
    await expect(page.getByTestId("reply-contact")).toHaveText(`${PREFIX}推測`);
    await expect(page.getByTestId("reply-client")).toHaveText("不明");
    await expect(page.getByText(RENAMED_CONTACT)).toHaveCount(0);
    await expect(page.getByText(CLIENT_NAME)).toHaveCount(0);
    await expect(page.getByText(PROJECT_NAME)).toHaveCount(0);
    // 根拠は返信対象と指示だけで、削除した資料は出ない。「既存の案件を選ぶ」にも削除した案件は出ない
    await expect(sources(page)).toHaveCount(2);
    await expect(sources(page).nth(0)).toContainText("① 返信対象");
    await expect(page.getByRole("list", { name: "この返信で参照したソース" })).not.toContainText(SOURCE_NAME);
    await expect(page.getByRole("list", { name: "この返信で参照したソース" })).not.toContainText("1/20に先方へ提供");
    await expect(page.getByLabel("既存の案件を選ぶ").getByRole("option", { name: PROJECT_NAME })).toHaveCount(0);
    await expect(page.getByLabel("既存の案件を選ぶ")).not.toContainText(CLIENT_NAME);

    // --- クライアントを消す（後始末） ---
    await registry.goto(clientUrl);
    await confirmDelete(registry);
    await expect(registry).toHaveURL(/\/clients$/);
    await registry.close();
  });
});

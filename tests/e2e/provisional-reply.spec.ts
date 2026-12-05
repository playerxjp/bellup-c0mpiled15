import { type BrowserContext, expect, type Page, test } from "@playwright/test";

// 仮の案件での返信案（docs/designdoc/provisional-reply.md の「画面」「検証と公開」、issue #56）。
// AI の代わりにスタブ（Cookie bellup_ai_stub=1）を使い、シードの戸上さん・B社の例と、シードにない差出人
// （すべて架空のデータ）だけを画面に出す。パスワードは環境変数 SEED_USER_PASSWORD から受け取り、リポジトリに書かない。
// 返信対象と指示は apps/web/src/features/reply-draft/provisional-examples.ts と同じ文言。

const email = process.env.SEED_USER_EMAIL ?? "owner@example.com";
const password = process.env.SEED_USER_PASSWORD;

const TOGAMI_TARGET = [
  "戸上",
  "c0mpiled-15: SanFransokyo #3に審査員として参加いただけませんか？",
  "ご都合を伺えれば幸いです。",
].join("\n");
const TOGAMI_INSTRUCTION = "日程を確認する。ぜひ出たいけど、ちょっと待って";
const MORI_TARGET = [
  "From: 森 <mori@example.org>",
  "森です。御社のサービスについて、一度お話を伺えないでしょうか。",
].join("\n");
const SATO_TARGET = [
  "From: 佐藤 一郎 <sato@b-sha.example>",
  "件名: パイロットの開始日について",
  "",
  "お世話になっております。パイロットの開始日と、研修の条件を教えてください。",
].join("\n");

const NO_REGISTERED_PROJECT = "登録済みの案件はありません（仮の案件）";

/** 偽の window.bellup。クリップボードへの書き込みを window.__bellupWrites に残す */
async function installFakeBellup(page: Page, clipboard: string) {
  await page.addInitScript((initialClipboard) => {
    const state = window as unknown as { __bellupClipboard: string; __bellupWrites: string[] };
    state.__bellupClipboard = initialClipboard;
    state.__bellupWrites = [];
    window.bellup = {
      readClipboardText: async () => state.__bellupClipboard,
      writeClipboardText: async (text) => {
        state.__bellupClipboard = text;
        state.__bellupWrites.push(text);
      },
      onOpened: () => () => {},
      hide: async () => {},
    };
  }, clipboard);
}

async function clipboardWrites(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __bellupWrites: string[] }).__bellupWrites);
}

// ログインの試行は IP ごとに 1 分 5 回まで（apps/web/src/server/auth/index.ts）。ログインは chromium のワーカーで
// 1 回だけ行い、Cookie を使い回す（reply-draft.spec.ts と同じ）。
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
  // AI の代わりにスタブを使う（本番では Cookie があっても使わない）
  await context.addCookies([{ name: "bellup_ai_stub", value: "1", url: baseURL ?? "http://localhost:3000" }]);
}

const targetField = (page: Page) => page.getByLabel("返信対象", { exact: true });
const instructionField = (page: Page) => page.getByLabel("返信の指示（任意）");
const generateButton = (page: Page) => page.getByRole("button", { name: /返信案を生成/ });
const copyField = (page: Page) => page.getByLabel("コピーする文");
const sources = (page: Page) => page.getByRole("list", { name: "この返信で参照したソース" }).getByRole("listitem");
const knownItems = (page: Page) => page.getByRole("list", { name: "分かっていること" }).getByRole("listitem");
const pendingItems = (page: Page) => page.getByRole("list", { name: "確認待ち" }).getByRole("listitem");
const provisionalNotice = (page: Page) => page.getByTestId("reply-provisional-notice");
const existingProjectSelect = (page: Page) => page.getByLabel("既存の案件を選ぶ");

async function generate(page: Page, targetText: string, instruction: string) {
  await targetField(page).fill(targetText);
  await instructionField(page).fill(instruction);
  await generateButton(page).click();
}

test.describe("仮の案件", () => {
  test.beforeEach(async ({ context, baseURL }, testInfo) => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");
    test.skip(testInfo.project.name !== "chromium", "ログインの試行回数を上限内に収めるため chromium だけで実行する");
    await signIn(context, baseURL);
  });

  test("戸上さんの例: 仮の案件・登録済みの相手・分かっていること・確認待ちを表示し、番号なしの文をコピーする。既存の案件を選ぶと作り直す", {
    tag: "@seed",
  }, async ({ page }) => {
    await installFakeBellup(page, TOGAMI_TARGET);
    await page.goto("/reply");
    await expect(targetField(page)).toHaveValue(TOGAMI_TARGET);
    await expect(page.getByText("Fictional demo data")).toBeVisible();

    await instructionField(page).fill(TOGAMI_INSTRUCTION);
    await generateButton(page).click();

    // 上部に仮の案件であることを目立たせて出す
    await expect(provisionalNotice(page)).toHaveText(NO_REGISTERED_PROJECT);
    await expect(page.getByText("登録済みの案件が見つかりません")).toHaveCount(0);

    // 相手とクライアントは登録済みの値（「推測」「不明」は付かない）
    await expect(page.getByTestId("reply-client")).toHaveText("c0mpiled");
    await expect(page.getByTestId("reply-contact")).toHaveText("戸上");
    await expect(page.getByTestId("reply-contact-title")).toHaveCount(0);

    // 仮の案件名と概要に「仮」
    const project = page.getByTestId("reply-project");
    await expect(project).toContainText("c0mpiled-15: SanFransokyo #3に審査員として参加");
    await expect(project).toContainText("返信対象の新しい依頼への対応");
    await expect(project.getByText("仮", { exact: true })).toHaveCount(2);

    // 分かっていること（根拠番号付き）と確認待ち
    await expect(knownItems(page)).toHaveCount(1);
    await expect(knownItems(page).first()).toContainText("審査員として参加いただけませんか");
    await expect(knownItems(page).first().getByRole("button", { name: "ソース①を表示" })).toBeVisible();
    await expect(pendingItems(page)).toHaveText(["日程（当日の予定）"]);

    // ソース欄は返信対象と返信の指示だけ
    await expect(sources(page)).toHaveCount(2);
    await expect(sources(page).nth(0)).toContainText("① 返信対象");
    await expect(sources(page).nth(0)).toContainText("審査員として参加いただけませんか");
    await expect(sources(page).nth(1)).toContainText("② 返信の指示");
    await expect(sources(page).nth(1)).toContainText(TOGAMI_INSTRUCTION);
    await expect(page.getByRole("list", { name: "この返信で参照したソース" })).not.toContainText(
      /社内チャット|契約書|提案書/,
    );

    // 「分かっていること」の番号を選ぶと、対応するソースが強調される
    await knownItems(page).first().getByRole("button", { name: "ソース①を表示" }).click();
    await expect(sources(page).nth(0)).toHaveAttribute("aria-current", "true");
    await expect(sources(page).nth(1)).not.toHaveAttribute("aria-current", "true");
    // 返信案の番号からも選べる
    await page.getByTestId("reply-segments").getByRole("button", { name: "ソース②を表示" }).click();
    await expect(sources(page).nth(1)).toHaveAttribute("aria-current", "true");
    await expect(sources(page).nth(0)).not.toHaveAttribute("aria-current", "true");

    // 番号なしの返信案がコピーされる。確定の言い方は入らない
    await expect(page.getByRole("status")).toHaveText("返信案をクリップボードにコピーしました");
    const generated = await copyField(page).inputValue();
    expect(generated).toContain("戸上様");
    expect(generated).toContain("ぜひ参加したい");
    expect(generated).not.toMatch(/[①②]/);
    expect(generated).not.toContain("参加します");
    await expect.poll(() => clipboardWrites(page)).toEqual([generated]);

    // 既存の案件を選ぶ: 候補は組織の案件だけ（別チームの案件は出ない）
    const select = existingProjectSelect(page);
    await expect(select.locator("optgroup")).toHaveAttribute("label", "B社");
    await expect(select.locator("optgroup option")).toHaveText(["B社・パイロット導入", "B社・全社展開の検討"]);
    await expect(page.getByText("別チームの案件")).toHaveCount(0);

    await select.selectOption({ label: "B社・パイロット導入" });

    // B社の資料を根拠にした返信案に作り直し、仮の案件の表示と分かっていること・確認待ちが消える
    await expect(project).toContainText("B社・パイロット導入");
    await expect(provisionalNotice(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "分かっていること" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "確認待ち" })).toHaveCount(0);
    await expect(existingProjectSelect(page)).toHaveCount(0);
    await expect(project.getByText("仮", { exact: true })).toHaveCount(0);
    await expect(page.getByTestId("reply-client")).toHaveText("c0mpiled");
    await expect(page.getByTestId("reply-contact")).toHaveText("戸上");
    await expect(sources(page)).toHaveCount(2);
    await expect(sources(page).nth(0)).toContainText("① 社内チャット・社内Slack・B社パイロット");
    await expect(sources(page).nth(1)).toContainText("② 契約書・締結済み契約書・B社パイロット");
    await expect(page.getByTestId("reply-segments")).toContainText("12月14日");
    await expect(page.getByText("別チームの案件")).toHaveCount(0);
    await expect(page.getByText("Fictional demo data")).toBeVisible();
  });

  test("未登録の差出人: 仮の案件で、名前に「推測」、読み取れない値に「不明」が出て、直す欄がない", {
    tag: "@seed",
  }, async ({ page }) => {
    await page.goto("/reply");
    await generate(page, MORI_TARGET, "");

    await expect(provisionalNotice(page)).toHaveText(NO_REGISTERED_PROJECT);
    await expect(page.getByText("登録済みの案件が見つかりません")).toHaveCount(0);

    await expect(page.getByTestId("reply-contact")).toHaveText("森推測");
    await expect(page.getByTestId("reply-contact-title")).toHaveText("不明");
    await expect(page.getByTestId("reply-client")).toHaveText("不明");
    // 相手と案件のカードに直す欄（入力欄）はなく、選べるのは「既存の案件を選ぶ」だけ
    const context = page.getByRole("region", { name: "相手と案件" });
    await expect(context.getByRole("textbox")).toHaveCount(0);
    await expect(context.getByRole("combobox")).toHaveCount(1);
    await expect(context.getByRole("combobox")).toHaveAccessibleName("既存の案件を選ぶ");

    // 指示が空なら、ソースは返信対象だけ
    await expect(sources(page)).toHaveCount(1);
    await expect(sources(page).first()).toContainText("① 返信対象");
    await expect(page.getByText("Fictional demo data")).toBeVisible();
  });

  test("佐藤さんに __provisional__: 案件のある相手でも仮の案件になり、相手は登録済みの値", { tag: "@seed" }, async ({
    page,
  }) => {
    await page.goto("/reply");
    await generate(page, SATO_TARGET, "__provisional__");

    await expect(provisionalNotice(page)).toHaveText(NO_REGISTERED_PROJECT);
    await expect(page.getByTestId("reply-client")).toHaveText("B社");
    await expect(page.getByTestId("reply-contact")).toHaveText("佐藤 一郎（情報システム担当者）");
    await expect(sources(page)).toHaveCount(1);
    await expect(sources(page).first()).toContainText("① 返信対象");
    // 「案件を選び直す」ではなく「既存の案件を選ぶ」を出す
    await expect(page.getByLabel("案件を選び直す")).toHaveCount(0);
    await expect(existingProjectSelect(page)).toBeVisible();
  });

  test("__provisional_commit__: 根拠のない確定の言い方は拒否され、理由が出て、入力が残る", { tag: "@seed" }, async ({
    page,
  }) => {
    await page.goto("/reply");
    await generate(page, TOGAMI_TARGET, "__provisional_commit__");

    await expect(
      page.getByRole("alert").filter({ hasText: "返信案を作れませんでした。もう一度お試しください" }),
    ).toBeVisible();
    await expect(targetField(page)).toHaveValue(TOGAMI_TARGET);
    await expect(instructionField(page)).toHaveValue("__provisional_commit__");
    await expect(generateButton(page)).toBeEnabled();
    await expect(provisionalNotice(page)).toHaveCount(0);
    await expect(page.getByText("Fictional demo data")).toBeVisible();
  });
});

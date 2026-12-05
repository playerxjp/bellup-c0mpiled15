import { type BrowserContext, expect, type Page, test } from "@playwright/test";

// 返信画面（docs/designdoc/reply-draft.md の「画面」「検証と公開」、issue #37）。
// AI の代わりにスタブ（Cookie bellup_ai_stub=1）を使い、シードの B社の例（すべて架空のデータ）だけを画面に出す。
// パスワードは環境変数 SEED_USER_PASSWORD から受け取り、リポジトリに書かない。

const email = process.env.SEED_USER_EMAIL ?? "owner@example.com";
const password = process.env.SEED_USER_PASSWORD;

const SATO_TARGET = [
  "From: 佐藤 一郎 <sato@b-sha.example>",
  "件名: パイロットの開始日について",
  "",
  "お世話になっております。パイロットの開始日と、研修の条件を教えてください。",
].join("\n");
const TANAKA_TARGET = [
  "From: 田中 花子 <tanaka@b-sha.example>",
  "",
  "全社展開の件で、今後の進め方をご相談させてください。",
].join("\n");
const BRIEF_INSTRUCTION = "開始日と研修の条件を短く伝えて";

/** 偽の window.bellup。クリップボードへの書き込みを window.__bellupWrites に残し、window.__bellupOpen() で開いたことにする */
async function installFakeBellup(page: Page, clipboard: string) {
  await page.addInitScript((initialClipboard) => {
    const state = window as unknown as {
      __bellupClipboard: string;
      __bellupWrites: string[];
      __bellupListeners: Set<() => void>;
      __bellupOpen: (clipboard?: string) => void;
    };
    state.__bellupClipboard = initialClipboard;
    state.__bellupWrites = [];
    state.__bellupListeners = new Set();
    state.__bellupOpen = (next) => {
      if (next !== undefined) state.__bellupClipboard = next;
      for (const listener of state.__bellupListeners) listener();
    };
    window.bellup = {
      readClipboardText: async () => state.__bellupClipboard,
      writeClipboardText: async (text) => {
        state.__bellupClipboard = text;
        state.__bellupWrites.push(text);
      },
      onOpened: (listener) => {
        state.__bellupListeners.add(listener);
        return () => state.__bellupListeners.delete(listener);
      },
      hide: async () => {},
    };
  }, clipboard);
}

async function clipboardWrites(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __bellupWrites: string[] }).__bellupWrites);
}

// ログインの試行は IP ごとに 1 分 5 回まで（apps/web/src/server/auth/index.ts）。auth.spec.ts・login.spec.ts の分と
// 合わせて上限を超えないよう、ログインは chromium のワーカーで 1 回だけ行い、Cookie を使い回す。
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

test("未ログインで /reply を開くと /login?next=/reply に移る", async ({ page }) => {
  await page.goto("/reply");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)reply$/);
  await expect(page.getByRole("heading", { name: "ログイン", exact: true })).toBeVisible();
});

test.describe("ログイン後", () => {
  test.beforeEach(async ({ context, baseURL }, testInfo) => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");
    test.skip(testInfo.project.name !== "chromium", "ログインの試行回数を上限内に収めるため chromium だけで実行する");
    await signIn(context, baseURL);
  });

  test("B社の例: 開くと返信対象が入り、Ctrl+Enter で生成して ①② を表示・強調し、番号なしの文をコピーする", {
    tag: "@seed",
  }, async ({ page }) => {
    await installFakeBellup(page, SATO_TARGET);
    await page.goto("/reply");

    // 開いたときにクリップボードの文が返信対象に入り、カーソルは指示にある
    await expect(targetField(page)).toHaveValue(SATO_TARGET);
    await expect(instructionField(page)).toBeFocused();
    await expect(page.getByText("Fictional demo data")).toBeVisible();

    // Enter は改行で、生成しない
    await instructionField(page).fill("開始日と研修の条件を");
    await instructionField(page).press("Enter");
    await expect(instructionField(page)).toHaveValue("開始日と研修の条件を\n");
    await expect(page.getByText("この返信で参照したソース")).toHaveCount(0);

    // Ctrl+Enter（macOS 以外）で生成する
    await instructionField(page).fill(BRIEF_INSTRUCTION);
    await instructionField(page).press("Control+Enter");

    await expect(page.getByTestId("reply-client")).toHaveText("B社");
    await expect(page.getByTestId("reply-contact")).toHaveText("佐藤 一郎（情報システム担当者）");
    await expect(page.getByTestId("reply-project")).toContainText("B社・パイロット導入");
    await expect(page.getByTestId("reply-project")).toContainText("B社チームへの自社SaaSの試験導入");

    await expect(sources(page)).toHaveCount(2);
    await expect(sources(page).nth(0)).toContainText("① 社内チャット・社内Slack・B社パイロット");
    await expect(sources(page).nth(0)).toContainText("12/14にB社へ提供");
    await expect(sources(page).nth(1)).toContainText("② 契約書・締結済み契約書・B社パイロット");
    await expect(sources(page).nth(1)).toContainText("初回トレーニング1回を含む");

    await expect(page.getByTestId("reply-segments")).toContainText("12月14日");
    await expect(page.getByTestId("reply-segments")).toContainText("①");
    await expect(page.getByTestId("reply-segments")).not.toContainText("12月10日");

    // ①② を選ぶと対応するソースが強調される
    await page.getByRole("button", { name: "ソース②を表示" }).click();
    await expect(sources(page).nth(1)).toHaveAttribute("aria-current", "true");
    await expect(sources(page).nth(0)).not.toHaveAttribute("aria-current", "true");
    await page.getByRole("button", { name: "ソース①を表示" }).click();
    await expect(sources(page).nth(0)).toHaveAttribute("aria-current", "true");
    await expect(sources(page).nth(1)).not.toHaveAttribute("aria-current", "true");

    // 生成直後に番号なしの文がコピーされる
    await expect(page.getByRole("status")).toHaveText("返信案をクリップボードにコピーしました");
    const generated = await copyField(page).inputValue();
    expect(generated).toContain("12月14日");
    expect(generated).toContain("初回トレーニング1回");
    expect(generated).not.toMatch(/[①②]/);
    await expect.poll(() => clipboardWrites(page)).toEqual([generated]);

    // 編集した文を「コピー」できる
    const edited = `${generated}\n\n追加でご不明な点があればお知らせください。`;
    await copyField(page).fill(edited);
    await page.getByRole("button", { name: "コピー", exact: true }).click();
    await expect.poll(() => clipboardWrites(page)).toEqual([generated, edited]);

    // 返信案を貼り戻したあと開き直しても、返信案は返信対象に入らない
    await page.evaluate(() => (window as unknown as { __bellupOpen: () => void }).__bellupOpen());
    await expect(targetField(page)).toHaveValue(SATO_TARGET);
    await expect(instructionField(page)).toBeFocused();

    // 新しくコピーした文で開くと、返信対象を置き換え、指示と結果を消す
    await page.evaluate(
      (text) => (window as unknown as { __bellupOpen: (clipboard: string) => void }).__bellupOpen(text),
      TANAKA_TARGET,
    );
    await expect(targetField(page)).toHaveValue(TANAKA_TARGET);
    await expect(instructionField(page)).toHaveValue("");
    await expect(instructionField(page)).toBeFocused();
    await expect(page.getByText("この返信で参照したソース")).toHaveCount(0);
  });

  test("田中さんの例で案件を選び直して作り直せ、別のチームの案件は出ない。一致しない返信対象では仮の案件になる", {
    tag: "@seed",
  }, async ({ page }) => {
    await page.goto("/reply");

    await targetField(page).fill(TANAKA_TARGET);
    await generateButton(page).click();

    await expect(page.getByTestId("reply-contact")).toHaveText("田中 花子（経営企画）");
    const projectSelect = page.getByLabel("案件を選び直す");
    await expect(projectSelect.getByRole("option")).toHaveText(["B社・パイロット導入", "B社・全社展開の検討"]);
    await expect(page.getByText("別チームの案件")).toHaveCount(0);

    await projectSelect.selectOption({ label: "B社・全社展開の検討" });
    await expect(page.getByTestId("reply-project")).toContainText("B社・全社展開の検討");
    // 全社展開の資料には提供日・研修の条件がないので、日付を確定させない
    await expect(page.getByTestId("reply-segments")).toContainText("確認中");
    await expect(page.getByText("別チームの案件")).toHaveCount(0);

    // 一致する相手がいない返信対象は、理由を出さずに仮の案件で作る（docs/designdoc/provisional-reply.md）
    await targetField(page).fill("From: 山田 太郎 <yamada@unknown.example>\n見積もりをお願いします。");
    await targetField(page).press("Control+Enter");
    await expect(page.getByTestId("reply-provisional-notice")).toHaveText("登録済みの案件はありません（仮の案件）");
    await expect(page.getByText("登録済みの案件が見つかりません")).toHaveCount(0);
  });

  test("20,001 文字で理由が出る。スタブの失敗で理由が出て、入力が残る", { tag: "@seed" }, async ({ page }) => {
    await page.goto("/reply");

    await targetField(page).fill("あ".repeat(20_001));
    await generateButton(page).click();
    await expect(page.getByRole("alert").filter({ hasText: "返信対象は 20,000 文字までです" })).toBeVisible();

    await targetField(page).fill(SATO_TARGET);
    await instructionField(page).fill("__fail__");
    await generateButton(page).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "返信案を作れませんでした。もう一度お試しください" }),
    ).toBeVisible();
    await expect(targetField(page)).toHaveValue(SATO_TARGET);
    await expect(instructionField(page)).toHaveValue("__fail__");
    await expect(generateButton(page)).toBeEnabled();
    await expect(page.getByText("Fictional demo data")).toBeVisible();
  });
});

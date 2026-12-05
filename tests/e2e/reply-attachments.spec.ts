import { readFileSync } from "node:fs";
import path from "node:path";
import { type BrowserContext, expect, type Locator, type Page, test } from "@playwright/test";
import { SEED_SESSION_FILE } from "./seed-session";

// 返信で追加する参考資料（docs/designdoc/reply-attachments.md の「画面」「検証と公開」、issue #61）。
// AI の代わりにスタブ（Cookie bellup_ai_stub=1）を使い、シードの B社の例（すべて架空のデータ）だけを画面に出す。
// ログインは auth.setup.ts が 1 回だけ行い、保存したセッションを使い回す（ログインの試行は 1 分 5 回まで）。
// 追加した資料は DB に名前で残らない（生成のたびに返信案の記録に結び付くだけ）。テストで付ける名前には
// E2E-attachments-<時刻> の接頭辞を付ける。シードのデータは変えない。
//
// ファイルは Playwright にパスではなく中身（Buffer）と名前で渡す。日本語のファイル名（契約書.pdf）をパスで渡すと、
// ロケールが UTF-8 でない環境で Chromium にファイルが渡らない（PR #90）。名前は JavaScript の文字列のまま渡るので、
// ロケールによらない。

const password = process.env.SEED_USER_PASSWORD;
const PREFIX = `E2E-attachments-${Date.now()}`;
const FIXTURES = path.join(__dirname, "../../apps/web/src/features/reply-draft/attachments/__fixtures__");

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
const UNKNOWN_TARGET = "From: 山田 太郎 <yamada@unknown.example>\n見積もりをお願いします。";
const BRIEF_INSTRUCTION = "開始日と研修の条件を短く伝えて";
/** B社の例で貼り付ける社内チャット（スタブは「12/14にB社へ提供」を引用する） */
const B_CHAT = "12/10は社内検証、12/14にB社へ提供予定";

type FilePayload = { name: string; mimeType: string; buffer: Buffer };

function fixture(name: string, mimeType: string): FilePayload {
  return { name, mimeType, buffer: readFileSync(path.join(FIXTURES, name)) };
}

/** 本文の後ろを空白で埋めた、ちょうど `bytes` バイトの .txt（10 MB の境目。リポジトリには置かない） */
function largeText(name: string, bytes: number): FilePayload {
  const head = Buffer.from(`${PREFIX} 大きいファイル\n`, "utf8");
  return { name, mimeType: "text/plain", buffer: Buffer.concat([head, Buffer.alloc(bytes - head.length, 0x20)]) };
}

/** 偽の window.bellup。window.__bellupOpen(clipboard?) で、そのクリップボードの文で開いたことにする */
async function installFakeBellup(page: Page, clipboard: string) {
  await page.addInitScript((initialClipboard) => {
    const state = window as unknown as {
      __bellupClipboard: string;
      __bellupListeners: Set<() => void>;
      __bellupOpen: (clipboard?: string) => void;
    };
    state.__bellupClipboard = initialClipboard;
    state.__bellupListeners = new Set();
    state.__bellupOpen = (next) => {
      if (next !== undefined) state.__bellupClipboard = next;
      for (const listener of state.__bellupListeners) listener();
    };
    window.bellup = {
      readClipboardText: async () => state.__bellupClipboard,
      writeClipboardText: async (text) => {
        state.__bellupClipboard = text;
      },
      onOpened: (listener) => {
        state.__bellupListeners.add(listener);
        return () => state.__bellupListeners.delete(listener);
      },
      hide: async () => {},
    };
  }, clipboard);
}

async function openWith(page: Page, clipboard?: string) {
  await page.evaluate(
    (text) => (window as unknown as { __bellupOpen: (clipboard?: string) => void }).__bellupOpen(text),
    clipboard,
  );
}

/** AI の代わりにスタブを使う（本番では Cookie があっても使わない） */
async function useAiStub(context: BrowserContext, baseURL: string | undefined) {
  await context.addCookies([{ name: "bellup_ai_stub", value: "1", url: baseURL ?? "http://localhost:3000" }]);
}

const targetField = (page: Page) => page.getByLabel("返信対象", { exact: true });
const instructionField = (page: Page) => page.getByLabel("返信の指示（任意）");
const generateButton = (page: Page) => page.getByRole("button", { name: /返信案を生成/ });
const addButton = (page: Page) => page.getByRole("button", { name: "＋参考資料を追加" });
const pasteField = (page: Page) => page.getByLabel("貼り付ける会話");
const attachmentList = (page: Page) => page.getByRole("list", { name: "追加した参考資料" });
const attachmentItems = (page: Page) => attachmentList(page).getByRole("listitem");
const sources = (page: Page) => page.getByRole("list", { name: "この返信で参照したソース" }).getByRole("listitem");
const limitMessage = (page: Page) => page.getByTestId("reply-attachment-limit");

async function addPaste(page: Page, text: string) {
  await addButton(page).click();
  await page.getByRole("button", { name: "会話を貼り付け" }).click();
  await pasteField(page).fill(text);
  await page.getByRole("button", { name: "追加", exact: true }).click();
}

async function addFile(page: Page, file: FilePayload) {
  await addButton(page).click();
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "ファイルを選ぶ" }).click();
  const chooser = await chooserPromise;
  expect(chooser.isMultiple()).toBe(false);
  await chooser.setFiles(file);
}

/** 追加済みの資料の種類（表示の文言）と名前 */
async function expectAttachment(item: Locator, kindLabel: string, name: string) {
  await expect(item.getByLabel("種類").locator("option:checked")).toHaveText(kindLabel);
  await expect(item.getByLabel("名前")).toHaveValue(name);
}

async function generate(page: Page) {
  await generateButton(page).click();
  await expect(generateButton(page)).toHaveText(/返信案を生成/);
  await expect(page.getByText("この返信で参照したソース")).toBeVisible();
}

test.describe("ログイン後", () => {
  test.use({ storageState: SEED_SESSION_FILE });

  test.beforeEach(async ({ context, baseURL }, testInfo) => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");
    test.skip(testInfo.project.name !== "chromium", "返信画面はデスクトップアプリの窓で開くので、chromium で確かめる");
    await useAiStub(context, baseURL);
  });

  test("会話の貼り付けは「社内チャット」「貼り付けた会話 N」で追加され、B社の例で ① が「この返信で追加」になり強調される", {
    tag: "@seed",
  }, async ({ page }) => {
    await page.goto("/reply");
    await targetField(page).fill(SATO_TARGET);
    await instructionField(page).fill(BRIEF_INSTRUCTION);

    await addPaste(page, B_CHAT);
    await addPaste(page, `${PREFIX} 2 件目の会話`);
    await expect(attachmentItems(page)).toHaveCount(2);
    await expectAttachment(attachmentItems(page).nth(0), "社内チャット", "貼り付けた会話 1");
    await expectAttachment(attachmentItems(page).nth(1), "社内チャット", "貼り付けた会話 2");
    await expect(attachmentItems(page).nth(0)).toContainText(`${B_CHAT.length} 文字`);

    await generate(page);
    await expect(sources(page).nth(0)).toContainText("① 社内チャット・貼り付けた会話 1");
    await expect(sources(page).nth(0)).toContainText("この返信で追加");
    await expect(sources(page).nth(0)).toContainText("12/14にB社へ提供");
    await expect(page.getByTestId("reply-segments")).toContainText("12月14日");
    await expect(page.getByTestId("reply-segments")).not.toContainText("12月10日");
    // ② は登録済みの契約書（追加した資料ではない）
    await expect(sources(page).nth(1)).toContainText("② 契約書・締結済み契約書・B社パイロット");
    await expect(sources(page).nth(1)).not.toContainText("この返信で追加");

    await page.getByRole("button", { name: "ソース①を表示" }).click();
    await expect(sources(page).nth(0)).toHaveAttribute("aria-current", "true");
    await expect(sources(page).nth(1)).not.toHaveAttribute("aria-current", "true");
  });

  test("ファイルは「契約書」・ファイル名で追加され、種類と名前の変更がソースに出る。外すと使われない。PDF の引用にページ番号", {
    tag: "@seed",
  }, async ({ page }) => {
    await page.goto("/reply");
    await targetField(page).fill(SATO_TARGET);
    await instructionField(page).fill(BRIEF_INSTRUCTION);

    await addFile(page, fixture("chat.txt", "text/plain"));
    const chat = attachmentItems(page).nth(0);
    await expectAttachment(chat, "契約書", "chat.txt");

    // 種類と名前を直すと、生成結果のソースの表示に反映される
    const renamed = `${PREFIX} 山本さんのチャット`;
    await chat.getByLabel("種類").selectOption({ label: "提案書" });
    await chat.getByLabel("名前").fill(renamed);
    await generate(page);
    await expect(sources(page).nth(0)).toContainText(`① 提案書・${renamed}`);
    await expect(sources(page).nth(0)).toContainText("この返信で追加");

    // 名前が空なら理由を出し、直すまで生成しない
    await chat.getByLabel("名前").fill("");
    await expect(chat.getByRole("alert")).toHaveText("名前を入力してください");
    await chat.getByLabel("名前").fill(renamed);
    await expect(chat.getByRole("alert")).toHaveCount(0);

    // 外した資料は生成に使われない
    await chat.getByRole("button", { name: "外す" }).click();
    await expect(attachmentList(page)).toHaveCount(0);
    await generate(page);
    await expect(sources(page).nth(0)).toContainText("① 社内チャット・社内Slack・B社パイロット");
    await expect(page.getByText("この返信で追加")).toHaveCount(0);

    // 3 ページ目に「初回トレーニング1回を含む。」のある PDF
    await addFile(page, fixture("契約書.pdf", "application/pdf"));
    await expectAttachment(attachmentItems(page).nth(0), "契約書", "契約書.pdf");
    await generate(page);
    await expect(sources(page).nth(1)).toContainText("② 契約書・契約書.pdf・3 ページ");
    await expect(sources(page).nth(1)).toContainText("この返信で追加");
    await expect(sources(page).nth(1)).toContainText("初回トレーニング1回を含む");
  });

  test("5 件目は追加でき 6 件目で理由。20,001 文字・10 MB 超・.xlsx は理由がその欄に出て、ほかは消えない", {
    tag: "@seed",
  }, async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/reply");
    await targetField(page).fill(SATO_TARGET);
    await instructionField(page).fill(BRIEF_INSTRUCTION);
    await addPaste(page, B_CHAT);

    // 20,001 文字の貼り付け: 貼り付ける欄の下に理由。貼り付けた文は残る
    const tooLong = "あ".repeat(20_001);
    await addButton(page).click();
    await page.getByRole("button", { name: "会話を貼り付け" }).click();
    await pasteField(page).fill(tooLong);
    await page.getByRole("button", { name: "追加", exact: true }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "貼り付けた会話が長すぎます（20,000 文字まで）" }),
    ).toBeVisible();
    await expect(pasteField(page)).toHaveValue(tooLong);
    await page.getByRole("button", { name: "やめる" }).click();

    // .xlsx: その行に形式の理由
    await addFile(page, { name: `${PREFIX}.xlsx`, mimeType: "application/octet-stream", buffer: Buffer.from("xlsx") });
    const xlsx = attachmentItems(page).filter({ hasText: `${PREFIX}.xlsx` });
    await expect(xlsx.getByRole("alert")).toHaveText(
      "対応していない形式です（.docx・.pdf・.txt・.md を選んでください）",
    );

    // 10,000,001 バイト: その行に大きさの理由
    await addFile(page, largeText(`${PREFIX}-over.txt`, 10_000_001));
    const over = attachmentItems(page).filter({ hasText: `${PREFIX}-over.txt` });
    await expect(over.getByRole("alert")).toHaveText("ファイルが大きすぎます（10 MB まで）");

    // 理由が出ても、返信対象・返信の指示・ほかの追加済み資料は消えない
    await expect(targetField(page)).toHaveValue(SATO_TARGET);
    await expect(instructionField(page)).toHaveValue(BRIEF_INSTRUCTION);
    await expectAttachment(attachmentItems(page).nth(0), "社内チャット", "貼り付けた会話 1");
    await xlsx.getByRole("button", { name: "閉じる" }).click();
    await over.getByRole("button", { name: "閉じる" }).click();
    await expect(attachmentItems(page)).toHaveCount(1);

    // 10,000,000 バイト: 追加できる
    await addFile(page, largeText(`${PREFIX}-10mb.txt`, 10_000_000));
    const tenMb = attachmentItems(page).nth(1);
    await expectAttachment(tenMb, "契約書", `${PREFIX}-10mb.txt`);
    await expect(tenMb.getByRole("alert")).toHaveCount(0);

    // 3〜5 件目
    for (const n of [3, 4, 5]) await addPaste(page, `${PREFIX} 資料 ${n}`);
    await expect(attachmentItems(page)).toHaveCount(5);
    await expectAttachment(attachmentItems(page).nth(4), "社内チャット", "貼り付けた会話 4");
    await expect(limitMessage(page)).toHaveCount(0);

    // 6 件目
    await addButton(page).click();
    await expect(limitMessage(page)).toHaveText("追加できるのは 5 件までです");
    await expect(page.getByRole("button", { name: "会話を貼り付け" })).toHaveCount(0);
    await expect(attachmentItems(page)).toHaveCount(5);
    await expect(targetField(page)).toHaveValue(SATO_TARGET);
    await expect(instructionField(page)).toHaveValue(BRIEF_INSTRUCTION);

    // 5 件で生成できる
    await generate(page);
    await expect(sources(page).nth(0)).toContainText("① 社内チャット・貼り付けた会話 1");
  });

  test("田中さんの例で案件を選び直しても追加した資料が使われる。一致しない返信対象では仮の案件になり、資料は引用されない", {
    tag: "@seed",
  }, async ({ page }) => {
    await page.goto("/reply");
    await targetField(page).fill(TANAKA_TARGET);
    await addPaste(page, B_CHAT);
    await generate(page);
    await expect(page.getByTestId("reply-contact")).toHaveText("田中 花子（経営企画）");

    await page.getByLabel("案件を選び直す").selectOption({ label: "B社・全社展開の検討" });
    await expect(page.getByTestId("reply-project")).toContainText("B社・全社展開の検討");
    await expect(sources(page).nth(0)).toContainText("① 社内チャット・貼り付けた会話 1");
    await expect(sources(page).nth(0)).toContainText("この返信で追加");
    await expect(attachmentItems(page)).toHaveCount(1);

    // 一致しない返信対象: 資料を追加していても「登録済みの案件が見つかりません」は出ず、仮の案件で作る。
    // 仮の案件の根拠は返信対象と指示だけなので、追加した資料は引用されない（引用できるようにするのは #110）
    await targetField(page).fill(UNKNOWN_TARGET);
    await generate(page);
    await expect(page.getByTestId("reply-provisional-notice")).toHaveText("登録済みの案件はありません（仮の案件）");
    await expect(page.getByText("登録済みの案件が見つかりません")).toHaveCount(0);
    await expect(page.getByText("この返信で追加")).toHaveCount(0);
    await expect(attachmentItems(page)).toHaveCount(1);
  });

  test("別のクリップボードの文で開くと追加した資料の一覧が空になり、同じ文のままなら残る", { tag: "@seed" }, async ({
    page,
  }) => {
    await installFakeBellup(page, SATO_TARGET);
    await page.goto("/reply");
    await expect(targetField(page)).toHaveValue(SATO_TARGET);
    await addPaste(page, B_CHAT);
    await addPaste(page, `${PREFIX} 2 件目の会話`);
    await expect(attachmentItems(page)).toHaveCount(2);

    // 同じ文のまま開き直す（Esc で隠して同じスレッドで開いたとき）
    await openWith(page);
    await expect(instructionField(page)).toBeFocused();
    await expect(attachmentItems(page)).toHaveCount(2);

    // 別の文で開く（次の返信）
    await openWith(page, TANAKA_TARGET);
    await expect(targetField(page)).toHaveValue(TANAKA_TARGET);
    await expect(attachmentList(page)).toHaveCount(0);

    // 「貼り付けた会話 N」の N は 1 に戻る
    await addPaste(page, B_CHAT);
    await expectAttachment(attachmentItems(page).nth(0), "社内チャット", "貼り付けた会話 1");
  });

  test("生成中は追加・種類・名前・外すを押せない", { tag: "@seed" }, async ({ page }) => {
    await page.goto("/reply");
    await targetField(page).fill(SATO_TARGET);
    await instructionField(page).fill(BRIEF_INSTRUCTION);
    await addPaste(page, B_CHAT);

    // Server Action（/reply への POST）の応答を、確かめ終わるまで止める
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/reply", async (route) => {
      if (route.request().method() === "POST") await released;
      await route.continue();
    });

    await generateButton(page).click();
    await expect(page.getByRole("button", { name: "生成中…" })).toBeDisabled();
    const item = attachmentItems(page).nth(0);
    await expect(addButton(page)).toBeDisabled();
    await expect(item.getByLabel("種類")).toBeDisabled();
    await expect(item.getByLabel("名前")).toBeDisabled();
    await expect(item.getByRole("button", { name: "外す" })).toBeDisabled();

    release();
    await expect(page.getByText("この返信で参照したソース")).toBeVisible();
    await expect(addButton(page)).toBeEnabled();
    await expect(item.getByRole("button", { name: "外す" })).toBeEnabled();
    await page.unroute("**/reply");
  });
});

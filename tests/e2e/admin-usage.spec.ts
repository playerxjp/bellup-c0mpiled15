import { type BrowserContext, expect, type Locator, type Page, test } from "@playwright/test";
import { SEED_SESSION_FILE } from "./seed-session";

// 利用状況（docs/designdoc/admin-console.md の「画面」の /admin/usage、issue #81）。
// owner はシードのセッション（auth.setup.ts）を使い回す。返信案を作る・404 を確かめる member は、ログインの試行
// （IP ごとに 1 分 5 回まで、ほかの spec で使い切っている）を増やさないよう、owner が API で E2E-<時刻> の
// メールアドレスに招待を作り、そのアカウントを作って（アカウント作成の試行は 1 回）招待を受けて用意する。
// 返信案はその member が作り、メンバー別の表のその人の行で増え方を確かめる。ほかの spec が並行して返信案を
// 作っても、その行の数は変わらない。最後に owner がその人をチームから外す（返信案の記録は残り、
// 利用状況では「メンバーではありません」の行になる）。
// AI はスタブ（Cookie bellup_ai_stub=1）を使い、画面にはシードの架空のデータだけを出す。
// パスワードは環境変数 SEED_USER_PASSWORD から受け取り、リポジトリに書かない。

const password = process.env.SEED_USER_PASSWORD;
const MEMBER_EMAIL = "member@example.com";
const OWNER_EMAIL = process.env.SEED_USER_EMAIL ?? "owner@example.com";

const TARGET = [
  "From: 佐藤 一郎 <sato@b-sha.example>",
  "件名: パイロットの開始日について",
  "",
  "お世話になっております。パイロットの開始日と、研修の条件を教えてください。",
].join("\n");

type Counts = { created: number; copied: number; edited: number; rate: string; failed: number };

/** 偽の window.bellup（デスクトップアプリ）。クリップボードへの書き込みを window.__bellupWrites に残す */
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

/** AI の代わりにスタブを使う（本番では Cookie があっても使わない） */
async function useAiStub(context: BrowserContext, baseURL: string | undefined) {
  await context.addCookies([{ name: "bellup_ai_stub", value: "1", url: baseURL ?? "http://localhost:3000" }]);
}

const membersTable = (page: Page) => page.getByRole("table", { name: "メンバー別" });
const weeklyTable = (page: Page) => page.getByRole("table", { name: "週ごとの推移" });
const memberRow = (page: Page, email: string) =>
  membersTable(page).getByTestId("usage-member-row").filter({ hasText: email });

async function readTotals(page: Page): Promise<Counts> {
  const value = async (key: string) => ((await page.getByTestId(`usage-total-${key}`).textContent()) ?? "").trim();
  return {
    created: Number(await value("created")),
    copied: Number(await value("copied")),
    edited: Number(await value("edited")),
    rate: await value("edited-rate"),
    failed: Number(await value("failed")),
  };
}

/** メンバー別の行の数（名前・役割の次に 作成数・コピー数・手直し・割合・失敗数） */
async function readRow(row: Locator): Promise<Counts> {
  const cells = await row.getByRole("cell").allTextContents();
  const [created, copied, edited, rate, failed] = cells.slice(2);
  return { created: Number(created), copied: Number(copied), edited: Number(edited), rate, failed: Number(failed) };
}

/** 表の数の列を足す */
async function sumRows(table: Locator): Promise<Omit<Counts, "rate">> {
  const sum = { created: 0, copied: 0, edited: 0, failed: 0 };
  const rows = table.getByRole("row");
  const count = await rows.count();
  for (let i = 1; i < count; i++) {
    const cells = await rows.nth(i).getByRole("cell").allTextContents();
    const numbers = cells.slice(-5);
    sum.created += Number(numbers[0]);
    sum.copied += Number(numbers[1]);
    sum.edited += Number(numbers[2]);
    sum.failed += Number(numbers[4]);
  }
  return sum;
}

test("未ログインで /admin/usage を開くと /login?next=/admin/usage に移る", async ({ page }) => {
  await page.goto("/admin/usage");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)admin(%2F|\/)usage$/);
});

test.describe("owner", () => {
  test.use({ storageState: SEED_SESSION_FILE });

  test.beforeEach(() => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");
  });

  test("開くと直近 30 日の合計・週ごとの推移・メンバー別の表が出て、期間を 7・90 日に変えられる", {
    tag: "@seed",
  }, async ({ page }) => {
    await page.goto("/admin/usage");

    await expect(page.getByRole("heading", { name: "利用状況", level: 1 })).toBeVisible();
    const period = page.getByRole("navigation", { name: "期間" });
    await expect(period.getByRole("link", { name: "直近 30 日" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("usage-range")).toContainText("日本時間");

    for (const key of ["created", "copied", "edited", "edited-rate", "failed"]) {
      await expect(page.getByTestId(`usage-total-${key}`)).toBeVisible();
    }
    const totals = await readTotals(page);
    expect(totals.rate).toMatch(totals.created === 0 ? /^—$/ : /^\d+%$/);

    // 週の行（見出しの行を含む）: 30 日は日本時間の週で 5〜6 週、7 日は 1〜2 週、90 日は 13〜14 週
    await expect(weeklyTable(page)).toBeVisible();
    expect([6, 7]).toContain(await weeklyTable(page).getByRole("row").count());

    // いまのメンバーは 0 件でも行がある
    await expect(memberRow(page, OWNER_EMAIL)).toBeVisible();
    await expect(memberRow(page, MEMBER_EMAIL)).toBeVisible();
    await expect(memberRow(page, MEMBER_EMAIL).getByRole("cell").nth(1)).toHaveText("member");

    // 合計 = 週ごとの合計 = メンバー別の合計（同じ表示の中で比べる）
    const { rate: _rate, ...numbers } = totals;
    expect(await sumRows(weeklyTable(page))).toEqual(numbers);
    expect(await sumRows(membersTable(page))).toEqual(numbers);

    await period.getByRole("link", { name: "直近 7 日" }).click();
    await expect(page).toHaveURL(/\/admin\/usage\?days=7$/);
    await expect(period.getByRole("link", { name: "直近 7 日" })).toHaveAttribute("aria-current", "page");
    expect([2, 3]).toContain(await weeklyTable(page).getByRole("row").count());

    await period.getByRole("link", { name: "直近 90 日" }).click();
    await expect(page).toHaveURL(/\/admin\/usage\?days=90$/);
    await expect(period.getByRole("link", { name: "直近 90 日" })).toHaveAttribute("aria-current", "page");
    expect([14, 15]).toContain(await weeklyTable(page).getByRole("row").count());

    // 不正な値は 30 日
    await page.goto("/admin/usage?days=365");
    await expect(period.getByRole("link", { name: "直近 30 日" })).toHaveAttribute("aria-current", "page");
  });
});

/** owner のセッションで API を呼ぶ。Better Auth は Origin を確かめる */
async function postAsOwner(page: Page, baseURL: string | undefined, path: string, data: Record<string, unknown>) {
  const response = await page.request.post(path, { headers: { origin: baseURL ?? "" }, data });
  expect(response.status(), `${path}: ${await response.text()}`).toBe(200);
  return response.json();
}

test.describe("招待した member が返信案を作る", () => {
  test.use({ storageState: SEED_SESSION_FILE });

  // アカウント作成の試行を 1 回に抑えるため、chromium だけで確かめる（mobile のプロジェクトでは skip）
  test.skip(({ isMobile }) => isMobile, "アカウント作成の試行を増やさないため chromium だけ");
  test.beforeEach(() => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");
  });

  test(
    "member は /admin/usage が 404。返信案を 1 件作り、手直ししてコピーすると、作成数・コピー数・手直しが 1 ずつ増える",
    {
      tag: "@seed",
    },
    async ({ page, browser, baseURL }, testInfo) => {
      const prefix = `E2E-${Date.now()}-${testInfo.retry}`;
      const email = `${prefix.toLowerCase()}@example.com`;
      const name = `${prefix} メンバー`;

      // owner が開いたときの数（この人はまだメンバーではないので行が無い = 0 件）
      await page.goto("/admin/usage");
      await expect(memberRow(page, email)).toHaveCount(0);
      const totalsBefore = await readTotals(page);

      // owner が API で招待を作る（シードのチーム）
      const organizations: { id: string; slug: string }[] = await (
        await page.request.get("/api/auth/organization/list")
      ).json();
      const organizationId = organizations.find((organization) => organization.slug === "sample-team")?.id;
      if (!organizationId) throw new Error("シードのチーム（sample-team）が見つかりません");
      const invitation = await postAsOwner(page, baseURL, "/api/auth/organization/invite-member", {
        email,
        role: "member",
        organizationId,
      });

      let accepted = false;
      const memberContext = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
      try {
        // 招待されたメールアドレスでアカウントを作り（そのままログインした状態になる）、招待を受ける
        const signUp = await memberContext.request.post("/api/auth/sign-up/email", {
          headers: { origin: baseURL ?? "" },
          data: { email, password: `${prefix}-password`, name },
        });
        expect(signUp.status(), await signUp.text()).toBe(200);
        const accept = await memberContext.request.post("/api/auth/organization/accept-invitation", {
          headers: { origin: baseURL ?? "" },
          data: { invitationId: invitation.id },
        });
        expect(accept.status(), await accept.text()).toBe(200);
        accepted = true;

        const memberPage = await memberContext.newPage();

        // member は管理画面があることも見えない
        const response = await memberPage.goto("/admin/usage");
        expect(response?.status()).toBe(404);
        await expect(memberPage.getByRole("heading", { name: "ページが見つかりません" })).toBeVisible();
        await expect(memberPage.getByRole("heading", { name: "利用状況" })).toHaveCount(0);

        // 返信案を 1 件作り、コピーする文を直して「コピー」を押す
        await useAiStub(memberContext, baseURL);
        await installFakeBellup(memberPage, TARGET);
        await memberPage.goto("/reply");
        await expect(memberPage.getByLabel("返信対象", { exact: true })).toHaveValue(TARGET);
        await memberPage.getByLabel("返信の指示（任意）").fill("開始日と研修の条件を短く伝えて");
        await memberPage.getByRole("button", { name: /返信案を生成/ }).click();

        const copyField = memberPage.getByLabel("コピーする文");
        await expect(copyField).not.toHaveValue("");
        const generated = await copyField.inputValue();
        const edited = `${generated}\n\n追加でご不明な点があればお知らせください。`;
        await copyField.fill(edited);
        await memberPage.getByRole("button", { name: "コピー", exact: true }).click();
        await expect.poll(() => clipboardWrites(memberPage)).toEqual([generated, edited]);

        // コピーの記録は画面の後ろで送るので、開き直して増えるのを待つ
        await expect
          .poll(
            async () => {
              await page.goto("/admin/usage");
              const row = memberRow(page, email);
              return (await row.count()) === 0 ? null : readRow(row);
            },
            { timeout: 15_000 },
          )
          .toEqual({ created: 1, copied: 1, edited: 1, rate: "100%", failed: 0 });
        await expect(memberRow(page, email).getByRole("cell").nth(1)).toHaveText("member");

        // 合計も少なくとも 1 ずつ増える（ほかの spec が並行して作る分で、増え方が 1 を超えうる）
        const totalsAfter = await readTotals(page);
        expect(totalsAfter.created - totalsBefore.created).toBeGreaterThanOrEqual(1);
        expect(totalsAfter.copied - totalsBefore.copied).toBeGreaterThanOrEqual(1);
        expect(totalsAfter.edited - totalsBefore.edited).toBeGreaterThanOrEqual(1);
      } finally {
        await memberContext.close();
        // 作った member をチームから外す（シードのメンバーは触らない）
        await page.request.post("/api/auth/organization/remove-member", {
          headers: { origin: baseURL ?? "" },
          data: { memberIdOrEmail: email, organizationId },
        });
        // 受けられなかった招待は取り消す（受けた招待は accepted のまま残す）
        if (!accepted) {
          await page.request.post("/api/auth/organization/cancel-invitation", {
            headers: { origin: baseURL ?? "" },
            data: { invitationId: invitation.id },
          });
        }
      }

      // 外したあとも記録は数え、「メンバーではありません」の行になる
      await page.goto("/admin/usage");
      await expect(memberRow(page, email)).toContainText("メンバーではありません");
      await expect(memberRow(page, email).getByRole("cell").nth(1)).toHaveText("—");
    },
  );
});

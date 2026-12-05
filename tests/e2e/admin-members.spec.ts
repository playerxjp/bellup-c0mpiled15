import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import { SEED_MEMBER_EMAIL, SEED_MEMBER_SESSION_FILE, SEED_SESSION_FILE } from "./seed-session";

// メンバーとチームの画面（docs/designdoc/admin-console.md の「画面」の /admin/members・/admin/settings、issue #78）。
// シードの owner は auth.setup.ts のセッションを使い回し、ここではログインしない。
// シードの 2 人（owner と member）の役割は変えない。メンバーの操作は、テストの中で招待から作ったユーザー（E2E-<時刻>）で行う。
// データを変えるテストは chromium の 1 回だけで実行する（アカウント作成・ログインの試行は IP ごとに 1 分 5 回まで）。
// member（member@example.com）は auth.setup.ts が保存したセッション（SEED_MEMBER_SESSION_FILE）を使い、ここではログインしない。

const password = process.env.SEED_USER_PASSWORD;
const ownerEmail = process.env.SEED_USER_EMAIL ?? "owner@example.com";
const SAMPLE_ORG_SLUG = "sample-team";

function onlyChromium(projectName: string, reason: string) {
  test.skip(projectName !== "chromium", reason);
}

/** シードのサンプルチームの ID（owner のセッションで読む） */
async function sampleOrganizationId(request: APIRequestContext): Promise<string> {
  const response = await request.get("/api/auth/organization/list");
  expect(response.ok()).toBe(true);
  const organizations: { id: string; slug: string }[] = await response.json();
  const organization = organizations.find((org) => org.slug === SAMPLE_ORG_SLUG);
  expect(organization, "シードのサンプルチームがない").toBeDefined();
  return organization?.id ?? "";
}

function memberRow(page: Page, name: string) {
  return page.getByRole("list", { name: "メンバーの一覧" }).getByRole("listitem", { name, exact: true });
}

test.describe("owner", () => {
  test.use({ storageState: SEED_SESSION_FILE });

  test.beforeEach(() => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");
  });

  test("メンバーの一覧を見られ、最後の owner の自分は役割を変えられず外せない", async ({ page }) => {
    await page.goto("/admin/members");
    await expect(page.getByRole("heading", { name: "メンバー" })).toBeVisible();

    const list = page.getByRole("list", { name: "メンバーの一覧" });
    const self = list.getByRole("listitem").filter({ hasText: ownerEmail });
    await expect(self.getByText("あなた")).toBeVisible();
    await expect(list.getByRole("listitem").filter({ hasText: SEED_MEMBER_EMAIL })).toBeVisible();

    // シードの owner は 1 人だけなので、自分の役割の欄と「外す」は出ず、理由が出る
    await expect(self.getByText("最後の owner の役割は変えられません")).toBeVisible();
    await expect(self.getByText("自分自身は外せません")).toBeVisible();
    await expect(self.getByRole("combobox")).toHaveCount(0);
    await expect(self.getByRole("button", { name: "外す" })).toHaveCount(0);
  });

  test("招待から作ったユーザーを admin に変え、member に戻し、外せる", async ({
    page,
    playwright,
    baseURL,
  }, testInfo) => {
    onlyChromium(testInfo.project.name, "アカウントを作って消すので、chromium の 1 回だけで確かめる");

    const stamp = `${Date.now()}-${testInfo.retry}`;
    const name = `E2E-${stamp} メンバー`;
    const email = `e2e-members-${stamp}@example.com`;
    const origin = { origin: baseURL ?? "" };
    const organizationId = await sampleOrganizationId(page.request);

    // owner が API で招待を作る（招待のないメールアドレスではアカウントを作れない）
    const invite = await page.request.post("/api/auth/organization/invite-member", {
      headers: origin,
      data: { email, role: "member", organizationId },
    });
    expect(invite.ok(), await invite.text()).toBe(true);
    const invitationId: string = (await invite.json()).id;

    // 別のコンテキストで、招待されたメールアドレスのアカウントを作り（1 回だけ）、招待を受ける
    const invitee = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: testInfo.project.use.extraHTTPHeaders,
    });
    try {
      const signUp = await invitee.post("/api/auth/sign-up/email", {
        headers: origin,
        data: { email, password: `e2e-${stamp}-password`, name },
      });
      expect(signUp.ok(), await signUp.text()).toBe(true);
      const accept = await invitee.post("/api/auth/organization/accept-invitation", {
        headers: origin,
        data: { invitationId },
      });
      expect(accept.ok(), await accept.text()).toBe(true);

      await page.goto("/admin/members");
      const row = memberRow(page, name);
      await expect(row.getByText("役割 member")).toBeVisible();

      // admin に変える
      await row.getByLabel(`${name}さんの役割`).selectOption("admin");
      await row.getByRole("button", { name: "保存" }).click();
      await expect(row.getByText("役割 admin")).toBeVisible();

      // member に戻す
      await row.getByLabel(`${name}さんの役割`).selectOption("member");
      await row.getByRole("button", { name: "保存" }).click();
      await expect(row.getByText("役割 member")).toBeVisible();

      // 外す（確認のダイアログ）
      await row.getByRole("button", { name: "外す" }).click();
      const dialog = page.getByRole("alertdialog", { name: `${name}さんをチームから外しますか` });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "外す" }).click();
      // ダイアログが開いている間はほかの要素が aria-hidden になり、役割で探すと行が見えないので、閉じてから文字で確かめる
      await expect(dialog).toBeHidden();
      await expect(page.getByText(email)).toHaveCount(0);

      // 再表示しても戻らない
      await page.reload();
      await expect(page.getByRole("heading", { name: "メンバー" })).toBeVisible();
      await expect(page.getByText(email)).toHaveCount(0);
    } finally {
      // 途中で失敗しても、作ったメンバーと招待を残さない（外し済み・受け入れ済みなら何もしない）
      await page.request.post("/api/auth/organization/remove-member", {
        headers: origin,
        data: { memberIdOrEmail: email, organizationId },
      });
      await page.request.post("/api/auth/organization/cancel-invitation", {
        headers: origin,
        data: { invitationId },
      });
      await invitee.dispose();
    }
  });

  test("チーム名を変えられ、空白だけ・101 文字では理由が出る", async ({ page, baseURL }, testInfo) => {
    onlyChromium(testInfo.project.name, "チーム名を変えて戻すので、chromium の 1 回だけで確かめる");

    await page.goto("/admin/settings");
    await expect(page.getByRole("heading", { name: "チーム" })).toBeVisible();
    const input = page.getByLabel("チーム名");
    const original = await input.inputValue();
    expect(original).not.toBe("");
    const save = page.getByRole("button", { name: "保存" });

    // 入力が不正なら理由が出て、保存しない
    await input.fill("   ");
    await save.click();
    await expect(page.getByText("チーム名を入力してください")).toBeVisible();
    await input.fill("あ".repeat(101));
    await save.click();
    await expect(page.getByText("チーム名は 100 文字までです")).toBeVisible();

    // ほかの spec がチーム名を見ているので、変えている時間を短くし、最後に必ず元に戻す
    const renamed = `E2E-${Date.now()}-${testInfo.retry}`;
    try {
      await input.fill(renamed);
      await save.click();
      await expect(page.getByText("保存しました")).toBeVisible();
      await page.reload();
      await expect(page.getByLabel("チーム名")).toHaveValue(renamed);

      await page.getByLabel("チーム名").fill(original);
      await page.getByRole("button", { name: "保存" }).click();
      await expect(page.getByText("保存しました")).toBeVisible();
    } finally {
      const organizationId = await sampleOrganizationId(page.request);
      const restore = await page.request.post("/api/auth/organization/update", {
        headers: { origin: baseURL ?? "" },
        data: { data: { name: original }, organizationId },
      });
      expect(restore.ok()).toBe(true);
    }
  });
});

test.describe("member", () => {
  test.use({ storageState: SEED_MEMBER_SESSION_FILE });

  test("member@example.com が /admin/members と /admin/settings を開くと 404", async ({ page }) => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");

    for (const path of ["/admin/members", "/admin/settings"]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByRole("heading", { name: "ページが見つかりません" })).toBeVisible();
    }
  });
});

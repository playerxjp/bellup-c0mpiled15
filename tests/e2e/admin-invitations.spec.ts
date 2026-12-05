import { type APIRequestContext, type BrowserContext, expect, test } from "@playwright/test";
import { SEED_SESSION_FILE } from "./seed-session";

// 招待の画面 /admin/invitations（docs/designdoc/admin-console.md の「招待」「画面」、issue #79）。
// シードの owner のセッション（auth.setup.ts が保存）を使い、この spec ではログインしない（ログインの試行は IP ごとに 1 分 5 回まで）。
// 作る招待・ユーザーには e2e-invite-<時刻> / E2E-<時刻> の接頭辞を付け、最後に保留中の招待を取り消し、作ったメンバーをチームから外す。
// シードのユーザー・チームは読むだけで、役割も変えない。パスワードは環境変数 SEED_USER_PASSWORD から受け取る。

const password = process.env.SEED_USER_PASSWORD;
/** シードのチーム（apps/web/prisma/seed.ts の SAMPLE_ORG） */
const SAMPLE_TEAM_SLUG = "sample-team";
/** シードの member（apps/web/prisma/seed.ts の SEED_MEMBER） */
const SEED_MEMBER_EMAIL = "member@example.com";

const STAMP = Date.now();
const EMAIL_PREFIX = `e2e-invite-${STAMP}-`;

/** 実行ごと・プロジェクトごとに違う、架空のメールアドレス */
function e2eEmail(label: string) {
  return `${EMAIL_PREFIX}${test.info().project.name}-${label}@example.com`;
}

test.describe("招待の画面", () => {
  test.use({ storageState: SEED_SESSION_FILE });

  let ownerContext: BrowserContext | undefined;
  let owner: APIRequestContext;
  let organizationId = "";
  /** 後始末でチームから外すメールアドレス */
  const joinedEmails: string[] = [];

  test.beforeAll(async ({ browser, baseURL }) => {
    if (!password) return;
    ownerContext = await browser.newContext({
      baseURL,
      storageState: SEED_SESSION_FILE,
      extraHTTPHeaders: { origin: baseURL ?? "" },
    });
    owner = ownerContext.request;
    const list = await owner.get("/api/auth/organization/list");
    expect(list.status()).toBe(200);
    const organizations: { id: string; slug: string }[] = await list.json();
    organizationId = organizations.find((organization) => organization.slug === SAMPLE_TEAM_SLUG)?.id ?? "";
    expect(organizationId, "シードの owner がサンプルチームに所属している").not.toBe("");
  });

  test.beforeEach(() => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");
  });

  // 途中で失敗しても、この実行で作った保留中の招待を取り消し、作ったメンバーを外す
  test.afterAll(async () => {
    if (!ownerContext) return;
    for (const email of joinedEmails) {
      await owner.post("/api/auth/organization/remove-member", { data: { memberIdOrEmail: email, organizationId } });
    }
    const list = await owner.get("/api/auth/organization/list-invitations", { params: { organizationId } });
    const invitations: { id: string; email: string; status: string }[] = list.ok() ? await list.json() : [];
    for (const invitation of invitations) {
      if (!invitation.email.startsWith(EMAIL_PREFIX) || invitation.status !== "pending") continue;
      await owner.post("/api/auth/organization/cancel-invitation", { data: { invitationId: invitation.id } });
    }
    await ownerContext.close();
  });

  test("owner が招待するとリンクが出て一覧に載り、同じメールアドレスでは「すでに招待しています」、取り消すと一覧から消える", async ({
    page,
  }) => {
    const email = e2eEmail("new");
    await page.goto("/admin/invitations");
    await expect(page.getByRole("heading", { name: "招待", exact: true })).toBeVisible();

    await page.getByLabel("メールアドレス", { exact: true }).fill(email);
    await page.getByLabel("役割", { exact: true }).selectOption("member");
    await page.getByRole("button", { name: "招待のリンクを作る" }).click();

    await expect(page.getByText("招待のリンクを作りました。48 時間以内に本人に渡してください")).toBeVisible();
    const link = page.getByRole("textbox", { name: "招待のリンク", exact: true });
    await expect(link).toHaveValue(/\/invite\/[^/]+$/);
    const url = new URL(await link.inputValue());
    expect(url.origin).toBe(new URL(page.url()).origin);

    const list = page.getByRole("list", { name: "保留中の招待の一覧" });
    const row = list.getByRole("listitem", { name: email });
    await expect(row).toBeVisible();
    await expect(row.getByText("member", { exact: true })).toBeVisible();
    await expect(row.getByText("サンプル オーナー")).toBeVisible();

    // 同じメールアドレス（大文字・前後の空白は同じものとして扱う）でもう一度招待する
    await page.getByLabel("メールアドレス", { exact: true }).fill(`  ${email.toUpperCase()} `);
    await page.getByRole("button", { name: "招待のリンクを作る" }).click();
    await expect(page.getByText("すでに招待しています")).toBeVisible();
    await expect(list.getByRole("listitem", { name: email })).toHaveCount(1);

    // 取り消すと一覧から消える
    await row.getByRole("button", { name: `${email} の招待を取り消す` }).click();
    await expect(list.getByRole("listitem", { name: email })).toHaveCount(0);
  });

  test("シードの member のメールアドレスでは「すでにメンバーです」、形の正しくないメールアドレスでは理由が出る", async ({
    page,
  }) => {
    await page.goto("/admin/invitations");

    await page.getByLabel("メールアドレス", { exact: true }).fill(SEED_MEMBER_EMAIL);
    await page.getByRole("button", { name: "招待のリンクを作る" }).click();
    await expect(page.getByText("すでにメンバーです")).toBeVisible();

    await page.getByLabel("メールアドレス", { exact: true }).fill("not-an-email");
    await page.getByRole("button", { name: "招待のリンクを作る" }).click();
    await expect(page.getByText("メールアドレスの形式が正しくありません")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "招待のリンク", exact: true })).toHaveCount(0);
  });

  test("member が /admin/invitations を開くと 404", { tag: "@seed" }, async ({ browser, baseURL }) => {
    test.skip(
      test.info().project.name !== "chromium",
      "アカウント作成と招待の受け入れの試行回数を上限内に収めるため chromium だけで実行する",
    );

    // シードの member でログインすると、ログインの試行の上限を超えるので、招待から member を 1 人作る
    const email = e2eEmail("member");
    const invite = await owner.post("/api/auth/organization/invite-member", {
      data: { email, role: "member", organizationId },
    });
    expect(invite.status()).toBe(200);
    const { id: invitationId }: { id: string } = await invite.json();

    const context = await browser.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL ?? "" } });
    try {
      const signUp = await context.request.post("/api/auth/sign-up/email", {
        data: { email, password: `E2E-${STAMP}-password`, name: `E2E-${STAMP} メンバー` },
      });
      expect(signUp.status()).toBe(200);
      const accept = await context.request.post("/api/auth/organization/accept-invitation", {
        data: { invitationId },
      });
      expect(accept.status()).toBe(200);
      joinedEmails.push(email);

      const page = await context.newPage();
      const response = await page.goto("/admin/invitations");
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("button", { name: "招待のリンクを作る" })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});

import { type APIRequestContext, type Browser, expect, test } from "@playwright/test";
import { SEED_SESSION_FILE } from "./seed-session";

// 招待を受けるページ /invite/<id>（docs/designdoc/admin-console.md の「招待」「画面」、issue #80）。
// 招待はシードの owner のセッション（auth.setup.ts が保存）から API で作る。ログインはこの spec ではしない
// （ログインの試行は IP ごとに 1 分 5 回まで）。
// アカウント作成も同じ制限（/sign-up/email、1 分 5 回）に数えるので、画面から作るのは chromium の 1 回だけにする。
// 作る招待・ユーザーには e2e-invite-<時刻> / E2E-<時刻> の接頭辞を付け、最後にチームから外し、残った招待を取り消す。
// シードのユーザー・チームは読むだけで、役割も変えない。パスワードは環境変数 SEED_USER_PASSWORD から受け取る。

const password = process.env.SEED_USER_PASSWORD;
/** シードのチーム（apps/web/prisma/seed.ts の SAMPLE_ORG） */
const SAMPLE_TEAM = { name: "サンプルチーム", slug: "sample-team" };
/** シードの owner（auth.setup.ts と同じ） */
const SEED_OWNER_EMAIL = process.env.SEED_USER_EMAIL ?? "owner@example.com";

const STAMP = Date.now();
const UNUSABLE_MESSAGE = "この招待は使えません。管理者にもう一度招待を頼んでください";

/** 実行ごとに違う、架空のメールアドレス */
function e2eEmail(label: string) {
  return `e2e-invite-${STAMP}-${label}@example.com`;
}

test("存在しない招待の id では「この招待は使えません」", async ({ page }) => {
  await page.goto(`/invite/E2E-${STAMP}-missing`);
  await expect(page.getByRole("heading", { name: "招待" })).toBeVisible();
  await expect(page.getByText(UNUSABLE_MESSAGE)).toBeVisible();
  await expect(page.getByRole("button", { name: "アカウントを作って参加" })).toHaveCount(0);
});

test.describe("招待を作ってから開く", () => {
  test.describe.configure({ mode: "serial" });

  let ownerContext: Awaited<ReturnType<Browser["newContext"]>> | undefined;
  let owner: APIRequestContext;
  let organizationId = "";
  /** 後始末で取り消す招待と、チームから外すメールアドレス */
  const invitationIds: string[] = [];
  const joinedEmails: string[] = [];

  /** シードの owner として、サンプルチームへの member の招待を作る */
  async function invite(email: string): Promise<string> {
    const response = await owner.post("/api/auth/organization/invite-member", {
      data: { email, role: "member", organizationId },
    });
    expect(response.status()).toBe(200);
    const body: { id: string } = await response.json();
    invitationIds.push(body.id);
    return body.id;
  }

  test.beforeAll(async ({ browser, baseURL }, testInfo) => {
    if (!password || testInfo.project.name !== "chromium") return;
    ownerContext = await browser.newContext({
      baseURL,
      storageState: SEED_SESSION_FILE,
      extraHTTPHeaders: { origin: baseURL ?? "" },
    });
    owner = ownerContext.request;
    const list = await owner.get("/api/auth/organization/list");
    expect(list.status()).toBe(200);
    const organizations: { id: string; slug: string }[] = await list.json();
    const sample = organizations.find((organization) => organization.slug === SAMPLE_TEAM.slug);
    expect(sample, "シードの owner がサンプルチームに所属している").toBeDefined();
    organizationId = sample?.id ?? "";
  });

  test.beforeEach(() => {
    test.skip(!password, "SEED_USER_PASSWORD が未設定");
    test.skip(
      test.info().project.name !== "chromium",
      "招待とアカウントを作って消し、アカウント作成の試行回数を上限内に収めるため chromium だけで実行する",
    );
  });

  // 途中で失敗しても、作ったメンバーを外し、保留中の招待を取り消す
  test.afterAll(async () => {
    if (!ownerContext) return;
    for (const email of joinedEmails) {
      await owner.post("/api/auth/organization/remove-member", {
        data: { memberIdOrEmail: email, organizationId },
      });
    }
    // 保留中のものだけ取り消す（受け入れ済みのものを取り消すと accepted が canceled に上書きされる）
    const list = await owner.get("/api/auth/organization/list-invitations", { params: { organizationId } });
    const invitations: { id: string; status: string }[] = list.ok() ? await list.json() : [];
    for (const invitation of invitations) {
      if (!invitationIds.includes(invitation.id) || invitation.status !== "pending") continue;
      await owner.post("/api/auth/organization/cancel-invitation", { data: { invitationId: invitation.id } });
    }
    await ownerContext.close();
  });

  test("ログインしていない人がアカウントを作ると、トップに移り、そのチームのメンバーになっている", {
    tag: "@seed",
  }, async ({ browser, baseURL }) => {
    const email = e2eEmail("new");
    const invitationId = await invite(email);

    // ログインしていないコンテキスト
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    try {
      await page.goto(`/invite/${invitationId}`);
      await expect(page.getByRole("heading", { name: `${SAMPLE_TEAM.name}に招待されています` })).toBeVisible();
      // 見せるのはチーム名と招待されたメールアドレスだけ（メールアドレスは固定）
      await expect(page.getByLabel("メールアドレス")).toHaveValue(email);
      await expect(page.getByLabel("メールアドレス")).not.toBeEditable();
      await expect(page.getByRole("link", { name: "すでにアカウントがある場合はログイン" })).toHaveAttribute(
        "href",
        `/login?next=/invite/${invitationId}`,
      );

      // 入力の不正はアカウント作成を呼ばずに欄の下に出す（試行の回数を使わない）
      await page.getByRole("button", { name: "アカウントを作って参加" }).click();
      await expect(page.getByText("名前を入力してください")).toBeVisible();
      await expect(page.getByText("パスワードは 8 文字以上にしてください")).toBeVisible();

      await page.getByLabel("名前").fill(`E2E-${STAMP} 招待`);
      await page.getByLabel("パスワード（8 文字以上）").fill(`e2e-invite-password-${STAMP}`);
      joinedEmails.push(email);
      await page.getByRole("button", { name: "アカウントを作って参加" }).click();

      await expect(page).toHaveURL(new URL("/", baseURL ?? "http://localhost:3000").toString());

      // 新しいアカウントがそのチームの member になり、いまの組織もそのチーム
      const activeMember = await page.request.get("/api/auth/organization/get-active-member");
      expect(activeMember.status()).toBe(200);
      expect(await activeMember.json()).toMatchObject({ organizationId, role: "member", user: { email } });

      // 使った招待はもう使えない
      await page.goto(`/invite/${invitationId}`);
      await expect(page.getByText(UNUSABLE_MESSAGE)).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test("取り消した招待では「この招待は使えません」", async ({ browser, baseURL }) => {
    const invitationId = await invite(e2eEmail("canceled"));
    const cancel = await owner.post("/api/auth/organization/cancel-invitation", { data: { invitationId } });
    expect(cancel.status()).toBe(200);

    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    try {
      await page.goto(`/invite/${invitationId}`);
      await expect(page.getByText(UNUSABLE_MESSAGE)).toBeVisible();
      await expect(page.getByText(e2eEmail("canceled"))).toHaveCount(0);
      await expect(page.getByRole("button", { name: "アカウントを作って参加" })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("別のアカウントでログインして開くと「ログインし直してください」と「ログアウト」", {
    tag: "@seed",
  }, async ({ browser, baseURL }) => {
    const email = e2eEmail("other");
    const invitationId = await invite(email);

    // シードの owner のセッション（招待とは別のメールアドレス）。ログインし直す回数を増やさないため、member ではなくこれを使う
    const context = await browser.newContext({ baseURL, storageState: SEED_SESSION_FILE });
    const page = await context.newPage();
    try {
      await page.goto(`/invite/${invitationId}`);
      await expect(page.getByText(`招待されたメールアドレス（${email}）でログインし直してください`)).toBeVisible();
      await expect(page.getByText(SEED_OWNER_EMAIL)).toBeVisible();
      // 「ログアウト」は押さない（押すと共有のセッションが消え、ほかの spec が失敗する）
      await expect(page.getByRole("button", { name: "ログアウト" })).toBeVisible();
      await expect(page.getByRole("button", { name: "アカウントを作って参加" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /に参加する$/ })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});

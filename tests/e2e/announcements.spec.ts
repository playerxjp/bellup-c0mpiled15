import { randomUUID } from "node:crypto";
import { type APIRequestContext, type Browser, expect, type Page, test } from "@playwright/test";
import { seedPassword, storageStatePath } from "./seed-users";

// チームのお知らせ（Issue #16、docs/designdoc/team-announcements.md）。
// chromium と mobile が同じ DB で同時に動くため、並び順と件数を確かめるテストは、テストごとに作ったチームで行う。

const formName = "お知らせを投稿";
const listName = "お知らせ一覧";

test.skip(!seedPassword, "SEED_USER_PASSWORD が未設定");

function uniqueText(label: string) {
  return `${label} ${randomUUID().slice(0, 8)}`;
}

/** オーナーとしてチームを作り、テストが終わったら消す（お知らせも一緒に消える） */
async function withOwnTeam(
  request: APIRequestContext,
  baseURL: string | undefined,
  run: (slug: string) => Promise<void>,
) {
  const slug = `e2e-${randomUUID()}`;
  const created = await request.post("/api/auth/organization/create", {
    headers: { origin: baseURL ?? "" },
    data: { name: `E2E ${slug.slice(4, 12)}`, slug },
  });
  expect(created.status()).toBe(200);
  const { id } = await created.json();
  try {
    await run(slug);
  } finally {
    await request.post("/api/auth/organization/delete", {
      headers: { origin: baseURL ?? "" },
      data: { organizationId: id },
    });
  }
}

function decodeHtml(value: string) {
  return value
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

/** 投稿フォームが JavaScript なしで送る内容（Server Action の ID とチームの ID）をページの HTML から取り出す */
async function readFormFields(request: APIRequestContext, slug: string) {
  const html = await (await request.get(`/teams/${slug}`)).text();
  const form = html.match(new RegExp(`<form aria-label="${formName}".*?</form>`, "s"))?.[0];
  expect(form, "投稿フォームが表示されている").toBeTruthy();
  const fields: Record<string, string> = {};
  for (const match of (form ?? "").matchAll(/<input type="hidden" name="([^"]+)"(?: value="([^"]*)")?\/>/g)) {
    fields[decodeHtml(match[1])] = decodeHtml(match[2] ?? "");
  }
  expect(fields.organizationId).toBeTruthy();
  return fields;
}

/** フォームと同じ内容を Server Action に直接送る */
function submitForm(
  request: APIRequestContext,
  baseURL: string | undefined,
  slug: string,
  fields: Record<string, string>,
) {
  return request.post(`/teams/${slug}`, {
    headers: { origin: baseURL ?? "" },
    multipart: fields,
    maxRedirects: 0,
  });
}

/**
 * 画面から投稿し、結果が画面に反映されるまで待つ。
 * 前回と同じ理由が表示されたままのことがあるため、表示ではなく応答とボタンの状態で終わりを確かめる。
 */
async function postFromForm(page: Page, text: string) {
  const form = page.getByRole("form", { name: formName });
  const button = form.getByRole("button", { name: "投稿する" });
  await form.getByRole("textbox", { name: "新しいお知らせ" }).fill(text);
  await Promise.all([
    page.waitForResponse((response) => response.request().method() === "POST" && response.url().includes("/teams/")),
    button.click(),
  ]);
  await expect(button).toBeEnabled();
}

function listItems(page: Page) {
  return page.getByRole("list", { name: listName }).getByRole("listitem");
}

async function openAs(browser: Browser, user: "owner" | "member") {
  const context = await browser.newContext({ storageState: storageStatePath(user) });
  return { context, page: await context.newPage() };
}

test.describe("オーナー", { tag: "@seed" }, () => {
  test.use({ storageState: storageStatePath("owner") });

  test("投稿すると入力欄が空になり、一覧の先頭に新しい順で表示される", async ({ page, baseURL }) => {
    await withOwnTeam(page.request, baseURL, async (slug) => {
      await page.goto(`/teams/${slug}`);
      await expect(page.getByText("お知らせはまだありません。")).toBeVisible();

      const first = uniqueText("最初のお知らせ");
      const second = uniqueText("次のお知らせ");
      await postFromForm(page, first);
      await expect(listItems(page).first()).toContainText(first);
      await expect(page.getByRole("textbox", { name: "新しいお知らせ" })).toHaveValue("");

      await postFromForm(page, second);
      await expect(listItems(page)).toHaveCount(2);
      await expect(listItems(page).nth(0)).toContainText(second);
      await expect(listItems(page).nth(1)).toContainText(first);
      await expect(listItems(page).nth(0)).toContainText("サンプル オーナー");
    });
  });

  test("空・空白だけ・141 文字は理由が表示されて投稿されず、140 文字ちょうどは投稿できる", async ({
    page,
    baseURL,
  }) => {
    await withOwnTeam(page.request, baseURL, async (slug) => {
      await page.goto(`/teams/${slug}`);
      const alert = page.getByRole("form", { name: formName }).getByRole("alert");

      await postFromForm(page, "");
      await expect(alert).toHaveText("お知らせを入力してください。");

      await postFromForm(page, " 　\n ");
      await expect(alert).toHaveText("お知らせを入力してください。");

      const tooLong = `${uniqueText("長すぎる")}${"あ".repeat(141)}`.slice(0, 141);
      await postFromForm(page, tooLong);
      await expect(alert).toHaveText("お知らせは 140 文字以内で入力してください。");
      // 失敗したときは入力した内容が残る
      await expect(page.getByRole("textbox", { name: "新しいお知らせ" })).toHaveValue(tooLong);
      await expect(page.getByText("お知らせはまだありません。")).toBeVisible();

      const exact = tooLong.slice(0, 140);
      await postFromForm(page, exact);
      await expect(listItems(page)).toHaveCount(1);
      await expect(listItems(page).first()).toContainText(exact);
      await expect(alert).toBeEmpty();
    });
  });

  test("21 件投稿すると新しい 20 件だけが新しい順に表示される", async ({ page, baseURL }) => {
    await withOwnTeam(page.request, baseURL, async (slug) => {
      const fields = await readFormFields(page.request, slug);
      const texts = Array.from({ length: 21 }, (_, i) => uniqueText(`お知らせ ${String(i + 1).padStart(2, "0")}`));
      for (const body of texts) {
        const response = await submitForm(page.request, baseURL, slug, { ...fields, body });
        expect(response.status()).toBe(200);
      }

      await page.goto(`/teams/${slug}`);
      const items = listItems(page);
      await expect(items).toHaveCount(20);
      const expected = texts.slice(1).reverse();
      for (const [index, text] of expected.entries()) {
        await expect(items.nth(index)).toContainText(text);
      }
      await expect(page.getByText(texts[0])).toHaveCount(0);
    });
  });

  test("所属していないチームのページは開けない", async ({ page }) => {
    const response = await page.goto("/teams/other-team");
    expect(response?.status()).toBe(404);
    await expect(page.getByText("ほかのチーム")).toHaveCount(0);
  });

  test("所属していないチームの ID を指定して投稿しても拒否される", async ({ page, browser, baseURL }) => {
    // ほかのチームのオーナー（seed のメンバー）のページから、ほかのチームの ID を取り出す
    const member = await openAs(browser, "member");
    const otherTeamFields = await readFormFields(member.context.request, "other-team");

    const ownFields = await readFormFields(page.request, "sample-team");
    const body = uniqueText("別チームへの投稿");
    const response = await submitForm(page.request, baseURL, "sample-team", {
      ...ownFields,
      organizationId: otherTeamFields.organizationId,
      body,
    });
    expect(response.ok()).toBe(false);

    await member.page.goto("/teams/other-team");
    await expect(member.page.getByRole("heading", { name: "ほかのチーム" })).toBeVisible();
    await expect(member.page.getByText(body)).toHaveCount(0);
    await member.context.close();
  });
});

test.describe("メンバー（オーナー以外）", { tag: "@seed" }, () => {
  test.use({ storageState: storageStatePath("member") });

  test("投稿欄は表示されず、オーナーのお知らせを読める", async ({ page, browser, baseURL }) => {
    const owner = await openAs(browser, "owner");
    const body = uniqueText("メンバーへのお知らせ");
    const fields = await readFormFields(owner.context.request, "sample-team");
    expect((await submitForm(owner.context.request, baseURL, "sample-team", { ...fields, body })).status()).toBe(200);
    await owner.context.close();

    await page.goto("/teams/sample-team");
    await expect(page.getByRole("heading", { name: "サンプルチーム" })).toBeVisible();
    await expect(page.getByText(body)).toBeVisible();
    await expect(page.getByRole("form", { name: formName })).toHaveCount(0);
    await expect(page.getByRole("textbox")).toHaveCount(0);
  });

  test("フォームの送信内容をそのまま Server Action に送っても投稿されない", async ({ page, browser, baseURL }) => {
    const owner = await openAs(browser, "owner");
    const fields = await readFormFields(owner.context.request, "sample-team");

    const body = uniqueText("メンバーからの投稿");
    const response = await submitForm(page.request, baseURL, "sample-team", { ...fields, body });
    expect(response.ok()).toBe(false);

    await owner.page.goto("/teams/sample-team");
    await expect(owner.page.getByRole("heading", { name: "サンプルチーム" })).toBeVisible();
    await expect(owner.page.getByText(body)).toHaveCount(0);
    await owner.context.close();
  });
});

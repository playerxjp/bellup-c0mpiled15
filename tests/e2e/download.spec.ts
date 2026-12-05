import { expect, type Page, test } from "@playwright/test";
import { SEED_MEMBER_SESSION_FILE, SEED_SESSION_FILE } from "./seed-session";

// デスクトップアプリのダウンロードのページ（docs/designdoc/admin-console.md の「画面」の /download、issue #84）。
// 版番号とリンクは配布があるかどうかで変わるので、「ダウンロード」のリンクか「まだ配布していません」のどちらかを確かめる。
// ログインは auth.setup.ts が保存したシードの owner と member のセッションを使い回す（試行は IP ごとに 1 分 5 回まで）。
// 役割を問わず開けることを、owner と member の両方で確かめる（server/auth/context.test.ts の requireMemberPage も参照）。

const password = process.env.SEED_USER_PASSWORD;

/** 見出し・初回の開き方（macOS 15 以降と 14 以前）・⌘⇧B の説明・配布の状態が出ていて、/reply へのリンクが無い */
async function expectDownloadPage(page: Page) {
  await expect(page.getByRole("heading", { level: 1, name: "デスクトップアプリのダウンロード" })).toBeVisible();
  await expect(page.getByText("返信案はデスクトップアプリで作ります。")).toBeVisible();

  await expect(page.getByText("「開発元を確認できない」")).toBeVisible();
  await expect(page.getByText(/macOS 15 以降:.*「プライバシーとセキュリティ」.*「このまま開く」/)).toBeVisible();
  await expect(page.getByText(/macOS 14 以前:.*右クリック/)).toBeVisible();
  await expect(page.getByText(/「ログイン画面を開く」でログイン/)).toBeVisible();
  await expect(page.getByText(/⌘⇧B を押すと、返信画面が前面に開きます/)).toBeVisible();
  await expect(page.getByText(/ブックマークバーの表示切り替えと同じキー/)).toBeVisible();

  // 配布あり: 2 つのダウンロードのリンク。まだ無い: 「まだ配布していません」。
  // GitHub の API に失敗したとき（Vercel からの認証なしの呼び出しが制限に当たったときなど）は一覧へのリンクが出る
  const available = page.getByRole("link", { name: "Apple シリコン（M1 以降）用をダウンロード" });
  const none = page.getByText("まだ配布していません");
  const unavailable = page.getByRole("link", { name: "GitHub Releases の一覧を開く" });
  await expect(available.or(none).or(unavailable)).toBeVisible();
  if (await available.isVisible()) {
    await expect(available).toHaveAttribute("href", /\/releases\/download\/desktop-v[^/]+\/[^/]+-arm64\.dmg$/);
    await expect(page.getByRole("link", { name: "Intel 用をダウンロード" })).toHaveAttribute(
      "href",
      /\/releases\/download\/desktop-v[^/]+\/[^/]+-x64\.dmg$/,
    );
    await expect(page.getByText("macOS 12 以降")).toBeVisible();
    await expect(page.getByText(/アップルメニュー →「この Mac について」/)).toBeVisible();
  }

  await expect(page.locator('a[href^="/reply"]')).toHaveCount(0);
}

test("未ログインで /download を開くと /login?next=/download に移る", async ({ page }) => {
  await page.goto("/download");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)download$/);
});

for (const { role, storageState } of [
  { role: "owner", storageState: SEED_SESSION_FILE },
  { role: "member", storageState: SEED_MEMBER_SESSION_FILE },
]) {
  test.describe(`シードの ${role}`, () => {
    test.use({ storageState });

    test("/download に見出し・初回の開き方・⌘⇧B の説明・配布の状態が出て、/reply へのリンクが無い", async ({
      page,
    }) => {
      test.skip(!password, "SEED_USER_PASSWORD が未設定");
      await page.goto("/download");
      await expectDownloadPage(page);
    });
  });
}

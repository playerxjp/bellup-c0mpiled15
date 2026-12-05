import { expect, test } from "@playwright/test";

// 主要操作のスモークテスト。起動済みのアプリ（E2E_BASE_URL）に対して実行する（bootstrap 1.7）。
// @seed は開発用 DB のサンプルデータが必要なテスト。

test("サンプルデータのチームが表示される", { tag: "@seed" }, async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "bellup" })).toBeVisible();
  await expect(page.getByText("サンプルチーム（メンバー 2 人）")).toBeVisible();
  await expect(page.getByText("ほかのチーム（メンバー 1 人）")).toBeVisible();
});

import { describe, expect, it } from "vitest";
import { ADMIN_TABS, isActiveItem, isActivePath, navItemsFor } from "./items";

const hrefs = (role: Parameters<typeof navItemsFor>[0]) => navItemsFor(role).map((item) => item.href);

describe("navItemsFor", () => {
  it("owner と admin には「管理」を含む", () => {
    expect(hrefs("owner")).toEqual(["/clients", "/download", "/admin"]);
    expect(hrefs("admin")).toEqual(["/clients", "/download", "/admin"]);
    expect(navItemsFor("owner").map((item) => item.label)).toEqual(["クライアント", "ダウンロード", "管理"]);
  });

  it("member には「管理」を含まない", () => {
    expect(hrefs("member")).toEqual(["/clients", "/download"]);
  });

  it("所属なしは「ダウンロード」だけ", () => {
    expect(navItemsFor(null).map(({ label, href }) => ({ label, href }))).toEqual([
      { label: "ダウンロード", href: "/download" },
    ]);
  });

  it("どの役割にも返信画面へのリンクを置かない", () => {
    for (const role of ["owner", "admin", "member", null] as const) {
      expect(hrefs(role).some((href) => href.startsWith("/reply"))).toBe(false);
    }
  });
});

describe("ADMIN_TABS", () => {
  it("メンバー・招待・チーム・利用状況の順", () => {
    expect(ADMIN_TABS.map((tab) => tab.href)).toEqual([
      "/admin/members",
      "/admin/invitations",
      "/admin/settings",
      "/admin/usage",
    ]);
  });
});

describe("isActivePath", () => {
  it("同じパスとその下のパスで true", () => {
    expect(isActivePath("/clients", "/clients")).toBe(true);
    expect(isActivePath("/clients/abc/edit", "/clients")).toBe(true);
    expect(isActivePath("/admin/members", "/admin")).toBe(true);
  });

  it("前方が同じだけの別のパスでは false", () => {
    expect(isActivePath("/clientsx", "/clients")).toBe(false);
    expect(isActivePath("/", "/clients")).toBe(false);
  });
});

describe("isActiveItem", () => {
  const [clients, download] = navItemsFor("member");

  it("相手・案件・資料の画面では「クライアント」をいまの画面にする", () => {
    for (const pathname of ["/clients", "/contacts/a", "/projects/b/edit", "/sources/new"]) {
      expect(isActiveItem(pathname, clients)).toBe(true);
    }
    expect(isActiveItem("/download", clients)).toBe(false);
  });

  it("activeFor の無い項目は href だけで判定する", () => {
    expect(isActiveItem("/download", download)).toBe(true);
    expect(isActiveItem("/clients", download)).toBe(false);
  });
});

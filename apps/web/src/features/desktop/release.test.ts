import { describe, expect, it, vi } from "vitest";
import { fetchLatestDesktopRelease, formatPublishedDate, selectLatestDesktopRelease } from "./release";

const DOWNLOAD = "https://github.com/playerxjp/bellup-c0mpiled15/releases/download";

function release(
  tag: string,
  publishedAt: string | null,
  options: { draft?: boolean; prerelease?: boolean; assets?: string[] } = {},
) {
  const version = tag.replace(/^desktop-v/, "");
  const assets = options.assets ?? [`bellup-${version}-arm64.dmg`, `bellup-${version}-x64.dmg`, "SHA256SUMS.txt"];
  return {
    tag_name: tag,
    draft: options.draft ?? false,
    prerelease: options.prerelease ?? false,
    published_at: publishedAt,
    html_url: `https://github.com/playerxjp/bellup-c0mpiled15/releases/tag/${tag}`,
    assets: assets.map((name) => ({ name, browser_download_url: `${DOWNLOAD}/${tag}/${name}` })),
  };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("selectLatestDesktopRelease", () => {
  it("Web のリリース・draft・prerelease が混ざった応答から、最も新しく公開された desktop-v を選び、arm64 と x64 を対応付ける", () => {
    const result = selectLatestDesktopRelease([
      release("v1.4.0", "2026-12-04T00:00:00Z", { assets: [] }),
      release("desktop-v0.3.0", null, { draft: true }),
      release("desktop-v0.2.1", "2026-12-03T00:00:00Z", { prerelease: true }),
      release("desktop-v0.1.0", "2026-11-01T00:00:00Z"),
      release("desktop-v0.2.0", "2026-12-01T09:30:00Z", {
        assets: ["SHA256SUMS.txt", "bellup-0.2.0-x64.dmg", "bellup-0.2.0-arm64.dmg"],
      }),
    ]);

    expect(result).toEqual({
      status: "available",
      version: "0.2.0",
      publishedAt: "2026-12-01T09:30:00Z",
      arm64Url: `${DOWNLOAD}/desktop-v0.2.0/bellup-0.2.0-arm64.dmg`,
      x64Url: `${DOWNLOAD}/desktop-v0.2.0/bellup-0.2.0-x64.dmg`,
      releaseUrl: "https://github.com/playerxjp/bellup-c0mpiled15/releases/tag/desktop-v0.2.0",
    });
  });

  it("タグの順ではなく公開日時で選ぶ", () => {
    const result = selectLatestDesktopRelease([
      release("desktop-v0.10.0", "2026-11-01T00:00:00Z"),
      release("desktop-v0.9.1", "2026-11-20T00:00:00Z"),
    ]);
    expect(result).toMatchObject({ status: "available", version: "0.9.1" });
  });

  it("desktop-v のタグが無ければ none", () => {
    expect(selectLatestDesktopRelease([release("v1.0.0", "2026-12-01T00:00:00Z")])).toEqual({ status: "none" });
    expect(selectLatestDesktopRelease([])).toEqual({ status: "none" });
  });

  it("desktop-v が draft と prerelease だけなら none", () => {
    const result = selectLatestDesktopRelease([
      release("desktop-v0.1.0", null, { draft: true }),
      release("desktop-v0.2.0", "2026-12-01T00:00:00Z", { prerelease: true }),
    ]);
    expect(result).toEqual({ status: "none" });
  });

  it("dmg が片方しかなければ unavailable", () => {
    expect(
      selectLatestDesktopRelease([
        release("desktop-v0.1.0", "2026-12-01T00:00:00Z", { assets: ["bellup-0.1.0-arm64.dmg"] }),
      ]),
    ).toEqual({ status: "unavailable" });
    expect(
      selectLatestDesktopRelease([
        release("desktop-v0.1.0", "2026-12-01T00:00:00Z", { assets: ["bellup-0.1.0-x64.dmg", "SHA256SUMS.txt"] }),
      ]),
    ).toEqual({ status: "unavailable" });
  });

  it("zip など dmg 以外の同じ接頭辞のファイルは対応付けない", () => {
    expect(
      selectLatestDesktopRelease([
        release("desktop-v0.1.0", "2026-12-01T00:00:00Z", {
          assets: ["bellup-0.1.0-arm64.dmg", "bellup-0.1.0-x64.zip"],
        }),
      ]),
    ).toEqual({ status: "unavailable" });
  });

  it("JSON の形が違えば unavailable", () => {
    expect(selectLatestDesktopRelease({ message: "Not Found" })).toEqual({ status: "unavailable" });
    expect(selectLatestDesktopRelease([{ tag_name: "desktop-v0.1.0" }])).toEqual({ status: "unavailable" });
    expect(selectLatestDesktopRelease(null)).toEqual({ status: "unavailable" });
  });
});

describe("fetchLatestDesktopRelease", () => {
  it("公開リポジトリの Release の一覧を認証なしで取り、10 分キャッシュする", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse([release("desktop-v0.1.0", "2026-12-05T00:00:00Z")]));

    const result = await fetchLatestDesktopRelease(fetchFn);

    expect(result).toMatchObject({ status: "available", version: "0.1.0" });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe("https://api.github.com/repos/playerxjp/bellup-c0mpiled15/releases?per_page=30");
    expect(init).toMatchObject({ next: { revalidate: 600 } });
    expect(new Headers(init?.headers).has("authorization")).toBe(false);
  });

  it("desktop-v が無ければ none", async () => {
    const result = await fetchLatestDesktopRelease(async () =>
      jsonResponse([release("v1.0.0", "2026-12-01T00:00:00Z")]),
    );
    expect(result).toEqual({ status: "none" });
  });

  it("HTTP の失敗（制限の 403 を含む）は unavailable", async () => {
    expect(await fetchLatestDesktopRelease(async () => jsonResponse({ message: "rate limit" }, 403))).toEqual({
      status: "unavailable",
    });
    expect(await fetchLatestDesktopRelease(async () => jsonResponse({}, 500))).toEqual({ status: "unavailable" });
  });

  it("ネットワークの失敗と JSON でない応答は unavailable", async () => {
    expect(
      await fetchLatestDesktopRelease(async () => {
        throw new TypeError("fetch failed");
      }),
    ).toEqual({ status: "unavailable" });
    expect(await fetchLatestDesktopRelease(async () => new Response("<html>", { status: 200 }))).toEqual({
      status: "unavailable",
    });
  });

  it("JSON の形が違えば unavailable", async () => {
    expect(await fetchLatestDesktopRelease(async () => jsonResponse({ releases: [] }))).toEqual({
      status: "unavailable",
    });
  });
});

describe("formatPublishedDate", () => {
  it("日本時間の日付にする", () => {
    expect(formatPublishedDate("2026-12-04T16:00:00Z")).toBe("2026年12月5日");
  });
});

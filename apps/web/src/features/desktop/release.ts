import { z } from "zod";

// デスクトップアプリの最新の配布（docs/designdoc/admin-console.md の「配布」「API」のダウンロード）。
// GitHub Releases の `desktop-v<版>` のタグの Release に、`bellup-<版>-arm64.dmg`・`bellup-<版>-x64.dmg` が置かれる。

/** 配布しているリポジトリ（公開。Release のアセットは認証なしで取れる） */
export const DESKTOP_RELEASE_REPOSITORY = "playerxjp/bellup-c0mpiled15";

/** デスクトップアプリの Release のタグの接頭辞（Web のリリースのタグと区別する） */
export const DESKTOP_TAG_PREFIX = "desktop-v";

/** Release の一覧（取得できないときの案内に使う） */
export const DESKTOP_RELEASES_PAGE_URL = `https://github.com/${DESKTOP_RELEASE_REPOSITORY}/releases`;

const RELEASES_API_URL = `https://api.github.com/repos/${DESKTOP_RELEASE_REPOSITORY}/releases?per_page=30`;

/** 認証なしの API は 1 時間 60 回までなので 10 分キャッシュする */
const REVALIDATE_SECONDS = 600;

export type DesktopRelease =
  | {
      status: "available";
      /** タグから接頭辞を除いたもの（例 `0.1.0`） */
      version: string;
      /** 公開日時（ISO 8601） */
      publishedAt: string;
      arm64Url: string;
      x64Url: string;
      releaseUrl: string;
    }
  | { status: "none" }
  | { status: "unavailable" };

const releasesSchema = z.array(
  z.object({
    tag_name: z.string(),
    draft: z.boolean(),
    prerelease: z.boolean(),
    published_at: z.string().nullable(),
    html_url: z.string(),
    assets: z.array(z.object({ name: z.string(), browser_download_url: z.string() })),
  }),
);

type GitHubRelease = z.infer<typeof releasesSchema>[number];

/** GitHub の Release の一覧（API の応答）から、最新のデスクトップアプリの配布を選ぶ */
export function selectLatestDesktopRelease(body: unknown): DesktopRelease {
  const parsed = releasesSchema.safeParse(body);
  if (!parsed.success) return { status: "unavailable" };

  let latest: (GitHubRelease & { published_at: string }) | undefined;
  for (const release of parsed.data) {
    if (release.draft || release.prerelease || !release.tag_name.startsWith(DESKTOP_TAG_PREFIX)) continue;
    const publishedAt = release.published_at;
    if (publishedAt === null || Number.isNaN(Date.parse(publishedAt))) continue;
    if (!latest || Date.parse(publishedAt) > Date.parse(latest.published_at)) {
      latest = { ...release, published_at: publishedAt };
    }
  }
  if (!latest) return { status: "none" };

  const assetUrl = (suffix: string) => latest.assets.find((asset) => asset.name.endsWith(suffix))?.browser_download_url;
  const arm64Url = assetUrl("-arm64.dmg");
  const x64Url = assetUrl("-x64.dmg");
  if (!arm64Url || !x64Url) return { status: "unavailable" };

  return {
    status: "available",
    version: latest.tag_name.slice(DESKTOP_TAG_PREFIX.length),
    publishedAt: latest.published_at,
    arm64Url,
    x64Url,
    releaseUrl: latest.html_url,
  };
}

/**
 * GitHub の REST API を認証なしで呼び、最新のデスクトップアプリの配布を返す。
 * HTTP の失敗・ネットワークの失敗・応答の形の不一致・dmg が片方しかないときは `unavailable`。
 */
export async function fetchLatestDesktopRelease(fetchFn: typeof fetch = fetch): Promise<DesktopRelease> {
  try {
    const response = await fetchFn(RELEASES_API_URL, {
      headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      next: { revalidate: REVALIDATE_SECONDS },
    });
    if (!response.ok) return { status: "unavailable" };
    return selectLatestDesktopRelease(await response.json());
  } catch {
    return { status: "unavailable" };
  }
}

/** 公開日を日本時間の日付（例 `2026年12月5日`）にする */
export function formatPublishedDate(publishedAt: string): string {
  return new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "long" }).format(new Date(publishedAt));
}

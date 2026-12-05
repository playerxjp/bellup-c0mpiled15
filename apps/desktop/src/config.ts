// 開く bellup の URL（ビルド時に決める。docs/designdoc/reply-draft.md「デスクトップアプリ」）。

/** 開発（`pnpm --filter desktop dev`）の既定 */
export const DEV_APP_URL = "http://localhost:3000";

export const REPLY_PATH = "/reply";
export const LOGIN_PATH = "/login";

/**
 * ビルド時の `BELLUP_URL` を検証して origin だけの URL にする。
 * パスや認証情報を含む値、http(s) 以外は受け付けない。https 以外は localhost だけ許す。
 */
export function parseAppUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`BELLUP_URL が URL ではありません: ${raw}`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`BELLUP_URL は http(s) にしてください: ${raw}`);
  }
  if (url.protocol === "http:" && !isLoopback(url.hostname)) {
    throw new Error(`BELLUP_URL は localhost 以外では https にしてください: ${raw}`);
  }
  if (url.username || url.password) {
    throw new Error("BELLUP_URL に認証情報を含めないでください");
  }
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new Error(`BELLUP_URL は origin だけにしてください（例 https://bellup.example.com）: ${raw}`);
  }
  return new URL(url.origin);
}

function isLoopback(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

export function pageUrl(appUrl: URL, path: string): string {
  return new URL(path, appUrl).toString();
}

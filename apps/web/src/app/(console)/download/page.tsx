import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DESKTOP_RELEASES_PAGE_URL,
  type DesktopRelease,
  fetchLatestDesktopRelease,
  formatPublishedDate,
} from "@/features/desktop/release";
import { requireMemberPage } from "@/server/auth/context";

// デスクトップアプリのダウンロード（docs/designdoc/admin-console.md の「画面」の /download）。全メンバーが開ける。
// Mac の種類は自動で判定せず、2 つのボタンと確かめ方を出す（「決めたこと」の 14）。
// 返信案はデスクトップアプリだけで作るので、/reply へのリンクは置かない（「決めたこと」の 17）。

export const metadata = { title: "ダウンロード | bellup" };

export default async function DownloadPage() {
  const membership = await requireMemberPage("/download");
  if (!membership) {
    return (
      <main className="mx-auto w-full max-w-md px-4 py-6">
        <Card>
          <CardContent>
            <p className="text-sm text-muted-foreground">組織に所属していません</p>
          </CardContent>
        </Card>
      </main>
    );
  }

  const release = await fetchLatestDesktopRelease();

  return (
    <main className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-6">
      <div className="grid gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">デスクトップアプリのダウンロード</h1>
        <p className="text-muted-foreground">返信案はデスクトップアプリで作ります。</p>
      </div>
      <ReleaseCard release={release} />
      <FirstLaunchCard />
    </main>
  );
}

function ReleaseCard({ release }: { release: DesktopRelease }) {
  if (release.status === "none") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>最新版</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">まだ配布していません</p>
        </CardContent>
      </Card>
    );
  }

  if (release.status === "unavailable") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>最新版</CardTitle>
        </CardHeader>
        <CardContent className="grid justify-items-start gap-3">
          <p className="text-sm text-muted-foreground">最新版を確かめられませんでした</p>
          <Button asChild variant="outline">
            <a href={DESKTOP_RELEASES_PAGE_URL}>GitHub Releases の一覧を開く</a>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>最新版 {release.version}</CardTitle>
        <CardDescription>
          <time dateTime={release.publishedAt}>{formatPublishedDate(release.publishedAt)}</time> 公開・対応 OS は macOS
          12 以降
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <a href={release.arm64Url}>Apple シリコン（M1 以降）用をダウンロード</a>
          </Button>
          <Button asChild variant="outline">
            <a href={release.x64Url}>Intel 用をダウンロード</a>
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Mac の種類は、アップルメニュー →「この Mac について」で確かめられます。「チップ」が Apple M1 などなら Apple
          シリコン用、「プロセッサ」が Intel なら Intel 用を選んでください。
        </p>
        <p className="text-sm">
          <a href={release.releaseUrl} className="text-primary underline-offset-4 hover:underline">
            この版の Release（GitHub）
          </a>
        </p>
      </CardContent>
    </Card>
  );
}

function FirstLaunchCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>初回の開き方と使い方</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="grid list-decimal gap-3 pl-5 text-sm leading-relaxed">
          <li>dmg を開き、bellup を「アプリケーション」にドラッグします。</li>
          <li>
            <p>
              初めて開くと「開発元を確認できない」などと出て開けません（署名していないため）。macOS
              の版によって許可の手順が違います。
            </p>
            <ul className="mt-2 grid list-disc gap-2 pl-5">
              <li>
                <strong className="font-medium">macOS 15 以降:</strong> 一度開こうとしたあと、システム設定
                →「プライバシーとセキュリティ」の下にある「このまま開く」を押し、もう一度開きます。
              </li>
              <li>
                <strong className="font-medium">macOS 14 以前:</strong> Finder で bellup を右クリック（control
                を押しながらクリック）→「開く」→「開く」を選びます。
              </li>
            </ul>
          </li>
          <li>
            bellup はメニューバーに常駐します（Dock には出ません）。メニューバーのアイコン
            →「ログイン画面を開く」でログインします。
          </li>
          <li>
            返信したいメッセージをコピーして ⌘⇧B を押すと、返信画面が前面に開きます。⌘⇧B
            はブラウザーのブックマークバーの表示切り替えと同じキーで、bellup が動いている間はそちらが効かなくなります。
          </li>
        </ol>
      </CardContent>
    </Card>
  );
}

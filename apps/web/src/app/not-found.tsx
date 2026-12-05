import Link from "next/link";

// 存在しないページと notFound() の画面。所属していないチームなど、存在を明かさないものも同じ画面にする。
export default function NotFound() {
  return (
    <main>
      <h1>ページが見つかりません</h1>
      <p>URL が正しいか確かめてください。</p>
      <Link href="/">トップへ戻る</Link>
    </main>
  );
}

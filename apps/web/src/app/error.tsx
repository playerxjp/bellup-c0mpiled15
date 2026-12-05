"use client";

import { useEffect } from "react";

// 想定外の例外を受け止める画面（AGENTS.md「結果の返し方をそろえる」）。
// 利用者に見せる理由は Server Action の戻り値で返し、ここには来ない。
// 本番では例外の内容は届かず digest だけが届くので、digest でサーバーのログと突き合わせる。
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;

  return (
    <main>
      <h1>問題が発生しました</h1>
      <p>時間をおいてもう一度お試しください。</p>
      {digest && <p>エラー ID: {digest}</p>}
      <button type="button" onClick={() => retry()}>
        もう一度試す
      </button>
    </main>
  );
}

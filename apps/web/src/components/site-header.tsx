"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useMessages } from "@/i18n/client";
import { defineMessages } from "@/i18n/messages";

// 画面の上部に置く共通のヘッダー（docs/designdoc/ui-foundation.md の「画面の構成」）。
// ログイン中の利用者は `email` を渡したときだけ表示する。ログイン画面は本文にメールアドレスと「ログアウト」を出すので渡さない。
// セッションの取得とログアウトの処理は呼び出す側（各ページ・レイアウト）が持ち、ここは見た目だけを受け持つ。
// error.tsx（Client Component）からも使い、文言は言語で切り替えるので Client Component にする（docs/designdoc/demo-english.md）。
// 見た目は Liquid Glass の半透明のバー（#95）。スクロールで固定はしない（固定すると本文の上に重なり、操作の位置が変わるため）。

const headerMessages = defineMessages({
  ja: { signedInAs: "ログイン中のメールアドレス: " },
  en: { signedInAs: "Signed in as: " },
});

export function SiteHeader({
  email,
  actions,
  nav,
  children,
}: {
  /** ログイン中のメールアドレス */
  email?: string | null;
  /** 利用者の横に置く操作（「ログアウト」など） */
  actions?: ReactNode;
  /** アプリ名の右に置くナビゲーション。渡さなければアプリ名だけを置く */
  nav?: ReactNode;
  /** ヘッダーの下段に置くもの（架空のデータであることの表示など） */
  children?: ReactNode;
}) {
  const t = useMessages(headerMessages);
  return (
    <header className="glass border-b border-glass-border bg-card shadow-glass">
      <div className="mx-auto flex min-h-14 w-full max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
        {nav ?? <AppName />}
        {email && (
          <div className="ml-auto flex min-w-0 items-center gap-3">
            <span className="min-w-0 truncate text-sm text-muted-foreground">
              <span className="sr-only sm:not-sr-only">{t.signedInAs}</span>
              <strong className="font-medium text-foreground">{email}</strong>
            </span>
            {actions}
          </div>
        )}
      </div>
      {children && <div className="mx-auto w-full max-w-5xl px-4 pb-2">{children}</div>}
    </header>
  );
}

/** ヘッダーのアプリ名。トップへのリンク */
export function AppName() {
  return (
    <Link href="/" className="font-semibold tracking-tight">
      bellup
    </Link>
  );
}

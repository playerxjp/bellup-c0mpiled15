"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * テキストをクリップボードにコピーするボタン。コピーできたら「コピーしました」に変わる。
 * `text` に関数を渡すと押したときに作る（`window.location.origin` はサーバーの描画では読めないため）
 */
export function CopyButton({
  text,
  label,
  ariaLabel,
}: {
  text: string | (() => string);
  label: string;
  ariaLabel?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(typeof text === "function" ? text() : text);
      setCopied(true);
    } catch {
      // クリップボードを使えない（権限なし・非 HTTPS）ときは、表示したリンクを手で選んでコピーしてもらう
      setCopied(false);
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={copy} aria-label={ariaLabel}>
      {copied ? "コピーしました" : label}
    </Button>
  );
}

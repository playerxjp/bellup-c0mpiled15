import type { Locale } from "./messages";

// 日時・数の書式（docs/designdoc/demo-english.md の「辞書」）。サーバーとクライアントで同じ表示にするため時刻は日本時間で出す。

const INTL_LOCALE: Record<Locale, string> = { ja: "ja-JP", en: "en-US" };

/** 日付と時刻（分まで）。例 ja: 2026/12/05 09:30、en: Dec 5, 2026, 9:30 AM */
export function formatDateTime(locale: Locale, date: Date): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Tokyo",
  }).format(date);
}

/** 数。例 100000 → 100,000 */
export function formatNumber(locale: Locale, value: number): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale]).format(value);
}

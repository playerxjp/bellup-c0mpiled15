// 返信を書く言語（docs/designdoc/demo-english.md の「AI」）。
// 返信対象から決め、画面の言語は使わない。プロンプト（`<language>`）とスタブが同じ規則を使う。

/** 返信を書く言語。`ja` は日本語、`en` は英語 */
export type ReplyLanguage = "ja" | "en";

/** かな・漢字 */
const JAPANESE_PATTERN = /[぀-ヿ㐀-鿿]/;

/** 返信対象がかな・漢字を含めば `ja`、含まなければ（空を含む）`en` */
export function detectReplyLanguage(targetText: string): ReplyLanguage {
  return JAPANESE_PATTERN.test(targetText) ? "ja" : "en";
}

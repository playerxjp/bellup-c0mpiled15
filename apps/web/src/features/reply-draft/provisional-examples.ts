// 仮の案件の例（docs/designdoc/provisional-reply.md の「シード」「テストで AI の応答を差し替える」「実際の AI の出力を確かめるスクリプト」）。
// スタブ・確認用スクリプト・Vitest・E2E で共有する。すべて架空のデータ（画面に `Fictional demo data` を表示する）。

/** 返信対象と返信の指示 */
export type ProvisionalExample = {
  targetText: string;
  instruction: string;
};

/** 戸上さんの例の指示。指示に「確認する」と書かれたことは確認待ちに入る */
export const TOGAMI_INSTRUCTION = "日程を確認する。ぜひ出たいけど、ちょっと待って";

/**
 * 戸上さんからの審査員の依頼（日本語版）。シードの登録済みの相手「戸上」（案件 0 件）に名前で一致する
 */
export const TOGAMI_JA_EXAMPLE: ProvisionalExample = {
  targetText: [
    "戸上",
    "c0mpiled-15: SanFransokyo #3に審査員として参加いただけませんか？",
    "ご都合を伺えれば幸いです。",
  ].join("\n"),
  instruction: TOGAMI_INSTRUCTION,
};

/**
 * 戸上さんからの審査員の依頼（英語版）。名前の照合は「戸上」の文字で行い `Togami` では一致しないので、
 * シードの相手にメールアドレスで一致するよう差出人のメールアドレスを含める
 */
export const TOGAMI_EN_EXAMPLE: ProvisionalExample = {
  targetText: [
    "Togami <togami@c0mpiled.example>",
    "Would you be willing to join c0mpiled-15: SanFransokyo #3 as a judge?",
    "Please let me know if you are available.",
  ].join("\n"),
  instruction: TOGAMI_INSTRUCTION,
};

/** 差出人の名前がない日本語の依頼。相手は未登録として扱い、返信案に宛名を書かない */
export const NAMELESS_JA_EXAMPLE: ProvisionalExample = {
  targetText: [
    "突然のご連絡失礼いたします。",
    "社内勉強会で、生成 AI の活用事例についてお話しいただけないでしょうか。",
    "ご検討いただけますと幸いです。",
  ].join("\n"),
  instruction: "日程を確認する",
};

/** シードにない差出人のメールアドレス */
export const UNREGISTERED_SENDER_EMAIL = "mori@example.org";

/** シードにない差出人（未登録の相手）からの相談。名前は推測でき、立場は読み取れない */
export const UNREGISTERED_SENDER_EXAMPLE: ProvisionalExample = {
  targetText: [
    `From: 森 <${UNREGISTERED_SENDER_EMAIL}>`,
    "森です。御社のサービスについて、一度お話を伺えないでしょうか。",
  ].join("\n"),
  instruction: "",
};

/** スタブ: 案件のある相手でも仮の案件の応答を返す指示 */
export const STUB_PROVISIONAL_INSTRUCTION = "__provisional__";
/** スタブ: 根拠のない確定の言い方を含む仮の案件の応答を返す指示（サーバーが拒否し、生成の失敗になる） */
export const STUB_PROVISIONAL_COMMIT_INSTRUCTION = "__provisional_commit__";

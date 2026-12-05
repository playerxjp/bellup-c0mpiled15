/** チームのページに表示するお知らせの件数（新しい順） */
export const ANNOUNCEMENT_LIST_LIMIT = 20;

const dateTimeFormat = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** 投稿日時を日本時間で表示する（例 2026/12/5 09:05） */
export function formatAnnouncementDate(date: Date): string {
  return dateTimeFormat.format(date);
}

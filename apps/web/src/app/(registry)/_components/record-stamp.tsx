import type { Creator } from "@/features/registration/types";

// 詳細の画面の作成者・作成日時・更新日時。作成者が削除されたユーザー（または作成者のない既存の行）なら「—」。

const dateTimeFormat = new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Tokyo",
});

export function RecordStamp({
  createdBy,
  createdAt,
  updatedAt,
}: {
  createdBy: Creator;
  createdAt: Date;
  updatedAt: Date;
}) {
  return (
    <dl style={{ color: "#555", display: "grid", gap: "0.25rem 1rem", gridTemplateColumns: "max-content 1fr" }}>
      <dt>作成者</dt>
      <dd style={{ margin: 0 }}>{createdBy ? createdBy.name : "—"}</dd>
      <dt>作成日時</dt>
      <dd style={{ margin: 0 }}>
        <time dateTime={createdAt.toISOString()}>{dateTimeFormat.format(createdAt)}</time>
      </dd>
      <dt>更新日時</dt>
      <dd style={{ margin: 0 }}>
        <time dateTime={updatedAt.toISOString()}>{dateTimeFormat.format(updatedAt)}</time>
      </dd>
    </dl>
  );
}

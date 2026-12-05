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
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm text-muted-foreground">
      <dt className="font-medium">作成者</dt>
      <dd className="text-foreground">{createdBy ? createdBy.name : "—"}</dd>
      <dt className="font-medium">作成日時</dt>
      <dd className="text-foreground">
        <time dateTime={createdAt.toISOString()}>{dateTimeFormat.format(createdAt)}</time>
      </dd>
      <dt className="font-medium">更新日時</dt>
      <dd className="text-foreground">
        <time dateTime={updatedAt.toISOString()}>{dateTimeFormat.format(updatedAt)}</time>
      </dd>
    </dl>
  );
}

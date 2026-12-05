"use client";

import { useActionState, useEffect, useState } from "react";
import {
  ANNOUNCEMENT_INVALID_MESSAGES,
  ANNOUNCEMENT_MAX_LENGTH,
  countAnnouncementLength,
  normalizeAnnouncementBody,
} from "@/features/announcement/schema";
import { type PostAnnouncementState, postAnnouncement } from "./actions";

const initialState: PostAnnouncementState = { status: "idle" };

export function AnnouncementForm({ organizationId }: { organizationId: string }) {
  const [state, formAction, pending] = useActionState(postAnnouncement, initialState);
  const [length, setLength] = useState(0);
  // 投稿後、React はフォームを defaultValue（成功なら空、失敗なら入力した内容）に戻すので、文字数もそろえる
  useEffect(() => {
    setLength(state.status === "invalid" ? countAnnouncementLength(normalizeAnnouncementBody(state.body)) : 0);
  }, [state]);
  const remaining = ANNOUNCEMENT_MAX_LENGTH - length;
  const error = state.status === "invalid" ? ANNOUNCEMENT_INVALID_MESSAGES[state.reason] : null;

  return (
    <form action={formAction} aria-label="お知らせを投稿">
      <input type="hidden" name="organizationId" value={organizationId} />
      <label htmlFor="announcement-body">新しいお知らせ</label>
      <br />
      <textarea
        id="announcement-body"
        name="body"
        rows={4}
        style={{ width: "100%", maxWidth: "32rem", boxSizing: "border-box" }}
        defaultValue={state.status === "invalid" ? state.body : ""}
        aria-invalid={error ? true : undefined}
        aria-describedby="announcement-body-hint announcement-body-error"
        onChange={(event) => setLength(countAnnouncementLength(normalizeAnnouncementBody(event.target.value)))}
      />
      <p id="announcement-body-hint" style={{ margin: "0.25rem 0", color: remaining < 0 ? "#b00020" : undefined }}>
        {remaining >= 0 ? `残り ${remaining} 文字` : `${-remaining} 文字超えています`}
      </p>
      <p id="announcement-body-error" role="alert" style={{ margin: "0.25rem 0", color: "#b00020" }}>
        {error}
      </p>
      <button type="submit" disabled={pending}>
        {pending ? "投稿しています…" : "投稿する"}
      </button>
    </form>
  );
}

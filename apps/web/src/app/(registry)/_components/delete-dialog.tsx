"use client";

import { useId, useRef, useState, useTransition } from "react";
import { REGISTRATION_MESSAGES } from "@/features/registration/schema";

/**
 * 削除の Server Action。削除できたら Action の中で親の詳細に `redirect` する。
 * 配下があるなどで削除できなければ、利用者に見せる理由を返す。
 */
export type DeleteAction = () => Promise<{ message: string } | undefined>;

/**
 * 詳細の画面の「削除」。押すと `<dialog>` で確かめ、「削除する」で `action` を呼ぶ
 * （docs/designdoc/registration.md の「削除」）。`action` は `deleteXxx.bind(null, id)` のように ID を束ねて渡す。
 */
export function DeleteDialog({ name, action }: { name: string; action: DeleteAction }) {
  const messageId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function open() {
    setMessage(null);
    dialogRef.current?.showModal();
  }

  function close() {
    dialogRef.current?.close();
  }

  function confirm() {
    startTransition(async () => {
      const result = await action();
      close();
      if (result) setMessage(result.message);
    });
  }

  return (
    <>
      <button type="button" onClick={open}>
        削除
      </button>
      {message && (
        <p role="alert" style={{ color: "#b00020" }}>
          {message}
        </p>
      )}
      <dialog ref={dialogRef} aria-labelledby={messageId}>
        <p id={messageId}>{REGISTRATION_MESSAGES.deleteConfirm(name)}</p>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button type="button" onClick={confirm} disabled={pending}>
            削除する
          </button>
          <button type="button" onClick={close} disabled={pending}>
            キャンセル
          </button>
        </div>
      </dialog>
    </>
  );
}

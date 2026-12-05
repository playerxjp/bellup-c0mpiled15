"use client";

import { useId, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { REGISTRATION_MESSAGES } from "@/features/registration/schema";

/**
 * 削除の Server Action。削除できたら Action の中で親の詳細に `redirect` する。
 * 配下があるなどで削除できなければ、利用者に見せる理由を返す。
 */
export type DeleteAction = () => Promise<{ message: string } | undefined>;

/**
 * 詳細の画面の「削除」。押すと `<dialog>` で確かめ、「削除する」で `action` を呼ぶ
 * （docs/designdoc/registration.md の「削除」）。見た目は shadcn/ui の AlertDialog にそろえ、要素は `<dialog>` のまま
 * （docs/designdoc/ui-foundation.md）。`action` は `deleteXxx.bind(null, id)` のように ID を束ねて渡す。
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
      <Button type="button" variant="destructive" onClick={open}>
        削除
      </Button>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      <dialog
        ref={dialogRef}
        aria-labelledby={messageId}
        className="m-auto w-full max-w-[calc(100%-2rem)] rounded-lg border bg-background p-6 text-foreground shadow-lg backdrop:bg-black/50 sm:max-w-lg"
      >
        <p id={messageId} className="text-sm leading-relaxed">
          {REGISTRATION_MESSAGES.deleteConfirm(name)}
        </p>
        {/* フォーカスの順（「削除する」→「キャンセル」）は変えず、広い画面では右端に「削除する」を置く */}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
          <Button type="button" variant="destructive" onClick={confirm} disabled={pending}>
            削除する
          </Button>
          <Button type="button" variant="outline" onClick={close} disabled={pending}>
            キャンセル
          </Button>
        </div>
      </dialog>
    </>
  );
}

"use client";

import { type ChangeEvent, type KeyboardEvent, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { checkCanAdd, checkFileSize, checkPastedText, detectFileFormat } from "@/features/reply-draft/attachments/add";
import { type ExtractFailureReason, extractFileText } from "@/features/reply-draft/attachments/extract";
import {
  ATTACHMENT_DEFAULT_KIND,
  ATTACHMENT_MESSAGES,
  ATTACHMENT_NAME_MAX_LENGTH,
  attachmentKindSchema,
} from "@/features/reply-draft/attachments/schema";
import type { AttachmentDraft, AttachmentInputPayload } from "@/features/reply-draft/attachments/types";
import type { SourceKind } from "@/features/reply-draft/schema";
import { SOURCE_KIND_LABELS } from "./messages";

// 返信で追加する参考資料の欄（docs/designdoc/reply-attachments.md の「画面」）。
// 追加した資料は返信画面（reply-screen.tsx）が状態として持ち、生成のたびに外していないものを送る。
// ファイルの本文は画面で取り出し、ファイル自体はサーバーに送らない。
// 追加できない理由はその資料の欄（貼り付けは貼り付ける欄、ファイルはその行、件数は追加の操作の下）に出し、
// 返信対象・返信の指示・ほかの追加済みの資料は消さない。

const errorClass = "text-sm text-destructive";

/** `<input type="file">` の `accept`。ほかの形式も選べる前提で、選んだあとに確かめる */
const FILE_ACCEPT = ".pdf,.docx,.txt,.md";

const EXTRACT_FAILURE_MESSAGES: Record<ExtractFailureReason, string> = {
  unsupported_format: ATTACHMENT_MESSAGES.unsupportedFormat,
  too_large: ATTACHMENT_MESSAGES.fileTooLarge,
  unreadable: ATTACHMENT_MESSAGES.unreadable,
  body_too_long: ATTACHMENT_MESSAGES.bodyTooLong,
};

/** 名前の理由。前後の空白を除いて 1〜200 文字（attachmentInputSchema と同じ） */
export function attachmentNameError(name: string): string | null {
  const length = name.trim().length;
  if (length < 1) return ATTACHMENT_MESSAGES.nameRequired;
  if (length > ATTACHMENT_NAME_MAX_LENGTH) return ATTACHMENT_MESSAGES.nameTooLong;
  return null;
}

/** 件数に数える資料（追加済みと読み取り中）。追加できなかった行は数えない */
export function countAttachments(attachments: readonly AttachmentDraft[]): number {
  return attachments.filter((attachment) => attachment.status !== "failed").length;
}

/** 生成に送る資料（追加済みのものだけ、追加した順） */
export function readyAttachmentInputs(attachments: readonly AttachmentDraft[]): AttachmentInputPayload[] {
  return attachments.flatMap((attachment) => (attachment.status === "ready" ? [attachment.input] : []));
}

function bodyLength(input: AttachmentInputPayload): number {
  return input.method === "paste" ? input.body.trim().length : input.body.length;
}

type Mode = "closed" | "menu" | "paste";

export function AttachmentsPanel({
  attachments,
  pending,
  onAddPaste,
  onAddFile,
  onChange,
  onRemove,
}: {
  attachments: AttachmentDraft[];
  pending: boolean;
  /** 貼り付けを追加する。名前は画面（reply-screen.tsx）が「貼り付けた会話 N」で付ける */
  onAddPaste: (text: string) => void;
  onAddFile: (file: File) => void;
  onChange: (id: string, patch: Partial<Pick<AttachmentInputPayload, "kind" | "name">>) => void;
  onRemove: (id: string) => void;
}) {
  const [mode, setMode] = useState<Mode>("closed");
  const [pasteText, setPasteText] = useState("");
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [limitMessage, setLimitMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const baseId = useId();
  const count = countAttachments(attachments);

  /** 件数を確かめる。上限なら「＋参考資料を追加」の下に理由を出し、false を返す */
  function ensureCanAdd(): boolean {
    const message = checkCanAdd(count);
    setLimitMessage(message);
    if (message) setMode("closed");
    return message === null;
  }

  function openMenu() {
    if (!ensureCanAdd()) return;
    setMode(mode === "closed" ? "menu" : "closed");
  }

  function startPaste() {
    if (!ensureCanAdd()) return;
    setPasteError(null);
    setMode("paste");
  }

  function addPaste() {
    if (!ensureCanAdd()) return;
    const message = checkPastedText(pasteText);
    setPasteError(message);
    if (message) return;
    onAddPaste(pasteText);
    setPasteText("");
    setMode("closed");
  }

  function cancelPaste() {
    setPasteText("");
    setPasteError(null);
    setMode("closed");
  }

  function chooseFile() {
    if (!ensureCanAdd()) return;
    fileInputRef.current?.click();
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // 同じファイルを続けて選んでも change が起きるよう、値を空に戻す
    event.target.value = "";
    if (!file) return;
    if (!ensureCanAdd()) return;
    setMode("closed");
    onAddFile(file);
  }

  return (
    <section aria-labelledby={`${baseId}-heading`} className="grid gap-3">
      <h2 id={`${baseId}-heading`} className="sr-only">
        参考資料
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          aria-expanded={mode === "menu"}
          onClick={openMenu}
        >
          ＋参考資料を追加
        </Button>
        {mode === "menu" && (
          <>
            <Button type="button" variant="secondary" size="sm" disabled={pending} onClick={startPaste}>
              会話を貼り付け
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={pending} onClick={chooseFile}>
              ファイルを選ぶ
            </Button>
          </>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept={FILE_ACCEPT}
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
          disabled={pending}
          onChange={onFileChange}
        />
      </div>
      {limitMessage && (
        <p role="alert" data-testid="reply-attachment-limit" className={errorClass}>
          {limitMessage}
        </p>
      )}

      {mode === "paste" && (
        <div className="grid gap-2 rounded-md border p-3">
          <Label htmlFor={`${baseId}-paste`}>貼り付ける会話</Label>
          <Textarea
            id={`${baseId}-paste`}
            rows={6}
            className="field-sizing-fixed max-h-[40vh] min-h-24"
            value={pasteText}
            disabled={pending}
            onChange={(event) => setPasteText(event.target.value)}
            aria-invalid={pasteError ? true : undefined}
            aria-describedby={pasteError ? `${baseId}-paste-error` : undefined}
          />
          {pasteError && (
            <p id={`${baseId}-paste-error`} role="alert" className={errorClass}>
              {pasteError}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={pending} onClick={addPaste}>
              追加
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={cancelPaste}>
              やめる
            </Button>
          </div>
        </div>
      )}

      {attachments.length > 0 && (
        <ul aria-label="追加した参考資料" className="grid gap-2">
          {attachments.map((attachment) => (
            <li key={attachment.id} className="rounded-md border p-3 text-sm">
              <AttachmentRow attachment={attachment} pending={pending} onChange={onChange} onRemove={onRemove} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AttachmentRow({
  attachment,
  pending,
  onChange,
  onRemove,
}: {
  attachment: AttachmentDraft;
  pending: boolean;
  onChange: (id: string, patch: Partial<Pick<AttachmentInputPayload, "kind" | "name">>) => void;
  onRemove: (id: string) => void;
}) {
  const id = `reply-attachment-${attachment.id}`;

  if (attachment.status === "extracting") {
    return (
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium break-all">{attachment.fileName}</span>
        <span role="status" className="text-muted-foreground">
          読み取り中…
        </span>
      </p>
    );
  }

  if (attachment.status === "failed") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="grid gap-1">
          <span className="font-medium break-all">{attachment.fileName}</span>
          <p role="alert" className={errorClass}>
            {attachment.message}
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => onRemove(attachment.id)}>
          閉じる
        </Button>
      </div>
    );
  }

  const { input } = attachment;
  const nameError = attachmentNameError(input.name);
  // 名前の欄で Enter を押しても返信案を生成しない（フォームを送らない）
  const preventSubmit = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault();
  };

  return (
    <div className="grid gap-3 sm:grid-cols-[max-content_1fr_max-content] sm:items-start">
      <div className="grid gap-1">
        <Label htmlFor={`${id}-kind`}>種類</Label>
        <NativeSelect
          id={`${id}-kind`}
          size="sm"
          value={input.kind}
          disabled={pending}
          onChange={(event) => onChange(attachment.id, { kind: event.target.value as SourceKind })}
        >
          {attachmentKindSchema.options.map((kind) => (
            <NativeSelectOption key={kind} value={kind}>
              {SOURCE_KIND_LABELS[kind]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-1">
        <Label htmlFor={`${id}-name`}>名前</Label>
        <Input
          id={`${id}-name`}
          className="h-8"
          value={input.name}
          disabled={pending}
          onChange={(event) => onChange(attachment.id, { name: event.target.value })}
          onKeyDown={preventSubmit}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? `${id}-name-error` : undefined}
        />
        {nameError && (
          <p id={`${id}-name-error`} role="alert" className={errorClass}>
            {nameError}
          </p>
        )}
        <p className="text-xs text-muted-foreground">{bodyLength(input).toLocaleString("ja-JP")} 文字</p>
      </div>
      <div className="flex sm:pt-5">
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => onRemove(attachment.id)}>
          外す
        </Button>
      </div>
    </div>
  );
}

/**
 * ファイルから追加する資料を作る。確かめる順番は 形式 → 大きさ → 読み取り → 本文の長さ（件数は呼び出し側）。
 * 形式と大きさは中身を読まずに確かめる
 */
export async function readAttachmentFile(
  file: File,
): Promise<{ ok: true; input: AttachmentInputPayload } | { ok: false; message: string }> {
  if (detectFileFormat(file.name) === null) return { ok: false, message: ATTACHMENT_MESSAGES.unsupportedFormat };
  const sizeError = checkFileSize(file.size);
  if (sizeError) return { ok: false, message: sizeError };

  const result = await extractFileText({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
  if (!result.ok) return { ok: false, message: EXTRACT_FAILURE_MESSAGES[result.reason] };
  return {
    ok: true,
    input: {
      method: "file",
      kind: ATTACHMENT_DEFAULT_KIND.file,
      name: file.name,
      body: result.body,
      fileFormat: result.fileFormat,
      fileSize: result.fileSize,
      pageOffsets: result.pageOffsets,
    },
  };
}

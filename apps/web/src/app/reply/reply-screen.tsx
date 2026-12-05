"use client";

import { type FormEvent, type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { shouldLoadClipboard } from "@/features/reply-draft/clipboard";
import { detectKeyboardPlatform, isGenerateShortcut, type KeyboardPlatform } from "@/features/reply-draft/keyboard";
import { generateReplyDraftInputSchema } from "@/features/reply-draft/schema";
import type { GenerateReplyDraftFieldErrors, ReplyDraftView } from "@/features/reply-draft/types";
import { generateReplyDraft, recordReplyCopy } from "./actions";
import { COPIED_MESSAGE, COPY_FAILED_MESSAGE, FAILURE_MESSAGES, refLabel, SOURCE_KIND_LABELS } from "./messages";

// 返信画面の本体（docs/designdoc/reply-draft.md の「画面」「デスクトップアプリと画面の取り決め」）。
// `window.bellup` があるときだけデスクトップの機能を使い、なければブラウザーとして動く。

type Failure = keyof typeof FAILURE_MESSAGES;

const errorStyle = { color: "#b00020", margin: 0 } as const;
const fieldStyle = { display: "grid", gap: "0.25rem" } as const;

/** クリップボードに書く。デスクトップアプリでは `window.bellup`、ブラウザーでは `navigator.clipboard` */
async function writeClipboard(text: string): Promise<void> {
  if (window.bellup) await window.bellup.writeClipboardText(text);
  else await navigator.clipboard.writeText(text);
}

function readPlatform(): string | undefined {
  const withUserAgentData = navigator as Navigator & { userAgentData?: { platform?: string } };
  return withUserAgentData.userAgentData?.platform || navigator.platform;
}

export function ReplyScreen() {
  const [targetText, setTargetText] = useState("");
  const [instruction, setInstruction] = useState("");
  const [fieldErrors, setFieldErrors] = useState<GenerateReplyDraftFieldErrors>({});
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [draft, setDraft] = useState<ReplyDraftView | null>(null);
  const [copyText, setCopyText] = useState("");
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [selectedRef, setSelectedRef] = useState<number | null>(null);
  const [platform, setPlatform] = useState<KeyboardPlatform>("mac");

  const instructionRef = useRef<HTMLTextAreaElement>(null);
  const targetTextRef = useRef(targetText);
  targetTextRef.current = targetText;
  /** bellup が最後にコピーした返信案。貼り戻したあと開き直しても、返信案が返信対象に入らないように */
  const lastCopiedRef = useRef<string | null>(null);
  const pendingRef = useRef(false);

  useEffect(() => {
    setPlatform(detectKeyboardPlatform(readPlatform()));
  }, []);

  /** 開いたとき: クリップボードの文で返信対象を置き換えるかを決め、カーソルを指示に置く */
  const onOpened = useCallback(async () => {
    const bridge = window.bellup;
    if (bridge) {
      try {
        const clipboard = await bridge.readClipboardText();
        if (
          shouldLoadClipboard({ clipboard, currentTarget: targetTextRef.current, lastCopied: lastCopiedRef.current })
        ) {
          setTargetText(clipboard);
          setInstruction("");
          setFieldErrors({});
          setFailure(null);
          setDraft(null);
          setCopyText("");
          setCopyMessage(null);
          setSelectedRef(null);
        }
      } catch (error) {
        console.error(error);
      }
    }
    instructionRef.current?.focus();
  }, []);

  useEffect(() => {
    const bridge = window.bellup;
    void onOpened();
    if (!bridge) return;
    const unsubscribe = bridge.onOpened(() => void onOpened());
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing) void bridge.hide();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      unsubscribe();
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onOpened]);

  async function copy(text: string, replyDraftId: string, trigger: "auto" | "button") {
    try {
      await writeClipboard(text);
    } catch (error) {
      console.error(error);
      setCopyMessage(COPY_FAILED_MESSAGE);
      return;
    }
    lastCopiedRef.current = text;
    setCopyMessage(COPIED_MESSAGE);
    recordReplyCopy({ replyDraftId, text, trigger }).catch((error: unknown) => console.error(error));
  }

  async function generate(projectId?: string) {
    if (pendingRef.current) return;
    const input = { targetText, instruction, ...(projectId ? { projectId } : {}) };
    const parsed = generateReplyDraftInputSchema.safeParse(input);
    if (!parsed.success) {
      setFieldErrors(z.flattenError(parsed.error).fieldErrors as GenerateReplyDraftFieldErrors);
      return;
    }

    pendingRef.current = true;
    setPending(true);
    setFieldErrors({});
    setFailure(null);
    setCopyMessage(null);
    try {
      const result = await generateReplyDraft(input);
      if (!result.ok) {
        if (result.reason === "invalid") setFieldErrors(result.fieldErrors);
        else setFailure(result.reason);
        return;
      }
      setDraft(result.draft);
      setCopyText(result.draft.plainText);
      setSelectedRef(null);
      // 生成できたら、番号なしの文を自動でクリップボードに書き、記録する
      await copy(result.draft.plainText, result.draft.id, "auto");
    } catch (error) {
      // 通信の失敗・時間切れでも入力は残し、もう一度生成できるようにする
      console.error(error);
      setFailure("generation_failed");
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void generate();
  }

  function onShortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
    const shortcut = {
      key: event.key,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      isComposing: event.nativeEvent.isComposing,
    };
    if (!isGenerateShortcut(shortcut, platform)) return;
    event.preventDefault();
    void generate();
  }

  function selectRef(ref: number) {
    setSelectedRef(ref);
    document.getElementById(`reply-source-${ref}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  const shortcutLabel = platform === "mac" ? "⌘Enter" : "Ctrl+Enter";

  return (
    <main style={{ display: "grid", gap: "1.5rem", maxWidth: "48rem" }}>
      <h1 style={{ margin: 0 }}>返信案</h1>

      <form onSubmit={onSubmit} style={{ display: "grid", gap: "0.75rem" }} noValidate>
        <div style={fieldStyle}>
          <label htmlFor="reply-target-text">返信対象</label>
          <textarea
            id="reply-target-text"
            name="targetText"
            rows={8}
            value={targetText}
            onChange={(event) => setTargetText(event.target.value)}
            onKeyDown={onShortcut}
            aria-invalid={fieldErrors.targetText ? true : undefined}
            aria-describedby={fieldErrors.targetText ? "targetText-error" : undefined}
          />
        </div>
        {fieldErrors.targetText && (
          <p id="targetText-error" role="alert" style={errorStyle}>
            {fieldErrors.targetText[0]}
          </p>
        )}

        <div style={fieldStyle}>
          <label htmlFor="reply-instruction">返信の指示（任意）</label>
          <textarea
            id="reply-instruction"
            ref={instructionRef}
            name="instruction"
            rows={2}
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
            onKeyDown={onShortcut}
            aria-invalid={fieldErrors.instruction ? true : undefined}
            aria-describedby={fieldErrors.instruction ? "instruction-error" : undefined}
          />
        </div>
        {fieldErrors.instruction && (
          <p id="instruction-error" role="alert" style={errorStyle}>
            {fieldErrors.instruction[0]}
          </p>
        )}

        <div>
          <button type="submit" disabled={pending}>
            {pending ? "生成中…" : `返信案を生成（${shortcutLabel}）`}
          </button>
        </div>
        {failure && (
          <p role="alert" style={errorStyle}>
            {FAILURE_MESSAGES[failure]}
          </p>
        )}
      </form>

      {draft && (
        <ReplyDraftResult
          draft={draft}
          pending={pending}
          selectedRef={selectedRef}
          copyText={copyText}
          copyMessage={copyMessage}
          onSelectProject={(projectId) => void generate(projectId)}
          onSelectRef={selectRef}
          onChangeCopyText={setCopyText}
          onCopy={() => void copy(copyText, draft.id, "button")}
        />
      )}
    </main>
  );
}

function ReplyDraftResult({
  draft,
  pending,
  selectedRef,
  copyText,
  copyMessage,
  onSelectProject,
  onSelectRef,
  onChangeCopyText,
  onCopy,
}: {
  draft: ReplyDraftView;
  pending: boolean;
  selectedRef: number | null;
  copyText: string;
  copyMessage: string | null;
  onSelectProject: (projectId: string) => void;
  onSelectRef: (ref: number) => void;
  onChangeCopyText: (text: string) => void;
  onCopy: () => void;
}) {
  return (
    <>
      <section aria-labelledby="reply-context-heading" style={{ display: "grid", gap: "0.5rem" }}>
        <h2 id="reply-context-heading" style={{ margin: 0, fontSize: "1.1rem" }}>
          相手と案件
        </h2>
        <dl style={{ display: "grid", gridTemplateColumns: "max-content 1fr", gap: "0.25rem 1rem", margin: 0 }}>
          <dt>クライアント</dt>
          <dd style={{ margin: 0 }} data-testid="reply-client">
            {draft.client.name}
          </dd>
          <dt>相手</dt>
          <dd style={{ margin: 0 }} data-testid="reply-contact">
            {draft.contact.name}
            {draft.contact.title && `（${draft.contact.title}）`}
          </dd>
          <dt>案件</dt>
          <dd style={{ margin: 0 }} data-testid="reply-project">
            {draft.project.name}
            {draft.project.summary && <div style={{ color: "#555" }}>{draft.project.summary}</div>}
          </dd>
        </dl>
        {draft.projectCandidates.length >= 2 && (
          <div style={fieldStyle}>
            <label htmlFor="reply-project-select">案件を選び直す</label>
            <select
              id="reply-project-select"
              value={draft.project.id ?? ""}
              disabled={pending}
              onChange={(event) => onSelectProject(event.target.value)}
            >
              {draft.projectCandidates.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </section>

      <section aria-labelledby="reply-sources-heading" style={{ display: "grid", gap: "0.5rem" }}>
        <h2 id="reply-sources-heading" style={{ margin: 0, fontSize: "1.1rem" }}>
          この返信で参照したソース
        </h2>
        {draft.sources.length === 0 ? (
          <p style={{ margin: 0 }}>参照したソースはありません</p>
        ) : (
          <ol aria-labelledby="reply-sources-heading" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {draft.sources.map((source) => {
              const selected = source.ref === selectedRef;
              return (
                <li
                  key={source.ref}
                  id={`reply-source-${source.ref}`}
                  aria-current={selected ? "true" : undefined}
                  style={{
                    padding: "0.5rem",
                    marginBottom: "0.5rem",
                    border: selected ? "2px solid #1a73e8" : "1px solid #ddd",
                    background: selected ? "#e8f0fe" : "transparent",
                    borderRadius: "4px",
                  }}
                >
                  <div>
                    {refLabel(source.ref)}{" "}
                    {source.kind ? `${SOURCE_KIND_LABELS[source.kind]}・${source.name}` : source.name}
                  </div>
                  <blockquote style={{ margin: "0.25rem 0 0 1rem" }}>{source.quote}</blockquote>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section aria-labelledby="reply-draft-heading" style={{ display: "grid", gap: "0.5rem" }}>
        <h2 id="reply-draft-heading" style={{ margin: 0, fontSize: "1.1rem" }}>
          返信案
        </h2>
        <div
          data-testid="reply-segments"
          style={{ whiteSpace: "pre-wrap", border: "1px solid #ddd", padding: "0.5rem" }}
        >
          {draft.segments.map((segment, index) => {
            // 番号は文の末尾の改行より前に置く
            const body = segment.text.trimEnd();
            const trailing = segment.text.slice(body.length);
            return (
              // 同じ文が繰り返されることもあり、生成のたびに配列ごと置き換わるので位置をキーにする
              // biome-ignore lint/suspicious/noArrayIndexKey: 上のとおり
              <span key={index}>
                {body}
                {segment.refs.map((ref) => (
                  <button
                    key={ref}
                    type="button"
                    aria-label={`ソース${refLabel(ref)}を表示`}
                    aria-pressed={ref === selectedRef}
                    onClick={() => onSelectRef(ref)}
                    style={{ border: "none", background: "none", padding: 0, color: "#1a73e8", cursor: "pointer" }}
                  >
                    {refLabel(ref)}
                  </button>
                ))}
                {trailing}
              </span>
            );
          })}
        </div>
        <div style={fieldStyle}>
          <label htmlFor="reply-copy-text">コピーする文</label>
          <textarea
            id="reply-copy-text"
            rows={8}
            value={copyText}
            onChange={(event) => onChangeCopyText(event.target.value)}
          />
        </div>
        <div>
          <button type="button" onClick={onCopy} disabled={copyText === ""}>
            コピー
          </button>
        </div>
        {copyMessage && (
          <p role="status" style={{ margin: 0 }}>
            {copyMessage}
          </p>
        )}
      </section>
    </>
  );
}

"use client";

import { type FormEvent, type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { checkCanAdd, nextPasteName } from "@/features/reply-draft/attachments/add";
import { ATTACHMENT_DEFAULT_KIND, ATTACHMENT_MESSAGES } from "@/features/reply-draft/attachments/schema";
import type { AttachmentDraft, AttachmentInputPayload } from "@/features/reply-draft/attachments/types";
import { shouldLoadClipboard } from "@/features/reply-draft/clipboard";
import { detectKeyboardPlatform, isGenerateShortcut, type KeyboardPlatform } from "@/features/reply-draft/keyboard";
import {
  generateReplyDraftInputSchema,
  PROVISIONAL_REPLY_LABELS,
  type ProjectScope,
} from "@/features/reply-draft/schema";
import type {
  GenerateReplyDraftFieldErrors,
  NumberedSegment,
  ProjectChoice,
  ReplyDraftView,
} from "@/features/reply-draft/types";
import { cn } from "@/lib/utils";
import { generateReplyDraft, recordReplyCopy } from "./actions";
import {
  AttachmentsPanel,
  attachmentNameError,
  countAttachments,
  readAttachmentFile,
  readyAttachmentInputs,
} from "./attachments-panel";
import {
  ATTACHED_SOURCE_LABEL,
  COPIED_MESSAGE,
  COPY_FAILED_MESSAGE,
  FAILURE_MESSAGES,
  refLabel,
  SOURCE_KIND_LABELS,
  sourcePageLabel,
} from "./messages";

// 返信画面の本体（docs/designdoc/reply-draft.md の「画面」「デスクトップアプリと画面の取り決め」、
// 仮の案件は docs/designdoc/provisional-reply.md の「画面」、追加した参考資料は docs/designdoc/reply-attachments.md の「画面」）。
// `window.bellup` があるときだけデスクトップの機能を使い、なければブラウザーとして動く。

type Failure = keyof typeof FAILURE_MESSAGES;

const errorClass = "text-sm text-destructive";
const fieldClass = "grid gap-2";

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
  /** この返信で追加した資料（docs/designdoc/reply-attachments.md の「追加した資料は画面が持ち…」） */
  const [attachments, setAttachments] = useState<AttachmentDraft[]>([]);
  /** 次の返信で参考資料の欄（貼り付ける欄・理由）を作り直すためのキー */
  const [attachmentsKey, setAttachmentsKey] = useState(0);

  const instructionRef = useRef<HTMLTextAreaElement>(null);
  const targetTextRef = useRef(targetText);
  targetTextRef.current = targetText;
  /** bellup が最後にコピーした返信案。貼り戻したあと開き直しても、返信案が返信対象に入らないように */
  const lastCopiedRef = useRef<string | null>(null);
  const pendingRef = useRef(false);
  /** この返信で貼り付けを追加した回数（外したものも数える）。「貼り付けた会話 N」の N に使う */
  const pasteCountRef = useRef(0);
  /** 画面の中だけで使う資料の id */
  const nextAttachmentIdRef = useRef(1);
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;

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
          // 新しい返信対象では、前の返信で追加した資料を出さない（同じ文のまま開き直したときは残す）
          setAttachments([]);
          setAttachmentsKey((key) => key + 1);
          pasteCountRef.current = 0;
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

  function newAttachmentId(): string {
    const id = nextAttachmentIdRef.current;
    nextAttachmentIdRef.current += 1;
    return String(id);
  }

  function addPastedAttachment(text: string) {
    if (checkCanAdd(countAttachments(attachmentsRef.current)) !== null) return;
    const name = nextPasteName(pasteCountRef.current);
    pasteCountRef.current += 1;
    const input: AttachmentInputPayload = {
      method: "paste",
      kind: ATTACHMENT_DEFAULT_KIND.paste,
      name,
      body: text,
      pageOffsets: [],
    };
    setAttachments((current) => [...current, { id: newAttachmentId(), status: "ready", input }]);
  }

  async function addFileAttachment(file: File) {
    if (checkCanAdd(countAttachments(attachmentsRef.current)) !== null) return;
    const id = newAttachmentId();
    setAttachments((current) => [...current, { id, status: "extracting", fileName: file.name }]);
    let next: AttachmentDraft;
    try {
      const result = await readAttachmentFile(file);
      next = result.ok
        ? { id, status: "ready", input: result.input }
        : { id, status: "failed", fileName: file.name, message: result.message };
    } catch (error) {
      console.error(error);
      next = { id, status: "failed", fileName: file.name, message: ATTACHMENT_MESSAGES.unreadable };
    }
    // 読み取り中に次の返信に移ったり外したりしたら、その行はもうないので何もしない
    setAttachments((current) => current.map((attachment) => (attachment.id === id ? next : attachment)));
  }

  function changeAttachment(id: string, patch: Partial<Pick<AttachmentInputPayload, "kind" | "name">>) {
    setAttachments((current) =>
      current.map((attachment) =>
        attachment.id === id && attachment.status === "ready"
          ? { ...attachment, input: { ...attachment.input, ...patch } }
          : attachment,
      ),
    );
  }

  function removeAttachment(id: string) {
    setAttachments((current) => current.filter((attachment) => attachment.id !== id));
  }

  /** `projectId` は選び直したときだけ。`projectScope` は「案件を選び直す」が `contact`、「既存の案件を選ぶ」が `organization` */
  async function generate(projectId?: string, projectScope?: ProjectScope) {
    if (pendingRef.current) return;
    // 名前が空の資料があれば、直すまで生成しない（理由は名前の欄の下に出ている）
    if (attachments.some((attachment) => attachment.status === "ready" && attachmentNameError(attachment.input.name)))
      return;
    const input = {
      targetText,
      instruction,
      ...(projectId ? { projectId, projectScope } : {}),
      // 外していない（追加済みの）資料をすべて送る。読み取り中・追加できなかった行は送らない
      attachments: readyAttachmentInputs(attachments),
    };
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
    <main className="mx-auto grid w-full max-w-3xl gap-4 px-4 py-4 sm:gap-6 sm:py-6">
      <h1 className="text-2xl font-semibold tracking-tight">返信案</h1>

      <Card className="gap-4 py-4 sm:py-6">
        <CardContent className="px-4 sm:px-6">
          <form onSubmit={onSubmit} className="grid gap-4" noValidate>
            <div className={fieldClass}>
              <Label htmlFor="reply-target-text">返信対象</Label>
              <Textarea
                id="reply-target-text"
                name="targetText"
                rows={8}
                className="field-sizing-fixed max-h-[50vh] min-h-32"
                value={targetText}
                onChange={(event) => setTargetText(event.target.value)}
                onKeyDown={onShortcut}
                aria-invalid={fieldErrors.targetText ? true : undefined}
                aria-describedby={fieldErrors.targetText ? "targetText-error" : undefined}
              />
              {fieldErrors.targetText && (
                <p id="targetText-error" role="alert" className={errorClass}>
                  {fieldErrors.targetText[0]}
                </p>
              )}
            </div>

            <div className={fieldClass}>
              <Label htmlFor="reply-instruction">返信の指示（任意）</Label>
              <Textarea
                id="reply-instruction"
                ref={instructionRef}
                name="instruction"
                rows={2}
                className="field-sizing-fixed min-h-16"
                value={instruction}
                onChange={(event) => setInstruction(event.target.value)}
                onKeyDown={onShortcut}
                aria-invalid={fieldErrors.instruction ? true : undefined}
                aria-describedby={fieldErrors.instruction ? "instruction-error" : undefined}
              />
              {fieldErrors.instruction && (
                <p id="instruction-error" role="alert" className={errorClass}>
                  {fieldErrors.instruction[0]}
                </p>
              )}
            </div>

            <AttachmentsPanel
              key={attachmentsKey}
              attachments={attachments}
              pending={pending}
              onAddPaste={addPastedAttachment}
              onAddFile={(file) => void addFileAttachment(file)}
              onChange={changeAttachment}
              onRemove={removeAttachment}
            />

            <div>
              <Button type="submit" disabled={pending} className="w-full sm:w-auto">
                {pending ? "生成中…" : `返信案を生成（${shortcutLabel}）`}
              </Button>
            </div>
            {failure && (
              <Alert variant="destructive">
                <AlertDescription>{FAILURE_MESSAGES[failure]}</AlertDescription>
              </Alert>
            )}
          </form>
        </CardContent>
      </Card>

      {draft && (
        <ReplyDraftResult
          draft={draft}
          pending={pending}
          selectedRef={selectedRef}
          copyText={copyText}
          copyMessage={copyMessage}
          onSelectProject={(projectId) => void generate(projectId, "contact")}
          onChooseExistingProject={(projectId) => void generate(projectId, "organization")}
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
  onChooseExistingProject,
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
  onChooseExistingProject: (projectId: string) => void;
  onSelectRef: (ref: number) => void;
  onChangeCopyText: (text: string) => void;
  onCopy: () => void;
}) {
  const provisional = draft.matchStatus === "provisional" ? draft.provisional : null;
  const inferred = draft.contact.status === "inferred";

  return (
    <>
      {provisional && (
        // 利用者への理由ではないので Alert（role="alert"）は使わない
        <p
          data-testid="reply-provisional-notice"
          className="rounded-lg border border-primary/40 bg-accent px-4 py-3 text-sm font-medium text-accent-foreground"
        >
          {PROVISIONAL_REPLY_LABELS.noRegisteredProject}
        </p>
      )}
      <Card className="gap-4 py-4 sm:py-6">
        <section aria-labelledby="reply-context-heading" className="grid gap-4">
          <CardHeader className="px-4 sm:px-6">
            <CardTitle>
              <h2 id="reply-context-heading" className="text-base">
                相手と案件
              </h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 px-4 sm:px-6">
            <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">クライアント</dt>
              <dd data-testid="reply-client">
                {draft.client.status === "inferred" ? <InferredValue value={draft.client.name} /> : draft.client.name}
              </dd>
              <dt className="text-muted-foreground">相手</dt>
              <dd data-testid="reply-contact">
                {inferred ? (
                  <InferredValue value={draft.contact.name} />
                ) : (
                  <>
                    {draft.contact.name}
                    {draft.contact.title && `（${draft.contact.title}）`}
                  </>
                )}
              </dd>
              {inferred && (
                <>
                  <dt className="text-muted-foreground">立場</dt>
                  <dd data-testid="reply-contact-title">
                    <InferredValue value={draft.contact.title} />
                  </dd>
                </>
              )}
              <dt className="text-muted-foreground">案件</dt>
              <dd data-testid="reply-project" className="grid gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  {draft.project.name}
                  {provisional && <ProvisionalBadge />}
                </span>
                {draft.project.summary && (
                  <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
                    {draft.project.summary}
                    {provisional && <ProvisionalBadge />}
                  </span>
                )}
              </dd>
            </dl>
            {provisional && (
              <ProvisionalDetails provisional={provisional} selectedRef={selectedRef} onSelectRef={onSelectRef} />
            )}
            {provisional && draft.projectChoices.length > 0 && (
              <ExistingProjectSelect
                choices={draft.projectChoices}
                pending={pending}
                onChoose={onChooseExistingProject}
              />
            )}
            {draft.projectCandidates.length >= 2 && (
              <div className={fieldClass}>
                <Label htmlFor="reply-project-select">案件を選び直す</Label>
                <NativeSelect
                  id="reply-project-select"
                  value={draft.project.id ?? ""}
                  disabled={pending}
                  onChange={(event) => onSelectProject(event.target.value)}
                >
                  {draft.projectCandidates.map((project) => (
                    <NativeSelectOption key={project.id} value={project.id}>
                      {project.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
            )}
          </CardContent>
        </section>
      </Card>

      <Card className="gap-4 py-4 sm:py-6">
        <section aria-labelledby="reply-sources-heading" className="grid gap-4">
          <CardHeader className="px-4 sm:px-6">
            <CardTitle>
              <h2 id="reply-sources-heading" className="text-base">
                この返信で参照したソース
              </h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 sm:px-6">
            {draft.sources.length === 0 ? (
              <p className="text-sm text-muted-foreground">参照したソースはありません</p>
            ) : (
              <ol aria-labelledby="reply-sources-heading" className="grid gap-2">
                {draft.sources.map((source) => {
                  const selected = source.ref === selectedRef;
                  return (
                    <li
                      key={source.ref}
                      id={`reply-source-${source.ref}`}
                      aria-current={selected ? "true" : undefined}
                      className={cn(
                        "scroll-mt-4 rounded-md border p-3 text-sm transition-colors",
                        selected && "border-primary bg-accent ring-2 ring-ring/50",
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-2 font-medium">
                        <span>
                          {refLabel(source.ref)}{" "}
                          {/* 返信対象・指示は種類の代わりに「返信対象」「返信の指示」と表示する */}
                          {source.kind ? `${SOURCE_KIND_LABELS[source.kind]}・${source.name}` : source.name}
                          {/* 追加した PDF からの引用は「名前・N ページ」 */}
                          {source.attachment?.page != null && `・${sourcePageLabel(source.attachment.page)}`}
                        </span>
                        {source.attachment && <Badge variant="outline">{ATTACHED_SOURCE_LABEL}</Badge>}
                      </div>
                      <blockquote className="mt-2 border-l-2 pl-3 whitespace-pre-wrap text-muted-foreground">
                        {source.quote}
                      </blockquote>
                    </li>
                  );
                })}
              </ol>
            )}
          </CardContent>
        </section>
      </Card>

      <Card className="gap-4 py-4 sm:py-6">
        <section aria-labelledby="reply-draft-heading" className="grid gap-4">
          <CardHeader className="px-4 sm:px-6">
            <CardTitle>
              <h2 id="reply-draft-heading" className="text-base">
                返信案
              </h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 px-4 sm:px-6">
            <div
              data-testid="reply-segments"
              className="rounded-md border bg-muted/40 p-3 text-sm leading-relaxed whitespace-pre-wrap"
            >
              {draft.segments.map((segment, index) => (
                // 同じ文が繰り返されることもあり、生成のたびに配列ごと置き換わるので位置をキーにする
                // biome-ignore lint/suspicious/noArrayIndexKey: 上のとおり
                <SegmentWithRefs key={index} segment={segment} selectedRef={selectedRef} onSelectRef={onSelectRef} />
              ))}
            </div>
            <div className={fieldClass}>
              <Label htmlFor="reply-copy-text">コピーする文</Label>
              <Textarea
                id="reply-copy-text"
                rows={8}
                className="field-sizing-fixed max-h-[50vh] min-h-32"
                value={copyText}
                onChange={(event) => onChangeCopyText(event.target.value)}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" onClick={onCopy} disabled={copyText === ""}>
                コピー
              </Button>
              {copyMessage && (
                <p role="status" className="text-sm text-muted-foreground">
                  {copyMessage}
                </p>
              )}
            </div>
          </CardContent>
        </section>
      </Card>
    </>
  );
}

/** 文と、その文の根拠の ①② のボタン。番号は文の末尾の改行より前に置く */
function SegmentWithRefs({
  segment,
  selectedRef,
  onSelectRef,
}: {
  segment: NumberedSegment;
  selectedRef: number | null;
  onSelectRef: (ref: number) => void;
}) {
  const body = segment.text.trimEnd();
  const trailing = segment.text.slice(body.length);
  return (
    <span>
      {body}
      {segment.refs.map((ref) => (
        <button
          key={ref}
          type="button"
          aria-label={`ソース${refLabel(ref)}を表示`}
          aria-pressed={ref === selectedRef}
          onClick={() => onSelectRef(ref)}
          className="mx-0.5 cursor-pointer rounded-sm px-0.5 font-medium text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
        >
          {refLabel(ref)}
        </button>
      ))}
      {trailing}
    </span>
  );
}

function ProvisionalBadge() {
  return <Badge variant="secondary">{PROVISIONAL_REPLY_LABELS.provisional}</Badge>;
}

/** AI が推測した値。読み取れなければ「不明」。この画面では直せない（登録は #25・#30） */
function InferredValue({ value }: { value: string | null }) {
  if (value === null) return <Badge variant="outline">{PROVISIONAL_REPLY_LABELS.unknown}</Badge>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {value}
      <Badge variant="outline">{PROVISIONAL_REPLY_LABELS.inferred}</Badge>
    </span>
  );
}

/** 仮の案件の「分かっていること」（各項目に ①②）と「確認待ち」 */
function ProvisionalDetails({
  provisional,
  selectedRef,
  onSelectRef,
}: {
  provisional: NonNullable<ReplyDraftView["provisional"]>;
  selectedRef: number | null;
  onSelectRef: (ref: number) => void;
}) {
  return (
    <>
      <Separator />
      <div className="grid gap-4 text-sm sm:grid-cols-2">
        <section aria-labelledby="reply-known-heading" className="grid content-start gap-2">
          <h3 id="reply-known-heading" className="font-medium">
            {PROVISIONAL_REPLY_LABELS.known}
          </h3>
          <ul aria-labelledby="reply-known-heading" className="grid list-disc gap-1 pl-5">
            {provisional.known.map((item, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 生成のたびに配列ごと置き換わる
              <li key={index}>
                <SegmentWithRefs segment={item} selectedRef={selectedRef} onSelectRef={onSelectRef} />
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="reply-pending-heading" className="grid content-start gap-2">
          <h3 id="reply-pending-heading" className="font-medium">
            {PROVISIONAL_REPLY_LABELS.pending}
          </h3>
          {provisional.pending.length === 0 ? (
            <p className="text-muted-foreground">なし</p>
          ) : (
            <ul aria-labelledby="reply-pending-heading" className="grid list-disc gap-1 pl-5">
              {provisional.pending.map((item, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 生成のたびに配列ごと置き換わる
                <li key={index}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

/** 「既存の案件を選ぶ」。組織のすべての案件をクライアントごとにまとめて出し、選ぶとその案件で作り直す */
function ExistingProjectSelect({
  choices,
  pending,
  onChoose,
}: {
  choices: ProjectChoice[];
  pending: boolean;
  onChoose: (projectId: string) => void;
}) {
  // 候補はクライアント名・案件名の順に並んでいる（loadProjectChoices）
  const groups: { clientName: string; projects: ProjectChoice[] }[] = [];
  for (const choice of choices) {
    const last = groups.at(-1);
    if (last && last.clientName === choice.clientName) last.projects.push(choice);
    else groups.push({ clientName: choice.clientName, projects: [choice] });
  }

  return (
    <div className={fieldClass}>
      <Label htmlFor="reply-existing-project-select">{PROVISIONAL_REPLY_LABELS.chooseExistingProject}</Label>
      <NativeSelect
        id="reply-existing-project-select"
        value=""
        disabled={pending}
        onChange={(event) => {
          if (event.target.value) onChoose(event.target.value);
        }}
      >
        <NativeSelectOption value="" disabled>
          案件を選んでください
        </NativeSelectOption>
        {groups.map((group) => (
          <NativeSelectOptGroup key={group.clientName} label={group.clientName}>
            {group.projects.map((project) => (
              <NativeSelectOption key={project.id} value={project.id}>
                {project.name}
              </NativeSelectOption>
            ))}
          </NativeSelectOptGroup>
        ))}
      </NativeSelect>
    </div>
  );
}

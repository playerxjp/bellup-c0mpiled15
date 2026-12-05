import { containsDateOrAmount } from "./citations";
import { INSTRUCTION_SOURCE_ID, type ModelOutput, REPLY_TARGET_SOURCE_ID } from "./schema";
import type { NumberedSegment, NumberedSource } from "./types";

// 仮の案件の出力の検証と ①② の番号付け（docs/designdoc/provisional-reply.md の「サーバーでの検証（仮の案件）」）。

/** 仮の案件で引用できるもの（返信対象と、空でない指示） */
export type ProvisionalSource = {
  id: typeof REPLY_TARGET_SOURCE_ID | typeof INSTRUCTION_SOURCE_ID;
  origin: "reply_target" | "instruction";
  /** 「返信対象」「返信の指示」 */
  name: string;
  body: string;
};

export type ProvisionalOutputInvalidReason =
  /** `provisional` が null、または `projectName` が空 */
  | "missing_provisional"
  /** `citations[].sourceId` が `reply_target`・`instruction`（指示が空なら `reply_target` だけ）でない */
  | "unknown_source"
  /** `quote` が返信対象・指示の部分文字列でない（前後の空白だけ除いて完全一致） */
  | "quote_not_found"
  /** `segments[].citationIds`・`known[].citationIds` が `citations` にない */
  | "unknown_citation"
  /** `known` の項目に根拠がない */
  | "unsupported_known"
  /** 日付・金額のパターンを含む文に根拠がない */
  | "unsupported_fact"
  /** 確定の言い方を含む文が、指示の引用を根拠に持たない */
  | "unsupported_commitment";

export type ProvisionalOutputValidation = { ok: true } | { ok: false; reason: ProvisionalOutputInvalidReason };

/**
 * 確定の言い方（「参加します」`I will attend` など）。狭い一覧に保ち、取りこぼしは確認用スクリプトで見る。
 * 全角の文字は NFKC でそろえてから調べる
 */
export const COMMITMENT_PATTERNS: readonly RegExp[] = [
  /参加します/,
  /出席します/,
  /引き受けます/,
  /お引き受けします/,
  /確定します/,
  /\bI will attend\b/i,
  /\bI'll attend\b/i,
  /\bI confirm\b/i,
  /\bI will join\b/i,
  /\bI'll be there\b/i,
  /\bI accept\b/i,
];

/** 「この返信で参照したソース」に出す返信対象・指示の名前 */
export const PROVISIONAL_SOURCE_NAMES = {
  reply_target: "返信対象",
  instruction: "返信の指示",
} as const;

/** 返信対象と指示を、仮の案件で引用できるソースにする。指示が空（空白だけを含む）なら返信対象だけ */
export function buildProvisionalSources(targetText: string, instruction: string): ProvisionalSource[] {
  const sources: ProvisionalSource[] = [
    {
      id: REPLY_TARGET_SOURCE_ID,
      origin: "reply_target",
      name: PROVISIONAL_SOURCE_NAMES.reply_target,
      body: targetText,
    },
  ];
  const trimmedInstruction = instruction.trim();
  if (trimmedInstruction !== "") {
    sources.push({
      id: INSTRUCTION_SOURCE_ID,
      origin: "instruction",
      name: PROVISIONAL_SOURCE_NAMES.instruction,
      body: trimmedInstruction,
    });
  }
  return sources;
}

/** 同じ id の引用が複数あれば最初のもの（`numberCitations` と同じ） */
function citationsById(citations: ModelOutput["citations"]): Map<string, ModelOutput["citations"][number]> {
  const byId = new Map<string, ModelOutput["citations"][number]>();
  for (const citation of citations) {
    if (!byId.has(citation.id)) byId.set(citation.id, citation);
  }
  return byId;
}

/** `projectId` が null の出力をサーバーで検証する。1 つでも満たさなければ生成の失敗として扱う */
export function validateProvisionalOutput(
  output: ModelOutput,
  context: { targetText: string; instruction: string },
): ProvisionalOutputValidation {
  const provisional = output.provisional;
  if (!provisional || provisional.projectName.trim() === "") return { ok: false, reason: "missing_provisional" };

  const sources = new Map(
    buildProvisionalSources(context.targetText, context.instruction).map((source) => [source.id, source]),
  );
  for (const citation of output.citations) {
    const source = sources.get(citation.sourceId as ProvisionalSource["id"]);
    if (!source) return { ok: false, reason: "unknown_source" };
    const quote = citation.quote.trim();
    if (quote === "" || !source.body.includes(quote)) return { ok: false, reason: "quote_not_found" };
  }

  const citationIds = new Set(output.citations.map((citation) => citation.id));
  for (const item of [...output.segments, ...provisional.known]) {
    if (item.citationIds.some((id) => !citationIds.has(id))) return { ok: false, reason: "unknown_citation" };
  }
  if (provisional.known.some((item) => item.citationIds.length === 0)) {
    return { ok: false, reason: "unsupported_known" };
  }

  for (const segment of output.segments) {
    if (segment.citationIds.length === 0 && containsDateOrAmount(segment.text)) {
      return { ok: false, reason: "unsupported_fact" };
    }
  }

  if (findUnsupportedCommitment(output.segments, output.citations)) {
    return { ok: false, reason: "unsupported_commitment" };
  }

  return { ok: true };
}

/** 文に確定の言い方が含まれるか。全角の文字は NFKC で、曲がったアポストロフィ（’）は ' にそろえる */
export function containsCommitment(text: string): boolean {
  const normalized = text.normalize("NFKC").replaceAll(/[\u2018\u2019]/g, "'");
  return COMMITMENT_PATTERNS.some((pattern) => pattern.test(normalized));
}

/** 確定の言い方を含み、指示の引用を根拠に持たない最初の文。なければ null */
export function findUnsupportedCommitment(
  segments: ModelOutput["segments"],
  citations: ModelOutput["citations"],
): ModelOutput["segments"][number] | null {
  const byId = citationsById(citations);
  for (const segment of segments) {
    if (!containsCommitment(segment.text)) continue;
    // 返信対象の引用（依頼文）は確定の根拠にならない
    const fromInstruction = segment.citationIds.some((id) => byId.get(id)?.sourceId === INSTRUCTION_SOURCE_ID);
    if (!fromInstruction) return segment;
  }
  return null;
}

/**
 * 返信案の中で初めて使われた順に、続けて「分かっていること」で初めて使われた順に ①②… の番号を振る。
 * どちらにも使われなかった引用は捨てる。`validateProvisionalOutput` を通った出力を渡す
 */
export function numberProvisionalCitations(
  output: ModelOutput,
  sources: ProvisionalSource[],
): { sources: NumberedSource[]; segments: NumberedSegment[]; known: NumberedSegment[] } {
  const citations = citationsById(output.citations);
  const sourcesById = new Map<string, ProvisionalSource>(sources.map((source) => [source.id, source]));

  const refs = new Map<string, number>();
  const numbered: NumberedSource[] = [];
  const numberItem = (item: { text: string; citationIds: string[] }): NumberedSegment => {
    const itemRefs: number[] = [];
    for (const citationId of item.citationIds) {
      let ref = refs.get(citationId);
      if (ref === undefined) {
        const citation = citations.get(citationId);
        const source = citation && sourcesById.get(citation.sourceId);
        if (!citation || !source) {
          throw new Error(`citation ${citationId} is not validated; call validateProvisionalOutput first`);
        }
        ref = numbered.length + 1;
        refs.set(citationId, ref);
        numbered.push({
          ref,
          origin: source.origin,
          sourceId: source.id,
          kind: null,
          name: source.name,
          quote: citation.quote.trim(),
        });
      }
      if (!itemRefs.includes(ref)) itemRefs.push(ref);
    }
    return { text: item.text, refs: itemRefs };
  };

  // 返信案を先に番号付けしてから「分かっていること」を番号付けする
  const segments = output.segments.map(numberItem);
  const known = (output.provisional?.known ?? []).map(numberItem);
  return { sources: numbered, segments, known };
}

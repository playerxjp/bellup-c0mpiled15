import type { ModelOutput } from "./schema";
import type { CandidateProject, CandidateSource, NumberedSegment, NumberedSource } from "./types";

// AI の出力の検証と ①② の番号付け（docs/designdoc/reply-draft.md の「AI」）。

export type ModelOutputInvalidReason =
  /** `projectId` が候補の案件にない */
  | "unknown_project"
  /** `citations[].sourceId` が選んだ案件の資料にない */
  | "unknown_source"
  /** `quote` が資料の本文の部分文字列でない（前後の空白だけ除いて完全一致） */
  | "quote_not_found"
  /** `segments[].citationIds` が `citations` にない */
  | "unknown_citation"
  /** 日付・金額のパターンを含む文に根拠がない */
  | "unsupported_fact";

export type ModelOutputValidation =
  | { ok: true; project: CandidateProject }
  | { ok: false; reason: ModelOutputInvalidReason };

const MONTH_NAMES =
  "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";

/**
 * 日付・金額とみなすパターン。全角の数字・記号は NFKC で半角にそろえてから調べる。
 * 例: `12月14日`・`2026年12月`・`12/14`・`2026-12-14`・`10,000円`・`100万円`・`¥10,000`・`$500`・`December 14`・`14 Dec`
 */
const FACT_PATTERNS: readonly RegExp[] = [
  /\d{1,2}\s*月\s*\d{1,2}\s*日/,
  /\d{1,2}\s*月(?:上旬|中旬|下旬|末|初め|頭)/,
  /\d{4}\s*年\s*\d{1,2}\s*月/,
  /\d{1,4}\/\d{1,2}(?:\/\d{1,4})?/,
  /\d{4}-\d{1,2}-\d{1,2}/,
  /\d[\d,]*(?:\.\d+)?\s*(?:円|万円|億円|ドル|ユーロ|yen|dollars?|USD|JPY|EUR)/i,
  /[¥$€£]\s*\d/,
  new RegExp(`\\b(?:${MONTH_NAMES})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b`, "i"),
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${MONTH_NAMES})\\b`, "i"),
];

/** 文に日付・金額のパターンが含まれるか */
export function containsDateOrAmount(text: string): boolean {
  const normalized = text.normalize("NFKC");
  return FACT_PATTERNS.some((pattern) => pattern.test(normalized));
}

/** AI の出力をサーバーで検証する。1 つでも満たさなければ生成の失敗として扱う */
export function validateModelOutput(output: ModelOutput, candidates: CandidateProject[]): ModelOutputValidation {
  const project = candidates.find((candidate) => candidate.id === output.projectId);
  if (!project) return { ok: false, reason: "unknown_project" };

  const sources = new Map(project.sources.map((source) => [source.id, source]));
  for (const citation of output.citations) {
    const source = sources.get(citation.sourceId);
    if (!source) return { ok: false, reason: "unknown_source" };
    const quote = citation.quote.trim();
    if (quote === "" || !source.body.includes(quote)) return { ok: false, reason: "quote_not_found" };
  }

  const citationIds = new Set(output.citations.map((citation) => citation.id));
  for (const segment of output.segments) {
    if (segment.citationIds.some((id) => !citationIds.has(id))) return { ok: false, reason: "unknown_citation" };
  }

  for (const segment of output.segments) {
    if (segment.citationIds.length === 0 && containsDateOrAmount(segment.text)) {
      return { ok: false, reason: "unsupported_fact" };
    }
  }

  return { ok: true, project };
}

/**
 * 返信案の中で初めて使われた順に ①②… の番号を振る。使われなかった引用は捨てる。
 * `validateModelOutput` を通った出力と、選んだ案件の資料を渡す。
 * 同じ id の引用が複数あれば最初のものを使う。
 */
export function numberCitations(
  output: ModelOutput,
  sources: CandidateSource[],
): { sources: NumberedSource[]; segments: NumberedSegment[] } {
  const citations = new Map<string, ModelOutput["citations"][number]>();
  for (const citation of output.citations) {
    if (!citations.has(citation.id)) citations.set(citation.id, citation);
  }
  const sourcesById = new Map(sources.map((source) => [source.id, source]));

  const refs = new Map<string, number>();
  const numbered: NumberedSource[] = [];
  const segments = output.segments.map((segment): NumberedSegment => {
    const segmentRefs: number[] = [];
    for (const citationId of segment.citationIds) {
      let ref = refs.get(citationId);
      if (ref === undefined) {
        const citation = citations.get(citationId);
        const source = citation && sourcesById.get(citation.sourceId);
        if (!citation || !source) {
          throw new Error(`citation ${citationId} is not validated; call validateModelOutput first`);
        }
        ref = numbered.length + 1;
        refs.set(citationId, ref);
        numbered.push({
          ref,
          origin: "source",
          sourceId: source.id,
          kind: source.kind,
          name: source.name,
          quote: citation.quote.trim(),
        });
      }
      if (!segmentRefs.includes(ref)) segmentRefs.push(ref);
    }
    return { text: segment.text, refs: segmentRefs };
  });

  return { sources: numbered, segments };
}

/** コピーする文（番号なし）。`segments[].text` をつないだもの */
export function toPlainText(segments: readonly { text: string }[]): string {
  return segments.map((segment) => segment.text).join("");
}

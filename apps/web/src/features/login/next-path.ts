/** `next` がないか受け付けないときの移動先（docs/designdoc/reply-draft.md「ログイン」）。 */
export const DEFAULT_NEXT_PATH = "/reply";

/**
 * ログイン後に移る先を決める。サイト内のパス（`/` で始まり `//` で始まらない）だけを受け付け、
 * ほかは `/reply` にする。`/\` もブラウザーは `//` と同じく別のホストとして扱うので受け付けない。
 */
export function resolveNextPath(value: string | string[] | undefined): string {
  if (typeof value !== "string") return DEFAULT_NEXT_PATH;
  if (!value.startsWith("/")) return DEFAULT_NEXT_PATH;
  if (value.startsWith("//") || value.startsWith("/\\")) return DEFAULT_NEXT_PATH;
  return value;
}

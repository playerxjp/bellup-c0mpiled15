#!/usr/bin/env bash
# PR 本文の「- 設計メモ:」の行が設計メモ（docs/designdoc/<feature>.md）を挙げていて、アプリのコードを変えているのに、
# その設計メモを変えていなければ失敗する。実装で前提が変わったまま設計メモが古くなるのを防ぐ（AGENTS.md）。
# 実装する PR は少なくとも設計メモの「状態」を更新するので、ずれがなくても設計メモは必ず変わる。
#
# 入力（環境変数）: PR_BODY、BASE_SHA、HEAD_SHA
set -euo pipefail

: "${BASE_SHA:?}" "${HEAD_SHA:?}"

# PR テンプレートの「- 設計メモ:」の行だけを見る（本文のほかの箇所で触れただけの設計メモは対象にしない）。
# HTML コメントの中の例は除く
docs=$(printf '%s\n' "${PR_BODY:-}" | tr -d '\r' | grep -E '^[[:space:]]*[-*][[:space:]]*設計メモ[:：]' | sed -E 's/<!--.*-->//g' \
  | grep -oE 'docs/designdoc/[A-Za-z0-9._-]+\.md' | grep -v '/_template\.md$' | sort -u || true)
if [ -z "$docs" ]; then
  echo "PR 本文に設計メモが挙げられていないので確認しない"
  exit 0
fi

changed=$(git diff --name-only "$BASE_SHA...$HEAD_SHA")
if ! printf '%s\n' "$changed" | grep -qE '^apps/'; then
  echo "apps/ を変えていないので確認しない"
  exit 0
fi

missing=0
for doc in $docs; do
  if ! printf '%s\n' "$changed" | grep -qxF "$doc"; then
    echo "::error file=$doc::$doc がこの PR で更新されていません。実装で変えた点を反映し、「状態」を更新してください"
    missing=1
  else
    echo "ok: $doc"
  fi
done
exit "$missing"

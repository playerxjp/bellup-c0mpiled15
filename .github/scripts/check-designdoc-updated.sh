#!/usr/bin/env bash
# PR 本文が設計メモ（docs/designdoc/<feature>.md）を挙げていて、アプリのコードを変えているのに、
# その設計メモを変えていなければ失敗する。実装で前提が変わったまま設計メモが古くなるのを防ぐ（AGENTS.md）。
# 実装する PR は少なくとも設計メモの「状態」を更新するので、ずれがなくても設計メモは必ず変わる。
#
# 入力（環境変数）: PR_BODY、BASE_SHA、HEAD_SHA
set -euo pipefail

: "${BASE_SHA:?}" "${HEAD_SHA:?}"

docs=$(printf '%s' "${PR_BODY:-}" | grep -oE 'docs/designdoc/[A-Za-z0-9._-]+\.md' | grep -v '/_template\.md$' | sort -u || true)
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

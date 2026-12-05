#!/usr/bin/env bash
# PR の最新コミットに対応する Vercel Preview のデプロイが成功するまで待ち、デプロイ固有の URL を出力する（bootstrap 6.1）。
# 別のコミットのデプロイは使わない。Vercel–Neon 連携は DB ブランチを作ったあとにデプロイし直すことがあるため、
# 同じコミットのデプロイが1つ失敗しても、ほかのデプロイが成功するのを待つ。時間切れは「確認不能」として失敗させる。
# 使い方: wait-for-vercel-preview.sh <commit-sha> [timeout-seconds]
set -euo pipefail

sha="$1"
timeout="${2:-900}"
deadline=$(( $(date +%s) + timeout ))
last=""

while [ "$(date +%s)" -lt "$deadline" ]; do
  ids=$(gh api "repos/${GITHUB_REPOSITORY}/deployments?sha=${sha}&per_page=20" \
    --jq '.[] | select(.environment | test("^Preview")) | .id')
  states=""
  for id in $ids; do
    status=$(gh api "repos/${GITHUB_REPOSITORY}/deployments/${id}/statuses?per_page=1" --jq '.[0] // {}')
    state=$(jq -r '.state // "pending"' <<<"$status")
    states="${states} ${id}:${state}"
    if [ "$state" = "success" ]; then
      jq -r '.environment_url // .target_url' <<<"$status"
      exit 0
    fi
  done
  if [ "$states" != "$last" ]; then
    echo "Preview deployments for ${sha}:${states:- (none yet)}" >&2
    last="$states"
  fi
  sleep 15
done

echo "Timed out waiting for a successful Vercel Preview of ${sha} (確認不能)" >&2
exit 1

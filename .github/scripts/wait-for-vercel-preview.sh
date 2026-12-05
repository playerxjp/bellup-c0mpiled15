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
  # Vercel が作った Preview のデプロイだけを見る（環境名は大文字小文字を区別しない）
  ids=$(gh api "repos/${GITHUB_REPOSITORY}/deployments?sha=${sha}&per_page=20" \
    --jq '.[] | select((.environment | test("^preview"; "i")) and .creator.login == "vercel[bot]") | .id')
  states=""
  for id in $ids; do
    # 後から別の Preview が成功すると、GitHub は前のデプロイを inactive にする。URL は使えるので、成功した記録があれば採用する
    statuses=$(gh api "repos/${GITHUB_REPOSITORY}/deployments/${id}/statuses?per_page=100")
    state=$(jq -r '.[0].state // "pending"' <<<"$statuses")
    states="${states} ${id}:${state}"
    url=$(jq -r '[.[] | select(.state == "success" and .creator.login == "vercel[bot]")][0] | (.environment_url // empty)' <<<"$statuses")
    if [ -n "$url" ]; then
      echo "$url"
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

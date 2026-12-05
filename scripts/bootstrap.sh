#!/usr/bin/env bash
# 新しいチェックアウトを開発できる状態にする共通手順（bootstrap 1.1・1.8）。
# Dev Container の postCreateCommand と Claude Code on the web のセットアップから呼ぶ。
set -euo pipefail
cd "$(dirname "$0")/.."

mise trust
mise install
mise exec -- pnpm install --frozen-lockfile
mise exec -- lefthook install
mise exec -- pnpm setup:dev

#!/usr/bin/env bash
# Claude Code on the web のクラウド環境のセットアップスクリプト（bootstrap 1.8）。
# 環境設定の「Setup script」に `bash scripts/claude-cloud-setup.sh` を指定する。
#
# ローカルの Compose は使えないため、DB は環境変数で渡す検証用 DB を使う。
#   DATABASE_URL / DATABASE_URL_UNPOOLED  クラウド側で使える開発・テスト用の PostgreSQL（本番・staging の値は渡さない）
#   SEED_USER_EMAIL / SEED_USER_PASSWORD  テストユーザー
# 未設定なら DB の準備を省き、単体テストと型チェック・ビルドだけができる状態にする。
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v mise >/dev/null 2>&1; then
  curl -fsSL https://mise.run | sh
  export PATH="$HOME/.local/bin:$HOME/.local/share/mise/shims:$PATH"
fi

mise trust
mise install
mise exec -- pnpm install --frozen-lockfile
mise exec -- lefthook install

if [ -n "${DATABASE_URL:-}" ]; then
  mise exec -- pnpm setup:dev
else
  echo "DATABASE_URL is not set: skipping database setup. Unit tests, typecheck and build are available."
  mise exec -- pnpm db:generate
fi

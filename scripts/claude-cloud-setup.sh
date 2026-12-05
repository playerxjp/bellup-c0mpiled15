#!/usr/bin/env bash
# Claude Code on the web のクラウド環境を準備する（bootstrap 1.8・5）。
# .claude/settings.json の SessionStart フックから、セッションの開始・再開のたびに呼ばれる。
# ローカルの Claude Code では何もしない（ローカルは scripts/bootstrap.sh を使う）。
#
# クラウド環境の既定のネットワーク（Limited、パッケージマネージャーを許可）で動くよう、既定で許可された接続先だけを使う。
#   mise は mise.run ではなく npm（registry.npmjs.org）から入れる。mise.run は既定で許可されていない（403）
#   ツールはアプリの開発に使う node・pnpm・lefthook だけを入れる。terraform は手元から apply しないため入れない
# ローカルの Compose は使えないため、DB は環境変数で渡す検証用 DB を使う。
#   DATABASE_URL / DATABASE_URL_UNPOOLED  クラウド側で使える開発・テスト用の PostgreSQL（本番・staging の値は渡さない）
#   SEED_USER_EMAIL / SEED_USER_PASSWORD  テストユーザー
# 未設定なら DB の準備を省き、単体テストと型チェック・ビルドだけができる状態にする。
#
# 標準出力は Claude の文脈に入るため、詳細はログファイルに書き、要約だけを出す。
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "$(dirname "$0")/.."
log="${TMPDIR:-/tmp}/claude-cloud-setup.log"
# npm から入れる mise の版。更新するときは公開から 1 日以上たった版を選ぶ（pnpm-workspace.yaml の minimumReleaseAge と同じ考え方）
MISE_NPM_VERSION="2026.12.3"
export PATH="$HOME/.local/bin:$HOME/.local/share/mise/shims:$PATH"

{
  if ! command -v mise >/dev/null 2>&1; then
    npm install --global --prefix "$HOME/.local" "@jdxcode/mise@${MISE_NPM_VERSION}"
  fi

  # 2 回目以降（再開時）は、入っているものを確かめるだけですぐ終わる
  mise trust --quiet
  mise install node pnpm lefthook
  mise exec -- pnpm install --frozen-lockfile
  mise exec -- lefthook install

  if [ -n "${DATABASE_URL:-}" ]; then
    mise exec -- pnpm setup:dev
  else
    mise exec -- pnpm db:generate
  fi
} >"$log" 2>&1 || {
  echo "Cloud setup failed. See $log" >&2
  tail -n 20 "$log" >&2
  exit 1
}

# 以後の Bash で mise が入れた node・pnpm を使えるようにする
if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
  echo "export PATH=\"$HOME/.local/bin:$HOME/.local/share/mise/shims:\$PATH\"" >>"$CLAUDE_ENV_FILE"
fi

if [ -n "${DATABASE_URL:-}" ]; then
  echo "Cloud setup done: tools, dependencies and the database are ready (log: $log)."
else
  echo "Cloud setup done: DATABASE_URL is not set, so only unit tests, typecheck and build are available (log: $log)."
fi

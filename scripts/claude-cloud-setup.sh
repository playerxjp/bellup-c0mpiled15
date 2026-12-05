#!/usr/bin/env bash
# Claude Code on the web のクラウド環境を準備する（bootstrap 1.8・5）。
# .claude/settings.json の SessionStart フックから、セッションの開始・再開のたびに呼ばれる。
# ローカルの Claude Code では何もしない（ローカルは scripts/bootstrap.sh を使う）。
#
# クラウド環境の既定のネットワーク（Limited、パッケージマネージャーを許可）で動くよう、既定で許可された接続先だけを使う。
#   mise は mise.run ではなく npm（registry.npmjs.org）から入れる。mise.run は既定で許可されていない（403）
#   mise で入れるのは node だけ。pnpm・lefthook は mise の aqua バックエンドが GitHub API（403）と
#   mise-versions.jdx.dev（接続不可）を使うため、mise.toml と同じ版を npm から入れ、MISE_DISABLE_TOOLS で mise の管理から外す
#   terraform は手元から apply しないため入れない
# ローカルの Compose（Docker デーモン）は使えないため、DB は次の順で決める。
#   1. 環境変数 DATABASE_URL / DATABASE_URL_UNPOOLED（クラウド側で使える開発・テスト用の PostgreSQL。本番・staging の値は渡さない）
#   2. コンテナに入っている PostgreSQL を起動し、.env.example と同じ接続先（localhost:5432/app）で使う
#   3. どちらもなければ DB の準備を省き、単体テストと型チェック・ビルドだけができる状態にする
# E2E 用の Chromium はダウンロードできない（cdn.playwright.dev が許可されていない）ため、
# コンテナに入っている /opt/pw-browsers の Chromium を、プロジェクトの Playwright が求める版として参照させる。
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
LOCAL_DB_URL="postgresql://postgres:postgres@localhost:5432/app"
PW_BROWSERS="$HOME/.cache/ms-playwright"
export PATH="$HOME/.local/bin:$HOME/.local/share/mise/shims:$PATH"
export MISE_DISABLE_TOOLS="pnpm,lefthook,terraform"

# 以後の Bash に引き継ぐ環境変数
env_lines=(
  "export PATH=\"$HOME/.local/bin:$HOME/.local/share/mise/shims:\$PATH\""
  "export MISE_DISABLE_TOOLS=\"$MISE_DISABLE_TOOLS\""
)
db_mode="none"

{
  if ! command -v mise >/dev/null 2>&1; then
    npm install --global --prefix "$HOME/.local" "@jdxcode/mise@${MISE_NPM_VERSION}"
  fi

  # 2 回目以降（再開時）は、入っているものを確かめるだけですぐ終わる
  mise trust --quiet
  mise install node
  pnpm_version="$(mise config get -f mise.toml tools.pnpm)"
  lefthook_version="$(mise config get -f mise.toml tools.lefthook)"
  if [ "$(pnpm --version 2>/dev/null || true)" != "$pnpm_version" ] ||
    [ "$(lefthook version 2>/dev/null || true)" != "$lefthook_version" ]; then
    mise exec -- npm install --global --prefix "$HOME/.local" "pnpm@${pnpm_version}" "lefthook@${lefthook_version}"
  fi

  mise exec -- pnpm install --frozen-lockfile
  mise exec -- lefthook install

  if [ -n "${DATABASE_URL:-}" ]; then
    db_mode="env"
  elif command -v pg_lsclusters >/dev/null 2>&1 && [ -n "$(pg_lsclusters -h 2>/dev/null)" ]; then
    read -r pg_version pg_cluster _ < <(pg_lsclusters -h | head -n 1)
    pg_ctlcluster "$pg_version" "$pg_cluster" start || true
    su postgres -c "psql -qc \"ALTER USER postgres PASSWORD 'postgres';\""
    su postgres -c "psql -tAc \"SELECT 1 FROM pg_database WHERE datname = 'app'\"" | grep -q 1 ||
      su postgres -c "createdb app"
    export DATABASE_URL="$LOCAL_DB_URL" DATABASE_URL_UNPOOLED="$LOCAL_DB_URL"
    db_mode="local"
  fi

  if [ "$db_mode" != "none" ]; then
    # apps/web/.env がなければ .env.example から作る（setup-dev.sh）
    mise exec -- pnpm setup:dev
  else
    # prisma.config.ts は DATABASE_URL_UNPOOLED を必須にするため、generate だけでも .env を用意する
    [ -f apps/web/.env ] || cp .env.example apps/web/.env
    mise exec -- pnpm db:generate
  fi

  # プロジェクトの Playwright が求める版の名前で、コンテナの Chromium を参照させる
  if [ -d /opt/pw-browsers ]; then
    mkdir -p "$PW_BROWSERS"
    mise exec -- node -e '
      const { readFileSync } = require("node:fs");
      const { dirname, join } = require("node:path");
      const core = require.resolve("playwright-core/package.json", { paths: [require.resolve("@playwright/test")] });
      const { browsers } = JSON.parse(readFileSync(join(dirname(core), "browsers.json"), "utf8"));
      for (const b of browsers) console.log(b.name.replaceAll("-", "_"), b.revision);
    ' | while read -r name revision; do
      installed="$(find /opt/pw-browsers -maxdepth 1 -name "${name}-*" | sort -V | tail -n 1)"
      if [ -n "$installed" ] && [ ! -e "$PW_BROWSERS/${name}-${revision}" ]; then
        ln -s "$installed" "$PW_BROWSERS/${name}-${revision}"
      fi
    done
  fi
} >"$log" 2>&1 || {
  echo "Cloud setup failed. See $log" >&2
  tail -n 20 "$log" >&2
  exit 1
}

if [ -d "$PW_BROWSERS" ]; then
  env_lines+=("export PLAYWRIGHT_BROWSERS_PATH=\"$PW_BROWSERS\"")
fi
if [ "$db_mode" = "local" ]; then
  # コンテナ内だけの開発用 DB とテストユーザー（.env.example のサンプル値）。E2E の @seed テストにも使う
  env_lines+=(
    "export DATABASE_URL=\"$LOCAL_DB_URL\""
    "export DATABASE_URL_UNPOOLED=\"$LOCAL_DB_URL\""
    "export SEED_USER_EMAIL=\"$(sed -n 's/^SEED_USER_EMAIL=//p' apps/web/.env)\""
    "export SEED_USER_PASSWORD=\"$(sed -n 's/^SEED_USER_PASSWORD=//p' apps/web/.env)\""
  )
fi
if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
  printf '%s\n' "${env_lines[@]}" >>"$CLAUDE_ENV_FILE"
fi

case "$db_mode" in
  env) echo "Cloud setup done: tools, dependencies and the database from DATABASE_URL are ready (log: $log)." ;;
  local) echo "Cloud setup done: tools, dependencies and a local PostgreSQL ($LOCAL_DB_URL) are ready (log: $log)." ;;
  none) echo "Cloud setup done: no database is available, so only unit tests, typecheck and build are available (log: $log)." ;;
esac

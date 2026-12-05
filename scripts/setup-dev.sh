#!/usr/bin/env bash
# 開発用 DB を準備し、generate → migrate deploy → seed を順に実行する（bootstrap 1.7）。
# 再実行してもデータは重複しない。
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f apps/web/.env ]; then
  cp .env.example apps/web/.env
  echo "created apps/web/.env from .env.example"
fi

# Dev Container の中では Compose が DB を起動済み。ホストでは db サービスだけを起動する。
if [ -z "${DATABASE_URL:-}" ] && command -v docker >/dev/null 2>&1; then
  docker compose up -d --wait db
fi

pnpm --filter web exec prisma generate
pnpm --filter web exec prisma migrate deploy
pnpm --filter web exec prisma db seed

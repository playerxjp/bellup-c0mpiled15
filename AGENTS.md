# AGENTS.md

開発者とエージェントが共通で守る手順と約束。全体の設計は [bootstrap.md](bootstrap.md)。

## 実行コマンド

非対話環境では `mise exec --` を前に付けて実行する。

- セットアップ: `bash scripts/bootstrap.sh`（Claude Code on the web では `bash scripts/claude-cloud-setup.sh`）
- 検証: `pnpm verify`（PR を出す前に必ず通す）
- 単体テスト: `pnpm test`
- E2E: `E2E_BASE_URL=http://localhost:3000 pnpm e2e`

環境変数の名前とサンプル値は `.env.example` にある。ローカルでは `apps/web/.env` にコピーして使う。

## CI

`.github/workflows/ci.yml` が全 PR で次を実行する。手元で同じことを再現するには、空の PostgreSQL を用意して同じ環境変数を渡す。

- `pr-title`: PR タイトルを commitlint で検査する（タイトル編集でも再実行）
- `verify`: `pnpm verify` のあと、空の DB に `prisma migrate deploy` を適用し、`prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` でマイグレーションの作り忘れを検出する
- CI の環境変数: `DATABASE_URL`・`DATABASE_URL_UNPOOLED`（サービスコンテナの PostgreSQL）、`BETTER_AUTH_SECRET`（CI 専用のダミー値）、`BETTER_AUTH_URL`

`.github/workflows/preview-checks.yml` が PR の Preview を検証する（fork と Dependabot の PR は対象外）。

1. PR の最新コミットの Vercel Preview が成功するのを待つ（別のコミットのデプロイは使わない）
2. Vercel–Neon 連携が作った PR 専用 DB（Neon の `preview/<ブランチ名>`）に `prisma migrate deploy` と `prisma db seed` を実行する
3. その Preview に `pnpm e2e` を実行する。bypass シークレットで保護を通過し、seed したテストユーザーでログインする

bypass シークレット、テストユーザーのパスワード、DB の接続先は、PR のコメントやログに出さない。Preview の URL は Vercel 自身も PR に表示し、Vercel Authentication で保護されているため、ログに出てよい。

## 構成

- `apps/web/src/app/` 画面と API の入口
- `apps/web/src/features/` 機能ごとの業務ロジックと単体テスト（`*.test.ts`）
- `apps/web/src/server/db/` Prisma Client。アプリからはここの `prisma` だけを使い、`generated/` を直接 import しない
- `apps/web/src/server/auth/` Better Auth の設定と権限確認（`requireSession`・`requireMembership`）
- `apps/web/prisma/` スキーマ、マイグレーション、シード
- `tests/e2e/` Playwright
- `infra/` GitHub・Vercel・Neon の Terraform（手元から apply しない。手順は `infra/README.md`）

## 変更時の約束

- **コミットメッセージと PR タイトル**は Conventional Commits（`<type>(<scope>): <summary>`）。type は `feat`・`fix`・`perf`・`refactor`・`test`・`docs`・`build`・`ci`・`chore`・`revert` から選ぶ。scope は `apps/web/src/features/` のディレクトリ名か `db`・`infra`・`deps`。破壊的変更は `feat!:` のように `!` を付ける。`main` へはスカッシュマージなので PR タイトルがそのまま履歴になる。
- **言語**はコミットメッセージと PR タイトルを英語、PR の本文を日本語で書く。
- **認可**は Server Action と Route Handler の最初で `src/server/auth/` の共通関数を呼んで確かめる。画面で操作を隠すだけでは権限の代わりにしない。
- **DB スキーマ**を変えたら `pnpm db:migrate` でマイグレーションを作り、生成された SQL を確認して同じ PR に含める。Better Auth を更新したら `pnpm auth:generate` でスキーマ差分を確認する。
- シードは何度実行しても重複しないように書く。パスワードなどの秘密は環境変数で受け取り、リポジトリに書かない。

## 権限の範囲

- `prisma migrate reset` や `prisma migrate dev` など破壊的・開発用の DB コマンドは、ローカルの開発用 DB 以外に実行しない。
- staging・production の接続情報や秘密を扱わない。
- マージと公開の判断は人が行う。

## issue 管理

- 作業は GitHub の issue で管理し、GitHub Project のボードで進み具合を追う。issue はテンプレート（バグ報告・機能要望・タスク）から作る。
- 新しい issue と PR は `.github/workflows/add-to-project.yml` が Project に自動で追加する。リポジトリ変数 `PROJECT_URL` とシークレット `ADD_TO_PROJECT_PAT` が未設定なら何もしない。
- PR 本文に `Closes #<番号>` を書いて issue と結び付ける。

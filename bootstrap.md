# TypeScriptモノレポで始める Software Factory

少人数でWebサービスを立ち上げるための初期設計。開発開始の完了条件は、初参加の開発者がREADMEに沿ってDev Containerを開き、サンプルデータを画面で確認でき、Claudeが実際のIssueから作ったPRをCIと専用Previewで確認できること。初回リリースでは、そこからstagingとproductionまで同じコミットを追跡する。

人は「誰の何を改善するか」「どうなれば成功か」を決める。エージェントには、変更ごとの開発環境で実装し、その条件を満たした証拠をプルリクエスト（PR）に添えるところまで任せる。マージと公開の判断は人が担う。

## 0. 前提条件

### 0.1 用意するアカウント

「必要になる手順」までに用意すればよい。共有アカウントは作らず、組織（チーム）を作って担当者を招待する。各サービスの認証情報はHCP TerraformやGitHubのsecretに登録し、個人の手元に残さない。

| サービス | 用意するもの | 用途 | 必要になる手順 | URL |
|---|---|---|---|---|
| GitHub | Organizationとリポジトリ。rulesetを使うならそれが利用できるプラン | ソースコード、Actions、Dependabot | 1 | [登録](https://github.com/signup) · [プラン](https://github.com/pricing) |
| GitHub App | 対象リポジトリだけにインストールしたApp | Release PleaseのRelease PR作成（3.2・7） | 7 | [GitHub Appの登録](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app) |
| HCP Terraform | Organization（Freeプラン）とワークスペース | Terraformの実行とstate管理 | 3 | [登録](https://app.terraform.io/public/signup/account) |
| Vercel | チーム（Proプラン。Hobbyはチームで使えず、ログの保存も1時間） | Preview・staging・productionのホスティング | 3 | [登録](https://vercel.com/signup) |
| Neon | Organization（Freeプランで開始。ブランチ数は3.1、復元期間は10を参照） | PostgreSQL（PR専用DB、staging、本番） | 3 | [登録](https://console.neon.tech/signup) |
| Claude | Claude Code on the webが使える個人プラン | 実装エージェント | 5 | [Claude](https://claude.ai/) · [Claude Code on the web](https://code.claude.com/docs/en/claude-code-on-the-web) |
| Claude Console | 組織、QA用workspace、API課金の設定 | Managed AgentsによるQAの自動起動 | 9（任意） | [Console](https://platform.claude.com/) |

### 0.2 手元に入れるツール

| ツール | 用途 | URL |
|---|---|---|
| Git | ソース管理 | [ダウンロード](https://git-scm.com/downloads) |
| Docker Desktop（または互換ランタイム） | Dev ContainerとローカルPostgreSQL | [Docker Desktop](https://docs.docker.com/desktop/) |
| VS Code ＋ Dev Containers拡張 | コンテナ内での開発 | [VS Code](https://code.visualstudio.com/) · [Dev Containers](https://code.visualstudio.com/docs/devcontainers/containers) |
| mise | Node.js・pnpm・Terraform・Lefthookの版管理（1.1） | [導入手順](https://mise.jdx.dev/getting-started.html) |

Node.js・pnpm・Terraform CLI・Lefthookはmiseが `mise.toml` に従って入れるため、個別にインストールしない。

### 0.3 参照する公式ドキュメント

| 対象 | 主に使う手順 | URL |
|---|---|---|
| mise | 1.1 | [Getting Started](https://mise.jdx.dev/getting-started.html) · [CI](https://mise.jdx.dev/continuous-integration.html) |
| Biome | 1.2 | [Quick Start](https://biomejs.dev/installation/quick-start/) |
| Lefthook | 1.2・1.3 | [Configuration](https://lefthook.dev/configuration/run/) |
| Conventional Commits | 1.3・7 | [仕様（日本語）](https://www.conventionalcommits.org/ja/v1.0.0/) |
| commitlint | 1.3・2 | [Getting Started](https://commitlint.js.org/guides/getting-started.html) |
| Prisma ORM 7 | 1.5・10 | [Config](https://www.prisma.io/docs/orm/v7/reference/prisma-config-reference) · [CLI](https://www.prisma.io/docs/orm/v7/reference/prisma-cli-reference) · [NeonとPrisma](https://neon.com/docs/guides/prisma) |
| Better Auth | 1.6 | [Prismaアダプター](https://www.better-auth.com/docs/adapters/prisma) · [Organizationプラグイン](https://www.better-auth.com/docs/plugins/organization) · [CLI](https://www.better-auth.com/docs/concepts/cli) |
| Vercel Deployment Protection | 3.5 | [Protection Bypass for Automation](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation) |
| Terraformプロバイダー（Vercel・Neon） | 3.1・3.4 | [vercel/vercel](https://registry.terraform.io/providers/vercel/vercel/latest/docs) · [neondatabase/neon](https://registry.terraform.io/providers/neondatabase/neon/latest/docs) · [Neonのリージョン](https://neon.com/docs/introduction/regions) |
| Vercel WAF・Next.jsのCSP | 3.6 | [WAFのレート制限](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) · [CSP](https://nextjs.org/docs/app/guides/content-security-policy) |
| Neonの復元 | 7・10 | [Instant restore](https://neon.com/docs/introduction/branch-restore) · [プラン](https://neon.com/docs/introduction/plans) |
| Vitest（Next.js） | 1.4 | [Next.jsのVitestガイド](https://nextjs.org/docs/app/guides/testing/vitest) |
| Playwright | 1.7・3.5・6.1 | [Docs](https://playwright.dev/docs/intro) |
| Dev Containers | 1.8 | [Create a Dev Container](https://code.visualstudio.com/docs/devcontainers/create-dev-container) |
| HCP Terraform | 3.1 | [State管理](https://developer.hashicorp.com/terraform/cloud-docs/workspaces/state) |
| Terraformプロバイダー（GitHub） | 3.2 | [integrations/github](https://registry.terraform.io/providers/integrations/github/latest/docs) |
| Dependabot | 3.3・10 | [設定リファレンス](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference) |
| Claude Code on the web | 1.8・5 | [Docs](https://code.claude.com/docs/en/claude-code-on-the-web) |
| Neon schema diff | 6.2 | [schema-diff-action](https://github.com/neondatabase/schema-diff-action) |
| Release Please | 7 | [release-please-action](https://github.com/googleapis/release-please-action) |
| Vercelのデプロイ環境 | 3・7 | [Environments](https://vercel.com/docs/deployments/environments) |
| Claude Managed Agents | 9.2 | [Overview](https://platform.claude.com/docs/en/managed-agents/overview) |
| Anthropic Terraformプロバイダー | 9.3 | [Terraform](https://platform.claude.com/docs/en/cli-sdks-libraries/sdks/terraform) |

## 1. リポジトリの骨格を作る

WebとAPIを1つのNext.jsアプリとしてデプロイする。TypeScript、pnpm workspaces、PostgreSQLを使い、CIはGitHub Actionsで動かす。

```text
apps/web/
  src/app/               画面とAPIの入口
  src/features/          機能ごとの業務ロジックと単体テスト
  prisma/                Prismaのスキーマ、マイグレーション、シード
  prisma.config.ts       Prisma CLIの設定（接続先、マイグレーションの場所）
  src/server/db/         Prisma Clientの生成先とDBアクセス
  src/server/auth/       Better Authの設定と権限確認の共通処理
infra/                   GitHub・Vercel・Neon・QAのTerraform定義
docs/designdoc/          機能ごとの設計判断とその理由
tests/e2e/               利用者の操作を再現するPlaywrightテスト
scripts/                 開発用DBの準備とテストデータ投入
.github/workflows/       PR検証と本番デプロイ
mise.toml                 Node.js・pnpm・Terraform CLI・Lefthookのバージョン
biome.json               フォーマット・lintの共通設定
lefthook.yml             コミット前に確認するファイルとコマンド
commitlint.config.mjs    コミットメッセージとPRタイトルの規約
.github/dependabot.yml   依存関係の更新対象と頻度
README.md                新しいチェックアウトから起動する手順
.env.example             ローカル設定の変数名とサンプル値
CLAUDE.md                Claude Codeの入口。共通の開発手順を参照
AGENTS.md                実行コマンド、変更時の約束、権限の範囲
package.json             全員が使うルートコマンドとpnpmのバージョン
pnpm-workspace.yaml      ワークスペースの定義
pnpm-lock.yaml           依存関係の固定
```

独立して実行・再試行したいバックグラウンド処理が生まれたら `apps/worker` を追加する。そのときWebとワーカーの両方が使うコードを `packages/` に切り出す。

### 1.1 miseでツールを揃える

初回の担当者はmiseをインストールし、リポジトリのルートで採用する系列を決めて完全なバージョンを記録する。次はNode.js 26（LTS）、pnpm 12、Terraform 1.17、Lefthook 2系列を選ぶ場合の例。生成された `mise.toml` と、同じpnpm版を指定したルートの `package.json` の `packageManager` を一緒にコミットする。

```sh
mise use --pin node@26 pnpm@12 terraform@1.17 lefthook@2
mise current
```

以下はコンテナ内で使うコマンド。初期化は1.8のDev Container作成時フックが担い、開発者は準備完了後に最後のコマンドで開発サーバーを起動する。

```sh
mise trust
mise install
mise exec -- pnpm install --frozen-lockfile
mise exec -- lefthook install
mise exec -- pnpm setup:dev
mise exec -- pnpm dev
```

Claudeのセットアップでも同じ設定を読み、非対話環境では `mise exec --` 経由でコマンドを起動する。GitHub Actionsではcheckout後に `jdx/mise-action` をレビュー済みのコミットSHAで指定し、`mise current` を記録してから依存解決とテストに進む。VercelのNode.jsメジャーとHCPのTerraform実行バージョンも初回に照合する。ツールを更新するPRでは `mise.toml`、対応するサービス側の設定、pnpmの宣言を合わせて更新し、クリーンインストールから検証する。[miseの導入](https://mise.jdx.dev/getting-started.html) · [CIでの利用](https://mise.jdx.dev/continuous-integration.html)

### 1.2 BiomeとLefthookでコミット前に検査する

初回にルートで `pnpm add -Dw --save-exact @biomejs/biome` と `pnpm exec biome init` を実行し、生成した `biome.json` とpnpmのロックファイルをコミットする。生成物（例 `.next/`）を検査対象から除き、フォーマットとlintのルールをモノレポで共有する。開発者は `pnpm exec biome check --write <対象パス>` で差分を修正できる。[Biomeの導入](https://biomejs.dev/installation/quick-start/)

次の例をルートの `lefthook.yml` に保存し、開発者とClaudeの各チェックアウトで依存関係のインストール後に `mise exec -- lefthook install` を一度実行する。Gitを起動する環境からmiseを呼べるようにしておく。

```yaml
pre-commit:
  jobs:
    - name: biome-staged
      glob: "*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"
      run: mise exec -- pnpm exec biome check --no-errors-on-unmatched {staged_files}
```

初回は `apps/web/` 配下でlint違反を含むテスト用の変更をステージし、コミットが止まることを確認する。修正して再ステージし、同じコミットが通れば導入完了。フックは対象ファイルを検査するだけなので、開発者の差分を自動で書き換えない。全PRの必須CIは `pnpm verify` とし、DependabotのPRにも適用する。[Lefthookの実行コマンドとファイル指定](https://lefthook.dev/configuration/run/)

### 1.3 コミットメッセージをConventional Commitsにそろえる

コミットメッセージは [Conventional Commits](https://www.conventionalcommits.org/ja/v1.0.0/) に従う。7のRelease Pleaseはこの履歴からバージョンと変更履歴を決めるため、規約は人の好みではなくリリースの入力として扱う。

```text
<type>(<scope>): <summary>

<body>

<footer>
```

| type | 使う場面 | リリースへの影響 |
|---|---|---|
| `feat` | 利用者に見える機能の追加 | minorを上げる |
| `fix` | 不具合の修正。本番依存の脆弱性修正は `fix(deps)` | patchを上げる |
| `perf` | 挙動を変えない性能改善 | 変更履歴に載る |
| `refactor` | 挙動を変えないコードの整理 | なし |
| `test` | テストの追加・修正のみ | なし |
| `docs` | READMEや設計メモなどの文書のみ | なし |
| `build` | ビルド設定や依存関係の構成 | なし |
| `ci` | `.github/workflows/` の変更 | なし |
| `chore` | 上記に当てはまらない保守作業（`infra/` を含む） | なし |
| `revert` | 以前のコミットの取り消し | 取り消し対象による |

- `scope` は任意。機能名（例 `invitation`）か領域名（`db`・`infra`・`deps`）を使い、`apps/web/src/features/` のディレクトリ名とそろえる。
- `summary` は日本語でも英語でもよいが、リポジトリ内で統一する。「何を変えたか」ではなく「利用者や開発者にとって何が変わるか」を書き、末尾に句点を付けない。
- 互換性を壊す変更は type の後に `!` を付ける（例 `feat(api)!: 招待APIの応答形式を変更`）。スカッシュマージで本文を残さないため、破壊的変更は必ずタイトルの `!` で示す。

初回にルートで `pnpm add -Dw --save-exact @commitlint/cli @commitlint/config-conventional` を実行し、次の `commitlint.config.mjs` を置く。

```js
export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "subject-case": [0],
  },
};
```

`subject-case` は日本語の要約を許すために無効にする。1.2の `lefthook.yml` に `commit-msg` フックを追加し、手元のコミットで規約違反を止める。

```yaml
commit-msg:
  jobs:
    - name: commitlint
      run: mise exec -- pnpm exec commitlint --edit {1}
```

`main` へはスカッシュマージだけを許可し、PRタイトルをそのままコミットメッセージにする（3.2で設定）。そのため `main` の履歴を決めるのはPRタイトルで、作業ブランチ上の個々のコミットは途中経過として扱う。CIではPRタイトルをcommitlintで検査し、必須チェックに含める。Claudeにも同じ規約を守らせるため、`AGENTS.md` にtypeの選び方とPRタイトルの書き方を記す。

初回は `update stuff` のような規約外のメッセージでコミットが止まること、規約外のPRタイトルでCIが失敗しマージできないことを確認する。[commitlintの導入](https://commitlint.js.org/guides/getting-started.html) · [Lefthookのcommit-msg](https://lefthook.dev/examples/commitlint)

### 1.4 Vitestで単体テストを用意する

単体テストにはVitestを採用する。初回はルートで `pnpm add -Dw vitest` を実行し、ルートの `package.json` に `"test": "vitest run"` を定義する。`vitest.config.ts` の `test.include` を `["apps/web/src/**/*.test.{ts,tsx}"]` に設定し、Playwrightは `tests/e2e/` を担当する。招待期限の判定は固定した時刻でVitestから呼び、期限切れのリンクを開いた利用者に理由が表示されることはPlaywrightで確かめる。[Next.jsのVitestガイド](https://nextjs.org/docs/app/guides/testing/vitest)

### 1.5 PrismaでDBスキーマとマイグレーションを管理する

ORMとマイグレーションにはPrisma ORMを使う。スキーマは `apps/web/prisma/schema.prisma` の1か所で定義し、マイグレーションはPrisma Migrateが生成するSQLファイル（`apps/web/prisma/migrations/`）として、アプリのコードと同じPRでレビューする。

**バージョン。** 2026年12月時点で `npm install prisma` の既定（`latest`）はPrisma ORM 8のリリース候補で、候補間の互換性は保証されていない。最初は安定版のPrisma ORM 7を完全なバージョンで固定し、8.0の正式版が出てからアップグレードのPRで検討する。

```sh
pnpm --filter web add --save-exact @prisma/client@7 @prisma/adapter-pg@7 pg
pnpm --filter web add -D --save-exact prisma@7 dotenv tsx
pnpm --filter web exec prisma init
```

**接続先は2つに分ける。** アプリはプール経由の `DATABASE_URL` を `@prisma/adapter-pg` で使い、マイグレーションなどのPrisma CLIは直接接続の `DATABASE_URL_UNPOOLED` を使う。Prisma ORM 7はCLIの接続先を `prisma.config.ts` から読み、`.env` を自動では読まないため、設定ファイルの先頭で読み込む。ローカルのComposeでは2つの変数に同じ接続先を入れ、Vercel–Neon連携の環境では連携が設定する値を使う。

```ts
// apps/web/prisma.config.ts
import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: env("DATABASE_URL_UNPOOLED"),
  },
});
```

`schema.prisma` のgeneratorは `prisma-client` とし、生成先を `src/server/db/generated/` にする。生成物はコミットせず、`pnpm verify` とVercelのビルドで `prisma generate` を先に実行する。アプリからは `src/server/db/` に置いた1つのクライアントだけを使い、画面や機能のコードから直接生成物を読み込まない。

| 用途 | コマンド | 使う場所 |
|---|---|---|
| マイグレーションを作る | `prisma migrate dev --name <内容>` | 開発用DBのみ。生成されたSQLを確認してコミットする。 |
| SQLを手で直す | `prisma migrate dev --create-only` | データ移行を含む変更（10を参照）。 |
| 未適用分を適用する | `prisma migrate deploy` | CIの空DB、PR専用DB、staging、production。 |
| 適用状況を確かめる | `prisma migrate status` | 本番適用の前と、失敗からの復旧時。 |
| サンプルデータを入れる | `prisma db seed` | 開発用DBとPR専用DB。何度実行しても重複しないように書く。 |

Prisma ORM 7の `migrate dev` は `prisma generate` もシードも自動では実行しないため、必要な順にコマンドを並べる。`prisma migrate reset` は開発用DBだけで使い、`AGENTS.md` にもClaudeが開発用以外のDBで破壊的なコマンドを実行しないことを書く。[Prisma ORM 7のConfig](https://www.prisma.io/docs/orm/v7/reference/prisma-config-reference) · [Prisma CLIリファレンス](https://www.prisma.io/docs/orm/v7/reference/prisma-cli-reference) · [リリース状況](https://www.prisma.io/docs/orm/release-status) · [NeonとPrisma](https://neon.com/docs/guides/prisma)

### 1.6 Better Authでログインとチームを扱う

ログイン、セッション、チーム（組織）と所属・ロールにはBetter Authを使う。データはPrismaアダプター経由で同じNeonのDBに保存し、外部の認証サービスは使わない。

```sh
pnpm --filter web add --save-exact better-auth
pnpm --filter web exec auth@latest generate
pnpm db:migrate
```

`src/server/auth/` で `betterAuth()` に `prismaAdapter` と `organization` プラグインを設定し、ハンドラーを `src/app/api/auth/[...all]/route.ts` に置く。`auth generate` がユーザー・セッション・組織・メンバー・招待のモデルを `schema.prisma` に追加するので、生成された差分をレビューしてから1.5の手順でマイグレーションを作る。Better Authを更新したときも同じ手順でスキーマの差分を確認する。

- **認可はサーバー側で毎回確かめる。** Server ActionとRoute Handlerの最初で、セッションと対象チームへの所属・ロールを `src/server/auth/` の共通関数で確認する。画面で操作を隠すだけでは権限の代わりにしない。
- **招待はorganizationプラグインの仕組みを使う。** 有効期限は `invitationExpiresIn`（秒、既定は48時間）で設定する。招待IDを推測しにくい既定の生成方式のままにし、変える場合は `requireEmailVerificationOnInvitation` を有効にする。
- **環境変数。** `BETTER_AUTH_SECRET`（環境ごとに別の値）と `BETTER_AUTH_URL`（アプリの公開URL）を使う。Previewではデプロイごとに変わるURLを、`VERCEL_URL` などのシステム環境変数から組み立てる。値の管理は3.4で行う。
- **レート制限。** Better Auth組み込みのレート制限を `rateLimit: { enabled: true, storage: "database" }` で使う。既定の保存先はメモリで、関数のインスタンスごとに数え直されるため、サーバーレスでは効かない。招待の承諾やログインなど推測で試されやすい操作には、エンドポイントごとに厳しめの上限を付ける。
- **テストユーザー。** `prisma db seed` でBetter AuthのAPIを使ってテストユーザーとチームを作る。パスワードは環境変数から受け取り、リポジトリに書かない。開発用DBとPR専用DBにだけ作り、staging・productionには作らない。

[Better Auth Prismaアダプター](https://www.better-auth.com/docs/adapters/prisma) · [Organizationプラグイン](https://www.better-auth.com/docs/plugins/organization)

### 1.7 ルートコマンドを定義する

次のコマンドをルートの `package.json` に定義する。開発者とエージェントは同じ手順を使い、CIも同じ検証コマンドを呼ぶ。

| コマンド | 完了条件 |
|---|---|
| `pnpm install --frozen-lockfile` | 固定したNode.jsとpnpmのバージョンで、クリーンなチェックアウトから依存関係を復元できる。 |
| `pnpm setup:dev` | ローカル専用DBを用意し、`prisma generate`、`prisma migrate deploy`、`prisma db seed` を順に実行する。再実行してもデータが重複しない。 |
| `pnpm db:migrate` | `apps/web` で `prisma migrate dev` を実行し、スキーマの変更からマイグレーションを作る。開発用DBでだけ使う。 |
| `pnpm dev` | サンプルデータで主要画面を開ける。 |
| `pnpm test` | ルートの `vitest run` が業務ロジックの単体テストを一度実行して終了する。 |
| `pnpm verify` | `prisma generate` の後、ルートの `pnpm exec biome ci .`、TypeScriptの型チェック、`pnpm test`、`apps/web` の `next build` が順に通る。 |
| `pnpm e2e` | 指定した起動済みアプリに対し、Playwrightで主要操作を検証する。例は `E2E_BASE_URL="$PREVIEW_URL" pnpm e2e`。再現時は同じデプロイURLかローカルの開発URLを明示する。 |

### 1.8 Dev Containerでローカル開発を始める

ローカル開発の標準環境にDev Containerを採用する。ルートの `compose.yaml` に作業用コンテナとPostgreSQLを定義する。READMEの初回手順は、Dockerを起動し、リポジトリをcloneし、VS Codeの「Dev Containers: Reopen in Container」で開く順とする。作業用イメージにはGitとmiseを入れ、Node.jsやpnpmの版は `mise.toml` に集約する。

`.devcontainer/devcontainer.json` からComposeの作業用サービスを指定する。DBのヘルスチェック後に `postCreateCommand` で、ツール導入、依存解決、Lefthook登録、`pnpm setup:dev` の共通手順を呼ぶ。コンテナ内のDB接続先にはComposeのサービス名を使う。初回は新規cloneからコンテナを開き、サンプルデータが画面に表示され、再度開いても重複しないことを確認する。

Claude Code on the webにはクラウド環境のセットアップスクリプトから共通手順を渡す。ローカルのComposeに依存するDB起動だけは、クラウド側で利用できる検証用DBに合わせる。[Dev ContainerとCompose](https://code.visualstudio.com/docs/devcontainers/create-dev-container) · [Claudeのクラウド環境](https://code.claude.com/docs/en/claude-code-on-the-web)

## 2. 最初のPRでCIを通す

`ci.yml` は全PRで `pnpm verify` を実行し、1.3の規約でPRタイトルを検査する。タイトルは `github.event.pull_request.title` を環境変数で受け取り、`printf '%s' "$PR_TITLE" | pnpm exec commitlint` に渡す（シェルへ直接展開しない）。タイトル編集でも再検査されるよう、トリガーに `pull_request` の `edited` を含める。DB変更を含む場合は、サービスコンテナの空のPostgreSQLに `prisma migrate deploy` を実行し、続けて `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` で、`schema.prisma` の変更に対応するマイグレーションの作り忘れがないことを確かめる。最初のPRでは期待値を一度意図的に崩し、チェックが失敗してマージが止まるところまで確認してから元に戻す（マージを止める必須チェックは3.2で登録する）。新しく参加した人が同じ手順を再現できるよう、必要な環境変数と起動方法を `AGENTS.md` に残す。

## 3. GitHubと実行環境をTerraformで用意する

PRでは変更単位のPreviewを使う。リリース時はRelease Pleaseでバージョンを決め、タグが指すコミットをstagingで検証し、合格した同じコミットをproductionへ出す。最初はモノレポ全体を一つのWebアプリとしてバージョン管理する。

| 環境 | いつ使うか | アプリとデータ |
|---|---|---|
| Preview | PRの作成・更新時 | 検証用VercelプロジェクトのPreview。PR専用DBをサンプルデータから作り、PR終了時に削除する。 |
| staging | Release PRをマージしてリリース候補が確定したとき | 同じ検証用Vercelプロジェクトの固定URLと、常設のstaging DB。外部サービスはテスト用アカウントを使う。 |
| production | 同じ候補のstaging検証が成功し、担当者が公開を承認したとき | 本番専用のVercelプロジェクト・ドメイン・Neonプロジェクト。 |

### 3.1 Terraformで最初の環境を作る

1. HCP TerraformでBusiness組織のFreeプランを使い、このアプリ専用のワークスペースを一つ作る。GitHubのモノレポを接続し、Terraformの作業ディレクトリを `infra/` に指定する。stateはこのワークスペースに保存する。
2. `infra/versions.tf` にTerraformと `vercel/vercel`・`neondatabase/neon` の検証済みバージョンを指定する。Neonのβ版を採用する場合は完全なバージョンを固定する。`terraform init` で生成した `.terraform.lock.hcl` をコミットする。
3. `infra/vercel.tf` に上記2つのVercelプロジェクト、ルートディレクトリ `apps/web`、固定ドメインの割り当てを定義する。`infra/neon.tf` には本番・検証用プロジェクトと常設ブランチを定義する。リージョンはシンガポールにそろえ、Vercelは `resource_config.function_default_regions = ["sin1"]`、Neonは `region_id = "aws-ap-southeast-1"` とする。Neonには東京リージョンがなく、プロジェクト作成後にリージョンを変えられないため、最初のapply前に確認する。検証側にはstaging用とPR分岐元を用意する。PRごとのDBはPreview連携が管理する。NeonのFree・Launchプランはブランチが1プロジェクト10本までで、検証用プロジェクトでは常設ブランチを除いた数が同時に開けるPRの上限になる。閉じたPRのブランチが削除されていることを初回に確認する。
4. プロバイダーの認証情報はHCP側の機密変数に登録する。検証環境の定義を先にPRに出し、planの対象を確認してマージ後にapplyする。既存資源は先にimportする。検証環境で一連の手順が通ったら、本番資源を次のPRで追加する。
5. VercelのGit連携は検証プロジェクトのPR Previewに使う。固定stagingへの公開はリリースジョブに一本化し、検証プロジェクトでは `main` のGit自動デプロイを無効にする。本番プロジェクトにはGit自動デプロイを接続しない。各ジョブに対象プロジェクトIDと環境専用の認証情報を設定し、通常のPRが本番へ公開されないことを初回に確認する。

### 3.2 GitHubリポジトリの設定をTerraformで管理する

`infra/github.tf` に `integrations/github` の設定を置き、対象を今回のリポジトリに絞る。初回はGitHubにリポジトリを作ってからHCP Terraformを接続し、`github_repository` リソースを既存リポジトリ名でimportする。可視性やマージ方式を現状に合わせてplanを確認した後、意図した設定を変更する。プロバイダーの認証は対象リポジトリに権限を限定し、HCPの機密変数から渡す。

| 管理対象 | 定義と初回確認 |
|---|---|
| Dependabot | `github_repository.vulnerability_alerts` を有効にし、`github_repository_dependabot_security_updates` でセキュリティ修正PRを有効にする。更新対象と頻度は3.3のYAMLをGitでレビューする。 |
| マージ方式 | `github_repository` で `allow_squash_merge = true`、`allow_merge_commit = false`、`allow_rebase_merge = false` とし、`squash_merge_commit_title = "PR_TITLE"`、`squash_merge_commit_message = "BLANK"` を設定する。1.3のとおり、`main` のコミットメッセージはPRタイトルになる。 |
| デフォルトブランチの保護 | GitHubプランで利用できる場合、`github_repository_ruleset` でPR経由の変更と必須CI（`pnpm verify` とPRタイトル検査）を定義する。CIを一度動かしてから実際のチェック名を登録し、失敗するPRでマージが止まることを確認する。 |
| Actions・Release Pleaseの処理内容 | `.github/workflows/` とリリース設定ファイルをリポジトリにコミットする。Terraform側ではリポジトリの設定を扱う。 |

[GitHub Terraformプロバイダー](https://registry.terraform.io/providers/integrations/github/latest/docs) · [Dependabot security updates](https://registry.terraform.io/providers/integrations/github/latest/docs/resources/repository_dependabot_security_updates) · [Repository ruleset](https://registry.terraform.io/providers/integrations/github/latest/docs/resources/repository_ruleset)

### 3.3 Dependabotを有効にする

1. 対象リポジトリのセキュリティ設定でDependency graphを確認し、3.2のTerraform設定で **Dependabot alerts** と **Dependabot security updates** を有効にする。担当者がアラートを閲覧でき、通知を受け取れることを確認する。
2. 次の内容を `.github/dependabot.yml` としてデフォルトブランチに置く。定期更新は週次で始める。対応する依存関係で脆弱性が通知されたら、その週の定期更新日を待たずに対応する。
3. 初回はDependency graphでアプリの依存関係が検出されたことと、Dependabotの更新ジョブのログで対象ディレクトリとロックファイルを確認する。更新PRができたら通常の必須CIを通す。

```yaml
version: 2
updates:
  - package-ecosystem: npm
    directory: "/"
    schedule:
      interval: weekly
    commit-message:
      prefix: "fix"
      prefix-development: "chore"
      include: "scope"
    groups:
      prisma:
        patterns:
          - "prisma"
          - "@prisma/*"
  - package-ecosystem: github-actions
    directory: "/"
    schedule:
      interval: weekly
    commit-message:
      prefix: "ci"
  - package-ecosystem: terraform
    directory: "/infra"
    schedule:
      interval: weekly
    commit-message:
      prefix: "chore"
      include: "scope"
```

`commit-message` でDependabotのPRタイトルを1.3の規約に合わせる。本番依存の更新は `fix(deps): …` となりRelease Pleaseのリリース対象になる。開発依存は `chore(deps-dev): …`、Actionsは `ci: …`、Terraformは `chore(deps): …` となり、単独ではリリースを作らない。

pnpmワークスペースは `npm` として、共有の `pnpm-lock.yaml` があるルートを指定する。Terraformの更新対象は `infra/` のプロバイダーとモジュール。miseで固定したNode.js・pnpm・Terraform CLI・Lefthookの更新は担当者が別途確認する。アラートや自動修正の対応範囲はエコシステムごとに異なる。[対応エコシステム](https://docs.github.com/en/code-security/reference/supply-chain-security/supported-ecosystems-and-repositories) · [Dependabotの設定](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference)

### 3.4 環境変数と秘密情報をTerraformで管理する

アプリの環境変数は `infra/vercel.tf` の `vercel_project_environment_variable` で定義し、値はHCP Terraformの機密変数から渡す。Vercelのダッシュボードでは変更しない。変数名と用途の一覧は `.env.example` に残し、`.env` はコミットしない。検証用プロジェクトでは `preview` がPR、`production` が固定staging（7のリリースジョブがデプロイする）にあたる。

| 変数 | Preview | staging | production | 管理する場所 |
|---|---|---|---|---|
| `DATABASE_URL`・`DATABASE_URL_UNPOOLED` | PR専用DB | staging DB | 本番DB | Vercel–Neon連携が設定する。Terraformでは定義しない。 |
| `BETTER_AUTH_SECRET` | 検証用の値 | 検証用の値 | 本番専用の値 | Terraform（`sensitive = true`）。本番の値は本番プロジェクトにだけ置く。 |
| `BETTER_AUTH_URL` | デプロイURLから組み立てる | 固定stagingのURL | 本番ドメイン | Terraform（`sensitive = false`）。 |
| テストユーザーのパスワード | seedとPlaywrightで使う | 使わない | 使わない | GitHub Actionsのsecretと、Vercelの `preview` だけ。 |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | 3.5で使う | 3.5で使う | 使わない | Vercelが発行し、GitHub Actionsのsecretに登録する。 |

- GitHub Actionsのsecretは、リポジトリ全体ではなくGitHubの環境（`preview`・`staging`・`production`）ごとに登録し、`production` には承認者を設定する。DependabotのPRには本番用の値を渡さない。
- 秘密情報の値を変えるときは、HCPの機密変数を更新してapplyし、再デプロイする。Better Authのシークレットは `BETTER_AUTH_SECRETS` で新旧を併用して切り替える。
- リポジトリで利用できる場合は、`github_repository` の `security_and_analysis` でsecret scanningとpush protectionを有効にし、秘密情報のコミットを止める。

### 3.5 Previewを保護し、テストだけを通す

検証用プロジェクトはVercel Authenticationで保護し、PreviewとstagingのURLをチームのメンバー以外が開けないようにする（`vercel_project` の `vercel_authentication`。保護できる範囲はプランごとに初回に確認する）。自動テストは「Protection Bypass for Automation」のシークレットで保護を通過する。シークレットはTerraformの `vercel_project_protection_bypass` で発行し、用途ごとに分ける（例 Playwright用、QAエージェント用）。

Playwrightは `use.extraHTTPHeaders` で `x-vercel-protection-bypass` にシークレットを、`x-vercel-set-bypass-cookie` に `true` を付けて、画面遷移後もCookieで保護を通過する。そのうえで1.6のテストユーザーでアプリにログインする。シークレットはPRのコメント、スクリーンショット、ログに出さない。QAエージェント（6.3・9.2）にも専用のシークレットを渡し、漏れた場合はそのシークレットだけを無効にする。本番プロジェクトにはbypassを作らない。[Protection Bypass for Automation](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation)

### 3.6 入口を守る

| 対象 | 方法 |
|---|---|
| 認証・招待 | 1.6のBetter Authのレート制限。 |
| それ以外の入口（報告APIなど） | Vercel WAFのIP単位のレート制限を `vercel_firewall_config` で定義する。全プランで使え、Proでは1プロジェクト40ルールまで。最初は記録だけのモードで閾値を確かめてから遮断に切り替える。 |
| セキュリティヘッダー | `next.config` の `headers()` で `Content-Security-Policy`、`X-Content-Type-Options: nosniff`、`Referrer-Policy`、`frame-ancestors 'none'`（CSP内）を全ページに付ける。CSPは最初にReport-Onlyで出し、違反がないことをPreviewで確かめてから強制する。 |
| CSRF | Server ActionsはPOSTだけを受け付け、OriginとHostの一致をNext.jsが確認する。Route HandlerとBetter Authは、許可するオリジンを公開URLとPreviewのURLに限る。 |

初回は、Previewでログインの試行を上限まで繰り返して拒否されること、レスポンスに各ヘッダーが付いていることをPlaywrightで確かめる。[Vercel WAFのレート制限](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) · [Next.jsのCSP](https://nextjs.org/docs/app/guides/content-security-policy) · [Better Authのレート制限](https://www.better-auth.com/docs/concepts/rate-limit)

## 4. 最初のIssueと設計メモを書く

最初のIssueには「利用者」「解決したいこと」「確認可能な受け入れ条件」「今回の対象外」「成功指標」を書く。成功指標は、DBに残る業務データから集計できるものにし、集計SQLもIssueに書く（分析ツールは使わない。ログは1日で消えるため集計に使わない）。例にある招待機能は、事業で必要なら採用する。最初の1件はDB・API・画面を通して結果を確かめられる大きさに絞る。人とClaudeが使う開発用DBはPR作成前に用意し、CIの空DB、PR作成後のPreview専用DBとは接続先を分ける。

画面・API・DBをまたぐ変更や、既存ユーザーへの影響など後から変えにくい判断がある場合は、実装に入る前に担当者が方針を決める。機能ごとに `docs/designdoc/<feature>.md` を用意し、対応するIssueにリンクする。文言修正など、受け入れ条件だけで実装方法が明らかな変更はIssueだけで進める。

Issueには利用者の課題と受け入れ条件を、設計メモには採用した方法と理由を残す。画面の状態と次に取れる操作、APIの応答、保存するデータ、検証・公開方法のうち、その変更に関係する項目を書く。画面の説明に図が役立つときはワイヤーフレームやFigmaへのリンクを添える。

エージェントはIssueと設計メモを読んで実装する。実装中に前提が変わったら担当者と判断し、同じPRで設計メモも更新する。レビュー担当者は、そのPRで設計・実装・テスト結果を一緒に確認できる。

## 5. Claudeで実装する

実装にはClaude Code on the webを使う。対象の個人プランでGitHubのモノレポを接続し、クラウド環境のセットアップでリポジトリ指定のNode.js・pnpmを用意して `pnpm install --frozen-lockfile` を実行する。`CLAUDE.md` から共通手順の `AGENTS.md` を参照し、実行コマンドの更新先を一つにする。

`AGENTS.md` には実行コマンドに加えて、次の実装の約束を書き、人とClaudeの実装をそろえる。

- **画面からの更新はServer Actions。** フォーム送信やボタン操作によるデータ変更はServer Actionで書く。Route Handlerは外部から呼ばれる入口（Better Authのハンドラー、Webhook、8のブラウザ例外の報告APIなど）にだけ使う。
- **入力はzodで検証する。** Server ActionとRoute Handlerの入口で、受け取った値をzodのスキーマで検証してから業務ロジックに渡す。スキーマは機能ごとに `src/features/<feature>/` に置き、画面のフォームでも同じスキーマを使う。
- **認可を最初に確かめる。** 入力検証の前後どちらでも、DBに触れる前に1.6の共通関数でセッションとロールを確認する。
- **業務ロジックは `src/features/` に置く。** Server ActionやRoute Handlerは入力検証・認可・呼び出しだけにし、判定や計算は `src/features/` の関数に置いてVitestで試す。DBアクセスは `src/server/db/` のクライアントを経由する。
- **結果の返し方をそろえる。** Server Actionは成功時のデータか、利用者に見せる理由（例 `expired`）を返す。想定外の例外はそのまま投げ、`error.tsx` と8のログで扱う。
- **DBの破壊的な操作をしない。** 開発用以外のDBで `prisma migrate reset` などを実行しない（1.5）。

担当者はIssue、該当する設計メモ、受け入れ条件を渡す。Claudeは作業ブランチで実装し、実行できたテストと残った確認事項をPRに記載する。GitHub Actionsがそのコミットを独立に検証し、人がマージを判断する。最初の動作確認は、招待リンクの期限に関するIssueを1件渡し、期限直前・ちょうど・直後のテストを含むPRができるところまでとする。[Claude Codeのクラウド環境](https://code.claude.com/docs/en/claude-code-on-the-web)

## 6. PRを検証・レビューする

### 6.1 Previewで主要操作を1本通す

最初は `preview-checks.yml` がデプロイのSHAとPRの最新SHAを照合し、PR専用DBへのマイグレーション後、そのデプロイ固有URLに対して `pnpm e2e` を1回実行する。Playwrightの `use.baseURL` は `E2E_BASE_URL` から読み取り、3.5のbypassヘッダーで保護を通過してから、PR専用DBにseedした1.6のテストユーザーでログインする。招待リンクなら、期限切れのリンクを開いて理由が画面に表示されるところまでが1本のスモークテストになる。

### 6.2 DBスキーマの差分をPRで確認する

マイグレーションを含むPRでは、GitHub Actionsが検証用Neonプロジェクトで次の手順を実行する。

1. Vercel–Neon連携が作成したPR専用DBブランチを特定し、その直接接続のURLを `DATABASE_URL_UNPOOLED` に渡して、PRの最新コミットで `prisma migrate deploy` を実行する。DBブランチの作成・削除はPreview連携に任せる。
2. 成功したら `neondatabase/schema-diff-action` で、ベース側のマイグレーションを反映した検証用ブランチ（`base_branch`）とPR専用ブランチ（`compare_branch`）の同じデータベースを比較する。差分をPRに掲載し、対象コミットSHAとCI実行へのリンクを併記する。追加pushでは検証をやり直し、最新SHAの結果をレビューする。[Neon公式の設定例](https://github.com/neondatabase/schema-diff-action)
3. 6.1のPreviewスモークテストが同じPR専用DBに接続したデプロイで成功したことを確認する。担当者は、招待期限の変更なら期限列が設計どおりに追加され、意図しない列削除がないことを差分で確認し、既存の招待が引き続き使えることをテスト結果で確認する。

初回はテスト用の列を追加するPRで、その列がコメントに現れるところまで通す。マイグレーション失敗や差分取得失敗はCIに失敗として表示し、「差分なし」と区別する。本番DBへの適用は7のリリース手順で行う。

### 6.3 UIを変更したPRでは、利用者の目的を1つ選んで探索する

PRの最新コミットに対応するVercel Previewが利用可能になったら、QAエージェントが `agent-browser` で実際の画面を操作する。入力はそのPreview URL、Issueの受け入れ条件、該当する設計メモ、PR専用のテストユーザーとデータとする。

たとえば「スマホで期限切れの招待を開いた。チームに参加するにはどうすればよいか」を渡す。どこを押すかはエージェントに委ねる。期限切れの理由を読み取れたか、設計メモで想定した次の行動まで画面の案内だけで進めたかを確認する。

**PRには、受け入れ条件ごとに結果を残す。** 対象コミットと、判断の根拠になった画面のスクリーンショットまたは操作記録を添える。

| 結果 | PRに記載する内容 |
|---|---|
| 確認済み | 実行した操作と観察できた結果。 |
| 期待と異なる | 期待した挙動、実際の表示、再現手順。 |
| 確認不能 | ログイン失敗などで止まった手順と、未確認の受け入れ条件。 |

担当者はQAエージェントの所見を読み、修正や再確認の要否を判断する。再現できたUI不具合は `tests/e2e/` にPlaywrightの回帰テストを追加し、次のPreview検証で検出する。

### 6.4 人がレビューする

担当者はPRで受け入れ条件と実行結果を照合する。認証・権限・顧客データの変更では、許可されない利用者による操作もAPIテストで確認する。CIで使う読み取り権限、Previewのテスト用認証情報、本番リリースの権限を分ける。

## 7. Release Pleaseでstagingからproductionへ出す

1. **リリース案を作る。** `main` へのpushでRelease Pleaseを実行する。ルートを単一のNodeパッケージとして設定し、1.3のConventional Commits（例 `feat:`、`fix:`）からバージョンと変更履歴をまとめたRelease PRを更新する。Release PRにも通常の必須CIが走るよう、作成にはリポジトリ限定のGitHub Appトークンを使う。
2. **候補を固定する。** 担当者がRelease PRをマージすると、Release PleaseがタグとGitHub Releaseを作る。同じActionsワークフローで `release_created` が真のときだけ、タグとそのコミットSHAをデプロイジョブへ渡す。GitHub Releaseは候補の記録で、本番公開の成否はデプロイ履歴に記録する。
3. **stagingで確かめる。** ジョブは対象SHAをチェックアウトし、staging DBに `prisma migrate deploy` で未適用のマイグレーションを適用する。成功したら検証用Vercelプロジェクトの固定stagingへデプロイし、今回のデプロイ固有URLに対してPlaywrightで主要操作を確認する。タグ・SHA・URL・結果を保存する。
4. **承認して本番へ出す。** 担当者は成功したstaging実行を指定して本番ジョブを手動起動する。ジョブはその実行の成功、タグ、SHAを照合し、本番リリースを直列に処理する。`prisma migrate status` で本番DBの状態を確かめ、DB変更がある場合は本番のNeonプロジェクトに適用直前のバックアップ用ブランチを作り（前回分は削除して置き換える）、旧版と互換性のある本番DB変更を `prisma migrate deploy` で適用してから、同じSHAを本番設定でビルドし、本番プロジェクトへ公開する。公開後は主要操作のスモークテストを行い、タグ・SHA・本番デプロイIDを記録する。
5. **失敗した段階から復旧する。** staging検証や本番DB変更が失敗したら公開を停止する。再実行時も元のタグとSHAを使い、マイグレーション履歴と現在の公開版を確認する。新しい版がすでに公開済みなら古いジョブの再実行を止める。本番公開後の不具合は直前の正常なアプリ版へ戻し、DBは互換性を保った状態で修正する。

**初回の本番公開の前提条件。** 外部の利用者を招待する前に、次を終えて本番ジョブの承認条件に含める。文面の内容は専門家に確認する。

- 利用規約とプライバシーポリシーを公開し、画面からたどれるようにする。
- 保存する個人データ（氏名、メールアドレス、所属チームなど）と目的、保存期間を一覧にする。
- 退会・チーム削除時に個人データを削除する手順を用意し、stagingで一度実行する。
- 個人データを預ける委託先（Vercel、Neon、Anthropicなど）と、データの保存地域（シンガポール）を把握する。
- 8の障害時の連絡手順をREADMEに書く。

初回の完了条件は、実際の機能変更を1件リリースし、stagingとproductionの履歴から同じタグ・SHAをたどれること。先にstagingのテストを意図的に失敗させ、その候補では本番ジョブが進めないことも確かめる。

[Release Pleaseの公式ワークフロー例](https://github.com/googleapis/release-please-action) · [Vercelのデプロイ環境](https://vercel.com/docs/deployments/environments) · [HCP Terraformのstate管理](https://developer.hashicorp.com/terraform/cloud-docs/workspaces/state)

## 8. ログで調査できるようにする

初回リリースでは、アプリ内の失敗をVercel Runtime Logsで調べられるようにする。担当者はログの場所と切り戻し手順をREADMEからたどれるようにする。Proプランのログの保存期間は1日のため、問い合わせを受けたらその日のうちに調べ、必要なログは個人情報を除いてIssueに書き写す。

| 対象 | 設定と確認方法 |
|---|---|
| サーバー側の主要操作 | 構造化ログに `operation`、`outcome`、`requestId`、`releaseSha` を記録する。招待の結果は `accepted`、`expired`、`unexpected_error` に分ける。問い合わせ時には対象環境とリクエストIDで絞り、どの版で何が起きたかを確認する。 |
| ブラウザ側の例外 | 最初の主要画面で `error.tsx` が捕捉した描画エラーと、`window` の `error`・`unhandledrejection` を同一オリジンの報告APIへ送る。APIは画面名・エラー種別・対象SHAのみを受け付けて記録する。招待URL、トークン、入力値、生の例外メッセージは収集対象から外す。 |

**スコープ外：監視と自動通知。** 初期構成では外形監視（UptimeRobotなど）やエラー急増の通知（Vercel Alerts）を導入せず、障害は利用者からの問い合わせとログの調査で扱う。Vercelだけでは外部から公開ページを定期確認できないため、導入時は外部の監視サービスを使う。導入の判断は「最初のリリース後に決めること」で行う。

**stagingでの受け入れ確認。** 主要画面でテスト用のブラウザ例外を起こし、Runtime Logsから該当する画面・種別・デプロイのSHAを特定できることを確かめる。

### 障害時の連絡手順

監視を入れないため、障害は利用者からの問い合わせで知る。次の項目をREADMEに書き、初回の本番公開までに担当者で合意する。

| 項目 | 決める内容 |
|---|---|
| 問い合わせ窓口 | 利用者が連絡する先を1つにする（例 サポート用メールアドレス）。画面のフッターやエラー画面から案内する。 |
| 一次対応 | 受けた人と代理の担当者。受けたら当日中にログを調べ始める（ログは1日で消える）。 |
| 切り戻しの判断 | 直前の版に戻すか、機能フラグを切るかを決める人。手順は7の「失敗した段階から復旧する」。 |
| 利用者への告知 | 影響がある場合の告知方法（例 画面のお知らせ、メール）と文面の承認者。 |
| 振り返り | 対応後にIssueを作り、原因、対応、再発防止のテストや手順を残す。 |

## 9. QAをエージェントに移す

### 9.1 Cloud Agentへの移行条件

同じSHAをチェックアウトしたエージェントが同じURLで同じテストを実行し、対象SHA・URL・終了コードをPRに返せることを確認する。意図的に期待値を崩したケースで失敗も正しく伝わったら、Previewジョブは実行をエージェントに委ね、その結果をチェックに反映する。テスト本体は一方だけで実行する。タイムアウトや結果未取得は「確認不能」とし、成功扱いにしない。

### 9.2 QAをClaude Managed Agentsで自動起動する

実装用の個人サブスクリプションに加え、Claude ConsoleでAPI課金を設定した段階で導入する。初回はQA用workspaceのDeveloper APIキーでセッションを1件起動し、テストユーザーで保護されたPreviewを開く。`agent-browser` と対応ブラウザが起動し、画面を操作して結果を取得できるかをここで実測する。ブラウザの実行に失敗したら「確認不能」と記録し、PreviewジョブでPlaywrightのスモークテストを継続する。

検証が通ったら、UI変更時は対象SHAのPreviewスモークテスト成功後に、GitHub Actionsが対象リポジトリとデプロイ先を照合して探索QAセッションを開始する。結果の収集とPRへの投稿はActionsが担当する。同じSHA・シナリオの通知が重複した場合は既存セッションを参照し、古いSHAの結果は最新コミットの判定に使わない。QAに渡すのはプレビューに必要な権限だけとする。[Managed Agentsの利用条件](https://platform.claude.com/docs/en/managed-agents/overview)

### 9.3 AnthropicのQA設定をTerraformで再現する

ブラウザ検証が通った設定を `infra/anthropic.tf` に移す。公式のβプロバイダー `anthropics/anthropic` を使い、Terraform 1.11以上と検証済みのプロバイダーバージョンを固定する。`anthropic_beta_agent` にQAの指示とツール、`anthropic_beta_environment` に実行環境と通信設定を定義する。既存資源を引き継ぐ場合はimportしてplanを確認する。Actionsは出力された2つのIDを参照し、PRごとのセッションはAPIから起動する。[公式プロバイダー](https://platform.claude.com/docs/en/cli-sdks-libraries/sdks/terraform)

Consoleの組織管理権限が使える段階で、QA用サービスアカウントとGitHub ActionsのOIDC連携を追加する。信頼条件を対象リポジトリの承認済みワークフローに限定し、短期認証でQAを1回実行できたら、CIに置いた長期APIキーを失効させる。[AnthropicのCI認証例](https://platform.claude.com/docs/en/cli-sdks-libraries/sdks/terraform/authentication)

## 10. 保守・マイグレーション

スキーマ変更はすべて1.5のPrisma Migrateで行い、DBを直接編集しない。スキーマ変更のPRでは、空DBからの構築と、旧スキーマに代表データを入れた状態からの移行を両方試す。初回リリース前にテストデータを別DBへ復元し、主要操作で読み取れることを確認して復元手順を記録する。

### バックアップと復元

本番のNeonプロジェクトはFreeプランで始める。過去の時点に戻せる期間（history window）は最大6時間、変更量は1GBまでで、定期バックアップは使えない。そのため次の2つで補う。

- **6時間以内なら時点を指定して戻す。** 誤削除などに気づいたら、Neonのinstant restoreで直前の時点に戻す。戻す前にTime Travel Assistで、その時点のデータを読み取り専用で確かめる。
- **本番のDB変更の前にブランチを残す。** 7の手順4で、マイグレーション適用直前の状態をバックアップ用ブランチとして残す。6時間を過ぎた後でも、DB変更による問題はこのブランチから戻せる。

初回リリース前に、stagingで時点指定の復元とバックアップ用ブランチからの復元を一度ずつ試し、所要時間と手順をREADMEに残す。利用者が増えて6時間では足りなくなったら、Launchプラン（最大7日）への変更を「最初のリリース後に決めること」で判断する。[Neonのinstant restore](https://neon.com/docs/introduction/branch-restore)

### マイグレーションの約束

- **マージ済みのマイグレーションは編集・削除しない。** 修正は新しいマイグレーションで行う。適用済みのファイルを書き換えると、Prismaが履歴の不一致として検出し、以後の適用が止まる。
- **列の置換は3回のリリースに分ける。** 新しい列の追加、既存データの移行、旧列の削除の順に進め、旧列の削除は旧版への切り戻しが不要になった後に行う。Prismaが自動生成する「列名の変更」は旧列の削除と新列の追加になることがあるため、`prisma migrate dev --create-only` でSQLを作り、データを移す処理を手で書いてからレビューに出す。
- **大きなテーブルへの変更はロック時間を見積もる。** インデックスの追加などで書き込みが止まる可能性がある場合は、設計メモに手順と所要時間を書いておく。
- **失敗したら履歴を確かめてから直す。** `prisma migrate deploy` が途中で失敗したら公開を止め、`prisma migrate status` で状態を確認する。DBを手で戻した後、`prisma migrate resolve` で該当のマイグレーションを「適用済み」か「取り消し済み」として記録してから、修正したマイグレーションを再度リリースする。手順は7の「失敗した段階から復旧する」に従う。
- **Prismaの更新はPRで行う。** `prisma`、`@prisma/client`、`@prisma/adapter-pg` は同じバージョンにそろえる。Dependabotでは3.3の `groups` で3つを1つのPRにまとめ、CIの空DBへの適用とPreviewのスモークテストが通ることを確認する。メジャーアップグレード（7から8など）は公式のアップグレードガイドを読み、別のIssueとして扱う。

### Dependabotの通知から本番反映まで

担当者はアラートの深刻度、該当バージョン、本番またはビルド時に使う経路、修正版の有無を確認する。修正PRでは差分とロックファイルをレビューし、アプリは必須CIの `pnpm verify` と対象Previewのスモークテスト、Terraformは初期化・検証とplanで影響を確かめる。DependabotのPRも本番用secretを渡さずに検証できる構成にする。

修正版がない場合や自動PRが作れない場合は、追跡Issueに担当者・暫定対応・再確認日を残す。アプリの修正はRelease Pleaseがリリース対象として扱うコミット（例 `fix(deps): …`）で取り込み、公開したタグとアラートを対応づける。ActionsやTerraformの修正は、該当ワークフローの実行またはplan・applyまで確認して閉じる。[セキュリティ更新の手順](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/secure-your-dependencies/configure-security-updates)

## 機能1件を届ける手順

1. **担当者がIssueを書く。** 利用者、期待する挙動、境界条件、対象外を記す。未決の仕様は担当者が決める。
2. **エージェントが変更を作る。** IssueごとにブランチとテストDBを用意する。受け入れ条件に対応するテストを追加し、手元で検証する。開発環境に渡すのは開発・テスト用の認証情報だけとする。
3. **CIがPRのコミットを検証する。** PRには受け入れ条件ごとのテスト結果とCI実行へのリンクを載せる。UIの変更ならプレビューURLか操作記録を、外部連携ならテスト環境での呼び出し結果を添える。記録には認証情報や顧客データを含めない。
4. **人がレビューして公開する。** 担当者はIssueの条件と実行結果を突き合わせる。承認後に機能PRをマージし、7の手順でstaging検証と本番公開を行う。利用者への影響が大きい変更は機能フラグで対象を絞る。
5. **担当者が本番で結果を確かめる。** Issueに書いた集計SQLで成功指標を確認し、対象操作のエラーをログで確認する。異常時にフラグを切るか、直前の版に戻せるかを公開前に決めておく。DB変更がある場合は、旧版のアプリでも移行後のスキーマを扱える順序で公開する。

### 記入例 — 招待リンクを24時間で失効させる

この機能の設計メモ例は `docs/designdoc/invitation-expiry.md`。招待は1.6のBetter Auth organizationプラグインを使い、`invitationExpiresIn` を24時間（86400秒）にする。期限の判定をプラグインに任せる部分も、下の境界条件のテストで確かめる。期限切れ画面で再招待を依頼する手段、参加APIでメンバーを作成する前に期限を判定する理由、公開前に発行済みのリンクの扱いを記す。既存リンクにも期限を適用する場合は、移行対象と、公開時に意図せず失効するリンクがないかを確かめる方法まで決めておく。

「24時間」の起点は発行時刻とし、判定にはサーバー時刻を使う。テストでは時計を固定する。

成功指標の例は「発行した招待のうち、期限内に承諾された割合」と「期限切れの招待を開いた後に再招待を依頼した割合」。どちらも招待テーブルの状態と日時から集計し、公開前後の4週間で比べる。

| 受け入れ条件 | PRで確認する証拠 |
|---|---|
| 発行から24時間の直前までは参加できる。 | 有効なリンクを使ったときだけメンバーが作成されるテスト。 |
| 24時間ちょうど、およびその直後は参加できない。 | 境界時刻それぞれでAPIが拒否し、メンバー数が増えないことを確認するテスト。 |
| 期限切れの理由が利用者に伝わる。 | 期限切れリンクを開くと理由が表示されるPlaywrightの実行結果。 |

画面に「期限切れ」と表示されても、APIが参加を許していれば仕様を満たさない。レビューでは表示とDBの状態の両方を見る。

## 最初のリリース後に決めること

依頼から公開までを振り返り、人の作業が集中した箇所を1つ選ぶ。環境構築で止まったならセットアップを直し、レビューで仕様の確認が続いたならIssueの記入例を直す。

ログの保存期間（Proの1日。延長するならObservability PlusかLog Drain）と、本番DBの復元期間（NeonのFreeで6時間。延長するならLaunch）も、実際の問い合わせと障害の経験をもとに見直す。

監視と自動通知（8でスコープ外としたもの）は、利用者への影響を問い合わせより先に知る必要が出た時点で導入する。公開ページの停止はVercelの外にある外形監視（例 UptimeRobot。公式Terraformプロバイダー `uptimerobot/uptimerobot` で `infra/` に定義できる）、アプリ内のエラー急増はVercel Alerts（Pro以上でObservabilityを有効化）、主要操作の常時確認はPlaywrightシナリオの定期実行で扱う。

同種の依頼が繰り返され、成功条件を機械的に確認できるようになったら、その種類に絞って専用の手順を作る。たとえば外部連携なら、入力を「接続先の仕様とテスト用アカウント」、出力を「コネクタのPRと各操作の実行結果」と定める。RampのIntegration Factoryも、外部連携の実装からテストまでをまとめ、エンジニアが結果を確認できる形にしている。[Rampによる実装事例](https://engineering.ramp.com/post/integrations-that-write-themselves)

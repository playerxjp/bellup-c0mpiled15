# infra

GitHub・Vercel・Neon の設定を Terraform で管理する（[bootstrap.md](../bootstrap.md) 3 章）。state と plan・apply は HCP Terraform のワークスペースが持つ。手元から apply しない。

組織名・リポジトリ名・トークンなど、アカウント固有の値はリポジトリに書かない。すべて HCP Terraform のワークスペース変数で渡す。

| ファイル | 内容 |
|---|---|
| `versions.tf` | Terraform とプロバイダーの版、HCP Terraform への接続（組織とワークスペースは環境変数） |
| `variables.tf` | アカウント固有の入力 |
| `github.tf` | リポジトリ設定、Dependabot、secret scanning、デフォルトブランチの ruleset |
| `github_environments.tf` | Actions の環境（preview・staging・production）と、その変数・秘密情報 |
| `vercel.tf` | 検証用 Vercel プロジェクト、環境変数、保護の bypass |
| `neon.tf` | 検証用 Neon プロジェクト（preview-base・staging） |

本番の Vercel・Neon プロジェクトは、検証環境で一連の手順が通ってから別の PR で追加する（bootstrap 3.1 手順 4）。

GitHub の環境に渡す秘密情報（bypass シークレットなど）は HCP Terraform の state にも残る。state を読める人を絞る。

## 初回の準備

以下の `<owner>` は GitHub の Organization 名、`<repo>` はリポジトリ名、`<hcp-org>` は HCP Terraform の Organization 名。

1. **トークンを作る。**
   - GitHub: Settings → Developer settings → Fine-grained tokens。Resource owner を `<owner>`、Repository access を `<repo>` だけにする。Repository permissions は **Administration**・**Environments**・**Secrets**・**Variables** を Read and write（Metadata: Read-only は自動）。有効期限を設定する。
   - Vercel: チームのスコープで Terraform 用のトークン。
   - Neon: Organization の API キー（Terraform 用）。
2. **ワークスペースを作る。** HCP Terraform の `<hcp-org>` で New → Workspace → **Version Control Workflow** を選び、`<owner>/<repo>` を接続する。
3. **ワークスペースを設定する。**
   - Settings → General → Terraform Version: `mise.toml` と同じ版
   - Settings → Version Control → Terraform Working Directory: `infra`、Automatic Run Triggering: **Only trigger runs when files in specified paths change**（`infra/`）
   - Variables → Workspace variables に次を登録する

     | 種類 | キー | 値 | Sensitive |
     |---|---|---|---|
     | Environment variable | `GITHUB_TOKEN` | 手順 1 の GitHub トークン | ✓ |
     | Environment variable | `VERCEL_API_TOKEN` | 手順 1 の Vercel トークン | ✓ |
     | Environment variable | `NEON_API_KEY` | 手順 1 の Neon API キー | ✓ |
     | Terraform variable | `github_owner` | `<owner>` | |
     | Terraform variable | `repository_name` | `<repo>` | |
     | Terraform variable | `repository_description` | 任意 | |
     | Terraform variable | `vercel_team` | Vercel のチーム ID | |
     | Terraform variable | `neon_org_id` | Neon の Organization ID | |
     | Terraform variable | `app_name` | プロジェクト名の接頭辞（例 `bellup`） | |
     | Terraform variable | `staging_domain` | 任意。独自ドメインを使うときだけ。無ければ `<app_name>-verification.vercel.app` | |
     | Terraform variable | `better_auth_secret_preview` | `openssl rand -base64 32` で生成 | ✓ |
     | Terraform variable | `seed_user_password` | テストユーザーのパスワード | ✓ |
     | Terraform variable | `production_reviewer_ids` | 本番の承認者の GitHub ユーザー ID（HCL の list、例 `[12345]`） | |

4. **初回の run を確認する。** plan で、`github_repository.this` が **import** され、既存リポジトリにはマージ方式などの **update** だけが出ることを確かめてから apply する。`destroy` が出たら apply しない。Neon はリージョンを後から変えられないため、`neon.tf` の `neon_region` もこの時点で確認する。
5. **Vercel–Neon 連携を追加する。** Vercel の Marketplace で Neon を検証用プロジェクトにつなぎ、Preview ごとにブランチを作る設定にして、分岐元を `preview-base` にする。

手元から `terraform plan` を試す場合は、`terraform login` の後に `TF_CLOUD_ORGANIZATION=<hcp-org>` と `TF_WORKSPACE=<ワークスペース名>` を環境変数で渡す。

## 初回 apply 後に確かめること

- PR を開くと Vercel の Preview ができ、Neon に PR 専用ブランチができる。PR を閉じるとブランチが消える
- Preview の URL をログアウトした状態で開くと Vercel Authentication で止まる
- `E2E_BASE_URL=<Preview の URL> VERCEL_AUTOMATION_BYPASS_SECRET=<値> pnpm e2e` が通る（ヘッダー、ログインのレート制限）
- 失敗する CI の PR で、マージボタンが押せない（ruleset）
- Dependabot alerts が見え、更新 PR のタイトルが Conventional Commits になっている
- `main` への push で検証プロジェクトがデプロイされない

## 変更の流れ

`infra/` を変える PR では、HCP Terraform が speculative plan を PR のチェックに表示する。plan の対象を確認してマージし、デフォルトブランチの run を apply する。CI の `infra` ジョブは `terraform fmt` と `validate` だけを行う。

プロバイダーを更新したら、HCP（linux_amd64）と開発環境の両方のハッシュを記録する。

```sh
terraform providers lock -platform=linux_amd64 -platform=linux_arm64 -platform=darwin_arm64 -platform=darwin_amd64
```

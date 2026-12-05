# Vercel のプロジェクト（bootstrap 3.1・3.4・3.5）。
# 検証用: PR の Preview と、固定 staging（production ターゲット）。
# 本番プロジェクトは、検証環境で一連の手順が通ってから次の PR で追加する（bootstrap 3.1 手順 4）。

locals {
  vercel_regions = ["sin1"] # Neon のシンガポールとそろえる
  # mise.toml の Node.js メジャーとそろえる。Vercel が対応していない版なら apply が失敗するので、初回に照合する（bootstrap 1.1）
  node_version = "26.x"
}

resource "vercel_project" "verification" {
  name           = "${var.app_name}-verification"
  framework      = "nextjs"
  root_directory = "apps/web"
  node_version   = local.node_version

  git_repository = {
    type = "github"
    repo = "${var.github_owner}/${var.repository_name}"
  }

  # Git 連携は PR の Preview にだけ使う。main の自動デプロイは止め、staging への公開はリリースジョブに一本化する。
  # ignore_command が 0 で終わるとビルドを省略する。
  ignore_command = "[ \"$VERCEL_ENV\" = \"production\" ]"

  # チームのメンバー以外は Preview と staging を開けない（bootstrap 3.5）。
  # standard_protection は独自ドメイン（staging_domain）を守らない。守るには all_deployments（プランにより追加料金）を使う。
  vercel_authentication = {
    deployment_type = var.verification_protection
  }

  # fork からの PR では秘密情報を含むビルドを自動で走らせない
  git_fork_protection = true

  # GitHub の Deployments を作り、デプロイ固有の URL を渡す。preview-checks がコミットに対応する Preview を探すのに使う（bootstrap 6.1）
  git_provider_options = {
    create_deployments = true
  }

  resource_config = {
    function_default_regions = local.vercel_regions
  }

  automatically_expose_system_environment_variables = true
}

resource "vercel_project_domain" "staging" {
  count      = var.staging_domain == null ? 0 : 1
  project_id = vercel_project.verification.id
  domain     = var.staging_domain
}

# --- 環境変数（bootstrap 3.4）。DATABASE_URL・DATABASE_URL_UNPOOLED は Vercel–Neon 連携が設定する ---

resource "vercel_project_environment_variable" "verification_auth_secret" {
  project_id = vercel_project.verification.id
  key        = "BETTER_AUTH_SECRET"
  value      = var.better_auth_secret_preview
  target     = ["preview", "production"]
  sensitive  = true
}

# Preview は BETTER_AUTH_URL を置かず、アプリが VERCEL_URL から組み立てる。
# staging もドメインがなければ置かない（VERCEL_URL から組み立てる）。
resource "vercel_project_environment_variable" "staging_auth_url" {
  count      = var.staging_domain == null ? 0 : 1
  project_id = vercel_project.verification.id
  key        = "BETTER_AUTH_URL"
  value      = "https://${var.staging_domain}"
  target     = ["production"]
  sensitive  = false
}

resource "vercel_project_environment_variable" "preview_seed_email" {
  project_id = vercel_project.verification.id
  key        = "SEED_USER_EMAIL"
  value      = "owner@example.com"
  target     = ["preview"]
  sensitive  = false
}

resource "vercel_project_environment_variable" "preview_seed_password" {
  project_id = vercel_project.verification.id
  key        = "SEED_USER_PASSWORD"
  value      = var.seed_user_password
  target     = ["preview"]
  sensitive  = true
}

# --- 自動テスト用の保護の通過（bootstrap 3.5）。用途ごとに分け、漏れたらその用途だけ無効にする ---
# QA エージェント用は bootstrap 9 で足す。本番プロジェクトには作らない。

resource "vercel_project_protection_bypass" "playwright" {
  project_id = vercel_project.verification.id
  note       = "Playwright (GitHub Actions)"
}

# WAF のレート制限（bootstrap 3.6）は、Better Auth 以外の入口（報告 API など）を作るときに足す。

# GitHub Actions の環境ごとの変数と秘密情報（bootstrap 3.4）。
# リポジトリ全体ではなく環境ごとに登録し、production には承認者を付ける。Dependabot の PR には渡さない。
# ここで渡す値は HCP Terraform の state にも残るため、state の閲覧権限を絞る。
# デプロイ用のトークンと本番の値は、使うジョブを追加するとき（bootstrap 7）に足す。

resource "github_repository_environment" "preview" {
  repository  = github_repository.this.name
  environment = "preview"
}

resource "github_repository_environment" "staging" {
  repository  = github_repository.this.name
  environment = "staging"

  deployment_branch_policy {
    protected_branches     = true
    custom_branch_policies = false
  }
}

resource "github_repository_environment" "production" {
  repository          = github_repository.this.name
  environment         = "production"
  prevent_self_review = false

  reviewers {
    users = var.production_reviewer_ids
  }

  deployment_branch_policy {
    protected_branches     = true
    custom_branch_policies = false
  }
}

locals {
  # 環境ごとの変数（秘密情報ではないもの）
  environment_variables = {
    preview = {
      VERCEL_ORG_ID     = var.vercel_team
      VERCEL_PROJECT_ID = vercel_project.verification.id
      NEON_PROJECT_ID   = neon_project.verification.id
      NEON_BASE_BRANCH  = "preview-base"
    }
    staging = merge(
      {
        VERCEL_ORG_ID     = var.vercel_team
        VERCEL_PROJECT_ID = vercel_project.verification.id
        NEON_PROJECT_ID   = neon_project.verification.id
        NEON_BRANCH       = neon_branch.staging.name
      },
      # デスクトップアプリが開く URL（desktop-release.yml）。固定ドメインがあるときだけ入れる
      var.staging_domain == null ? {} : { BELLUP_URL = "https://${var.staging_domain}" },
    )
  }

  environment_variable_entries = merge([
    for env, vars in local.environment_variables : {
      for key, value in vars : "${env}/${key}" => { environment = env, key = key, value = value }
    }
  ]...)
}

resource "github_actions_environment_variable" "this" {
  for_each = local.environment_variable_entries

  repository    = github_repository.this.name
  environment   = each.value.environment
  variable_name = each.value.key
  value         = each.value.value

  depends_on = [
    github_repository_environment.preview,
    github_repository_environment.staging,
  ]
}

# Playwright が Preview と staging の保護を通過するシークレット（bootstrap 3.5）
resource "github_actions_environment_secret" "bypass" {
  for_each = toset(["preview", "staging"])

  repository  = github_repository.this.name
  environment = each.key
  secret_name = "VERCEL_AUTOMATION_BYPASS_SECRET"
  value       = vercel_project_protection_bypass.playwright.secret

  depends_on = [
    github_repository_environment.preview,
    github_repository_environment.staging,
  ]
}

resource "github_actions_environment_secret" "preview_seed_password" {
  repository  = github_repository.this.name
  environment = github_repository_environment.preview.environment
  secret_name = "SEED_USER_PASSWORD"
  value       = var.seed_user_password
}

# preview-checks が PR 専用 DB の接続先を取得する（bootstrap 6.1）。検証用プロジェクトだけに権限を絞ったキーを渡す
resource "github_actions_environment_secret" "preview_neon_api_key" {
  repository  = github_repository.this.name
  environment = github_repository_environment.preview.environment
  secret_name = "NEON_API_KEY"
  value       = var.neon_api_key_verification
}

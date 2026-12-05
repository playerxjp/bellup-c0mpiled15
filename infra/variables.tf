# アカウント固有の値は既定値を持たせず、HCP Terraform のワークスペース変数（Terraform variable）で渡す。

variable "github_owner" {
  description = "リポジトリを所有する GitHub の Organization またはユーザー"
  type        = string
}

variable "repository_name" {
  description = "管理対象のリポジトリ名"
  type        = string
}

variable "repository_description" {
  description = "リポジトリの説明"
  type        = string
  default     = ""
}

variable "repository_visibility" {
  description = "public または private"
  type        = string
  default     = "public"

  validation {
    condition     = contains(["public", "private"], var.repository_visibility)
    error_message = "repository_visibility must be public or private."
  }
}

# --- Vercel・Neon（bootstrap 3.1・3.4） ---

variable "vercel_team" {
  description = "Vercel のチーム ID または slug"
  type        = string
}

variable "neon_org_id" {
  description = "Neon の Organization ID"
  type        = string
}

variable "app_name" {
  description = "Vercel プロジェクトと Neon プロジェクトの名前の接頭辞"
  type        = string
}

variable "staging_domain" {
  description = "検証用プロジェクトの固定 staging ドメイン（例 staging.example.com）。null なら Vercel が割り当てる URL を使う"
  type        = string
  default     = null
}

variable "better_auth_secret_preview" {
  description = "Preview と staging の BETTER_AUTH_SECRET（openssl rand -base64 32）"
  type        = string
  sensitive   = true
}

variable "seed_user_password" {
  description = "PR 専用 DB の seed と Playwright が使うテストユーザーのパスワード。Preview にだけ置く"
  type        = string
  sensitive   = true
}

variable "verification_protection" {
  description = "検証用プロジェクトの Vercel Authentication。独自ドメインの staging も守るなら all_deployments"
  type        = string
  default     = "standard_protection"
}

# --- GitHub Actions の環境（bootstrap 3.4） ---

variable "neon_api_key_verification" {
  description = "検証用 Neon プロジェクトだけを操作できる API キー（Project-scoped）。preview-checks が PR 専用 DB の接続先を取得し、マイグレーションする（bootstrap 6.1）"
  type        = string
  sensitive   = true
}

variable "production_reviewer_ids" {
  description = "production 環境の承認者（GitHub のユーザー ID）"
  type        = list(number)
  default     = []
}

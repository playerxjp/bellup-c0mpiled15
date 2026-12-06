# Neon の PostgreSQL（bootstrap 3.1・10）。
# Neon には東京リージョンがなく、作成後にリージョンを変えられないため、最初の apply 前に確認する。
# PR 専用 DB の作成・削除と DATABASE_URL の設定は Vercel–Neon 連携（Vercel Marketplace）が担う。Terraform では定義しない。
# 本番プロジェクトは次の PR で追加する。

locals {
  neon_region = "aws-ap-southeast-1" # シンガポール。Vercel の sin1 とそろえる
  pg_version  = 17                   # compose.yaml と CI の postgres イメージとそろえる
}

# 検証用。Preview（PR 専用ブランチの分岐元）と staging を持つ。
resource "neon_project" "verification" {
  name       = "${var.app_name}-verification"
  org_id     = var.neon_org_id
  region_id  = local.neon_region
  pg_version = local.pg_version

  # Free プランの復元期間の上限（6 時間）
  history_retention_seconds = 21600

  # 既定ブランチを PR 専用ブランチの分岐元にする。Vercel–Neon 連携の設定でこのブランチを指定する。
  branch = {
    name = "preview-base"
  }

  lifecycle {
    prevent_destroy = true
  }
}

# 常設の staging DB。staging のビルドが migrate deploy する（vercel.tf の build_command）。リリースジョブ（bootstrap 7）ができたらそちらに移す
# 保護ブランチ（protected = true）は Free プランでは使えない（BRANCHES_PROTECTED_LIMIT_EXCEEDED）。
# 有料プランに上げたら保護して、誤った削除やリセットを防ぐ。
resource "neon_branch" "staging" {
  project_id = neon_project.verification.id
  parent_id  = neon_project.verification.branch.id
  name       = "staging"
}

resource "neon_endpoint" "staging" {
  project_id = neon_project.verification.id
  branch_id  = neon_branch.staging.id
  type       = "read_write"
}

# Free・Launch プランはブランチが 1 プロジェクト 10 本まで。
# 常設 2 本（preview-base・staging）を除いた 8 本が、同時に開ける PR の上限になる。

# 認証情報はすべて HCP Terraform の機密環境変数から渡す。リポジトリには書かない。
#   GITHUB_TOKEN       対象リポジトリだけの fine-grained token
#   VERCEL_API_TOKEN   Vercel チームのトークン
#   NEON_API_KEY       Neon Organization の API キー

provider "github" {
  owner = var.github_owner
}

provider "vercel" {
  team = var.vercel_team
}

provider "neon" {}

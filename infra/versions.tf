terraform {
  # mise.toml の Terraform と同じ系列。HCP Terraform ワークスペースの実行バージョンも合わせる。
  required_version = "~> 1.17.0"

  # state と実行は HCP Terraform のワークスペースが持つ（bootstrap 3.1）。
  # 組織名とワークスペース名はリポジトリに書かず、環境変数 TF_CLOUD_ORGANIZATION と TF_WORKSPACE で渡す。
  cloud {}

  required_providers {
    github = {
      source  = "integrations/github"
      version = "6.13.0"
    }
    vercel = {
      source  = "vercel/vercel"
      version = "5.30.1"
    }
    # β版のため完全なバージョンで固定する（bootstrap 3.1）
    neon = {
      source  = "neondatabase/neon"
      version = "0.19.0-beta.5"
    }
  }
}

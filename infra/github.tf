# GitHub リポジトリの設定（bootstrap 3.2）。対象はこのリポジトリだけ。

# 既存のリポジトリを state に取り込む。初回 apply 後は残しておいても何もしない。
import {
  to = github_repository.this
  id = var.repository_name
}

resource "github_repository" "this" {
  name        = var.repository_name
  description = var.repository_description
  visibility  = var.repository_visibility

  has_issues   = true
  has_projects = true
  has_wiki     = true

  # main へはスカッシュマージだけ。PR タイトルがそのままコミットメッセージになる（bootstrap 1.3）
  allow_squash_merge          = true
  allow_merge_commit          = false
  allow_rebase_merge          = false
  squash_merge_commit_title   = "PR_TITLE"
  squash_merge_commit_message = "BLANK"
  delete_branch_on_merge      = true
  allow_update_branch         = true

  # 秘密情報のコミットを検出し、push を止める（bootstrap 3.4）
  security_and_analysis {
    secret_scanning {
      status = "enabled"
    }
    secret_scanning_push_protection {
      status = "enabled"
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

# Dependabot alerts と security updates（bootstrap 3.3）
resource "github_repository_vulnerability_alerts" "this" {
  repository = github_repository.this.name
  enabled    = true
}

resource "github_repository_dependabot_security_updates" "this" {
  depends_on = [github_repository_vulnerability_alerts.this]

  repository = github_repository.this.name
  enabled    = true
}

# デフォルトブランチの保護。PR 経由の変更と必須 CI を求める（bootstrap 3.2）
resource "github_repository_ruleset" "main" {
  name        = "main"
  repository  = github_repository.this.name
  target      = "branch"
  enforcement = "active"

  conditions {
    ref_name {
      include = ["~DEFAULT_BRANCH"]
      exclude = []
    }
  }

  rules {
    deletion         = true
    non_fast_forward = true

    pull_request {
      allowed_merge_methods             = ["squash"]
      required_approving_review_count   = 0
      dismiss_stale_reviews_on_push     = true
      require_last_push_approval        = false
      required_review_thread_resolution = true
    }

    # ci.yml のジョブ名。integration_id 15368 は GitHub Actions
    required_status_checks {
      strict_required_status_checks_policy = true

      required_check {
        context        = "verify"
        integration_id = 15368
      }
      required_check {
        context        = "pr-title"
        integration_id = 15368
      }
    }
  }
}

# issue のラベル。issue テンプレート（.github/ISSUE_TEMPLATE/）が付けるものと、エージェントに渡す状態（AGENTS.md）に揃える
locals {
  issue_labels = {
    bug          = { color = "d73a4a", description = "期待どおりに動かない" }
    enhancement  = { color = "a2eeef", description = "新機能・改善" }
    task         = { color = "c5def5", description = "開発・運用の作業" }
    intake       = { color = "d4c5f9", description = "要望メモ。/intake で機能要望に整える" }
    agent-task   = { color = "bfd4f2", description = "エージェントに渡す 1 PR 分の実装単位" }
    needs-design = { color = "fbca04", description = "設計メモが未確定。エージェントに渡さない" }
    agent-ready  = { color = "0e8a16", description = "項目と依存が揃った。エージェントに渡してよい" }
    blocked      = { color = "e99695", description = "依存する issue のマージ待ち" }
    needs-human  = { color = "d93f0b", description = "エージェントが止まる条件に当たり、人の判断を待っている" }
  }
}

# bug と enhancement は GitHub がリポジトリ作成時に作る既定のラベル。既存のものを取り込んで管理する
import {
  to = github_issue_label.this["bug"]
  id = "${var.repository_name}:bug"
}

import {
  to = github_issue_label.this["enhancement"]
  id = "${var.repository_name}:enhancement"
}

resource "github_issue_label" "this" {
  for_each = local.issue_labels

  repository  = github_repository.this.name
  name        = each.key
  color       = each.value.color
  description = each.value.description
}

output "repository_url" {
  value = github_repository.this.html_url
}

output "vercel_verification_project_id" {
  value = vercel_project.verification.id
}

output "neon_verification_project_id" {
  value = neon_project.verification.id
}

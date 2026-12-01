output "site_url" {
  value = "https://${aws_cloudfront_distribution.web.domain_name}"
}

output "cloudfront_distribution_id" {
  value = aws_cloudfront_distribution.web.id
}

output "web_bucket" {
  value = aws_s3_bucket.web.bucket
}

output "ecr_repository_url" {
  value = aws_ecr_repository.api.repository_url
}

output "asg_name" {
  value = aws_autoscaling_group.api.name
}

output "alb_dns_name" {
  description = "Not directly usable: the ALB refuses requests without the CloudFront secret header."
  value       = aws_lb.api.dns_name
}

output "rds_endpoint" {
  value = aws_db_instance.main.address
}

output "github_deploy_role_arn" {
  value = try(aws_iam_role.github_deploy[0].arn, null)
}
output "region" { value = var.region }

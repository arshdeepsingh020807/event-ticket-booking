variable "region" {
  type    = string
  default = "ap-south-1"
}

variable "environment" {
  type    = string
  default = "demo"
}

variable "name" {
  description = "Prefix for resource names."
  type        = string
  default     = "houseful"
}

variable "vpc_cidr" {
  type    = string
  default = "10.20.0.0/16"
}

variable "instance_type" {
  description = "Graviton (arm64) instance for the API; the image is built for linux/arm64."
  type        = string
  default     = "t4g.small"
}

variable "asg_min" {
  type    = number
  default = 1
}

variable "asg_max" {
  description = "Hard cap on instances; also bounds RDS connections (max x db_pool_size)."
  type        = number
  default     = 3
}

variable "asg_desired" {
  type    = number
  default = 1
}

variable "cpu_target" {
  description = "Target average CPU % for the target-tracking policy."
  type        = number
  default     = 60
}

variable "requests_per_target" {
  description = "Target ALB requests per instance per minute. Set from the measured per-instance capacity (see docs/testing)."
  type        = number
  default     = 1200
}

variable "image_tag" {
  description = "First image tag (git SHA). Later releases update the SSM parameter via deploy.sh or CI."
  type        = string
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "db_pool_size" {
  description = "Connections per API instance; asg_max x this must stay well under RDS max_connections."
  type        = number
  default     = 15
}

variable "hold_seconds" {
  type    = number
  default = 300
}

variable "notification_email" {
  description = "Inbox subscribed to booking notifications (must confirm the SNS email)."
  type        = string
}

variable "alert_email" {
  description = "Inbox for budget and operational alarms."
  type        = string
}

variable "monthly_budget_usd" {
  type    = number
  default = 15
}

variable "github_repository" {
  description = "owner/repo allowed to deploy through GitHub OIDC; empty disables the CI role."
  type        = string
  default     = ""
}

terraform {
  required_version = ">= 1.9"
  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 6.74" }
    random = { source = "hashicorp/random", version = "~> 3.9" }
  }
  # Local state keeps the student setup free; docs/deployment explains moving it to S3 for a shared team.
}

provider "aws" {
  region = var.region
  default_tags {
    tags = { Project = "houseful", Environment = var.environment, ManagedBy = "terraform" }
  }
}

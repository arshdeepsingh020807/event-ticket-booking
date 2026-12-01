# Secrets live in SSM Parameter Store (standard tier, free) and are read by instances at boot through their role.
resource "random_password" "db" {
  length  = 32
  special = false
}

resource "random_password" "jwt" {
  length  = 64
  special = false
}

resource "random_password" "origin" {
  length  = 40
  special = false
}

resource "random_password" "loadtest" {
  length  = 40
  special = false
}

locals {
  secrets = {
    db_password  = random_password.db.result
    jwt_secret   = random_password.jwt.result
    origin_token = random_password.origin.result
    loadtest_key = random_password.loadtest.result
  }
}

# The image tag instances run. Deploys update it and start an instance refresh, so app releases do not need
# Terraform state; Terraform only sets the first value.
resource "aws_ssm_parameter" "image_tag" {
  name  = "/${var.name}/image_tag"
  type  = "String"
  value = var.image_tag
  lifecycle {
    ignore_changes = [value]
  }
}

resource "aws_ssm_parameter" "secret" {
  for_each = local.secrets
  name     = "/${var.name}/${each.key}"
  type     = "SecureString"
  value    = each.value
}

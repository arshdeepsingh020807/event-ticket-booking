#!/usr/bin/env bash
# Deletes every billable resource Terraform created, then lists anything left over. Run after each session.
set -euo pipefail
cd "$(dirname "$0")/../.."
TF=infrastructure/terraform
terraform -chdir=$TF destroy -input=false -var "image_tag=destroy"
"$(dirname "$0")/sweep.sh"

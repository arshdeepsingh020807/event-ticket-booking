#!/usr/bin/env bash
# Builds, pushes and deploys the current commit. Usage: infrastructure/scripts/deploy.sh
# Needs: AWS credentials (aws sso login / aws configure), Docker, Terraform, and terraform/terraform.tfvars.
set -euo pipefail
cd "$(dirname "$0")/../.."
TF=infrastructure/terraform

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Commit or stash changes first: the deployed image is tagged with the commit it was built from." >&2
  exit 1
fi
TAG="$(git rev-parse --short=12 HEAD)"
REGION="$(terraform -chdir=$TF output -raw region 2>/dev/null || echo ap-south-1)"

echo "==> Ensuring the image registry exists"
terraform -chdir=$TF init -input=false >/dev/null
terraform -chdir=$TF apply -input=false -auto-approve -target=aws_ecr_repository.api -target=aws_ecr_lifecycle_policy.api -var "image_tag=$TAG"
ECR="$(terraform -chdir=$TF output -raw ecr_repository_url)"

if aws ecr describe-images --region "$REGION" --repository-name "${ECR##*/}" --image-ids "imageTag=$TAG" >/dev/null 2>&1; then
  echo "==> Image $TAG already in ECR"
else
  echo "==> Building and pushing $ECR:$TAG (linux/arm64 for Graviton)"
  docker build --platform linux/arm64 -f backend/Dockerfile -t "$ECR:$TAG" .
  aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "${ECR%%/*}"
  docker push "$ECR:$TAG"
fi

echo "==> Applying infrastructure"
terraform -chdir=$TF apply -input=false -var "image_tag=$TAG"

PARAM="/houseful/image_tag"
if [[ "$(aws ssm get-parameter --region "$REGION" --name "$PARAM" --query Parameter.Value --output text)" != "$TAG" ]]; then
  echo "==> Releasing $TAG: rolling instances one at a time behind the load balancer"
  aws ssm put-parameter --region "$REGION" --name "$PARAM" --value "$TAG" --overwrite >/dev/null
  aws autoscaling start-instance-refresh --region "$REGION" --auto-scaling-group-name "$(terraform -chdir=$TF output -raw asg_name)" \
    --preferences '{"MinHealthyPercentage":100,"MaxHealthyPercentage":200}' >/dev/null
fi

echo "==> Publishing the frontend"
npm run build -w shared && npm run build -w frontend
BUCKET="$(terraform -chdir=$TF output -raw web_bucket)"
DIST="$(terraform -chdir=$TF output -raw cloudfront_distribution_id)"
# Fingerprinted assets never change; everything else is revalidated so a deploy shows up immediately.
aws s3 sync frontend/dist "s3://$BUCKET" --delete --exclude "index.html" --exclude "assets/*" --cache-control "public, max-age=86400"
aws s3 sync frontend/dist/assets "s3://$BUCKET/assets" --delete --cache-control "public, max-age=31536000, immutable"
aws s3 cp frontend/dist/index.html "s3://$BUCKET/index.html" --cache-control "no-cache" --content-type "text/html; charset=utf-8"
aws cloudfront create-invalidation --distribution-id "$DIST" --paths "/index.html" "/" >/dev/null

echo "==> Done: $(terraform -chdir=$TF output -raw site_url)"

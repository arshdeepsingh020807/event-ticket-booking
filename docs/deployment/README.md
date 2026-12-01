# Deployment

Region `ap-south-1` (Mumbai). Everything is created by Terraform and removed by `destroy.sh`. Read the
[cost estimate](cost-estimate.md) first: the stack costs about USD 0.08 per hour idle, so **destroy it after every session**.

## One-time setup

1. **Tools:** Terraform 1.9+, AWS CLI v2, Docker, Node.js 24+.
2. **AWS credentials:** an IAM user or SSO role allowed to create the resources (AdministratorAccess is simplest for a
   personal academic account). Run `aws configure` and set region `ap-south-1`, then check with `aws sts get-caller-identity`.
3. **Variables:**
   ```bash
   cp infrastructure/terraform/terraform.tfvars.example infrastructure/terraform/terraform.tfvars
   ```
   Set `notification_email` (receives booking notifications) and `alert_email` (budget and alarm emails). To let
   GitHub Actions deploy, also set `github_repository = "<owner>/<repo>"`.

## Deploy

```bash
infrastructure/scripts/deploy.sh
```

The script:

1. Refuses to run with uncommitted changes, because the image is tagged with the commit it was built from.
2. Creates the ECR repository, then builds and pushes the `linux/arm64` image for Graviton instances.
3. Runs `terraform apply` for the VPC, ALB, ASG, RDS, S3, CloudFront, SNS, alarms, dashboard and budget. The first
   apply takes about 15 minutes, mostly RDS and CloudFront.
4. Sets `/houseful/image_tag` and starts an instance refresh, so instances roll one at a time behind the load balancer.
5. Builds the SPA and uploads it with cache headers (hashed assets immutable, `index.html` no-cache), then invalidates CloudFront.

Afterwards:

- **Confirm both SNS subscription emails** (the links AWS sends to `notification_email` and `alert_email`).
- **Seed demo data once**, with a password you choose, from an instance through SSM Session Manager:
  ```bash
  aws ssm start-session --target <instance-id>
  sudo docker exec -e SEED_PASSWORD='<choose one>' houseful-api node dist/seeds/seed.js --reset
  ```

## Releasing a new version

Either run `deploy.sh` again, or start the **CI** workflow manually on `main` with **deploy** ticked. That path needs
the repository variables `AWS_DEPLOY_ROLE_ARN` (Terraform output `github_deploy_role_arn`), `WEB_BUCKET` and
`CLOUDFRONT_DISTRIBUTION_ID`, plus a `production` environment with a required reviewer. CI deploys only after
every check has passed, and authenticates with GitHub OIDC, so no AWS keys are stored.

## Verify

```bash
URL=$(terraform -chdir=infrastructure/terraform output -raw site_url)
curl -s $URL/api/health/ready                                    # {"status":"ready"}
for i in $(seq 1 10); do curl -s -D - -o /dev/null $URL/api/events | grep -i x-backend-node; done
curl -s -o /dev/null -w "%{http_code}\n" http://$(terraform -chdir=infrastructure/terraform output -raw alb_dns_name)/api/events   # 403: ALB only accepts CloudFront
```

## Demo preparation

1. Deploy at least 30 minutes before the session, then seed data and confirm the SNS email.
2. Open the site, sign in as the admin, and open **Cloud monitor** on a second screen.
3. Fetch the load-test key: `aws ssm get-parameter --name /houseful/loadtest_key --with-decryption --query Parameter.Value --output text`.
4. Run the flash-sale scenario from `load-tests/` (see its README) and narrate the monitor as instances join.
5. Keep the recorded fallback run (video and saved results) ready in case the network or AWS is slow.

## Destroy and clean up

```bash
infrastructure/scripts/destroy.sh
```

This runs `terraform destroy`, then `sweep.sh`, which lists anything still billable in the region: tagged
resources, unattached volumes, unused Elastic IPs, manual snapshots, load balancers, RDS instances and log groups.
Empty sections mean nothing is left. AWS Budgets only **alert** and do not stop spending, so the sweep is the real safety net.

## Troubleshooting

| Symptom                             | Likely cause and fix                                                                                                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Targets stay `unhealthy`            | Check the boot log on the instance (`/var/log/houseful-boot.log`) through Session Manager: usually an image tag that does not exist in ECR, or the database not yet available |
| `403 Forbidden` from the site's API | Calling the ALB directly; use the CloudFront URL                                                                                                                              |
| No booking emails                   | The SNS subscription is still "pending confirmation"; click the link AWS emailed                                                                                              |
| Cloud monitor shows "Local mode"    | The instance has no `ASG_NAME`/`ALB_ARN_SUFFIX` set; redeploy so user data is current                                                                                         |
| Scaling does not start              | Metrics take 1–3 minutes to publish and target tracking needs a few breaching minutes; check the ASG activity history                                                         |

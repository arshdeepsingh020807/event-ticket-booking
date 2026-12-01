# AWS cost estimate (ap-south-1, Mumbai)

These prices were read on **30 November 2026** from the AWS public Price List files
(`pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<service>/current/ap-south-1/index.json`) and the EC2 on-demand
price map that the AWS pricing page uses. Re-check them before provisioning, because AWS changes prices without notice.

## Unit prices (on-demand, USD)

| Resource                              | Price                                                 | Notes                                                    |
| ------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------- |
| Application Load Balancer             | $0.0239 per hour, plus $0.008 per LCU-hour            | Partial hours are billed as full hours                   |
| EC2 t4g.small (2 vCPU, 2 GiB, arm64)  | $0.0112 per hour                                      | The API instance type                                    |
| EC2 t4g.micro (2 vCPU, 1 GiB)         | $0.0056 per hour                                      | Fallback if memory allows                                |
| RDS MySQL db.t4g.micro, Single-AZ     | $0.021 per hour                                       |                                                          |
| RDS gp3 storage                       | $0.131 per GB-month                                   | 20 GB is about $0.0036 per hour                          |
| Public IPv4 address                   | $0.005 per hour each                                  | The ALB uses one per AZ (2), plus one per EC2 instance   |
| ECR storage                           | $0.10 per GB-month                                    | One image is about 0.15 GB                               |
| CloudWatch custom or detailed metrics | $0.30 per metric-month (prorated hourly)              | EC2 detailed monitoring is about 7 metrics per instance  |
| CloudWatch alarms                     | $0.10 per alarm-month                                 |                                                          |
| CloudWatch Logs ingestion             | $0.67 per GB                                          | Request logs are kept compact; retention is 7 days       |
| CloudWatch GetMetricData              | $0.01 per 1,000 metrics requested                     | The monitoring API caches for 30 s                       |
| CloudFront                            | Always free up to 1 TB out and 10M requests per month | Invalidations beyond the free allowance are billed       |
| SSM Parameter Store (standard)        | Free                                                  | Used instead of Secrets Manager ($0.40 per secret-month) |
| SNS email                             | The first 1,000 emails per month are free             |                                                          |
| AWS Budgets                           | The first 2 budgets are free                          |                                                          |

No NAT Gateway is created. It would add about $0.056 per hour (roughly $41 per month) plus data processing. EC2
instances use public IPs instead, and their security group accepts traffic only from the ALB.

## Stack cost per hour

| State                        | Calculation                                                                                         | Per hour         |
| ---------------------------- | --------------------------------------------------------------------------------------------------- | ---------------- |
| Idle, 1 instance             | ALB 0.0239 + light LCU 0.008 + EC2 0.0112 + EBS 0.001 + RDS 0.021 + storage 0.0036 + 3 × IPv4 0.015 | **about $0.084** |
| Peak, 3 instances under load | Idle cost, plus 2 more instances with their IPv4 and EBS (0.0344), plus about 3 extra LCUs (0.024)  | **about $0.14**  |

## Scenario estimates

| Scenario                                                                | Assumption                                      | Estimate                                              |
| ----------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------- |
| Development session                                                     | 3 h with the stack up, 1 instance               | about $0.25                                           |
| One-hour live demo                                                      | 1 h, including a short scale-out to 3 instances | about $0.15                                           |
| Load-testing session                                                    | 2 h, mostly at 2–3 instances                    | about $0.30, plus log ingestion of up to about $0.30  |
| Whole project (about 10 dev sessions, 4 load-test sessions, a demo day) | Destroyed between sessions                      | **about $6–9**                                        |
| Leaving it running for a month                                          | 730 h at the idle rate                          | **about $61**, which is over budget, so never do this |

**Budget guard:** an AWS Budget of $15 sends alerts at 50%, 80% and 100% of actual cost, plus a forecast alert. AWS
Budgets only send alerts and **do not stop spending**. The real controls are `terraform destroy` after every session
and `infrastructure/scripts/sweep.sh`, which lists leftover chargeable resources.

**Credits:** new AWS accounts receive $100 in credits, and up to $200 after completing onboarding activities. The Free
plan lasts 6 months, and its credits expire 12 months after the account was created. Credits pay for the usage above.
Accounts on the Free plan cannot use some services; confirm the account plan before provisioning.

## Sources

- AWS Price List API files for AWSELB, AmazonRDS, AmazonVPC, AmazonCloudWatch and AmazonECR (ap-south-1), read on 2026-11-30.
- [AWS Free Tier credits announcement](https://aws.amazon.com/about-aws/whats-new/2025/07/aws-free-tier-credits-month-free-plan)
- [AWS Free Tier FAQs](https://aws.amazon.com/free/faqs/)
- [Amazon CloudFront pricing](https://aws.amazon.com/cloudfront/pricing/)
- [Elastic Load Balancing pricing](https://aws.amazon.com/elasticloadbalancing/pricing/)

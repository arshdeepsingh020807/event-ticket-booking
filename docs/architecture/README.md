# Architecture

## 1. AWS deployment

```mermaid
flowchart TB
  subgraph Internet
    U[Browsers]
    L[Locust load generator]
  end
  U & L -->|HTTPS| CF[CloudFront distribution<br/>default *.cloudfront.net certificate]
  CF -->|OAC-signed GET| S3[(S3 bucket, private<br/>React build)]
  CF -->|/api/* over HTTP<br/>+ X-Origin-Verify secret| ALB

  subgraph VPC["VPC 10.20.0.0/16 · ap-south-1"]
    subgraph PublicA["Public subnet · AZ a"]
      ALB[Application Load Balancer]
      E1[EC2 t4g.small<br/>Docker: API]
    end
    subgraph PublicB["Public subnet · AZ b"]
      E2[EC2 t4g.small<br/>Docker: API]
    end
    subgraph Private["Private subnets · AZ a + b"]
      RDS[(RDS MySQL 8.4<br/>db.t4g.micro, encrypted, TLS required)]
    end
  end
  ALB -->|:3000 health: /api/health/ready| E1 & E2
  E1 & E2 -->|TLS :3306| RDS
  E1 & E2 --> SNS[SNS topic → email]
  E1 & E2 --> SSM[SSM Parameter Store<br/>secrets, image tag]
  E1 & E2 --> ECR[ECR image repository]
  E1 & E2 --> CWL[CloudWatch Logs]
  CW[CloudWatch metrics] --> TT[Target-tracking policies<br/>CPU 60% · requests per target]
  TT --> ASG[Auto Scaling Group<br/>min 1 · max 3]
  ASG -->|launch template + user data| E1 & E2
```

**Security boundaries**

- The **ALB security group** accepts port 80 only from CloudFront's origin-facing IP list, and the listener refuses
  any request without the secret `X-Origin-Verify` header (HTTP 403).
- The **API security group** accepts port 3000 only from the ALB security group. There is no SSH; administrators
  use SSM Session Manager.
- The **database security group** accepts 3306 only from the API security group. The database sits in private
  subnets with no route to the internet, and the parameter group requires TLS.
- **Secrets** (database password, JWT key, origin secret, load-test key) live in SSM Parameter Store as
  SecureString. Instances read them at boot through their IAM role, so no AWS keys exist anywhere.

## 2. Request routing

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant CF as CloudFront
  participant S3 as S3
  participant ALB as ALB
  participant API as API instance (any)
  participant DB as RDS MySQL
  B->>CF: GET /events/neon-monsoon/seats
  CF->>CF: Viewer function rewrites app routes to /index.html
  CF->>S3: GET /index.html (OAC)
  S3-->>B: SPA shell, cached assets
  B->>CF: GET /api/events/3/availability
  CF->>ALB: forward + X-Origin-Verify (no caching)
  ALB->>ALB: round robin over healthy targets (default algorithm)
  ALB->>API: GET /api/events/3/availability
  API->>DB: SELECT held/booked seats (database clock decides expiry)
  DB-->>API: rows
  API-->>B: 200 + ETag (304 on the next unchanged poll)
```

Every instance is **stateless**. Sessions are signed cookies, and holds, bookings, rate-limit counters and the
notification queue live in MySQL. Any instance can therefore serve any request, which is what lets the ALB add and
remove instances freely.

## 3. Booking sequence

```mermaid
sequenceDiagram
  autonumber
  participant B as Buyer
  participant API as API
  participant DB as MySQL
  participant W as Outbox worker
  participant SNS as SNS
  B->>API: POST /api/holds {eventId, seatIds}
  API->>DB: BEGIN, then release buyer's old hold
  API->>DB: SELECT … FOR UPDATE (seats ordered by id)
  alt any seat booked or held (and not lapsed)
    API->>DB: ROLLBACK
    API-->>B: 409 SEATS_UNAVAILABLE {seatIds}
  else all free
    API->>DB: INSERT hold (expires = NOW(6) + 5 min), then UPDATE seats → HELD, then COMMIT
    API-->>B: 201 hold + server time
  end
  B->>API: POST /api/bookings + Idempotency-Key
  API->>DB: BEGIN, then INSERT idempotency key (unique)
  API->>DB: lock hold, then check owner and expiry, then lock its seats
  API->>DB: INSERT booking + items, then seats → BOOKED, then INSERT outbox row, then store response, then COMMIT
  API-->>B: 201 booking (reference, QR code)
  W->>DB: claim due rows (FOR UPDATE SKIP LOCKED, 60 s lease)
  W->>SNS: Publish confirmation
  W->>DB: mark SENT (or retry with backoff, FAILED after 5 attempts)
```

A duplicate confirmation with the same key waits on the unique index until the first one commits, then receives the
stored response, so a double click or a retry after a network error can never create two bookings.

## 4. Seat lifecycle

```mermaid
stateDiagram-v2
  [*] --> AVAILABLE
  AVAILABLE --> HELD: hold (row-locked, all-or-nothing)
  HELD --> AVAILABLE: buyer releases / picks other seats
  HELD --> AVAILABLE: held_until passes (read as free immediately,<br/>maintenance job tidies later)
  HELD --> BOOKED: confirm (owner, not expired, idempotent)
  BOOKED --> AVAILABLE: cancellation (until 24 h before the event)
```

Expiry needs no timer to be correct. Every read and every lock treats `HELD` with `held_until <= NOW(6)` as free,
so a lapsed seat can be taken even if the cleanup job is late or not running.

## 5. Auto-scaling workflow

```mermaid
flowchart LR
  T[Traffic rises] --> M[CloudWatch 1-minute metrics<br/>ASG CPU · ALB RequestCountPerTarget]
  M --> P{Target-tracking<br/>alarms breach?}
  P -- CPU > 60% or requests/target > target --> O[ASG raises desired capacity<br/>max 3]
  O --> L[Launch template boots EC2<br/>user data: Docker, SSM secrets, pull pinned image]
  L --> H[ALB health check /api/health/ready<br/>2 × 10 s healthy]
  H --> R[Instance receives traffic<br/>after 180 s warm-up]
  P -- both below target for ~15 min --> I[Scale in: ALB deregisters,<br/>30 s drain, SIGTERM]
  I --> G[API fails readiness, finishes in-flight requests,<br/>stops worker, closes pool, exits]
```

Two target-tracking policies run together. AWS scales **out** when either policy asks for more capacity and scales
**in** only when both allow it, so the policies cannot fight each other. The request target is set from the
measured capacity of one instance (see the load-test results), not chosen arbitrarily.

## 6. Notification workflow

```mermaid
flowchart LR
  TX[Booking transaction] -->|same commit| OB[(notification_outbox<br/>PENDING)]
  OB --> W1[Worker on instance A]
  OB --> W2[Worker on instance B]
  W1 & W2 -->|FOR UPDATE SKIP LOCKED + lease| C[Claimed row]
  C --> SNS[SNS Publish]
  SNS -->|ok| S[(SENT + attempt log)]
  SNS -->|error| R[(attempts + 1, backoff 10/20/40/80 s)]
  R -->|5th failure| F[(FAILED → admin retry)]
```

A failed notification never affects its booking. Delivery is at-least-once: if an instance dies after publishing but
before marking the row, another instance republishes after the lease. SNS email delivery itself is best-effort, and
the subscription must be confirmed by clicking AWS's email link.

## Cloud computing concepts in this project

| Concept                        | Where it is implemented                                                                                   |
| ------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Infrastructure as a Service    | EC2 instances, VPC, subnets and security groups in `infrastructure/terraform/network.tf` and `compute.tf` |
| Virtualisation                 | Graviton t4g.small virtual machines from an Amazon Linux 2023 AMI                                         |
| Containerisation               | `backend/Dockerfile` multi-stage image, pulled from ECR and run under Docker on each instance             |
| Horizontal scaling             | `aws_autoscaling_group` with min 1 / max 3 and two target-tracking policies                               |
| Elasticity                     | Capacity follows load both ways: scale-out on demand, scale-in when it falls                              |
| Load balancing                 | `aws_lb` + target group with health checks, 30 s deregistration delay                                     |
| Managed relational database    | `aws_db_instance` RDS MySQL 8.4 with backups, encryption and TLS                                          |
| Object storage and CDN         | Private S3 bucket served through CloudFront with Origin Access Control                                    |
| Resource monitoring            | CloudWatch metrics, alarms and dashboard, plus the in-app cloud monitor                                   |
| Automated provisioning         | Launch template user data turns every new instance into a working API server                              |
| Health checks                  | `/api/health/ready` (database reachable, not draining) used by the ALB                                    |
| Fault recovery                 | Unhealthy targets are removed by the ALB and replaced by the ASG                                          |
| Identity and access management | Least-privilege instance role; GitHub OIDC deploy role with no stored keys                                |
| Cloud networking               | Two AZs, public/private subnets, route tables, security-group-to-security-group rules                     |
| Infrastructure as Code         | Everything above is Terraform, checked by tflint and checkov in CI                                        |
| Pay-as-you-go                  | Per-hour pricing, a USD 15 budget alert, and full teardown after every session                            |

## Design decisions

| Decision                                       | Why                                                                                       | Trade-off                                                                                         |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| CloudFront in front of both S3 and the ALB     | One HTTPS origin: no CORS, no mixed content, no certificate or domain to buy              | The CloudFront→ALB hop is HTTP inside AWS's network                                               |
| No NAT Gateway                                 | Saves about USD 33/month; instances use public IPs but only accept traffic from the ALB   | Instances have public addresses (not reachable: no inbound rules except from the ALB)             |
| Single-AZ RDS                                  | Multi-AZ doubles the database cost                                                        | The database is the one component without automatic failover                                      |
| Locks and expiry in MySQL, not in memory       | Correct across any number of instances; survives instance loss                            | Contention concentrates on the database, which becomes the scaling limit                          |
| Transactional outbox for SNS                   | A booking and its notification commit together; SNS failures cannot lose or undo bookings | Delivery is at-least-once, not exactly-once                                                       |
| Image tag in SSM, released by instance refresh | App releases need no Terraform state, so CI can deploy safely                             | Two places record the version (ECR tag and SSM parameter)                                         |
| 5 s per-instance cache for public listings     | Absorbs flash-sale browsing without hitting MySQL                                         | Another instance can show a changed price for up to 5 s; checkout always prices from the database |

## Limitations

- **Single-AZ database:** an AZ outage affecting the database stops bookings until it recovers. The API tier is spread over two AZs.
- **Scaling is not instant:** CloudWatch publishes 1-minute metrics with a delay, and a new instance needs about 2–3 minutes to boot and pass health checks. Very sharp spikes are absorbed by the existing instances (and by load shedding with 503 + Retry-After) until capacity arrives.
- **The database is the ceiling:** adding API instances helps until db.t4g.micro saturates (CPU or about 60 connections). The pool is sized 15 per instance × 3 instances to stay under that limit.
- **Email notifications** go to one confirmed project inbox (SNS email), not to each buyer, because per-recipient delivery would need Amazon SES with a verified domain.
- **No custom domain:** the default CloudFront certificate is used.

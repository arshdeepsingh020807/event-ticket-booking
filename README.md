# Houseful — Auto-Scaling Event Ticket Booking on AWS

A flash-sale ticket booking platform that stays correct and responsive when demand jumps from hundreds to thousands
of buyers. It runs Dockerised Node.js APIs on an **EC2 Auto Scaling Group** behind an **Application Load Balancer**,
with **RDS MySQL**, an **S3 + CloudFront** frontend, **SNS** notifications and **CloudWatch** monitoring, all
provisioned with **Terraform**.

> Academic cloud computing project. Payments are simulated and no money is ever charged. All events, artists and
> organisers are fictional.

## The problem

Ticket sales for concerts, cricket matches and Tatkal travel are spiky. Fixed capacity either wastes money all year or
collapses on the day the sale opens. This project shows how cloud elasticity solves that:

- **Horizontal scaling:** more API instances are added when CPU or requests per instance rise, and removed when demand falls.
- **Load balancing:** requests are spread across healthy instances, and unhealthy ones are taken out automatically.
- **Correctness under contention:** thousands of buyers can race for one seat and exactly one wins, enforced by the
  database rather than by any single server's memory.

## What is in the box

| Area          | Highlights                                                                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Booking       | Interactive seat maps (theatre, stadium, arena), 5-minute seat holds timed by the database clock, idempotent checkout, PDF and QR e-tickets, cancellation |
| Concurrency   | Row-locked holds in sorted order, a unique key that makes double booking impossible at the schema level, deadlock retries, a transactional outbox         |
| Admin         | Sales and inventory overview, event and venue builders with live seat-map previews, bookings, failures, notification retries                              |
| Cloud monitor | ASG, ALB and RDS metrics from CloudWatch, a live architecture diagram, the scaling timeline, a measured fixed-vs-auto-scaling comparison                  |
| Quality       | 90 unit and integration tests on real MySQL, 19 Playwright journeys, axe accessibility audits, WCAG contrast checks, Trivy, checkov                       |

## Architecture

```mermaid
flowchart TB
  U[Users] -->|HTTPS| CF[CloudFront]
  CF -->|static files| S3[(S3: React SPA)]
  CF -->|/api/* + secret header| ALB[Application Load Balancer]
  ALB --> E1[EC2 + Docker API]
  ALB --> E2[EC2 + Docker API]
  ALB -.->|scale out| E3[EC2 + Docker API]
  E1 & E2 & E3 --> RDS[(RDS MySQL 8.4)]
  E1 & E2 & E3 -->|outbox worker| SNS[SNS email]
  CW[CloudWatch metrics & alarms] --> ASG[Auto Scaling Group]
  ASG -->|launch / terminate| E3
```

Full diagrams (deployment, request routing, booking sequence, seat lifecycle, scaling, notifications) and the design
decisions are in [docs/architecture](docs/architecture/README.md).

## Repository layout

```text
.
├── shared/            Contract shared by API and SPA: Zod schemas, pricing, seat-layout geometry, venue templates
├── backend/           Express + TypeScript API
│   ├── src/
│   │   ├── config/        Environment validation
│   │   ├── routes/        One router per area (auth, catalog, booking, admin, health, test-only)
│   │   ├── controllers/   HTTP in / HTTP out, one file per area
│   │   ├── services/      Business rules (holds, bookings, auth, admin, tickets, notifications)
│   │   ├── repositories/  All SQL, one file per aggregate
│   │   ├── validators/    URL parameter validation (bodies use the shared schemas)
│   │   ├── middleware/    Auth and CSRF, rate limits, request context, errors
│   │   ├── workers/       Notification outbox publisher, lapsed-hold maintenance
│   │   ├── monitoring/    Instance identity, per-instance traffic counters, CloudWatch/ASG/ALB reader
│   │   ├── openapi/       OpenAPI document built from the shared schemas
│   │   └── db/            Connection pool, transactions with deadlock retry, migrations runner
│   ├── migrations/        SQL schema
│   ├── seeds/             Demo venues, events and users
│   └── tests/{unit,integration}
├── frontend/          React + Vite + Tailwind SPA
│   ├── src/
│   │   ├── pages/         One file per route (admin pages in pages/admin)
│   │   ├── components/    ui, layout, events, seatmap, admin, monitor
│   │   ├── layouts/       Site shell, admin shell, admin guard
│   │   ├── hooks/         TanStack Query hooks for the API
│   │   ├── services/      API client (CSRF, errors)
│   │   └── utils/         Formatting, images, theme, safe redirects
│   └── tests/
├── e2e/               Playwright end-to-end, accessibility and responsive tests
├── load-tests/        Locust flash-sale scenarios
├── infrastructure/
│   ├── terraform/     VPC, ALB, ASG, RDS, S3, CloudFront, SNS, CloudWatch, IAM, budget
│   └── scripts/       deploy.sh, destroy.sh, sweep.sh
├── docs/              Architecture, database, API, testing, deployment, design
└── .github/workflows/ CI/CD
```

## Run it locally

**On a Mac, one command** installs whatever is missing (Homebrew, Colima and Docker), creates `.env` with fresh secrets,
builds and starts everything, loads the demo events and opens the site:

```bash
./scripts/setup-mac.sh          # add --dev to also install Node.js 24 and the npm packages for tests
```

Manually, with Docker and Compose already installed:

```bash
cp .env.example .env                      # then set JWT_SECRET (openssl rand -base64 48)
docker compose --profile full up -d --build
docker compose exec api-1 node dist/seeds/seed.js --reset
open http://127.0.0.1:8080
```

This starts MySQL, **two API replicas behind nginx** (a local stand-in for the ALB) and the built SPA. Demo accounts
(local only): `asha@houseful.example` and `admin@houseful.example`, password `houseful-demo-2026`.

For development with hot reload:

```bash
npm install --ignore-scripts
docker compose --profile db up -d          # MySQL on 127.0.0.1:3307
npm run seed -w backend
PORT=3100 npm run dev -w backend           # API
npm run dev -w frontend                    # SPA on http://127.0.0.1:5180
```

## Tests

| Command                               | What it runs                                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `npm run lint && npm run typecheck`   | ESLint (strict, type-checked) and TypeScript in every workspace                                                          |
| `npm test -w shared`                  | Contract, pricing and geometry unit tests                                                                                |
| `npm run test:unit -w backend`        | Backend unit tests                                                                                                       |
| `npm run test:integration -w backend` | API on real MySQL, including 1,000-way seat contention and two API processes sharing one database (needs MySQL on :3307) |
| `npm test -w frontend`                | Component and client unit tests                                                                                          |
| `npm run check:contrast -w frontend`  | WCAG AA contrast of every text/background token pair, both themes                                                        |
| `cd e2e && npx playwright test`       | 19 browser journeys plus accessibility and overflow checks against the Docker stack                                      |
| `npm run knip`                        | Unused files, exports and dependencies                                                                                   |

Details and current results: [docs/testing](docs/testing/README.md).

## Deploy to AWS

```bash
cp infrastructure/terraform/terraform.tfvars.example infrastructure/terraform/terraform.tfvars   # set emails
infrastructure/scripts/deploy.sh      # builds, pushes, applies Terraform, publishes the SPA
infrastructure/scripts/destroy.sh     # removes everything and lists anything left over
```

The step-by-step guide, the demo checklist and the cleanup procedure are in [docs/deployment](docs/deployment/README.md).
The cost estimate from AWS's published prices for Mumbai is in
[docs/deployment/cost-estimate.md](docs/deployment/cost-estimate.md): about **USD 0.08 per hour** idle and
**USD 6–9** for the whole project if the stack is destroyed between sessions.

## Documentation

| Document                                                        | Contents                                                                       |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [Project report (PDF)](docs/report/Houseful-Project-Report.pdf) | The full report: design, load balancing, scaling, testing and measured results |
| [Code guide (PDF)](docs/report/Houseful-Code-Guide.pdf)         | Every concept and file explained, with one request followed through the code   |
| [Architecture](docs/architecture/README.md)                     | Diagrams, cloud concepts, design decisions, limitations                        |
| [Database](docs/database/README.md)                             | ER diagram, concurrency design, indexes, connection budget                     |
| [API](docs/api/README.md)                                       | Conventions, endpoints, error codes ([OpenAPI JSON](docs/api/openapi.json))    |
| [Testing](docs/testing/README.md)                               | Strategy, commands, results, mutation checks                                   |
| [Deployment](docs/deployment/README.md)                         | AWS setup, release, demo preparation, cleanup                                  |
| [Load tests](load-tests/README.md)                              | Locust scenarios, the local benchmark, how outcomes are counted                |

## Status

| Part                                            | Status                                                                                      |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Application, tests, Docker stack, Terraform, CI | Complete and verified locally and in GitHub Actions                                         |
| Load balancing and scaling measurements         | Measured on the local Docker stack (report, chapter 13; data in `load-tests/results/local`) |
| AWS deployment and live auto-scaling            | Designed and validated as Terraform code; not deployed                                      |

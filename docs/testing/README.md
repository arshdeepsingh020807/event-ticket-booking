# Testing

Every suite below runs in GitHub Actions on each push ([`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)).
Numbers in this document are from actual runs and are updated when suites change.

## Results (1 December 2026)

| Suite                                  | Where                                                           | Tests      | Result                                       |
| -------------------------------------- | --------------------------------------------------------------- | ---------- | -------------------------------------------- |
| Shared contract, pricing, geometry     | `shared/src/*.test.ts`                                          | 20         | Passed                                       |
| Backend unit                           | `backend/tests/unit`                                            | 15         | Passed                                       |
| Backend integration on real MySQL 8.4  | `backend/tests/integration`                                     | 42         | Passed                                       |
| Frontend unit and component            | `frontend/tests`                                                | 13         | Passed                                       |
| End-to-end, accessibility, responsive  | `e2e/tests`                                                     | 19         | Passed (also 57/57 over three repeated runs) |
| Colour contrast (WCAG AA, both themes) | `frontend/scripts/check-contrast.ts`                            | 42 pairs   | Passed                                       |
| Static analysis                        | ESLint (strict type-checked), TypeScript strict, Prettier, knip | —          | Clean                                        |
| Infrastructure                         | `terraform validate`, tflint, checkov                           | 160 checks | Passed (skips justified in `.checkov.yaml`)  |
| Dependencies and image                 | `npm audit` (production), Trivy (HIGH/CRITICAL)                 | —          | 0 findings                                   |

**Load tests on the local stack** (nginx + API containers capped at 1 CPU each, 10 runs, 214,870 requests): even 50/50
split, a second server cut p99 latency 3× in a steady sale and 6× in a sign-up burst, zero failed requests when a server
stopped mid-sale (after the nginx timeout fix those runs exposed), and no seat sold twice. Details and charts are in
Chapter 13 of the [project report](../report/Houseful-Project-Report.pdf); raw data is in `load-tests/results/local/`.

**Not yet executed:** everything that needs the real AWS deployment (auto-scaling, ALB behaviour, SNS delivery,
CloudWatch data). These are listed under [AWS verification](#aws-verification-pending).

## Concurrency and correctness

All on a real MySQL server, never mocks:

| Test                                                      | Result                                                                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 100, 500 and 1,000 users hold the same seat at once       | Exactly 1 hold; all others get 409                                                                      |
| 200 buyers race straight to checkout for one seat         | Exactly 1 booking                                                                                       |
| 300 overlapping multi-seat holds in random order          | No seat in two holds, no partial holds, no deadlock failures                                            |
| 50 simultaneous confirmations with one idempotency key    | 1 booking, 49 replays of the same response, 1 notification                                              |
| 40 different keys confirming one hold                     | 1 success, 39 refused                                                                                   |
| Two separate API processes, 500 buyers split between them | Exactly 1 hold; confirmation works on the other process                                                 |
| Expired hold reclaimed with no cleanup job running        | New buyer succeeds; the late confirmation gets 410                                                      |
| Schema: insert a second live item for a sold seat         | Rejected by the unique index (errno 1062)                                                               |
| SIGTERM while serving                                     | Process drains and exits 0; with the Docker stack, 600/600 requests succeeded while one replica stopped |

### Mutation checks

A passing test only counts if it fails when the code it protects is broken. Each protection was removed on purpose
and the suite rerun:

| Protection removed                  | Caught by                                       |
| ----------------------------------- | ----------------------------------------------- |
| Row lock on hold (`FOR UPDATE`)     | 4 concurrency tests                             |
| Treating lapsed holds as free       | "reclaim an expired hold" test                  |
| Both expiry checks at confirmation  | "rejects an expired hold at checkout"           |
| Hold ownership check                | "refuses another user's hold"                   |
| Idempotency record                  | "50 simultaneous submissions with the same key" |
| A muted colour token made too light | Contrast check fails at 2.40:1                  |

One check _survived_: changing `INSERT IGNORE` to `INSERT` on the outbox. The investigation showed `IGNORE` was
unnecessary, because the unique key and the transaction already prevent duplicates, so it was removed.

## Security tests

Covered in `backend/tests/integration/security.test.ts`, `auth.test.ts` and `e2e/tests/admin.spec.ts`:

- Tampered, foreign-key-signed and malformed session tokens are rejected.
- Missing or mismatched CSRF tokens are refused.
- A user with a forged `ADMIN` claim is refused, because the role is re-read from the database.
- Another user's hold, booking, ticket and QR code return 404.
- SQL injection strings in search, slugs and filters are treated as plain data.
- Script-like input is stored as text and served as JSON with `nosniff` and `default-src 'none'`.
- Error responses contain no stack traces or SQL.
- After 10 failed logins from one IP, further attempts get 429, counted in MySQL so the limit holds across instances.

## Frontend and accessibility

Playwright drives the built SPA through nginx and two API replicas:

- Every home, footer, admin-navigation link and filter control; search, sort, clear and back navigation.
- The full journey: register, seat map, hold, checkout validation, demo payment, ticket PDF download, booking list and cancellation.
- Two browsers racing for one seat, an expired hold, keyboard-only seat selection, a network failure and retry, a wrong password, profile update and sign-out.
- **axe-core** with no serious or critical violations on public pages in light and dark themes, and on account, admin and monitor pages.
- **No horizontal scrolling** at 375, 768 and 1,440 px.

Defects these tests found and that were fixed: broken dropdown labelling, carousel targets below 24 px, invalid
definition lists, a page overflowing on phones, and the expired-hold link losing its event.

## Commands

```bash
npm run lint && npm run typecheck && npm run knip
npm test -w shared && npm run test:unit -w backend && npm test -w frontend
docker compose --profile db up -d && npm run test:integration -w backend
docker compose --profile full up -d --build && docker compose exec api-1 node dist/seeds/seed.js --reset
cd e2e && npx playwright test
```

## AWS verification (pending)

Planned once the stack is deployed. Results will be recorded here:

- EC2 user data boots a working API; targets register and pass health checks.
- The ALB spreads requests across instances (`X-Backend-Node` and `/api/admin/diagnostics`).
- The ALB refuses requests without the CloudFront header; RDS is unreachable from outside the VPC.
- An SNS email arrives for a booking; a failed publish retries and never affects the booking.
- CloudWatch metrics appear in the dashboard and the cloud monitor.
- Scale-out under load, scale-in afterwards, and replacement of a terminated instance.
- Load-test comparison of fixed capacity against auto-scaling on AWS (see [load tests](../../load-tests/README.md)).

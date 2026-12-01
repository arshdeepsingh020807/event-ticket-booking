# Load tests

Locust scenarios for the flash-sale demonstration. Run them **only against infrastructure you own**.

| Scenario              | File                      | What it shows                                                                      |
| --------------------- | ------------------------- | ---------------------------------------------------------------------------------- |
| Smoke                 | `scenarios/smoke.py`      | 20 users for 45 s; checks the wiring                                               |
| Fixed vs auto-scaling | `scenarios/fixed_load.py` | Same steady load twice: ASG pinned at 1, then free to scale (`USERS`, default 400) |
| Flash sale            | `scenarios/flash_sale.py` | 50 → 100 → 250 → 500 → 1,000 users, then back down (30 min)                        |
| Seat contention       | `scenarios/contention.py` | 200 users fighting over the first `CONTENDED_SEATS` seats                          |
| Scale-in              | `scenarios/scale_in.py`   | High load, then a sharp drop held long enough for scale-in                         |

```bash
cd load-tests
export LOADTEST_KEY=...           # from SSM /houseful/loadtest_key (bypasses per-IP limits for this one client)
export HOST=https://<cloudfront-domain>
PYTHONPATH=scenarios python3.13 -m locust -f locustfile.py,scenarios/flash_sale.py --host "$HOST" \
  --headless --csv results/flash --html results/flash.html --max-users-cap 1000
```

## Local benchmark (no AWS)

`run-local-benchmark.sh` measures the Docker stack, where nginx stands in for the ALB and each API container is capped at
one CPU. It resets the data before every run and saves Locust CSVs, CPU samples, per-server request counts and a
double-booking check to `results/local/<run>/`:

| Run                         | Servers | Load                                                     |
| --------------------------- | ------- | -------------------------------------------------------- |
| `fixed-1x-*`, `scaled-2x-*` | 1 / 2   | 300 buyers join at 30/s, 3 minutes                       |
| `burst-1x`, `burst-2x`      | 1 / 2   | 600 buyers join at 20/s (30 s of sign-ups), 2 minutes    |
| `failover`                  | 2       | 200 buyers; api-2 is stopped at 70 s, restarted at 110 s |
| `contention`                | 2       | 200 buyers fighting over 4 seats, 2 minutes              |

```bash
docker compose --profile full up -d --build
caffeinate -i -s ./run-local-benchmark.sh                # all runs, about 45 minutes (macOS: keep the laptop awake)
./run-local-benchmark.sh fixed-1x-c scaled-2x-c          # only the named runs
```

The measured results are analysed in Chapter 13 of [the project report](../docs/report/Houseful-Project-Report.pdf).
`results/local-archive/failover-before-nginx-fix` is the run that exposed nginx's 60 s connect timeout.

## Notes

Every stage list ends, so a run stops on its own; `--max-users-cap` refuses any shape above the cap.

**How outcomes are counted.** A 409 (seat already taken) or 410 (hold expired) is the booking system behaving correctly
under contention. Locust records these under `[expected 4xx]` names, so they never inflate the failure rate. Only 5xx
responses, timeouts and connection errors count as failures.

After a run, check that no seat was sold twice:

```sql
SELECT COUNT(*) FROM (SELECT event_id, seat_id FROM booking_items WHERE active = 1
                      GROUP BY event_id, seat_id HAVING COUNT(*) > 1) d;   -- must be 0
```

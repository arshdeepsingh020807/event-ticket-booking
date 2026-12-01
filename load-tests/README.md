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

Every stage list ends, so a run stops on its own; `--max-users-cap` refuses any shape above the cap.

**How outcomes are counted.** A 409 (seat already taken) or 410 (hold expired) is the booking system behaving correctly
under contention. Locust records these under `[expected 4xx]` names, so they never inflate the failure rate. Only 5xx
responses, timeouts and connection errors count as failures.

After a run, check that no seat was sold twice:

```sql
SELECT COUNT(*) FROM (SELECT event_id, seat_id FROM booking_items WHERE active = 1
                      GROUP BY event_id, seat_id HAVING COUNT(*) > 1) d;   -- must be 0
```

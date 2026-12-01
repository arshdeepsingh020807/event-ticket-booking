"""
Flash-sale traffic for Houseful.

Users sign up (argon2 hashing makes this CPU-heavy, like a real sale opening), browse, poll the seat map, try to hold
seats and check out. Losing a seat to another buyer (HTTP 409/410) is the system working correctly, so it is counted
as a separate "expected" outcome, never as an infrastructure failure; only 5xx, timeouts and connection errors fail.

Run only against infrastructure you own, e.g.:
  LOADTEST_KEY=... locust -f locustfile.py,scenarios/flash_sale.py --host https://<cloudfront-domain> \
    --headless --csv results/flash --html results/flash.html
"""

import os
import random
import uuid

from locust import FastHttpUser, between, events, task

LOADTEST_KEY = os.environ.get("LOADTEST_KEY", "")
FLASH_EVENT = os.environ.get("FLASH_EVENT", "Neon Monsoon")  # the event everyone rushes for
CONTENDED_SEATS = int(os.environ.get("CONTENDED_SEATS", "0"))  # >0 makes everyone fight over the first N seats


@events.init_command_line_parser.add_listener
def _(parser):
    parser.add_argument("--max-users-cap", type=int, default=1500, help="Refuse shapes that exceed this many users")


class Buyer(FastHttpUser):
    wait_time = between(1, 4)
    network_timeout = 15.0
    connection_timeout = 10.0

    def on_start(self):
        self._get("/api/filters", "/api/filters")
        email = f"load-{uuid.uuid4().hex[:16]}@example.com"
        self._post("/api/auth/register", "/api/auth/register", {"name": "Load Tester", "email": email, "password": "load-test-password"})
        flash = ((self._get(f"/api/events?q={FLASH_EVENT.split()[0]}", "/api/events?q=") or {}).get("data")) or []
        self.events = ((self._get("/api/events?pageSize=48&sort=date", "/api/events") or {}).get("data")) or []
        self.flash = flash[0] if flash else (self.events[0] if self.events else None)
        self.seat_ids = []
        if self.flash:
            seat_map = (self._get(f"/api/events/{self.flash['id']}/seat-map", "/api/events/:id/seat-map") or {}).get("data") or {}
            self.seat_ids = [s[0] for s in seat_map.get("seats", [])]

    # ---------- helpers ----------
    def _headers(self, extra=None):
        csrf = next((c.value for c in self.client.cookiejar if c.name == "hf_csrf"), "")
        headers = {"x-csrf-token": csrf}
        if LOADTEST_KEY:
            headers["x-loadtest-key"] = LOADTEST_KEY
        return {**headers, **(extra or {})}

    def _get(self, path, name):
        with self.client.get(path, name=name, headers=self._headers(), catch_response=True) as r:
            if r.status_code >= 500 or r.status_code == 0:
                r.failure(f"HTTP {r.status_code}")
                return None
            r.success()
            return r.json() if r.status_code == 200 else None

    def _post(self, path, name, body, expected=(404, 409, 410), extra_headers=None):
        with self.client.post(path, json=body, headers=self._headers(extra_headers), name=name, catch_response=True) as r:
            if r.status_code in (200, 201):
                r.success()
                return r.json()
            if r.status_code in expected:
                # A business outcome (seat taken, hold expired) is the system behaving correctly under contention:
                # recorded under its own name so reports separate it from infrastructure failures.
                r.success()
                r.request_meta["name"] = f"{name} [expected {r.status_code}]"
                return None
            r.failure(f"HTTP {r.status_code}")
            return None

    def _pick_seats(self, count):
        if not self.seat_ids:
            return []
        pool = self.seat_ids[:CONTENDED_SEATS] if CONTENDED_SEATS else self.seat_ids
        return random.sample(pool, min(count, len(pool)))

    # ---------- behaviour ----------
    @task(5)
    def browse(self):
        self._get(random.choice(["/api/events", "/api/events?sort=date", "/api/events?flashSale=true", "/api/events?category=concerts"]), "/api/events")

    @task(3)
    def view_event(self):
        if self.events:
            self._get(f"/api/events/{random.choice(self.events)['slug']}", "/api/events/:slug")

    @task(4)
    def poll_availability(self):
        if self.flash:
            self._get(f"/api/events/{self.flash['id']}/availability", "/api/events/:id/availability")

    @task(2)
    def hold_and_maybe_buy(self):
        if not self.flash:
            return
        seats = self._pick_seats(random.choice([1, 1, 2]))
        held = self._post("/api/holds", "/api/holds", {"eventId": self.flash["id"], "seatIds": seats})
        if not held:
            return
        self.hold_id = held["data"]["id"]
        # About half of buyers who get seats complete checkout, like a real sale.
        if random.random() < 0.5:
            self._post(
                "/api/bookings",
                "/api/bookings",
                {"holdId": self.hold_id, "customer": {"name": "Load Tester", "email": "load@example.com", "phone": "9876543210"}, "paymentMethod": "DEMO_UPI"},
                extra_headers={"idempotency-key": uuid.uuid4().hex},
            )

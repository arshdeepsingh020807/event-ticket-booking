# Database design

MySQL 8.4 (Amazon RDS in production, Docker locally). The schema is in
[`backend/migrations`](../../backend/migrations). Migrations run once per release, guarded by a MySQL advisory lock
so that several instances booting together do not race.

## ER diagram

```mermaid
erDiagram
  roles ||--o{ users : "has"
  users ||--o{ seat_holds : "places"
  users ||--o{ bookings : "makes"
  users ||--o{ idempotency_keys : "sends"
  categories ||--o{ events : "groups"
  venues ||--o{ sections : "contains"
  sections ||--o{ seats : "contains"
  venues ||--o{ events : "hosts"
  events ||--o{ price_tiers : "sells"
  events ||--o{ event_seats : "inventory"
  seats ||--o{ event_seats : "per event"
  price_tiers ||--o{ event_seats : "prices"
  events ||--o{ seat_holds : ""
  seat_holds ||--o| bookings : "becomes"
  events ||--o{ bookings : ""
  bookings ||--|{ booking_items : "contains"
  event_seats ||--o{ booking_items : "sold as"
  bookings ||--o{ notification_outbox : "notifies"
  notification_outbox ||--o{ notification_attempts : "tries"

  users {
    bigint id PK
    varchar email UK
    varchar password_hash "argon2id"
    tinyint role_id FK
  }
  venues {
    int id PK
    enum kind "THEATRE, STADIUM, ARENA"
    json stage_geometry
  }
  sections {
    int id PK
    int venue_id FK
    varchar code "unique per venue"
    json geometry
  }
  seats {
    int id PK
    int section_id FK
    varchar row_label
    smallint seat_number
    decimal x
    decimal y
    bool is_accessible
  }
  events {
    int id PK
    varchar slug UK
    enum status
    bool is_flash_sale
    datetime starts_at
  }
  price_tiers {
    int id PK
    int event_id FK
    varchar name "unique per event"
    int price_paise
  }
  event_seats {
    bigint id PK
    int event_id FK
    int seat_id FK
    enum status "AVAILABLE, HELD, BOOKED"
    char hold_id
    datetime held_until
    bigint booking_id FK
  }
  seat_holds {
    char id PK "22-char random"
    bigint user_id FK
    int event_id FK
    tinyint seat_count
    datetime expires_at
    enum status
  }
  bookings {
    bigint id PK
    char reference UK
    char ticket_code UK
    char hold_id UK
    int total_paise
    enum status
  }
  booking_items {
    bigint id PK
    bigint booking_id FK
    int seat_id FK
    tinyint active "1 or NULL"
  }
  idempotency_keys {
    bigint id PK
    bigint user_id FK
    varchar idem_key "unique per user"
    char request_hash
    json response_body
  }
  notification_outbox {
    bigint id PK
    bigint booking_id FK
    enum type "unique per booking"
    enum status
    tinyint attempts
    datetime next_attempt_at
  }
  notification_attempts {
    bigint id PK
    bigint outbox_id FK
    bool succeeded
    varchar instance_id
  }
```

Supporting tables without relationships: `booking_failures` (refused holds and confirmations), `audit_logs` (admin
and booking actions), `rate_limits` (shared counters for login and hold limits), `node_stats` (per-instance request
counts for the monitor) and `schema_migrations`.

## How double booking is made impossible

| Layer             | Mechanism                                                                            | Defends against                                            |
| ----------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Row locks         | `SELECT … FOR UPDATE` on `event_seats`, always **ordered by seat_id**                | Two buyers both seeing a seat as free                      |
| All-or-nothing    | One transaction per hold; any taken seat rolls back the whole request                | Partial holds of a seat group                              |
| Database clock    | Expiry compares `held_until` with `NOW(6)` inside SQL                                | Clock drift between instances; lapsed holds blocking seats |
| Ownership         | Confirmation locks the hold and checks `user_id` and `seat_count`                    | Confirming someone else's or a partially reclaimed hold    |
| Idempotency       | `UNIQUE (user_id, idem_key)` inserted **inside** the booking transaction             | Double clicks and network retries creating two bookings    |
| Schema guarantee  | `UNIQUE (event_id, seat_id, active)` on `booking_items`, where `active` is 1 or NULL | A future code bug selling one seat twice                   |
| State check       | `CHECK` constraint tying `status` to `hold_id`, `held_until` and `booking_id`        | Inconsistent seat rows                                     |
| Deadlock handling | Transactions retried up to 3 times on MySQL errors 1213 and 1205                     | Rare lock cycles under heavy contention                    |

The `booking_items` trick works because MySQL treats NULLs as distinct in a unique index. A live booking holds
`active = 1`, and cancellation sets it to NULL, so any number of cancelled rows may exist but only one live row per seat.

Each of these was checked by deliberately breaking it and confirming that a test fails (see [testing](../testing/README.md)).

## Indexes for the hot queries

| Query                                                 | Index                                                           |
| ----------------------------------------------------- | --------------------------------------------------------------- |
| Availability poll: held and booked seats for an event | `ix_event_seats_status (event_id, status, held_until)`          |
| Lock requested seats                                  | `uq_event_seats (event_id, seat_id)`                            |
| Seats of a hold at checkout                           | `ix_event_seats_hold (hold_id)`                                 |
| Event listing by status and date                      | `ix_events_listing (status, starts_at)`                         |
| Search                                                | `FULLTEXT (title, organiser, description)` with prefix matching |
| My bookings                                           | `ix_bookings_user (user_id, created_at)`                        |
| Due notifications                                     | `ix_outbox_due (status, next_attempt_at)`                       |
| Lapsed-hold cleanup                                   | `ix_seat_holds_expiry (status, expires_at)`                     |

## Connection budget

Every API instance has its own pool, so the total grows with the Auto Scaling Group:

| Setting                                       | Value    |
| --------------------------------------------- | -------- |
| `max_connections` on db.t4g.micro (1 GiB)     | about 60 |
| Pool size per instance (`DB_POOL_SIZE`)       | 15       |
| Maximum instances (`asg_max`)                 | 3        |
| Worst case from the API                       | 45       |
| Headroom for migrations, admin and monitoring | about 15 |

Requests beyond the pool wait in a queue of up to 200 (`DB_QUEUE_LIMIT`). Past that, the API answers
`503 Retry-After: 2` instead of piling up, so overload degrades gracefully. Raising `asg_max` requires raising the
database class or lowering the pool size, and the CloudWatch alarm on 55 connections warns before the limit.

## Money and time

- **Money** is stored as integer **paise** (₹1 = 100 paise), so totals never suffer floating-point drift. Prices are
  computed in [`shared/src/money.ts`](../../shared/src/money.ts): subtotal + 2.5% booking fee + 18% GST on the fee.
- **Time** is stored in UTC as `DATETIME(6)`; every session sets `time_zone = '+00:00'`. Pages display IST.

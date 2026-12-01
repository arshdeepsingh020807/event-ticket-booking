# API

REST over JSON under `/api`. The machine-readable contract is [`openapi.json`](openapi.json) (OpenAPI 3.1), generated
from the same Zod schemas the server validates with (`npm run openapi -w backend`), so it cannot drift from the code.
A running API also serves it at `/api/openapi.json`.

## Conventions

| Topic       | Rule                                                                                                                   |
| ----------- | ---------------------------------------------------------------------------------------------------------------------- |
| Success     | `{ "data": … }`, plus `"meta": { page, pageSize, total, totalPages }` on lists                                         |
| Error       | `{ "error": { "code", "message", "requestId", "details"? } }`                                                          |
| Money       | Integer paise                                                                                                          |
| Time        | ISO 8601 UTC                                                                                                           |
| Auth        | `hf_session` cookie (HttpOnly, Secure, SameSite=Strict JWT) set by login or register                                   |
| CSRF        | Every POST, PATCH and DELETE must send `X-CSRF-Token` equal to the `hf_csrf` cookie                                    |
| Idempotency | `POST /api/bookings` requires `Idempotency-Key`; a repeat returns the stored response with `Idempotent-Replayed: true` |
| Tracing     | Every response has `X-Request-Id` (echoed if the client sent a valid one) and `X-Backend-Node` (opaque instance label) |
| Caching     | Availability uses ETags (`304` when unchanged); public listings allow 5 s caching                                      |

## Endpoints

| Method and path                                                              | Who                                | Purpose                                                                   |
| ---------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------- |
| `GET /health/live`, `GET /health/ready`                                      | anyone                             | Process up; database reachable and not draining (used by the ALB)         |
| `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`               | anyone                             | Start or end a session (login and register are rate-limited)              |
| `GET /auth/session`                                                          | anyone                             | Current user or `null`                                                    |
| `GET /auth/me`, `PATCH /auth/me`                                             | user                               | Read or update the profile                                                |
| `GET /filters`                                                               | anyone                             | Categories and cities with upcoming events                                |
| `GET /events`                                                                | anyone                             | Search, filter (category, city, dates, price, flash sale), sort, paginate |
| `GET /events/{slug}`                                                         | anyone                             | Event details with live availability per tier                             |
| `GET /events/{id}/seat-map`                                                  | anyone                             | Venue geometry and seats with tiers                                       |
| `GET /events/{id}/availability`                                              | anyone                             | Held and booked seats, and the caller's own hold                          |
| `POST /holds`                                                                | user                               | Hold up to 6 seats atomically                                             |
| `GET /holds/{id}`, `DELETE /holds/{id}`                                      | owner                              | Resume or release a hold                                                  |
| `POST /bookings`                                                             | owner of the hold                  | Confirm with demo payment                                                 |
| `GET /bookings`                                                              | user                               | Upcoming, past or cancelled bookings                                      |
| `GET /bookings/{ref}`                                                        | owner or admin                     | One booking                                                               |
| `POST /bookings/{ref}/cancel`                                                | owner (until 24 h before) or admin | Cancel and release the seats                                              |
| `GET /bookings/{ref}/ticket.pdf`, `GET /bookings/{ref}/qr.svg`               | owner or admin                     | E-ticket and QR code                                                      |
| `GET /admin/overview`                                                        | admin                              | Sales, inventory, failures and activity                                   |
| `GET /admin/venues`, `POST /admin/venues`                                    | admin                              | List or create venues (seats are generated from the geometry)             |
| `GET /admin/events/{slug}`, `POST /admin/events`, `PATCH /admin/events/{id}` | admin                              | Read (including drafts), create, or change status, flags and prices       |
| `GET /admin/bookings`, `GET /admin/failures`, `GET /admin/notifications`     | admin                              | Operational lists                                                         |
| `POST /admin/notifications/{id}/retry`                                       | admin                              | Retry a failed notification                                               |
| `GET /admin/monitoring?minutes=15\|60\|180`                                  | admin                              | CloudWatch, Auto Scaling and ALB data plus per-instance traffic           |
| `GET /admin/diagnostics`                                                     | admin                              | The real instance id and AZ that answered                                 |

Another user's booking or hold returns **404**, not 403, so the API never confirms that it exists.

## Error codes

| Code                                                 | HTTP | Meaning                                                                  |
| ---------------------------------------------------- | ---- | ------------------------------------------------------------------------ |
| `VALIDATION_FAILED`                                  | 422  | Body, query or header invalid; `details` lists the fields                |
| `UNAUTHENTICATED` / `INVALID_CREDENTIALS`            | 401  | No valid session / wrong email or password                               |
| `FORBIDDEN` / `CSRF_INVALID`                         | 403  | Not an admin / missing or wrong CSRF token                               |
| `NOT_FOUND` / `HOLD_NOT_FOUND`                       | 404  | No such resource (or not yours)                                          |
| `SEATS_UNAVAILABLE`                                  | 409  | Someone else holds or owns a seat; `details.seatIds` lists them          |
| `SALES_CLOSED`, `EMAIL_TAKEN`, `CANCELLATION_CLOSED` | 409  | The action is not allowed right now                                      |
| `HOLD_EXPIRED`                                       | 410  | The 5-minute hold ended                                                  |
| `IDEMPOTENCY_CONFLICT`                               | 422  | The key was reused with a different request                              |
| `RATE_LIMITED`                                       | 429  | Too many attempts; `Retry-After` set                                     |
| `UNAVAILABLE` / `TIMEOUT`                            | 503  | Database busy or unreachable / request took too long; safe to retry      |
| `INTERNAL`                                           | 500  | Unexpected error; details are logged with the request id, never returned |

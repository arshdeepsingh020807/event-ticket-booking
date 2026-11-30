-- All timestamps are UTC DATETIME(6); the API session runs with time_zone = '+00:00'.

CREATE TABLE roles (
  id TINYINT UNSIGNED PRIMARY KEY,
  name VARCHAR(20) NOT NULL UNIQUE
);
INSERT INTO roles (id, name) VALUES (1, 'USER'), (2, 'ADMIN');

CREATE TABLE users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  name VARCHAR(80) NOT NULL,
  phone VARCHAR(20) NULL,
  city VARCHAR(60) NULL,
  role_id TINYINT UNSIGNED NOT NULL DEFAULT 1,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_users_email (email),
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles (id)
);

CREATE TABLE categories (
  id SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(60) NOT NULL,
  sort_order SMALLINT NOT NULL DEFAULT 0
);

CREATE TABLE venues (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  city VARCHAR(60) NOT NULL,
  address VARCHAR(240) NOT NULL,
  kind ENUM('THEATRE', 'STADIUM', 'ARENA') NOT NULL,
  stage_label VARCHAR(40) NOT NULL,
  stage_geometry JSON NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY ix_venues_city (city)
);

CREATE TABLE sections (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  venue_id INT UNSIGNED NOT NULL,
  code VARCHAR(4) NOT NULL,
  name VARCHAR(60) NOT NULL,
  geometry JSON NOT NULL,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_sections_venue_code (venue_id, code),
  CONSTRAINT fk_sections_venue FOREIGN KEY (venue_id) REFERENCES venues (id) ON DELETE CASCADE
);

CREATE TABLE seats (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  section_id INT UNSIGNED NOT NULL,
  row_label VARCHAR(2) NOT NULL,
  seat_number SMALLINT UNSIGNED NOT NULL,
  x DECIMAL(8, 1) NOT NULL,
  y DECIMAL(8, 1) NOT NULL,
  is_accessible BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE KEY uq_seats_position (section_id, row_label, seat_number),
  CONSTRAINT fk_seats_section FOREIGN KEY (section_id) REFERENCES sections (id) ON DELETE CASCADE
);

CREATE TABLE events (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(160) NOT NULL UNIQUE,
  title VARCHAR(140) NOT NULL,
  category_id SMALLINT UNSIGNED NOT NULL,
  venue_id INT UNSIGNED NOT NULL,
  organiser VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  image_key VARCHAR(60) NOT NULL,
  starts_at DATETIME(6) NOT NULL,
  ends_at DATETIME(6) NOT NULL,
  sale_starts_at DATETIME(6) NOT NULL,
  status ENUM('DRAFT', 'ON_SALE', 'SOLD_OUT', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_flash_sale BOOLEAN NOT NULL DEFAULT FALSE,
  flash_sale_ends_at DATETIME(6) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  KEY ix_events_listing (status, starts_at),
  KEY ix_events_category (category_id, starts_at),
  KEY ix_events_venue (venue_id),
  FULLTEXT KEY ft_events_search (title, organiser, description),
  CONSTRAINT fk_events_category FOREIGN KEY (category_id) REFERENCES categories (id),
  CONSTRAINT fk_events_venue FOREIGN KEY (venue_id) REFERENCES venues (id)
);

CREATE TABLE price_tiers (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id INT UNSIGNED NOT NULL,
  name VARCHAR(40) NOT NULL,
  price_paise INT UNSIGNED NOT NULL,
  color CHAR(7) NOT NULL,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_price_tiers_name (event_id, name),
  CONSTRAINT fk_price_tiers_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE
);

-- A hold groups the seats one user is checking out; its expiry is judged only by the database clock.
CREATE TABLE seat_holds (
  id CHAR(22) PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  event_id INT UNSIGNED NOT NULL,
  seat_count TINYINT UNSIGNED NOT NULL,
  expires_at DATETIME(6) NOT NULL,
  status ENUM('ACTIVE', 'CONFIRMED', 'RELEASED') NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY ix_seat_holds_user (user_id, event_id, status),
  KEY ix_seat_holds_expiry (status, expires_at),
  CONSTRAINT fk_seat_holds_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_seat_holds_event FOREIGN KEY (event_id) REFERENCES events (id)
);

-- Event-specific inventory: one row per seat per event; the row lock on it serialises competing buyers.
CREATE TABLE event_seats (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id INT UNSIGNED NOT NULL,
  seat_id INT UNSIGNED NOT NULL,
  price_tier_id INT UNSIGNED NOT NULL,
  status ENUM('AVAILABLE', 'HELD', 'BOOKED') NOT NULL DEFAULT 'AVAILABLE',
  hold_id CHAR(22) NULL,
  held_until DATETIME(6) NULL,
  booking_id BIGINT UNSIGNED NULL,
  UNIQUE KEY uq_event_seats (event_id, seat_id),
  KEY ix_event_seats_status (event_id, status, held_until),
  KEY ix_event_seats_hold (hold_id),
  KEY ix_event_seats_tier (price_tier_id),
  CONSTRAINT fk_event_seats_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE,
  CONSTRAINT fk_event_seats_seat FOREIGN KEY (seat_id) REFERENCES seats (id),
  CONSTRAINT fk_event_seats_tier FOREIGN KEY (price_tier_id) REFERENCES price_tiers (id),
  CONSTRAINT ck_event_seats_state CHECK (
    (status = 'AVAILABLE' AND hold_id IS NULL AND held_until IS NULL AND booking_id IS NULL)
    OR (status = 'HELD' AND hold_id IS NOT NULL AND held_until IS NOT NULL AND booking_id IS NULL)
    OR (status = 'BOOKED' AND booking_id IS NOT NULL AND held_until IS NULL)
  )
);

CREATE TABLE bookings (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference CHAR(10) NOT NULL,
  ticket_code CHAR(22) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  event_id INT UNSIGNED NOT NULL,
  hold_id CHAR(22) NOT NULL,
  status ENUM('CONFIRMED', 'CANCELLED') NOT NULL DEFAULT 'CONFIRMED',
  subtotal_paise INT UNSIGNED NOT NULL,
  fee_paise INT UNSIGNED NOT NULL,
  gst_paise INT UNSIGNED NOT NULL,
  total_paise INT UNSIGNED NOT NULL,
  customer_name VARCHAR(80) NOT NULL,
  customer_email VARCHAR(254) NOT NULL,
  customer_phone VARCHAR(20) NOT NULL,
  payment_method ENUM('DEMO_CARD', 'DEMO_UPI') NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  cancelled_at DATETIME(6) NULL,
  UNIQUE KEY uq_bookings_reference (reference),
  UNIQUE KEY uq_bookings_ticket_code (ticket_code),
  UNIQUE KEY uq_bookings_hold (hold_id),
  KEY ix_bookings_user (user_id, created_at),
  KEY ix_bookings_event (event_id, status, created_at),
  KEY ix_bookings_created (created_at),
  CONSTRAINT fk_bookings_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_bookings_event FOREIGN KEY (event_id) REFERENCES events (id),
  CONSTRAINT fk_bookings_hold FOREIGN KEY (hold_id) REFERENCES seat_holds (id)
);

ALTER TABLE event_seats
  ADD CONSTRAINT fk_event_seats_booking FOREIGN KEY (booking_id) REFERENCES bookings (id);

-- active = 1 while the booking stands and NULL once cancelled. NULLs never collide in a UNIQUE key,
-- so the database itself refuses a second live booking of the same seat even if application code is wrong.
CREATE TABLE booking_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_id BIGINT UNSIGNED NOT NULL,
  event_id INT UNSIGNED NOT NULL,
  seat_id INT UNSIGNED NOT NULL,
  price_tier_id INT UNSIGNED NOT NULL,
  price_paise INT UNSIGNED NOT NULL,
  active TINYINT NULL DEFAULT 1,
  UNIQUE KEY uq_booking_items_live_seat (event_id, seat_id, active),
  KEY ix_booking_items_booking (booking_id),
  CONSTRAINT ck_booking_items_active CHECK (active IS NULL OR active = 1),
  CONSTRAINT fk_booking_items_booking FOREIGN KEY (booking_id) REFERENCES bookings (id),
  CONSTRAINT fk_booking_items_event_seat FOREIGN KEY (event_id, seat_id) REFERENCES event_seats (event_id, seat_id),
  CONSTRAINT fk_booking_items_tier FOREIGN KEY (price_tier_id) REFERENCES price_tiers (id)
);

CREATE TABLE idempotency_keys (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  idem_key VARCHAR(64) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  response_status SMALLINT NULL,
  response_body JSON NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_idempotency (user_id, idem_key),
  KEY ix_idempotency_created (created_at),
  CONSTRAINT fk_idempotency_user FOREIGN KEY (user_id) REFERENCES users (id)
);

-- Transactional outbox: written in the booking transaction, published to SNS by a worker afterwards.
CREATE TABLE notification_outbox (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_id BIGINT UNSIGNED NOT NULL,
  type ENUM('BOOKING_CONFIRMED', 'BOOKING_CANCELLED') NOT NULL,
  payload JSON NOT NULL,
  status ENUM('PENDING', 'SENT', 'FAILED') NOT NULL DEFAULT 'PENDING',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  next_attempt_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  last_error VARCHAR(500) NULL,
  provider_message_id VARCHAR(100) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  sent_at DATETIME(6) NULL,
  UNIQUE KEY uq_outbox_booking_type (booking_id, type),
  KEY ix_outbox_due (status, next_attempt_at),
  CONSTRAINT fk_outbox_booking FOREIGN KEY (booking_id) REFERENCES bookings (id)
);

CREATE TABLE notification_attempts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  outbox_id BIGINT UNSIGNED NOT NULL,
  attempted_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  succeeded BOOLEAN NOT NULL,
  error VARCHAR(500) NULL,
  provider_message_id VARCHAR(100) NULL,
  instance_id VARCHAR(64) NOT NULL,
  KEY ix_attempts_outbox (outbox_id),
  CONSTRAINT fk_attempts_outbox FOREIGN KEY (outbox_id) REFERENCES notification_outbox (id) ON DELETE CASCADE
);

-- Failed attempts to hold or confirm, kept apart from audit_logs so contention spikes don't bury admin history.
CREATE TABLE booking_failures (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  event_id INT UNSIGNED NULL,
  stage ENUM('HOLD', 'CONFIRM') NOT NULL,
  reason VARCHAR(40) NOT NULL,
  seat_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
  request_id VARCHAR(64) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY ix_failures_created (created_at),
  KEY ix_failures_event (event_id, created_at)
);

CREATE TABLE audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_user_id BIGINT UNSIGNED NULL,
  action VARCHAR(60) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id VARCHAR(64) NOT NULL,
  details JSON NULL,
  request_id VARCHAR(64) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY ix_audit_entity (entity_type, entity_id),
  KEY ix_audit_created (created_at)
);

-- Fixed-window counters shared by every API instance (used only for sensitive routes).
CREATE TABLE rate_limits (
  bucket VARCHAR(160) PRIMARY KEY,
  hits INT UNSIGNED NOT NULL,
  reset_at DATETIME(6) NOT NULL,
  KEY ix_rate_limits_reset (reset_at)
);

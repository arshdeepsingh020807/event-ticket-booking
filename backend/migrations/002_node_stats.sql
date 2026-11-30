-- Per-instance request counters flushed by every API process each 15 s. They are real application measurements and
-- show how the load balancer spread traffic, which CloudWatch only reports per target group, not per instance.
CREATE TABLE node_stats (
  minute DATETIME NOT NULL,
  instance_id VARCHAR(64) NOT NULL,
  availability_zone VARCHAR(32) NOT NULL,
  requests INT UNSIGNED NOT NULL DEFAULT 0,
  errors_4xx INT UNSIGNED NOT NULL DEFAULT 0,
  errors_5xx INT UNSIGNED NOT NULL DEFAULT 0,
  latency_ms_sum BIGINT UNSIGNED NOT NULL DEFAULT 0,
  latency_ms_max INT UNSIGNED NOT NULL DEFAULT 0,
  last_seen DATETIME(6) NOT NULL,
  PRIMARY KEY (minute, instance_id)
);

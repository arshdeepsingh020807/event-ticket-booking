#!/usr/bin/env bash
# Reproducible local benchmark on the Docker stack (nginx load balancer + API replicas capped at 1 CPU each).
# Writes Locust CSVs, container CPU samples and per-instance request counts to results/local/<run>/.
#
#   1. fixed-1x  : one API server, flash-sale load            (repeated twice)
#   2. scaled-2x : two API servers behind nginx, same load    (repeated twice)
#   3. failover  : two servers; one is stopped mid-test and started again
#   4. contention: every buyer fights over the same 4 seats
#   5. burst-1x / burst-2x: 600 buyers sign up within 30 s (argon2 hashing is CPU-heavy), on 1 then 2 servers
#
#   ./run-local-benchmark.sh               all runs
#   ./run-local-benchmark.sh burst-1x ...  only the named runs
set -euo pipefail
cd "$(dirname "$0")"
OUT=results/local
mkdir -p "$OUT"
PY="${PYTHON:-python3.13}"
LOADTEST_KEY="$(grep '^LOADTEST_KEY=' ../.env | cut -d= -f2)"
export LOADTEST_KEY
DC="docker compose -f ../docker-compose.yml"
USERS="${USERS:-300}" RATE="${RATE:-30}" DURATION="${DURATION:-180s}"

servers() {  # servers <1|2>: running API replicas, each capped at one CPU like a t4g.small vCPU
  docker start houseful-api-1-1 >/dev/null
  if [[ "$1" == 2 ]]; then docker start houseful-api-2-1 >/dev/null; else docker stop -t 30 houseful-api-2-1 >/dev/null 2>&1 || true; fi
  docker update --cpus 1 --memory 512m --memory-swap 512m houseful-api-1-1 houseful-api-2-1 >/dev/null
  until curl -sf http://127.0.0.1:8080/api/health/ready >/dev/null; do sleep 1; done
}

fresh_data() {  # identical starting dataset for every run
  $DC exec -T api-1 node dist/seeds/seed.js --reset >/dev/null
  $DC exec -T mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" houseful -e "DELETE FROM node_stats; DELETE FROM rate_limits"' 2>/dev/null
}

sample_cpu() {  # sample_cpu <file>: container CPU % every ~2 s until killed
  echo "epoch,container,cpu_percent" >"$1"
  while true; do
    docker stats --no-stream --format '{{.Name}},{{.CPUPerc}}' houseful-api-1-1 houseful-api-2-1 houseful-mysql-1 2>/dev/null |
      sed "s/%//; s/^/$(date +%s),/" >>"$1"
  done
}

locust() {  # locust <run-dir> <users> <rate> <duration>
  PYTHONPATH=scenarios "$PY" -m locust -f locustfile.py --host http://127.0.0.1:8080 --headless \
    -u "$2" -r "$3" -t "$4" --csv "$1/locust" --csv-full-history --only-summary >"$1/locust.log" 2>&1 || true
}

run() {  # run <name> <servers> [users] [rate] [duration]
  local name=$1 n=$2 users=${3:-$USERS} rate=${4:-$RATE} duration=${5:-$DURATION}
  local dir="$OUT/$name"
  rm -rf "$dir" && mkdir -p "$dir"
  servers "$n"
  fresh_data
  PYTHONPATH=scenarios "$PY" -m locust -f locustfile.py --host http://127.0.0.1:8080 --headless -u 20 -r 10 -t 20s --only-summary >/dev/null 2>&1 || true
  fresh_data
  sample_cpu "$dir/cpu.csv" & local sampler=$!
  echo "$(date +%s),start" >"$dir/events.csv"
  local chaos=""
  if [[ "$name" == failover ]]; then
    ( sleep 70; echo "$(date +%s),stop api-2" >>"$dir/events.csv"; docker stop -t 30 houseful-api-2-1 >/dev/null
      echo "$(date +%s),api-2 stopped" >>"$dir/events.csv"
      sleep 40; echo "$(date +%s),start api-2" >>"$dir/events.csv"; docker start houseful-api-2-1 >/dev/null
      docker update --cpus 1 --memory 512m --memory-swap 512m houseful-api-2-1 >/dev/null ) &
    chaos=$!
  fi
  locust "$dir" "$users" "$rate" "$duration"
  [[ -n "$chaos" ]] && wait "$chaos"
  kill "$sampler" 2>/dev/null || true
  echo "$(date +%s),end" >>"$dir/events.csv"
  sleep 16 # let both instances flush their per-minute counters
  $DC exec -T mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" houseful -B -e "
    SELECT instance_id, SUM(requests) requests, SUM(errors_5xx) errors_5xx, ROUND(SUM(latency_ms_sum)/SUM(requests),1) avg_ms FROM node_stats GROUP BY instance_id;"' \
    2>/dev/null | tr '\t' ',' >"$dir/per-instance.csv"
  $DC exec -T mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" houseful -B -e "
    SELECT (SELECT COUNT(*) FROM bookings WHERE status = \"CONFIRMED\") bookings,
           (SELECT COUNT(*) FROM booking_items WHERE active = 1) seats_sold,
           (SELECT COUNT(*) FROM (SELECT event_id, seat_id FROM booking_items WHERE active = 1 GROUP BY event_id, seat_id HAVING COUNT(*) > 1) d) duplicate_seats,
           (SELECT COUNT(*) FROM booking_failures) refused_attempts;"' 2>/dev/null | tr '\t' ',' >"$dir/integrity.csv"
  echo "finished $name"
}

args_for() {  # servers users rate duration for each named run
  case "$1" in
    fixed-1x-?) echo "1" ;;
    scaled-2x-?) echo "2" ;;
    failover) echo "2 200 20 180s" ;;
    contention) echo "2 200 50 120s" ;;
    burst-1x) echo "1 600 20 120s" ;;
    burst-2x) echo "2 600 20 120s" ;;
    *) return 1 ;;
  esac
}
[[ $# -gt 0 ]] || set -- fixed-1x-a scaled-2x-a fixed-1x-b scaled-2x-b failover contention burst-1x burst-2x
for name in "$@"; do
  spec="$(args_for "$name")" || { echo "unknown run: $name" >&2; exit 1; }
  if [[ "$name" == contention ]]; then export CONTENDED_SEATS=4; else unset CONTENDED_SEATS; fi
  # shellcheck disable=SC2086
  run "$name" $spec
done
servers 2

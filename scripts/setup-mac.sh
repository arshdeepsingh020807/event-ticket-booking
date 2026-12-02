#!/usr/bin/env bash
# One-command setup for macOS: installs what is missing, starts the whole stack and opens the site.
#
#   ./scripts/setup-mac.sh          run the website (needs only Docker; installs Colima + Docker via Homebrew if missing)
#   ./scripts/setup-mac.sh --dev    also install Node.js 24 and the npm packages, to run tests and edit the code
#
# Safe to run again: it skips what is already installed and keeps existing data.
set -euo pipefail
cd "$(dirname "$0")/.."

DEV=false
[[ "${1:-}" == "--dev" ]] && DEV=true
step() { printf '\n\033[1;31m==>\033[0m \033[1m%s\033[0m\n' "$1"; }
have() { command -v "$1" >/dev/null 2>&1; }

[[ "$(uname)" == Darwin ]] || { echo "This script is for macOS."; exit 1; }

# ---------- 1. Homebrew ----------
if ! have brew; then
  for b in /opt/homebrew/bin/brew /usr/local/bin/brew; do [[ -x $b ]] && eval "$($b shellenv)"; done
fi
need_brew=false
docker info >/dev/null 2>&1 || need_brew=true
$DEV && ! have node && need_brew=true
if $need_brew && ! have brew; then
  step "Installing Homebrew (it will ask for your Mac password)"
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  for b in /opt/homebrew/bin/brew /usr/local/bin/brew; do [[ -x $b ]] && eval "$($b shellenv)"; done
fi

# ---------- 2. Docker ----------
if ! docker info >/dev/null 2>&1; then
  if [[ -d /Applications/Docker.app ]]; then
    step "Starting Docker Desktop"
    open -a Docker
  else
    if ! have colima || ! have docker || ! docker compose version >/dev/null 2>&1; then
      step "Installing Docker (Colima + Docker CLI + Compose)"
      brew install colima docker docker-compose
      mkdir -p ~/.docker/cli-plugins
      ln -sfn "$(brew --prefix)/opt/docker-compose/bin/docker-compose" ~/.docker/cli-plugins/docker-compose
    fi
    step "Starting Colima (a small Linux VM that runs the containers)"
    colima start --cpu 4 --memory 4 --disk 40
  fi
  printf 'Waiting for Docker'
  for _ in $(seq 1 90); do docker info >/dev/null 2>&1 && break; printf '.'; sleep 2; done
  echo
  docker info >/dev/null 2>&1 || { echo "Docker did not start. Open Docker Desktop (or run: colima start) and try again."; exit 1; }
fi
docker compose version >/dev/null 2>&1 || { echo "docker compose is missing: brew install docker-compose"; exit 1; }

# ---------- 3. Local settings (.env, never committed) ----------
if [[ ! -f .env ]]; then
  step "Creating .env with fresh random secrets"
  sed -e "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -base64 48 | tr -d '\n')|" \
      -e "s|^LOADTEST_KEY=.*|LOADTEST_KEY=$(openssl rand -hex 24)|" .env.example > .env
fi

# ---------- 4. Optional developer tools ----------
if $DEV; then
  if ! have node || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt 24 ]]; then
    step "Installing Node.js 24"
    brew install node@24
    brew link --overwrite --force node@24
  fi
  step "Installing npm packages"
  npm ci
  step "Installing the Playwright browser for end-to-end tests"
  (cd e2e && npx playwright install chromium)
fi

# ---------- 5. Build and start: MySQL, two API servers, nginx + website ----------
step "Building and starting the app (the first build takes a few minutes)"
docker compose --profile full up -d --build

printf 'Waiting for the API'
for _ in $(seq 1 90); do
  curl -fs http://127.0.0.1:8080/api/health/ready >/dev/null 2>&1 && break
  printf '.'; sleep 2
done
echo
curl -fs http://127.0.0.1:8080/api/health/ready >/dev/null || { echo "The API is not ready. See: docker compose logs api-1"; exit 1; }

step "Loading demo events (skipped if they already exist)"
docker compose exec -T api-1 node dist/seeds/seed.js

cat <<'EOF'

  Houseful is running:  http://127.0.0.1:8080

  Admin     admin@houseful.example / houseful-demo-2026   (admin pages + Cloud monitor)
  Buyer     asha@houseful.example  / houseful-demo-2026   (or register a new account)

  Stop:     docker compose --profile full down
  Restart:  ./scripts/setup-mac.sh
EOF
open http://127.0.0.1:8080 2>/dev/null || true

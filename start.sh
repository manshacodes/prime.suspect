#!/usr/bin/env bash
# Starts Prime Suspect, puts the show back to a clean start, and says if it is ready to demo.
#
#   ./start.sh          start or update the app, keep what it has learned
#   ./start.sh fresh    the same, and also forget every saved check (use this before a demo)
set -euo pipefail
cd "$(dirname "$0")"

mode="${1:-}"
if [ -n "$mode" ] && [ "$mode" != fresh ]; then
  echo "Use ./start.sh or ./start.sh fresh" >&2
  exit 2
fi

# In a new Codespace, Docker can need a few seconds to wake up.
for _ in $(seq 30); do
  docker info >/dev/null 2>&1 && break
  sleep 2
done
if ! docker info >/dev/null 2>&1; then
  echo "Docker is not running. Start Docker, then run this again." >&2
  exit 1
fi

[ -f .env ] || cp .env.example .env

echo "Starting the app. The first time takes a few minutes."
docker compose up -d --build --wait

# Runs inside the app, so this computer does not need Python.
docker compose exec -T show python - "$mode" < scripts/ready.py
echo "Open http://localhost:${PORT:-8080}  (in Codespaces: the Ports tab, port 8080, the globe icon)"

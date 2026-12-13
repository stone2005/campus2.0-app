#!/usr/bin/env bash
set -euo pipefail

BASE="${1:-http://127.0.0.1:8088}"

echo "health: $BASE/api/health"
curl -fsS "$BASE/api/health"
echo
echo "login page: $BASE/login.html"
curl -fsS -o /dev/null -w "HTTP %{http_code}\n" "$BASE/login.html"

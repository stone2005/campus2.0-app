#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
VERSION="${1:-$(date +%Y%m%d%H%M)}"
OUT_DIR="${OUT_DIR:-$ROOT/dist}"
ARCHIVE="$OUT_DIR/campus2.0-$VERSION.tar.gz"

mkdir -p "$OUT_DIR"

tar -czf "$ARCHIVE" \
  -C "$ROOT" \
  --exclude='server/node_modules' \
  --exclude='server/.env' \
  --exclude='server/uploads/*' \
  --exclude='server/test/uploads/*' \
  web server deploy docs README.md

if command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "$ARCHIVE" | tee "$ARCHIVE.sha256"
else
  sha256sum "$ARCHIVE" | tee "$ARCHIVE.sha256"
fi

echo "release artifact: $ARCHIVE"

#!/usr/bin/env bash
# Builds the Chrome Web Store package: dist/eq12-<version>.zip with
# manifest.json at the root and only the files the extension needs.
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p "require('./manifest.json').version")
out="dist/eq12-${version}.zip"
mkdir -p dist
rm -f "$out"
zip -qr -X "$out" manifest.json _locales icons src LICENSE -x '*.DS_Store'
echo "$out"

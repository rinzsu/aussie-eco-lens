#!/usr/bin/env bash
# Zip ecolens-search-by-file (Python 3.14 + Klayers cryptography layer).
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
LAMBDA_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

rm -rf "$SCRIPT_DIR/package" "$SCRIPT_DIR/search_by_file.zip"
mkdir "$SCRIPT_DIR/package"

cp "$SCRIPT_DIR/lambda_function.py" "$SCRIPT_DIR/package/"
cp "$LAMBDA_ROOT/common/firestore_auth.py" "$SCRIPT_DIR/package/"
cp "$LAMBDA_ROOT/common/species_names.py" "$SCRIPT_DIR/package/"

cd "$SCRIPT_DIR/package"
zip -r ../search_by_file.zip . -x '*.pyc' -x '*__pycache__*'
cd ..
echo "Created search_by_file.zip ($(du -h search_by_file.zip | cut -f1))"

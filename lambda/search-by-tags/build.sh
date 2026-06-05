#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
LAMBDA_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

rm -rf "$SCRIPT_DIR/package" "$SCRIPT_DIR/query_tags.zip"
mkdir "$SCRIPT_DIR/package"

cp "$SCRIPT_DIR/lambda_function.py" "$SCRIPT_DIR/package/"
cp "$LAMBDA_ROOT/common/species_names.py" "$SCRIPT_DIR/package/"

cd "$SCRIPT_DIR/package"
zip -r ../query_tags.zip . -x '*.pyc' -x '*__pycache__*'
cd ..
echo "Built query_tags.zip ($(du -h query_tags.zip | cut -f1))"

#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
LAMBDA_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

rm -rf "$SCRIPT_DIR/package" "$SCRIPT_DIR/search_by_species.zip"
mkdir "$SCRIPT_DIR/package"

cp "$SCRIPT_DIR/lambda_function.py" "$SCRIPT_DIR/package/"
cp "$LAMBDA_ROOT/common/species_names.py" "$SCRIPT_DIR/package/"

cd "$SCRIPT_DIR/package"
zip -r ../search_by_species.zip . -x '*.pyc' -x '*__pycache__*'
cd ..
echo "Built search_by_species.zip ($(du -h search_by_species.zip | cut -f1))"

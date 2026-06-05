#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
LAMBDA_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

rm -rf "$SCRIPT_DIR/package" "$SCRIPT_DIR/bulk_tags.zip"
mkdir "$SCRIPT_DIR/package"

docker run --rm --platform linux/amd64 \
  --entrypoint /bin/bash \
  -v "$LAMBDA_ROOT":/var/lambda -w /var/lambda/bulk-tags \
  public.ecr.aws/lambda/python:3.14 \
  -c "pip install rsa pyasn1 -t package && cp lambda_function.py package/ && cp ../common/species_names.py package/"

cd "$SCRIPT_DIR/package"
zip -r ../bulk_tags.zip . -x '*.pyc' -x '*__pycache__*'
cd ..
echo "Built bulk_tags.zip ($(du -h bulk_tags.zip | cut -f1))"

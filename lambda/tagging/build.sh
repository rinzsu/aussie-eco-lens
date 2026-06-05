#!/usr/bin/env bash
# Zip ecolens-tag-species (Python 3.14 — separate from ecolens-ml container).
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
LAMBDA_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$SCRIPT_DIR"

rm -rf package tagging_lambda.zip
mkdir package

docker run --rm --platform linux/amd64 \
  --entrypoint /bin/bash \
  -v "$LAMBDA_ROOT":/var/lambda -w /var/lambda/tagging \
  public.ecr.aws/lambda/python:3.14 \
  -c "pip install rsa pyasn1 -t package && cp lambda_function.py package/ && cp ../common/species_names.py package/"

cd package
zip -r ../tagging_lambda.zip . -x '*.pyc' -x '*__pycache__*'
cd ..
echo "Built tagging_lambda.zip ($(du -h tagging_lambda.zip | cut -f1))"

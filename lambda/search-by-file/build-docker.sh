#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

rm -rf package search_by_file.zip
mkdir package

docker run --rm --platform linux/amd64 \
  --entrypoint /bin/bash \
  -v "$PWD":/var/task -w /var/task \
  public.ecr.aws/lambda/python:3.14 \
  -c "pip install rsa pyasn1 -t package && cp lambda_function.py package/"

cd package
zip -r ../search_by_file.zip . -x '*.pyc' -x '*__pycache__*'
cd ..
echo "Created search_by_file.zip ($(du -h search_by_file.zip | cut -f1))"

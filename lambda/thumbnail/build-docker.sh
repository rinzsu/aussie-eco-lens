#!/usr/bin/env bash
# Build thumbnail_lambda.zip inside Amazon Linux (matches Lambda runtime).
set -euo pipefail
cd "$(dirname "$0")"

rm -rf package thumbnail_lambda.zip
mkdir -p package

echo "Building in Lambda Python 3.14 container (Linux x86_64)..."
# Lambda base images use a custom ENTRYPOINT; override it for pip install.
docker run --rm --platform linux/amd64 \
  --entrypoint /bin/bash \
  -v "$PWD":/var/task -w /var/task \
  public.ecr.aws/lambda/python:3.14 \
  -c "pip install opencv-python-headless numpy rsa pyasn1 -t package --only-binary=:all: && cp lambda_function.py package/"

echo "Pruning package..."
rm -rf package/cv2/data
find package -type d -name tests -exec rm -rf {} + 2>/dev/null || true
find package -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true

cd package
zip -r ../thumbnail_lambda.zip . -x '*.pyc' -x '*__pycache__*'
cd ..
echo "Created thumbnail_lambda.zip ($(du -h thumbnail_lambda.zip | cut -f1))"
echo ""
echo "IMPORTANT: Lambda runtime must be Python 3.14 + Architecture x86_64."
echo "Then upload zip to s3://ecolens-upload/deploy/thumbnail_lambda.zip and deploy from S3."

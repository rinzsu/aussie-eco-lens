#!/usr/bin/env bash
# Build thumbnail_lambda.zip for AWS Lambda (Linux x86_64).
set -euo pipefail
cd "$(dirname "$0")"

rm -rf package thumbnail_lambda.zip
mkdir -p package

echo "Installing dependencies for Lambda (manylinux x86_64, Python 3.14)..."
if ! pip3 install \
  opencv-python-headless numpy rsa pyasn1 \
  -t package \
  --platform manylinux2014_x86_64 \
  --only-binary=:all: \
  --python-version 3.14; then
  echo ""
  echo "pip failed (common on Apple Silicon). Use Docker:"
  echo "  ./build-docker.sh"
  exit 1
fi

cp lambda_function.py package/

echo "Pruning package (not needed at runtime)..."
rm -rf package/cv2/data
find package -type d -name tests -exec rm -rf {} + 2>/dev/null || true
find package -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true

cd package
zip -r ../thumbnail_lambda.zip . -x '*.pyc' -x '*__pycache__*'
cd ..
SIZE=$(du -m thumbnail_lambda.zip | cut -f1)
echo "Created thumbnail_lambda.zip (${SIZE} MB)"
if [ "$SIZE" -gt 50 ] 2>/dev/null; then
  echo ""
  echo "NOTE: Zip is over 50 MB — use 'Upload from Amazon S3 location' in Lambda (see README.md)."
fi

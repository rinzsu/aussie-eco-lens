#!/usr/bin/env bash
# Build tagging_lambda.zip for Lambda (Linux x86_64, Python 3.14).
# Model weights stay in S3 (LAMBDA_MODEL_PATH) — do NOT bundle model.pt in the zip.
set -euo pipefail
cd "$(dirname "$0")"
LAMBDA_ROOT="$(cd .. && pwd)"

rm -rf package tagging_lambda.zip
mkdir -p package

echo "Building in Lambda Python 3.14 container (CPU torch, pruned)..."
docker run --rm --platform linux/amd64 \
  --entrypoint /bin/bash \
  -v "$LAMBDA_ROOT":/var/task -w /var/task/ml \
  public.ecr.aws/lambda/python:3.14 \
  -c "$(cat <<'DOCKER'
set -e
pip install --upgrade pip
pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu -t package
pip install onnx2torch --no-deps -t package
pip install onnx opencv-python-headless protobuf ml_dtypes -t package
cp lambda_function.py model_loader.py infer.py species_classes.py /var/task/common/firestore_auth.py package/
find package -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true
find package -type d -name tests -exec rm -rf {} + 2>/dev/null || true
find package -type d -name test -exec rm -rf {} + 2>/dev/null || true
rm -rf package/cv2/data 2>/dev/null || true
find package -name "*.a" -delete 2>/dev/null || true
DOCKER
)"

cd package
zip -r ../tagging_lambda.zip . -x "*.pyc" -x "*__pycache__*"
cd ..

SIZE=$(du -h tagging_lambda.zip | cut -f1)
UNZ=$(du -sh package | cut -f1)
echo "Created tagging_lambda.zip ($SIZE, package folder $UNZ unzipped)"
echo ""
echo "Lambda unzipped limit is 250 MB. If package/ is larger, use a container image instead."
echo "Runtime: Python 3.14, Architecture x86_64, deploy from s3://ecolens-upload/deploy/tagging_lambda.zip"

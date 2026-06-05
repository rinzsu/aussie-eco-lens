#!/usr/bin/env bash
# Build and push ecolens-ml container (Python 3.12 + megadetector). Other Lambdas unchanged.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
LAMBDA_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
REGION=ap-southeast-2
REPO=ecolens-ml
FUNCTION=ecolens-ml
ACCOUNT="${1:-$(aws sts get-caller-identity --query Account --output text)}"
IMAGE="${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com/${REPO}:latest"

echo "Account: $ACCOUNT"
echo "Image:   $IMAGE"

aws ecr describe-repositories --repository-names "$REPO" --region "$REGION" 2>/dev/null \
  || aws ecr create-repository --repository-name "$REPO" --region "$REGION"

aws ecr get-login-password --region "$REGION" \
  | docker login --username AWS --password-stdin "${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com"

docker buildx build --platform linux/amd64 --provenance=false --sbom=false \
  -f "$SCRIPT_DIR/Dockerfile" -t "$IMAGE" --push "$LAMBDA_ROOT"

if aws lambda get-function --function-name "$FUNCTION" --region "$REGION" 2>/dev/null; then
  aws lambda update-function-code --function-name "$FUNCTION" --image-uri "$IMAGE" --region "$REGION"
  aws lambda wait function-updated --function-name "$FUNCTION" --region "$REGION"
  aws lambda update-function-configuration \
    --function-name "$FUNCTION" \
    --timeout 180 \
    --memory-size 3008 \
    --environment "Variables={S3_BUCKET=ecolens-upload,LAMBDA_MODEL_PATH=s3://ecolens-upload/models/model.pt,LAMBDA_MD_MODEL_PATH=s3://ecolens-upload/models/mdv5a.pt,MD_CONF_THRESH=0.05,SPECIES_CONF_THRESH=0.25}" \
    --region "$REGION"
  echo "Updated $FUNCTION (Python 3.12 container, 180s, 10GB)"
else
  echo "Create function first with container image $IMAGE"
fi

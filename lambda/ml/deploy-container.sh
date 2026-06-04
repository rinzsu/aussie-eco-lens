#!/usr/bin/env bash
# Build and push Lambda container image to ECR, then update function ecolens-ml.
# Usage: ./deploy-container.sh [aws-account-id]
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

# Lambda requires a single-arch image manifest (not OCI index / provenance attestations).
docker buildx build --platform linux/amd64 --provenance=false --sbom=false \
  -f "$SCRIPT_DIR/Dockerfile" -t "$IMAGE" --push "$LAMBDA_ROOT"

if aws lambda get-function --function-name "$FUNCTION" --region "$REGION" 2>/dev/null; then
  aws lambda update-function-code --function-name "$FUNCTION" --image-uri "$IMAGE" --region "$REGION"
  aws lambda wait function-updated --function-name "$FUNCTION" --region "$REGION"
  aws lambda update-function-configuration \
    --function-name "$FUNCTION" \
    --timeout 60 \
    --region "$REGION"
  echo "Updated $FUNCTION (timeout 60s; cryptography is bundled in the container image)"
else
  echo "Create the function in console first (Container image), or:"
  echo "  aws lambda create-function --function-name $FUNCTION --package-type Image \\"
  echo "    --code ImageUri=$IMAGE --role arn:aws:iam::${ACCOUNT}:role/<execution-role> \\"
  echo "    --timeout 60 --memory-size 3008 --region $REGION"
fi

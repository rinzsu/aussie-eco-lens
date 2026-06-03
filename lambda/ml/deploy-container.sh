#!/usr/bin/env bash
# Build and push Lambda container image to ECR, then update function ecolens-ml.
# Usage: ./deploy-container.sh [aws-account-id]
set -euo pipefail
cd "$(dirname "$0")"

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

docker build --platform linux/amd64 -t "$REPO" .
docker tag "$REPO:latest" "$IMAGE"
docker push "$IMAGE"

if aws lambda get-function --function-name "$FUNCTION" --region "$REGION" 2>/dev/null; then
  aws lambda update-function-code --function-name "$FUNCTION" --image-uri "$IMAGE" --region "$REGION"
  echo "Updated $FUNCTION"
else
  echo "Create the function in console first (Container image), or:"
  echo "  aws lambda create-function --function-name $FUNCTION --package-type Image \\"
  echo "    --code ImageUri=$IMAGE --role arn:aws:iam::${ACCOUNT}:role/<execution-role> \\"
  echo "    --timeout 120 --memory-size 2048 --region $REGION"
fi

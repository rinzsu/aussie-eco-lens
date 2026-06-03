## Lambda build artifacts (team reference)

This file tracks generated deployment artifacts so teammates can inspect or redeploy the same packages.

### Included in git

- `lambda/search-by-file/search_by_file.zip`  
  - Purpose: deploy package for `ecolens-search-by-file`
  - Built from: `lambda/search-by-file/build-docker.sh`
  - Approx size: 128 KB

### Not included in git (too large)

- `lambda/ml/tagging_lambda.zip`  
  - Purpose: zip package for ML tagging lambda
  - Approx size: 296 MB
  - Ignored in git to avoid repository bloat and remote size limits.

For ML deployment, use the AWS container image flow in `lambda/ml/deploy-container.sh`
and Lambda function `ecolens-ml` (ECR image), which is the active path currently used.

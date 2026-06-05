# ecolens-tag-species — upload tagging (assignment §4.2)

Triggered by EventBridge on S3 `uploads/` Object Created.

## Flow

1. Invoke **ecolens-ml** with `{"action": "tag", "bucket", "key"}`
2. ML Lambda runs MegaDetector (`mdv5a.pt`, **animal category only**) then SpeciesNet (`model.pt`)
3. Patch Firestore `files/{checksum}` with `tags`, `status=tagged`, URLs
4. Publish SNS per detected species

## Environment variables

| Variable | Example |
|---|---|
| `S3_BUCKET` | `ecolens-upload` |
| `GCP_PROJECT_ID` | your GCP project |
| `FIRESTORE_CREDENTIALS` | service account JSON string |
| `ML_LAMBDA_NAME` | `ecolens-ml` |

## IAM

Execution role needs:

- `lambda:InvokeFunction` on `ecolens-ml`
- Firestore access via service account (env)
- `sns:Publish`, `sns:CreateTopic` (alerts)

## Deploy

```bash
cd lambda/tagging
./build.sh
aws lambda update-function-code --function-name ecolens-tag-species \
  --zip-file fileb://tagging_lambda.zip --region ap-southeast-2
```

Set **timeout 180 s** (waits on `ecolens-ml`). Runtime **Python 3.14** zip — does not load megadetector.

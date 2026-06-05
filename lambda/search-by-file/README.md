# P3-05 — Search by uploaded file (`POST /files/search/by-file`)

Query-only upload: AWS ML Lambda extracts species tags → search Firestore → **no DB record** for the query file.

## Flow

```
Small file path:
  FE multipart file → API Gateway → this Lambda
  → temp S3 query-temp/{uuid}/file (deleted after infer)
  → invoke AWS Lambda `ML_LAMBDA_NAME` (default: `ecolens-ml`) with `action: tag`
Large file path:
  FE asks initUpload → get presignedUrl + queryS3Key
  FE PUT file to query-temp/ directly
  FE calls by-file with queryS3Key → Lambda invokes ML and then deletes temp object
  → Firestore AND search on detected tags
  → { detectedTags, results: [{ fileUrl, thumbnailUrl, filename, tags }] }
```

## Environment variables

Copy from **ecolens-upload**:

| Variable | Purpose |
|----------|---------|
| `S3_BUCKET` | `ecolens-upload` |
| `GCP_PROJECT_ID` | Firebase project |
| `FIRESTORE_CREDENTIALS` | Service account JSON |
| `ML_LAMBDA_NAME` | ML function name (e.g. `ecolens-ml`) |

## ML contract (AWS Lambda)

This function invokes your ML Lambda with:

```json
{
  "action": "tag",
  "bucket": "ecolens-upload",
  "key": "query-temp/....jpg"
}
```

Returns `{ "tags": { "Hypsiprymnodon_moschatus": 1 }, "fileType": "image" }`. Images only; video query files return 400.

## Deploy

Standards: [`../LAMBDA_STANDARDS.md`](../LAMBDA_STANDARDS.md) — Python **3.14**, **30 s** timeout, **x86_64**, cryptography layer.

```bash
cd lambda/search-by-file
./build-docker.sh
# Upload search_by_file.zip to Lambda ecolens-search-by-file
```

**Layer:** `arn:aws:lambda:ap-southeast-2:770693421928:layer:Klayers-p314-cryptography:1`  
Do **not** bundle `rsa` / `pyasn1`.

API Gateway: **POST** `/files/search/by-file`, **Lambda proxy**, **Cognito authorizer**, **binary media types** `multipart/form-data`.

IAM:

- `s3:PutObject`, `s3:DeleteObject` on `arn:aws:s3:::ecolens-upload/query-temp/*`
- `lambda:InvokeFunction` on your ML function ARN (e.g. `arn:aws:lambda:ap-southeast-2:<acct-id>:function:ecolens-ml`)

## Frontend

`queryService.searchByFile(file)` in `api.js` — already wired from SearchPage.

Large files are supported via presigned temp S3 upload fallback to avoid API Gateway multipart size limits.

# P3-05 — Search by uploaded file (`POST /files/search/by-file`)

Query-only upload: ML extracts species tags → search Firestore → **no DB record** for the query file.

## Flow

```
FE multipart file → API Gateway → this Lambda
  → temp S3 query-temp/{uuid}/file (deleted after infer)
  → POST ML_INFER_URL (GCP Cloud Run)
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
| `ML_INFER_URL` | Cloud Run infer URL (e.g. `https://…/infer`) |

## ML contract (Cloud Run — Jaslin)

**Request:** `POST` `multipart/form-data`, field `file`

**Response (either):**

```json
{ "tags": { "Felis_catus": 1, "Canis_dingo": 1 } }
```

or

```json
{ "species": "Felis_catus", "confidence": 0.85 }
```

## Deploy

Lightweight zip (no torch — same deps as upload Lambda):

```bash
cd lambda/search-by-file
pip install rsa pyasn1 -t package
cp lambda_function.py package/
cd package && zip -r ../search_by_file.zip . && cd ..
```

API Gateway: **POST** `/files/search/by-file`, **Lambda proxy**, **Cognito authorizer**, **binary media types** `multipart/form-data`.

IAM: `s3:PutObject`, `s3:DeleteObject` on `arn:aws:s3:::ecolens-upload/query-temp/*`

## Frontend

`queryService.searchByFile(file)` in `api.js` — already wired from SearchPage.

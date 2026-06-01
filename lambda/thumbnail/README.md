# ecolens-thumbnail Lambda (P2-01)

S3 event → OpenCV thumbnail → `thumbnails/{checksum}/{filename}` → Firestore `thumbnailUrl`.

## Environment variables

| Variable | Example / placeholder |
|----------|------------------------|
| `S3_BUCKET` | `ecolens-upload` |
| `GCP_PROJECT_ID` | `your-gcp-project-id` → copy from **ecolens-upload** Lambda |
| `FIRESTORE_CREDENTIALS` | `{}` → copy full JSON from **ecolens-upload** Lambda |

## Build deployment zip

From repo root:

```bash
chmod +x lambda/thumbnail/build.sh
./lambda/thumbnail/build.sh
```

Produces `lambda/thumbnail/thumbnail_lambda.zip` (gitignored, usually **~60–70 MB**).

### Upload limit (important)

Lambda **direct .zip upload** in the console is capped at **50 MB**. OpenCV + NumPy exceeds that.

**Use S3 upload instead:**

1. **S3** → `ecolens-upload` → **Upload** → select `thumbnail_lambda.zip`
2. Copy the object URL or key, e.g. `s3://ecolens-upload/deploy/thumbnail_lambda.zip`
3. **Lambda** → `ecolens-thumbnail` → **Code** → **Upload from** → **Amazon S3 location**
4. Paste: `s3://ecolens-upload/deploy/thumbnail_lambda.zip` (your key path)
5. **Save**

(Unzipped deployment limit is 250 MB — this zip is fine.)

Handler: `lambda_function.lambda_handler`  
Runtime: Python 3.12, x86_64, 1024 MB, 60 s timeout.

## IAM

Execution role needs `s3:GetObject` and `s3:PutObject` on `arn:aws:s3:::ecolens-upload/*`.

## S3 trigger

- Bucket: `ecolens-upload`
- Event: ObjectCreated (Put)
- Prefix: `uploads/`

## Test

1. Upload a JPEG via the app.
2. S3: `thumbnails/{checksum}/{filename}` appears.
3. Firestore: `thumbnailUrl` on the `files/{checksum}` document.

# ML model management (P2-03)

Store `model.pt` in S3 and load it via **`LAMBDA_MODEL_PATH`** so the team can swap models without code changes (assignment §4.1).

## S3 layout

Upload weights to **`ecolens-upload`** (or your team bucket):

```text
s3://ecolens-upload/models/model.pt    ← species classifier (LAMBDA_MODEL_PATH)
s3://ecolens-upload/models/mdv5a.pt    ← MegaDetector (optional, for P2-02)
```

```bash
# From machine with model files (e.g. AussieEcoLense starter kit):
aws s3 cp model.pt s3://ecolens-upload/models/model.pt
aws s3 cp mdv5a.pt s3://ecolens-upload/models/mdv5a.pt
```

## Environment variables (Lambda)

| Variable | Example | Purpose |
|----------|---------|---------|
| `LAMBDA_MODEL_PATH` | `s3://ecolens-upload/models/model.pt` | Model weights location |
| `S3_BUCKET` | `ecolens-upload` | Bucket for keys without `s3://` prefix |
| `GCP_PROJECT_ID` | `cloud-493122` | Firestore project ID |
| `FIRESTORE_CREDENTIALS` | `{...}` | Service account JSON for Firestore patch |

To deploy a **new** model: upload to a new key, change `LAMBDA_MODEL_PATH`, save config — no redeploy of application code.

## Code

| File | Role |
|------|------|
| `model_loader.py` | Download from S3 → `/tmp`, `torch.load`, cache |
| `infer.py` | Classify image / video frame |
| `lambda_function.py` | Handler for tagging / test invocations |
| `test_load.py` | Local test (image + video) |

## Local test (P2-03 checklist: image + video)

```bash
cd lambda/ml
pip install torch torchvision pillow opencv-python-headless boto3 numpy

# S3:
export LAMBDA_MODEL_PATH=s3://ecolens-upload/models/model.pt
export AWS_DEFAULT_REGION=ap-southeast-2
python test_load.py --image /path/to/test.jpg --video /path/to/test.mp4

# Local file:
python test_load.py --model /path/to/model.pt --image test.jpg --video test.mp4
```

## AWS Lambda (tagging / test function)

1. Create **`ecolens-tagging`** (or reuse when building P2-02).
2. Set env: `LAMBDA_MODEL_PATH`, `S3_BUCKET`, `GCP_PROJECT_ID`, `FIRESTORE_CREDENTIALS`.
3. IAM: `s3:GetObject` on `ecolens-upload/*` (models + uploads).
4. Package **torch** + deps (large zip — use S3 deploy like thumbnail; Python **3.14** + **x86_64**).
5. Manual test event:

```json
{
  "testLoad": true,
  "imageS3Key": "uploads/<checksum>/Felis_catus_2.JPG",
  "videoS3Key": "uploads/<checksum>/your.mp4"
}
```

### Firestore writeback

When triggered by S3 (`uploads/{checksum}/{filename}`), `lambda_function.py` now writes inference output back to
Firestore document `files/{checksum}`:

- `tags` map, e.g. `{ "Canis_dingo": 1 }`
- `status = "tagged"`
- `predictedSpecies`
- `predictionConfidence`

## Related cards

- **P2-02** — Species tagging Lambda (uses this loader + full MegaDetector pipeline).
- **P2-01** — Thumbnail Lambda (separate; no ML model).

# ML model management (P2-03)

Store `model.pt` in S3 and load it via **`LAMBDA_MODEL_PATH`** so the team can swap models without code changes.

This Lambda does **not** implement P2-02 (auto-tagging on upload, Firestore tags, SNS, MegaDetector pipeline). Teammates invoke `ecolens-ml` with `testLoad` or build tagging on top.

## P2-03 checklist

| Requirement | How |
|-------------|-----|
| ML model file stored in S3 | `s3://ecolens-upload/models/model.pt` |
| Lambda loads path from `LAMBDA_MODEL_PATH` | `model_loader.py` |
| New model = change env only | Update `LAMBDA_MODEL_PATH` in Lambda config |
| Tested with image + video | `testLoad` + `imageS3Key` and `videoS3Key` (video uses **first frame** only) |

## S3 layout

```text
s3://ecolens-upload/models/model.pt
```

```bash
aws s3 cp model.pt s3://ecolens-upload/models/model.pt
```

## Environment variables

| Variable | Example | Purpose |
|----------|---------|---------|
| `LAMBDA_MODEL_PATH` | `s3://ecolens-upload/models/model.pt` | SpeciesNet weights |
| `S3_BUCKET` | `ecolens-upload` | Bucket when path has no `s3://` prefix |

## Code

| File | Role |
|------|------|
| `model_loader.py` | Download `model.pt` from S3 via env |
| `infer.py` | Classify image / single video frame |
| `lambda_function.py` | Load model; `testLoad` runs inference |
| `test_load.py` | Local P2-03 test |

## Local test

```bash
cd lambda/ml
pip install torch torchvision pillow opencv-python-headless boto3 numpy

export LAMBDA_MODEL_PATH=s3://ecolens-upload/models/model.pt
export AWS_DEFAULT_REGION=ap-southeast-2
python test_load.py --image /path/to/test.jpg
python test_load.py --image test.jpg --video test.mp4   # optional video line on card
```

## AWS Lambda (`ecolens-ml`)

1. **Container**: `./deploy-container.sh` — Python **3.14**, **x86_64**, **60 s** timeout.
2. Set `LAMBDA_MODEL_PATH`, `S3_BUCKET`.
3. IAM: `s3:GetObject` on `ecolens-upload/*`.

### Console test event

```json
{
  "testLoad": true,
  "imageS3Key": "uploads/<checksum>/Hypsiprymnodon_moschatus_1.JPG"
}
```

Optional (P2-03 video load test):

```json
{
  "testLoad": true,
  "videoS3Key": "uploads/<checksum>/clip.mp4"
}
```

## Related cards

- **P2-02** — Species tagging (S3 trigger, Firestore, 1 fps video, etc.) — separate implementation.
- **P3-05** — Search-by-file invokes this Lambda with `testLoad` + `imageS3Key`.
